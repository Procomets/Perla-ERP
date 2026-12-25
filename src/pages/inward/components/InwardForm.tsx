import React, { useState, useEffect, useMemo, useRef } from 'react';
import { PurchaseOrder } from '../../../types/po';
import { Vendor } from '../../../types/vendor';
import { InwardEntry, InwardLine } from '../../../types/inward';
import { Card } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { formatQuantity, formatDate, roundQty } from '../../../utils/formatters';
import { InwardService } from '../../../services/inwardService';
import { SearchableSelect, SelectOption, SelectOptionGroup } from './SearchableSelect';
import { ValidationToast } from '../../../components/ui/ValidationToast';
import { LoadingOverlay } from '../../../components/ui/LoadingOverlay';
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Info,
  Building,
  Layers,
  Calendar,
  FileText
} from 'lucide-react';

interface InwardFormProps {
  pos: PurchaseOrder[];
  vendors: Vendor[];
  inwards?: InwardEntry[];
  initialInward?: InwardEntry | null;
  initialPoId?: string | null;
  onSaveDraft?: (data: any) => Promise<void>;
  onPostReceipt: (data: any) => Promise<void>;
  onCancel: () => void;
  isSaving: boolean;
  isDemoMode?: boolean;
}

export const InwardForm: React.FC<InwardFormProps> = ({
  pos,
  vendors,
  inwards = [],
  initialInward,
  initialPoId,
  onSaveDraft,
  onPostReceipt,
  onCancel,
  isSaving,
  isDemoMode = false
}) => {
  // Helper: check whether a PO still has remaining inward quantity on any colour line
  const poHasRemainingInward = useMemo(() => {
    const postedInwards = inwards.filter((inw) => String(inw.status || '').toLowerCase() === 'posted');

    return (po: PurchaseOrder): boolean => {
      const lines = po.colourLines || po.lines || [];
      if (lines.length === 0) return true;

      const poId = po.id || po.poId;
      const poNumber = (po.poNumber || '').trim().toLowerCase();
      const matchingInwards = postedInwards.filter(
        (inw) =>
          (poId && (inw.poId === poId || inw.id === poId)) ||
          (poNumber &&
            ((inw.poNumber || '').trim().toLowerCase() === poNumber ||
              (inw.poNumberSnapshot || '').trim().toLowerCase() === poNumber))
      );

      const receivedByLineId: Record<string, number> = {};
      const receivedByColour: Record<string, number> = {};
      for (const inw of matchingInwards) {
        for (const l of inw.lines || []) {
          const qty = Number(l.receivedQty) || 0;
          const lid = l.poLineId || l.lineId;
          if (lid) receivedByLineId[lid] = (receivedByLineId[lid] || 0) + qty;
          const col = (l.colourNameSnapshot || l.colour || '').trim().toLowerCase();
          if (col) receivedByColour[col] = (receivedByColour[col] || 0) + qty;
        }
      }

      return lines.some((pl) => {
        const ordered = Number(pl.quantity) || 0;
        const plId = pl.id || pl.lineId || '';
        const col = (pl.colourName || (pl as any).colour || '').trim().toLowerCase();
        const received =
          (plId && receivedByLineId[plId] !== undefined ? receivedByLineId[plId] : undefined) ??
          (col && receivedByColour[col] !== undefined ? receivedByColour[col] : 0);
        return roundQty(ordered - received) > 0;
      });
    };
  }, [inwards]);

  // Filter eligible POs: include any active PO that still has remaining inward qty (even if status was marked fully_received before a PO edit)
  const eligiblePos = useMemo(() => {
    return pos.filter((p) => {
      if (initialInward && (p.id === initialInward.poId || p.poId === initialInward.poId)) return true;
      if (initialPoId && (p.id === initialPoId || p.poId === initialPoId)) return true;

      const s = String(p.status || '').toLowerCase();
      if (s === 'draft' || s === 'cancelled' || s === 'completed' || s === 'closed' || s === 'submitted') {
        return false;
      }
      if (s === 'approved' || s === 'in_progress' || s === 'partially_received') {
        return true;
      }
      return poHasRemainingInward(p);
    });
  }, [pos, initialInward, initialPoId, poHasRemainingInward]);

  // Find target preselected PO if provided
  const targetInitialPo = useMemo(() => {
    if (!initialPoId) return null;
    return pos.find((p) => p.id === initialPoId || p.poId === initialPoId);
  }, [pos, initialPoId]);

  // Active customer selection
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    initialInward?.customerVendorId ||
    initialInward?.customerId ||
    targetInitialPo?.customerId ||
    targetInitialPo?.customerVendorId ||
    ''
  );

  // Active PO selection
  const [selectedPoId, setSelectedPoId] = useState<string>(
    initialInward?.poId || initialPoId || ''
  );

  // Active Subcontractor selection
  const [selectedSubcontractorId, setSelectedSubcontractorId] = useState<string>(
    initialInward?.subcontractorVendorId || initialInward?.subContractorId || ''
  );

  // Delivery Challan Details
  const [customerDcNo, setCustomerDcNo] = useState<string>(
    initialInward?.customerDcNo || ''
  );
  const [customerDate, setCustomerDate] = useState<string>(
    initialInward?.customerDate || ''
  );
  const [inwardDate, setInwardDate] = useState<string>(
    initialInward?.inwardDate || ''
  );
  const [remarks, setRemarks] = useState<string>(initialInward?.remarks || '');

  // Line quantities entered by user: { [poLineId]: number | string }
  const [receivedQtyMap, setReceivedQtyMap] = useState<Record<string, number | string>>(() => {
    if (initialInward?.lines && initialInward.lines.length > 0) {
      const map: Record<string, number | string> = {};
      initialInward.lines.forEach((l) => {
        const lid = l.poLineId || l.lineId;
        const qty = Number(l.receivedQty);
        if (lid) map[lid] = qty > 0 ? qty : '';
      });
      return map;
    }
    return {};
  });

  // Cumulative posted inward map: { [poLineId]: number }
  const [cumulativeMap, setCumulativeMap] = useState<Record<string, number>>({});
  // Minimum allowable inward qty to satisfy present outward dispatches
  const [minAllowedMap, setMinAllowedMap] = useState<Record<string, number>>({});
  const [isLoadingBalances, setIsLoadingBalances] = useState(false);
  const [dependencyLoadFailed, setDependencyLoadFailed] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [toastErrors, setToastErrors] = useState<string[]>([]);
  const [showToast, setShowToast] = useState<boolean>(false);

  // Active customer vendors
  const eligibleCustomers = useMemo(() => {
    return vendors.filter((v) => v.vendorType === 'customer' || v.vendorType === 'both');
  }, [vendors]);

  // Find currently selected PO
  const activePo = useMemo(() => {
    return pos.find((p) => p.id === selectedPoId || p.poId === selectedPoId);
  }, [pos, selectedPoId]);

  // Fetch cumulative posted inward map whenever active PO changes
  useEffect(() => {
    let isMounted = true;
    if (!activePo) {
      setCumulativeMap({});
      setMinAllowedMap({});
      return;
    }

    const fetchBalances = async () => {
      setIsLoadingBalances(true);
      setDependencyLoadFailed(false);
      try {
        const poId = activePo.id || activePo.poId;
        const poNumber = activePo.poNumber;
        const editInwardId = initialInward?.inwardId || initialInward?.id;
        const map = await InwardService.getCumulativePostedInwardMap(
          poId,
          editInwardId,
          isDemoMode,
          poNumber
        );
        if (isMounted) {
          setCumulativeMap(map);
        }

        // Fetch outward dependencies / minimum allowed quantities per colour line
        try {
          const outwAnalysis = await InwardService.getInwardOutwardDependencies(poId, isDemoMode);
          if (isMounted) {
            const minMap =
              (initialInward?.inwardId && outwAnalysis.inwardMinAllowedMap[initialInward.inwardId]) ||
              (initialInward?.id && outwAnalysis.inwardMinAllowedMap[initialInward.id]) ||
              {};
            setMinAllowedMap(minMap);
          }
        } catch (depErr) {
          console.warn('Failed to fetch inward outward dependencies for form:', depErr);
          if (isMounted && editInwardId) {
            setDependencyLoadFailed(true);
          }
        }
      } catch (err) {
        console.error('Failed to load PO inward balances:', err);
      } finally {
        if (isMounted) {
          setIsLoadingBalances(false);
        }
      }
    };

    fetchBalances();

    return () => {
      isMounted = false;
    };
  }, [activePo?.id, activePo?.poId, activePo?.poNumber, initialInward?.inwardId, initialInward?.id, isDemoMode]);

  // Find eligible subcontractors / subcompanies: all companies available for selection
  const eligibleSubcontractors = useMemo(() => {
    return [...vendors].sort((a, b) => (a.companyName || '').localeCompare(b.companyName || ''));
  }, [vendors]);

  // Helper: check if a PO belongs to the currently selected customer (handles vendorId, Firestore id, or companyName)
  const poMatchesSelectedCustomer = useMemo(() => {
    if (!selectedCustomerId) return () => true;
    const selectedVendor = eligibleCustomers.find(
      (c) => (c.vendorId || c.id) === selectedCustomerId || c.id === selectedCustomerId
    );
    const candidateIds = new Set(
      [selectedCustomerId, selectedVendor?.id, selectedVendor?.vendorId].filter(Boolean) as string[]
    );
    const selectedCompanyLower = (selectedVendor?.companyName || '').trim().toLowerCase();

    return (p: PurchaseOrder) => {
      if (
        (p.customerId && candidateIds.has(p.customerId)) ||
        (p.customerVendorId && candidateIds.has(p.customerVendorId))
      ) {
        return true;
      }
      if (selectedCompanyLower) {
        const poCompany = (p.customerCompanyNameSnapshot || p.customerName || '').trim().toLowerCase();
        if (poCompany && poCompany === selectedCompanyLower) return true;
      }
      return false;
    };
  }, [selectedCustomerId, eligibleCustomers]);

  // If customer is selected, filter POs belonging to that customer
  const customerPOs = useMemo(() => {
    return eligiblePos.filter(poMatchesSelectedCustomer);
  }, [eligiblePos, poMatchesSelectedCustomer]);

  // Set default customer / PO once on mount ONLY if initialPoId is explicitly passed
  const hasInitializedRef = useRef(false);
  useEffect(() => {
    if (hasInitializedRef.current) return;
    if (initialPoId && targetInitialPo) {
      setSelectedPoId(targetInitialPo.id || targetInitialPo.poId);
      const cId = targetInitialPo.customerId || targetInitialPo.customerVendorId || '';
      if (cId) setSelectedCustomerId(cId);
      hasInitializedRef.current = true;
    }
  }, [initialPoId, targetInitialPo]);

  // Customer selection groups for SearchableSelect
  const customerSelectGroups: SelectOptionGroup[] = useMemo(() => {
    return [
      {
        title: 'Eligible Customer Companies',
        options: eligibleCustomers.map((c) => ({
          id: c.vendorId || c.id || '',
          primaryText: c.companyName,
          secondaryText: c.address?.city ? `${c.address.city}, ${c.address.state || ''}` : undefined,
          badge: c.vendorCode || 'VND',
          badgeVariant: 'blue' as const,
          meta: c
        }))
      }
    ];
  }, [eligibleCustomers]);

  // Subcontractor / Subcompany selection groups for SearchableSelect (all companies visible and selectable)
  const subcontractorSelectGroups: SelectOptionGroup[] = useMemo(() => {
    const defaultOption: SelectOption = {
      id: '',
      primaryText: '— Direct Delivery / None —',
      secondaryText: 'Deliver directly from customer'
    };

    // If selected customer has subcompanies registered under them, prioritize them at the top
    const directSubcompanies = selectedCustomerId
      ? vendors.filter((v) => v.parentVendorId === selectedCustomerId)
      : [];

    const otherCompanies = vendors.filter(
      (v) => !selectedCustomerId || v.parentVendorId !== selectedCustomerId
    );

    const groups: SelectOptionGroup[] = [];

    if (directSubcompanies.length > 0) {
      groups.push({
        title: 'Linked Subcompanies of Selected Customer',
        isHighlighted: true,
        options: [
          defaultOption,
          ...directSubcompanies.map((s) => ({
            id: s.vendorId || s.id || '',
            primaryText: s.companyName,
            secondaryText: s.address?.city ? `${s.address.city} • Code: ${s.vendorCode || '—'}` : `Code: ${s.vendorCode || '—'}`,
            badge: s.vendorCategory === 'subcompany' ? 'Subcompany' : s.vendorCode || 'SUB',
            badgeVariant: 'emerald' as const,
            meta: s
          }))
        ]
      });

      groups.push({
        title: `All Other Companies / Subcontractors (${otherCompanies.length})`,
        options: otherCompanies.map((s) => ({
          id: s.vendorId || s.id || '',
          primaryText: s.companyName,
          secondaryText: s.address?.city ? `${s.address.city} • Code: ${s.vendorCode || '—'}` : `Code: ${s.vendorCode || '—'}`,
          badge: s.vendorCategory === 'subcompany' ? 'Subcompany' : s.vendorCode || 'VND',
          badgeVariant: 'slate' as const,
          meta: s
        }))
      });
    } else {
      groups.push({
        title: `All Companies / Subcontractors (${vendors.length})`,
        options: [
          defaultOption,
          ...eligibleSubcontractors.map((s) => ({
            id: s.vendorId || s.id || '',
            primaryText: s.companyName,
            secondaryText: s.address?.city ? `${s.address.city} • Code: ${s.vendorCode || '—'}` : `Code: ${s.vendorCode || '—'}`,
            badge: s.vendorCategory === 'subcompany' ? 'Subcompany' : s.vendorCode || 'VND',
            badgeVariant: 'slate' as const,
            meta: s
          }))
        ]
      });
    }

    return groups;
  }, [vendors, selectedCustomerId, eligibleSubcontractors]);

  // Purchase Order selection groups (supports search by PO # and Style #)
  const poSelectGroups: SelectOptionGroup[] = useMemo(() => {
    const toPoOption = (p: PurchaseOrder, fallbackCompany?: string): SelectOption => {
      const pId = p.id || p.poId || '';
      const sNo = p.styleNo || p.styleNumber || '—';
      const cName = p.customerCompanyNameSnapshot || p.customerName || fallbackCompany || 'Customer';
      return {
        id: pId,
        primaryText: `Style: ${sNo}, ${p.poNumber}`,
        primaryNode: (
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <span className="text-xs text-slate-600 shrink-0">Style:</span>
            <strong className="font-bold text-slate-950 text-xs truncate">{sNo}</strong>
            <span className="text-slate-400 shrink-0">,</span>
            <span className="text-xs text-[#1F4E79] font-mono font-semibold shrink-0">
              {p.poNumber}
            </span>
          </div>
        ),
        secondaryText: cName,
        meta: p
      };
    };

    if (selectedCustomerId) {
      const companyPOs = eligiblePos.filter(poMatchesSelectedCustomer);

      const currentCompanyName =
        eligibleCustomers.find((c) => (c.vendorId || c.id) === selectedCustomerId)?.companyName ||
        'Selected Company';

      const sortedCompanyPOs = [...companyPOs].sort((a, b) =>
        `${a.styleNo || a.styleNumber || ''} ${a.poNumber || ''}`.localeCompare(
          `${b.styleNo || b.styleNumber || ''} ${b.poNumber || ''}`,
          undefined,
          { numeric: true, sensitivity: 'base' }
        )
      );

      return [
        {
          title: `POs for ${currentCompanyName} (${sortedCompanyPOs.length})`,
          options: sortedCompanyPOs.map((p) => toPoOption(p, currentCompanyName))
        }
      ];
    }

    // When no company is selected, show all style numbers / POs applicable for inward
    const sortedEligible = [...eligiblePos].sort((a, b) =>
      `${a.styleNo || a.styleNumber || ''} ${a.poNumber || ''}`.localeCompare(
        `${b.styleNo || b.styleNumber || ''} ${b.poNumber || ''}`,
        undefined,
        { numeric: true, sensitivity: 'base' }
      )
    );
    return [
      {
        title: `All Available Style Numbers / Purchase Orders (${sortedEligible.length})`,
        options: sortedEligible.map((p) => toPoOption(p))
      }
    ];
  }, [eligiblePos, selectedCustomerId, eligibleCustomers, poMatchesSelectedCustomer]);

  // Synchronize customer when PO changes
  const handlePoChange = (poId: string) => {
    setSelectedPoId(poId);
    const matchedPo = pos.find((p) => p.id === poId || p.poId === poId);
    if (matchedPo) {
      const cId = matchedPo.customerId || matchedPo.customerVendorId || '';
      setSelectedCustomerId(cId);
      if (matchedPo.subcontractorId) {
        setSelectedSubcontractorId(matchedPo.subcontractorId);
      }
    }
    setValidationError(null);
  };

  const handleSelectPo = (opt: SelectOption) => {
    const po = opt.meta as PurchaseOrder | undefined;
    if (!po) return;

    const poId = po.id || po.poId;
    setSelectedPoId(poId);

    // If PO belongs to another company, automatically switch customer to this PO's company!
    const targetCustomerId = po.customerId || po.customerVendorId || '';
    if (targetCustomerId && targetCustomerId !== selectedCustomerId) {
      setSelectedCustomerId(targetCustomerId);
      if (po.subcontractorId) {
        setSelectedSubcontractorId(po.subcontractorId);
      } else {
        setSelectedSubcontractorId('');
      }
    } else if (po.subcontractorId) {
      setSelectedSubcontractorId(po.subcontractorId);
    }

    setValidationError(null);
  };

  const handleCustomerChange = (customerId: string) => {
    setSelectedCustomerId(customerId);
    // Find if current PO belongs to this customer; if not, pick the first PO of that customer
    const validPOs = eligiblePos.filter(
      (p) => p.customerId === customerId || p.customerVendorId === customerId
    );
    if (validPOs.length > 0) {
      setSelectedPoId(validPOs[0].id || validPOs[0].poId);
    } else {
      setSelectedPoId('');
    }
    setSelectedSubcontractorId('');
    setValidationError(null);
  };

  const handleSelectCustomer = (opt: SelectOption) => {
    handleCustomerChange(opt.id);
  };

  const handleSelectSubcontractor = (opt: SelectOption) => {
    setSelectedSubcontractorId(opt.id);
  };

  const handleQtyChange = (lineId: string, val: string, maxAvailable: number, minAllowed: number = 0) => {
    setReceivedQtyMap((prev) => ({ ...prev, [lineId]: val }));
    const numVal = parseFloat(val);
    const cleanVal = Math.max(0, isNaN(numVal) ? 0 : numVal);
    if (minAllowed > 0 && cleanVal < minAllowed) {
      setValidationError(
        `Received quantity cannot be less than present outward entry (${minAllowed}).`
      );
    } else {
      setValidationError(null);
    }
  };

  // Calculated totals grouped separately by Unit (Piece and Kg never summed together!)
  const lineDetails = useMemo(() => {
    if (!activePo) return [];
    const lines = activePo.colourLines || activePo.lines || [];

    return lines.map((l, idx) => {
      const lineId = l.id || l.lineId;
      const colourKey = (l.colourName || '').trim().toLowerCase();
      const ordered = roundQty(Math.max(0, Number(l.quantity) || 0));
      const prev = roundQty(Math.max(
        0,
        cumulativeMap[lineId] ?? (colourKey ? cumulativeMap[`colour_${colourKey}`] : 0) ?? 0
      ));
      const remaining = Math.max(0, roundQty(ordered - prev));
      const current = roundQty(Math.max(0, Number(receivedQtyMap[lineId] ?? 0)));
      const minAllowed = roundQty(Math.max(
        0,
        minAllowedMap[lineId] ??
          (colourKey ? minAllowedMap[`col_${colourKey}`] : 0) ??
          (colourKey ? minAllowedMap[colourKey] : 0) ??
          0
      ));
      const cumulative = roundQty(prev + current);
      const balanceAfter = Math.max(0, roundQty(ordered - cumulative));
      const isOver = current > remaining;
      const isBelowMin = current < minAllowed;

      return {
        sNo: idx + 1,
        lineId,
        colourName: l.colourName,
        colourCode: l.colourCode,
        itemName: l.itemName || activePo.itemName,
        processType: l.processType || 'Softener Wash',
        orderedQty: ordered,
        unit: l.unit || 'piece',
        previouslyReceivedQty: prev,
        remainingOrderQty: remaining,
        currentReceiptQty: current,
        minAllowedQty: minAllowed,
        cumulativeReceivedQty: cumulative,
        balanceAfterReceipt: balanceAfter,
        isOver,
        isBelowMin
      };
    });
  }, [activePo, cumulativeMap, receivedQtyMap, minAllowedMap]);

  const unitTotals = useMemo(() => {
    const totals: Record<string, { ordered: number; prev: number; current: number; balanceAfter: number }> = {
      piece: { ordered: 0, prev: 0, current: 0, balanceAfter: 0 },
      kg: { ordered: 0, prev: 0, current: 0, balanceAfter: 0 },
      meter: { ordered: 0, prev: 0, current: 0, balanceAfter: 0 }
    };

    lineDetails.forEach((ld) => {
      const u = ld.unit === 'kg' ? 'kg' : ld.unit === 'meter' ? 'meter' : 'piece';
      if (totals[u]) {
        totals[u].ordered += ld.orderedQty;
        totals[u].prev += ld.previouslyReceivedQty;
        totals[u].current += ld.currentReceiptQty;
        totals[u].balanceAfter += ld.balanceAfterReceipt;
      }
    });

    return totals;
  }, [lineDetails]);

  // Validation function
  const validateForm = () => {
    const errors: string[] = [];

    if (!selectedCustomerId) {
      errors.push('Customer / Company selection is required.');
    }

    if (!activePo || !selectedPoId) {
      errors.push('Purchase Order selection is required.');
    }

    if (!customerDcNo || customerDcNo.trim().length === 0) {
      errors.push('Customer Delivery Challan (DC) Number is required.');
    }

    if (!customerDate) {
      errors.push('Customer DC Date is required.');
    }

    if (!inwardDate) {
      errors.push('Inward Receipt Date is required.');
    }

    if (initialInward && isLoadingBalances) {
      errors.push('Still verifying Outward dispatch dependencies. Please wait a moment and try again.');
    }

    if (initialInward && dependencyLoadFailed) {
      errors.push('Could not verify Outward dispatch dependencies. Please cancel and reopen this entry.');
    }

    // Check for over-receipt
    const overLine = lineDetails.find((l) => l.isOver);
    if (overLine) {
      errors.push(
        `Over-receipt on colour '${overLine.colourName}': entered quantity (${overLine.currentReceiptQty}) exceeds remaining order quantity (${overLine.remainingOrderQty} ${overLine.unit}).`
      );
    }

    // Check that entered quantity is not below present outward dispatches
    const belowMinLine = lineDetails.find((l) => l.isBelowMin);
    if (belowMinLine) {
      errors.push(
        `Received quantity for colour '${belowMinLine.colourName}' cannot be less than ${belowMinLine.minAllowedQty} ${belowMinLine.unit} because ${belowMinLine.minAllowedQty} ${belowMinLine.unit} has already been dispatched in outward entries.`
      );
    }

    // Check that at least one line has positive quantity
    const totalCurrent = lineDetails.reduce((acc, l) => acc + l.currentReceiptQty, 0);
    if (totalCurrent <= 0) {
      errors.push('Please enter a received quantity greater than 0 for at least one colour line.');
    }

    if (errors.length > 0) {
      setToastErrors(errors);
      setShowToast(true);
      setValidationError(errors[0]);
      return false;
    }

    setToastErrors([]);
    setShowToast(false);
    setValidationError(null);
    return true;
  };

  const buildPayload = () => {
    const customer = vendors.find(
      (v) => (v.vendorId || v.id) === selectedCustomerId
    );
    const subcontractor = selectedSubcontractorId
      ? vendors.find((v) => (v.vendorId || v.id) === selectedSubcontractorId) || null
      : null;

    const linesPayload = lineDetails.map((ld) => ({
      poLineId: ld.lineId,
      colourName: ld.colourName,
      colourCode: ld.colourCode || null,
      itemName: ld.itemName,
      processType: ld.processType,
      orderedQty: ld.orderedQty,
      unit: ld.unit,
      previouslyReceivedQty: ld.previouslyReceivedQty,
      receivedQty: ld.currentReceiptQty
    }));

    return {
      draftInwardId: initialInward?.inwardId || initialInward?.id,
      po: activePo!,
      customer: customer!,
      subcontractor,
      customerDate,
      customerDcNo: customerDcNo.trim(),
      inwardDate,
      remarks: remarks.trim(),
      lines: linesPayload
    };
  };

  const handleSubmitPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;
    try {
      const payload = buildPayload();
      await onPostReceipt(payload);
    } catch (err: any) {
      const msg = err.message || 'Failed to post inward receipt.';
      setToastErrors([msg]);
      setShowToast(true);
      setValidationError(msg);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification for Unfilled / Compulsory Missing Fields */}
      <ValidationToast
        isOpen={showToast}
        onClose={() => setShowToast(false)}
        title="Cannot Post Inward Receipt"
        subtitle="Please fill all compulsory fields to submit:"
        errors={toastErrors}
      />

      {/* Top Header Bar */}
      <div className="flex items-center justify-between bg-white p-5 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            data-back-button="true"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
            title="Back to Inward List (Esc)"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="text-xl font-bold text-[#000000]">
              {initialInward
                ? `Edit Customer Inward Receipt (${initialInward.inwardNo})`
                : 'Create Customer Inward Receipt'}
            </h2>
            <p className="text-xs text-slate-500">
              Textile customer inward receipt with colour-wise breakdown
            </p>
          </div>
        </div>
      </div>

      {/* Validation banner */}
      {validationError && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-3 text-rose-800 text-xs">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <span className="font-bold">Validation Error: </span>
            {validationError}
          </div>
        </div>
      )}

      {/* Form Details Grid */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-6 relative z-30">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#1F4E79] pb-3 border-b border-slate-100 flex items-center gap-2">
          <Building className="w-4 h-4 text-slate-400" /> 1. Customer & Purchase Order Reference
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Customer / Company Searchable Dropdown */}
          <SearchableSelect
            label="Customer / Company"
            required
            value={selectedCustomerId}
            placeholder=""
            searchPlaceholder=""
            groups={customerSelectGroups}
            onSelect={handleSelectCustomer}
            onClear={() => handleCustomerChange('')}
            formatTriggerLabel={(opt) => (
              <span className="truncate">
                {opt.primaryText} {opt.badge && `(${opt.badge})`}
              </span>
            )}
          />

          {/* Subcontractor Searchable Dropdown */}
          <SearchableSelect
            label="Subcontractor / Subcompany (Optional)"
            value={selectedSubcontractorId}
            placeholder=""
            searchPlaceholder=""
            groups={subcontractorSelectGroups}
            onSelect={handleSelectSubcontractor}
            onClear={() => setSelectedSubcontractorId('')}
            formatTriggerLabel={(opt) => (
              <span className="truncate">
                {opt.primaryText} {opt.badge && opt.id ? `(${opt.badge})` : ''}
              </span>
            )}
          />

          {/* Purchase Order Searchable Dropdown (supports PO # and Style #, plus other companies) */}
          <SearchableSelect
            label="Purchase Order"
            required
            value={selectedPoId}
            placeholder=""
            searchPlaceholder=""
            groups={poSelectGroups}
            dropdownWidth="trigger"
            align="right"
            onSelect={handleSelectPo}
            onClear={() => setSelectedPoId('')}
            formatTriggerLabel={(opt) => {
              const p = opt.meta as PurchaseOrder | undefined;
              if (p) {
                const sNo = p.styleNo || p.styleNumber || '—';
                const cName = p.customerCompanyNameSnapshot || p.customerName || '';
                return (
                  <span className="flex items-center gap-2 min-w-0 truncate">
                    <span className="text-xs text-slate-950 font-bold shrink-0">{sNo}</span>
                    <span className="text-slate-300 font-light shrink-0">|</span>
                    <span className="text-xs text-[#1F4E79] font-mono font-semibold shrink-0">{p.poNumber}</span>
                    {cName && (
                      <>
                        <span className="text-slate-300 font-light shrink-0">|</span>
                        <span className="text-xs text-slate-600 truncate">{cName}</span>
                      </>
                    )}
                  </span>
                );
              }
              return <span className="whitespace-nowrap">{opt.primaryText}</span>;
            }}
          />
        </div>

        {/* Read-only snapshot information from selected PO */}
        {activePo && (
          <div className="bg-slate-50 border border-slate-200/90 rounded-xl p-4 sm:p-5 grid grid-cols-2 md:grid-cols-4 gap-4 divide-y md:divide-y-0 md:divide-x divide-slate-200 mt-4">
            <div className="md:pr-4">
              <span className="text-slate-500 block text-[11px] uppercase font-semibold tracking-wider mb-1">
                Style Number
              </span>
              <span className="text-sm font-bold text-slate-900 block truncate">{activePo.styleNo || activePo.styleNumber}</span>
            </div>
            <div className="pt-3 md:pt-0 md:px-4">
              <span className="text-slate-500 block text-[11px] uppercase font-semibold tracking-wider mb-1">
                Item Description
              </span>
              <span className="text-sm font-semibold text-slate-800 block truncate">{activePo.itemName}</span>
            </div>
            <div className="pt-3 md:pt-0 md:px-4">
              <span className="text-slate-500 block text-[11px] uppercase font-semibold tracking-wider mb-1">
                Process Category
              </span>
              <span className="text-sm font-bold text-[#1F4E79] uppercase block truncate">{activePo.processCategory}</span>
            </div>
            <div className="pt-3 md:pt-0 md:pl-4">
              <span className="text-slate-500 block text-[11px] uppercase font-semibold tracking-wider mb-1">
                PO Order Date
              </span>
              <span className="text-sm font-semibold text-slate-800 block truncate">{formatDate(activePo.orderDate)}</span>
            </div>
          </div>
        )}
      </div>

      {/* Customer Delivery Challan Details */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-6 relative z-20">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#1F4E79] pb-3 border-b border-slate-100 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-slate-400" /> 2. Delivery Challan & Receipt Information
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <Input
            label="Customer DC Number *"
            placeholder=""
            className="h-10"
            value={customerDcNo}
            onChange={(e) => {
              setCustomerDcNo(e.target.value);
              setValidationError(null);
            }}
            required
          />

          <Input
            label="Customer DC Date *"
            type="date"
            className="h-10"
            value={customerDate}
            onChange={(e) => {
              setCustomerDate(e.target.value);
              setValidationError(null);
            }}
            required
          />

          <Input
            label="Inward Receipt Date *"
            type="date"
            className="h-10"
            value={inwardDate}
            onChange={(e) => {
              setInwardDate(e.target.value);
              setValidationError(null);
            }}
            required
          />
        </div>

        <div className="pt-2">
          <Input
            label="Inspection and Dispatch Notes"
            placeholder=""
            className="h-10"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
          />
        </div>
      </div>

      {/* Colour-Wise Quantity Entry Table */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-5 relative z-10">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#1F4E79] flex items-center gap-2">
              <Layers className="w-4 h-4 text-slate-400" /> 3. Colour-Wise Inward Quantity Breakdown
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter the exact quantities delivered in this receipt against each ordered colour line.
            </p>
          </div>

          {isLoadingBalances && (
            <span className="text-xs text-slate-400 italic">Recalculating cumulative balances...</span>
          )}
        </div>

        {lineDetails.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-xs italic">
            Please select a Purchase Order above to view its colour lines and record quantities.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#EEF5FB] text-[#1F4E79] font-bold border-b border-slate-200">
                <tr>
                  <th className="px-3.5 py-3 text-center w-12">S.No</th>
                  <th className="px-3.5 py-3">Colour Name</th>
                  <th className="px-3.5 py-3">Item</th>
                  <th className="px-3.5 py-3">Wash Process</th>
                  <th className="px-3.5 py-3 text-right">Ordered Qty</th>
                  <th className="px-3.5 py-3 text-center">Unit</th>
                  <th className="px-3.5 py-3 text-right">Prev Received</th>
                  <th className="px-3.5 py-3 text-right font-bold text-[#1F4E79]">Remaining Qty</th>
                  <th className="px-3.5 py-3 text-right w-36 bg-blue-50/50">Current Received Qty *</th>
                  <th className="px-3.5 py-3 text-right">Cumulative Qty</th>
                  <th className="px-3.5 py-3 text-right">Balance After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {lineDetails.map((line) => (
                  <tr
                    key={line.lineId}
                    className={`hover:bg-slate-50 transition-colors ${
                      line.isOver ? 'bg-rose-50' : line.currentReceiptQty > 0 ? 'bg-emerald-50/20' : ''
                    }`}
                  >
                    <td className="px-3.5 py-3 text-center text-slate-400">{line.sNo}</td>

                    <td className="px-3.5 py-3 font-semibold text-slate-900">
                      <div className="flex items-center gap-1.5">
                        <span>{line.colourName}</span>
                        {line.colourCode && (
                          <span className="text-[10px] text-slate-400 font-normal">({line.colourCode})</span>
                        )}
                      </div>
                    </td>

                    <td className="px-3.5 py-3 text-slate-600 truncate max-w-[120px]">{line.itemName}</td>

                    <td className="px-3.5 py-3 text-slate-600">{line.processType}</td>

                    <td className="px-3.5 py-3 text-right font-semibold text-slate-700">
                      {line.orderedQty.toLocaleString()}
                    </td>

                    <td className="px-3.5 py-3 text-center">
                      <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-slate-100 text-slate-600">
                        {line.unit}
                      </span>
                    </td>

                    <td className="px-3.5 py-3 text-right text-slate-500">
                      {line.previouslyReceivedQty.toLocaleString()}
                    </td>

                    <td className="px-3.5 py-3 text-right font-bold text-[#1F4E79]">
                      {line.remainingOrderQty.toLocaleString()}
                    </td>

                    {/* Current Receipt Input */}
                    <td className="px-3.5 py-2.5 bg-blue-50/30">
                      <div className="relative">
                        <input
                          type="number"
                          min={line.minAllowedQty}
                          max={line.remainingOrderQty}
                          step="any"
                          placeholder=""
                          value={
                            receivedQtyMap[line.lineId] === undefined ||
                            receivedQtyMap[line.lineId] === 0 ||
                            receivedQtyMap[line.lineId] === '0' ||
                            receivedQtyMap[line.lineId] === ''
                              ? ''
                              : receivedQtyMap[line.lineId]
                          }
                          onChange={(e) =>
                            handleQtyChange(
                              line.lineId,
                              e.target.value,
                              line.remainingOrderQty,
                              line.minAllowedQty
                            )
                          }
                          onBlur={() => {
                            const curVal = Number(receivedQtyMap[line.lineId] || 0);
                            if (line.minAllowedQty > 0 && curVal < line.minAllowedQty) {
                              setReceivedQtyMap((prev) => ({ ...prev, [line.lineId]: line.minAllowedQty }));
                              setValidationError(null);
                            }
                          }}
                          className={`w-full text-right px-2.5 py-1.5 text-xs font-bold rounded border transition-colors ${
                            line.isOver
                              ? 'border-rose-500 bg-rose-50 text-rose-700 focus:ring-rose-500'
                              : line.isBelowMin
                              ? 'border-amber-500 bg-amber-50 text-amber-700 focus:ring-amber-500'
                              : 'border-slate-300 focus:ring-[#1F4E79] focus:border-[#1F4E79] bg-white'
                          }`}
                        />
                        {line.minAllowedQty > 0 && (
                          <div className="flex items-center justify-end gap-1 mt-1 text-[10px] text-amber-700 font-semibold whitespace-nowrap">
                            <span>Min: {line.minAllowedQty.toLocaleString()} {line.unit} (Outward Dispatched)</span>
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="px-3.5 py-3 text-right font-semibold text-slate-800">
                      {line.cumulativeReceivedQty.toLocaleString()}
                    </td>

                    <td className="px-3.5 py-3 text-right font-bold text-slate-600">
                      {line.balanceAfterReceipt.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Quantity Summary Card by Unit */}
        <div className="pt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {unitTotals.piece.ordered > 0 && (
            <div className="p-4 bg-emerald-50/60 border border-emerald-100 rounded-xl space-y-2 text-xs">
              <span className="font-bold text-emerald-800 uppercase tracking-wider text-[11px] block">
                Total Pieces Summary
              </span>
              <div className="flex justify-between items-center text-slate-600">
                <span>Ordered Pieces:</span>
                <span className="font-semibold text-slate-800">{unitTotals.piece.ordered.toLocaleString()} pcs</span>
              </div>
              <div className="flex justify-between items-center text-slate-600">
                <span>Previously Received:</span>
                <span className="font-medium">{unitTotals.piece.prev.toLocaleString()} pcs</span>
              </div>
              <div className="flex justify-between items-center text-emerald-700 font-bold border-t border-emerald-200/60 pt-2">
                <span>Current Received:</span>
                <span>{unitTotals.piece.current.toLocaleString()} pcs</span>
              </div>
              <div className="flex justify-between items-center text-slate-700 font-bold">
                <span>Balance After Receipt:</span>
                <span>{unitTotals.piece.balanceAfter.toLocaleString()} pcs</span>
              </div>
            </div>
          )}

          {unitTotals.kg.ordered > 0 && (
            <div className="p-4 bg-indigo-50/60 border border-indigo-100 rounded-xl space-y-2 text-xs">
              <span className="font-bold text-indigo-800 uppercase tracking-wider text-[11px] block">
                Total Kilograms (Fabric Weight) Summary
              </span>
              <div className="flex justify-between items-center text-slate-600">
                <span>Ordered Weight:</span>
                <span className="font-semibold text-slate-800">{unitTotals.kg.ordered.toLocaleString()} kg</span>
              </div>
              <div className="flex justify-between items-center text-slate-600">
                <span>Previously Received:</span>
                <span className="font-medium">{unitTotals.kg.prev.toLocaleString()} kg</span>
              </div>
              <div className="flex justify-between items-center text-indigo-700 font-bold border-t border-indigo-200/60 pt-2">
                <span>Current Received:</span>
                <span>{unitTotals.kg.current.toLocaleString()} kg</span>
              </div>
              <div className="flex justify-between items-center text-slate-700 font-bold">
                <span>Balance After Receipt:</span>
                <span>{unitTotals.kg.balanceAfter.toLocaleString()} kg</span>
              </div>
            </div>
          )}

          {unitTotals.meter.ordered > 0 && (
            <div className="p-4 bg-teal-50/60 border border-teal-100 rounded-xl space-y-2 text-xs">
              <span className="font-bold text-teal-800 uppercase tracking-wider text-[11px] block">
                Total Meters (Length) Summary
              </span>
              <div className="flex justify-between items-center text-slate-600">
                <span>Ordered Meters:</span>
                <span className="font-semibold text-slate-800">{unitTotals.meter.ordered.toLocaleString()} mtr</span>
              </div>
              <div className="flex justify-between items-center text-slate-600">
                <span>Previously Received:</span>
                <span className="font-medium">{unitTotals.meter.prev.toLocaleString()} mtr</span>
              </div>
              <div className="flex justify-between items-center text-teal-700 font-bold border-t border-teal-200/60 pt-2">
                <span>Current Received:</span>
                <span>{unitTotals.meter.current.toLocaleString()} mtr</span>
              </div>
              <div className="flex justify-between items-center text-slate-700 font-bold">
                <span>Balance After Receipt:</span>
                <span>{unitTotals.meter.balanceAfter.toLocaleString()} mtr</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Sticky Action Bar */}
      <div className="flex justify-end items-center gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <Button variant="outline" onClick={onCancel} disabled={isSaving}>
          Cancel
        </Button>

        <Button
          type="button"
          variant="primary"
          icon={<CheckCircle2 className="w-4 h-4" />}
          loading={isSaving}
          disabled={isSaving || (Boolean(initialInward) && isLoadingBalances)}
          loadingText="Posting Receipt..."
          onClick={handleSubmitPost}
          className="bg-black hover:bg-slate-900 text-white border-black"
        >
          Post Inward Receipt
        </Button>
      </div>

      <LoadingOverlay
        isOpen={isSaving}
        title="Posting Inward Receipt..."
        message="Validating DC lines, updating PO balance ledgers, and securing inward receipt..."
      />
    </div>
  );
};
