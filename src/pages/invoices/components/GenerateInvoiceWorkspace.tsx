import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Vendor } from '../../../types/vendor';
import { PurchaseOrder } from '../../../types/po';
import { Invoice } from '../../../types/invoice';
import { InvoiceReadinessPOGroup } from '../../../types/invoice';
import { StatementInwardRow, StatementOutwardRow } from '../../../types/statement';
import { StatementService } from '../../../services/statementService';
import { InvoiceService } from '../../../services/invoiceService';
import { POService } from '../../../services/poService';
import { StatementPdfService } from '../../../services/statementPdfService';
import {
  calculateInvoiceTaxes,
  calculateLineAmount,
  getFinancialYear,
  isIntraStateSupply,
  safeRound
} from '../../../utils/taxCalculations';
import { formatDate, formatCurrency, round2 } from '../../../utils/formatters';
import { OfficialInvoiceDocument } from './OfficialInvoiceDocument';
import { SearchableSelect, SelectOption } from '../../inward/components/SearchableSelect';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Search,
  Layers,
  Clock,
  CheckCircle2,
  AlertCircle,
  Scale,
  FileDown,
  Send,
  Percent,
  Ban,
  Hash,
  Calendar,
  CreditCard,
  ArrowLeft,
  ArrowRight,
  Check,
  Filter,
  RotateCcw,
  ShieldCheck,
  Lock,
  ExternalLink,
  RefreshCw,
  ChevronDown
} from 'lucide-react';

interface GenerateInvoiceWorkspaceProps {
  vendors: Vendor[];
  pos: PurchaseOrder[];
  invoices: Invoice[];
  readinessGroups?: InvoiceReadinessPOGroup[];
  isDemoMode: boolean;
  user: { uid: string; displayName?: string };
  onInvoiceGenerated: (finalizedInvoice: Invoice) => void;
}

const QUICK_PAYMENT_TERMS = [
  'Against Delivery / 30 Days',
  'Immediate Payment',
  'Against Delivery / 15 Days',
  'Against Delivery / 45 Days',
  'Cash on Delivery'
];

export const GenerateInvoiceWorkspace: React.FC<GenerateInvoiceWorkspaceProps> = ({
  vendors,
  pos,
  invoices,
  readinessGroups = [],
  isDemoMode,
  user,
  onInvoiceGenerated
}) => {
  // 1. Company & PO selection
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('');
  const [selectedPoId, setSelectedPoId] = useState<string>('');

  // 2. Loaded statement ledger rows
  const [rawInwards, setRawInwards] = useState<StatementInwardRow[]>([]);
  const [rawOutwards, setRawOutwards] = useState<StatementOutwardRow[]>([]);
  const [loadingStatement, setLoadingStatement] = useState<boolean>(false);

  // 3. Table filters & view mode
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedColourFilter, setSelectedColourFilter] = useState<string[]>([]);
  const [isColourDropdownOpen, setIsColourDropdownOpen] = useState<boolean>(false);
  const colourDropdownRef = useRef<HTMLDivElement>(null);
  const [viewMode, setViewMode] = useState<'colour-breakdown' | 'chronological'>('colour-breakdown');

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (colourDropdownRef.current && !colourDropdownRef.current.contains(e.target as Node)) {
        setIsColourDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // 4. Independent DC selection
  const [selectedInwardIds, setSelectedInwardIds] = useState<Set<string>>(new Set());
  const [selectedOutwardIds, setSelectedOutwardIds] = useState<Set<string>>(new Set());

  // 5. Pop-up Wizard State (Steps 1 -> 2 -> 3 -> 4 inside one pop-up)
  const [isWizardOpen, setIsWizardOpen] = useState<boolean>(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const [invoiceScope, setInvoiceScope] = useState<'partial' | 'finalized'>('partial');

  // Tax & Invoice Details State inside Pop-up
  const [gstMode, setGstMode] = useState<'with_gst' | 'without_gst'>('with_gst');
  const [taxPreset, setTaxPreset] = useState<'state_gst' | 'igst' | 'custom'>('state_gst');
  const [customSupplyType, setCustomSupplyType] = useState<'state' | 'igst'>('state');
  const [customCgstRate, setCustomCgstRate] = useState<string>('2.5');
  const [customSgstRate, setCustomSgstRate] = useState<string>('2.5');
  const [customIgstRate, setCustomIgstRate] = useState<string>('18');

  const [invoiceNo, setInvoiceNo] = useState<string>('');
  const [hasManualInvoiceNo, setHasManualInvoiceNo] = useState<boolean>(false);
  const [invoiceDate, setInvoiceDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [paymentTerms, setPaymentTerms] = useState<string>('Against Delivery / 30 Days');

  // Step 3 & Step 4 Rate Verification, Round-off & Draft Preview State
  const [freshPo, setFreshPo] = useState<PurchaseOrder | null>(null);
  const [isRefreshingPo, setIsRefreshingPo] = useState<boolean>(false);
  const [isRateConfirmed, setIsRateConfirmed] = useState<boolean>(false);
  const [enableRoundOff, setEnableRoundOff] = useState<boolean>(true);
  const [draftInvoice, setDraftInvoice] = useState<Invoice | null>(null);
  const [isBuildingPreview, setIsBuildingPreview] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Eligible PO IDs & Company IDs derived from readinessGroups (only POs with eligible invoiceable DCs)
  const { eligiblePoIdSet, eligibleCompanyIdSet } = useMemo(() => {
    const poIds = new Set<string>();
    const companyIds = new Set<string>();

    readinessGroups.forEach((grp) => {
      const isEligible = grp.eligibleLines.length > 0 || Boolean(grp.hasEligibleUninvoicedDCs);
      if (isEligible) {
        if (grp.poId) poIds.add(grp.poId);
        if (grp.companyId) companyIds.add(grp.companyId);
      }
    });

    // Also resolve customerId / customerVendorId from pos for those eligible POs
    pos.forEach((po) => {
      if (poIds.has(po.id) || poIds.has(po.poId)) {
        if (po.customerId) companyIds.add(po.customerId);
        if (po.customerVendorId) companyIds.add(po.customerVendorId);
      }
    });

    return { eligiblePoIdSet: poIds, eligibleCompanyIdSet: companyIds };
  }, [readinessGroups, pos]);

  // Eligible customer companies (only companies that have at least one invoice-eligible PO)
  const eligibleCompanies = useMemo(() => {
    return vendors
      .filter((v) => {
        if (v.vendorType !== 'customer' && v.vendorType !== 'both') return false;
        const vid = v.id || '';
        const vCodeId = v.vendorId || '';
        return eligibleCompanyIdSet.has(vid) || eligibleCompanyIdSet.has(vCodeId);
      })
      .sort((a, b) => (a.companyName || '').localeCompare(b.companyName || ''));
  }, [vendors, eligibleCompanyIdSet]);

  const selectedCompany = useMemo(
    () =>
      eligibleCompanies.find(
        (v) => v.id === selectedCompanyId || v.vendorId === selectedCompanyId
      ) || null,
    [eligibleCompanies, selectedCompanyId]
  );

  // Options for SearchableSelect Company Dropdown
  const companySelectOptions: SelectOption[] = useMemo(() => {
    return eligibleCompanies.map((v) => {
      const idVal = v.id || v.vendorId;
      return {
        id: idVal,
        primaryText: v.companyName,
        secondaryText: v.address?.city ? `${v.address.city} • Code: ${v.vendorCode || idVal}` : `Code: ${v.vendorCode || idVal}`,
        badge: v.vendorCode || undefined,
        badgeVariant: 'blue'
      };
    });
  }, [eligibleCompanies]);

  // Eligible POs belonging to the chosen company
  const companyPOs = useMemo(() => {
    if (!selectedCompanyId) return [];
    const targetVendor = eligibleCompanies.find(
      (v) => v.id === selectedCompanyId || v.vendorId === selectedCompanyId
    );
    const idCandidates = new Set(
      [selectedCompanyId, targetVendor?.id, targetVendor?.vendorId].filter(Boolean) as string[]
    );
    return pos
      .filter((po) => {
        const belongsToCompany =
          idCandidates.has(po.customerId) ||
          (po.customerVendorId ? idCandidates.has(po.customerVendorId) : false);
        if (!belongsToCompany) return false;
        const isClosed = po.isFinalized || po.status === 'Completed' || po.status === 'Cancelled';
        if (isClosed) return false;
        return eligiblePoIdSet.has(po.id) || eligiblePoIdSet.has(po.poId);
      })
      .sort((a, b) => (b.orderDate || b.createdAt || '').localeCompare(a.orderDate || a.createdAt || ''));
  }, [pos, selectedCompanyId, eligibleCompanies, eligiblePoIdSet]);

  // Options for SearchableSelect PO Dropdown (Style No bold & primary, PO No smaller)
  const poSelectOptions: SelectOption[] = useMemo(() => {
    return companyPOs.map((po) => {
      const finalized = po.isFinalized || po.status === 'Completed';
      const styleNo = po.styleNo || po.styleNumber || 'N/A';
      return {
        id: po.id,
        primaryText: styleNo,
        primaryNode: <span className="font-bold text-slate-900 text-[13px]">{styleNo}</span>,
        secondaryText: `${po.poNumber}${po.itemName ? ` • ${po.itemName}` : ''}`,
        badge: finalized ? 'FINALIZED' : po.status || 'OPEN',
        badgeVariant: finalized ? 'emerald' : 'slate',
        meta: { styleNo, poNumber: po.poNumber }
      };
    });
  }, [companyPOs]);

  const selectedPo = useMemo(
    () => companyPOs.find((p) => p.id === selectedPoId || p.poId === selectedPoId) || null,
    [companyPOs, selectedPoId]
  );

  // Determine already-consumed Inward & Outward row IDs from active (non-cancelled) invoices for this PO
  const { consumedInwardIdSet, consumedOutwardIdSet, poInvoiceCount } = useMemo(() => {
    const inwSet = new Set<string>();
    const outSet = new Set<string>();
    let count = 0;

    if (!selectedPo) {
      return { consumedInwardIdSet: inwSet, consumedOutwardIdSet: outSet, poInvoiceCount: 0 };
    }

    const poIdVal = selectedPo.id || selectedPo.poId;
    const poNumLower = (selectedPo.poNumber || '').trim().toLowerCase();

    invoices.forEach((inv) => {
      if ((inv.status || '').toLowerCase() === 'cancelled') return;

      const matchesPo =
        (poIdVal && inv.purchaseOrderIds?.includes(poIdVal)) ||
        (poNumLower && (inv.poNumber || '').trim().toLowerCase() === poNumLower) ||
        (poNumLower && inv.poNumbers?.some((n) => (n || '').trim().toLowerCase() === poNumLower));

      if (!matchesPo) return;
      count += 1;

      (inv.consumedInwardIds || []).forEach((id) => inwSet.add(id));
      (inv.consumedOutwardIds || []).forEach((id) => outSet.add(id));
      (inv.statementSnapshot?.inwards || []).forEach((r: any) => {
        if (r?.id) inwSet.add(r.id);
      });
      (inv.statementSnapshot?.outwards || []).forEach((r: any) => {
        if (r?.id) outSet.add(r.id);
      });
    });

    return { consumedInwardIdSet: inwSet, consumedOutwardIdSet: outSet, poInvoiceCount: count };
  }, [invoices, selectedPo]);

  // Load statement data whenever PO changes
  useEffect(() => {
    let active = true;
    const loadPoStatement = async () => {
      if (!selectedCompanyId || !selectedPo) {
        setRawInwards([]);
        setRawOutwards([]);
        return;
      }
      setLoadingStatement(true);
      try {
        const res = await StatementService.getStatementData(
          {
            companyId: selectedCompanyId,
            poId: selectedPo.id || selectedPo.poId,
            poNumber: selectedPo.poNumber
          },
          isDemoMode
        );
        if (!active) return;
        setRawInwards(res.inwards || []);
        setRawOutwards(res.outwards || []);
      } catch (err) {
        console.error('Failed to load PO statement ledger:', err);
        if (active) {
          setRawInwards([]);
          setRawOutwards([]);
        }
      } finally {
        if (active) setLoadingStatement(false);
      }
    };

    loadPoStatement();
    return () => {
      active = false;
    };
  }, [selectedCompanyId, selectedPo, isDemoMode]);

  // Reset selections when company or PO changes
  useEffect(() => {
    setSelectedInwardIds(new Set());
    setSelectedOutwardIds(new Set());
    setSearchQuery('');
    setSelectedColourFilter([]);
    setIsWizardOpen(false);
    setWizardStep(1);
    setDraftInvoice(null);
    setHasManualInvoiceNo(false);
    setCustomCgstRate('2.5');
    setCustomSgstRate('2.5');
    setFormError(null);
  }, [selectedCompanyId, selectedPoId]);

  // Auto-detect State GST vs IGST based on selected company's state code when company changes
  useEffect(() => {
    if (!selectedCompany) return;
    const stateCode = selectedCompany.address?.gstStateCode;
    const stateName = selectedCompany.address?.state;
    const intra = isIntraStateSupply(stateCode, stateName, '33');
    setTaxPreset(intra ? 'state_gst' : 'igst');
    setCustomSupplyType(intra ? 'state' : 'igst');
  }, [selectedCompany]);

  // Peek next invoice number when wizard is open (unless user manually edited it)
  useEffect(() => {
    if (!isWizardOpen || hasManualInvoiceNo) return;
    let active = true;
    const loadNextNum = async () => {
      const fy = getFinancialYear(invoiceDate || new Date());
      const nextNo = await InvoiceService.peekNextInvoiceNumber(
        fy,
        isDemoMode,
        gstMode === 'without_gst'
      );
      if (active) {
        setInvoiceNo(nextNo);
      }
    };
    loadNextNum();
    return () => {
      active = false;
    };
  }, [isWizardOpen, gstMode, invoiceDate, isDemoMode, hasManualInvoiceNo]);

  // Remaining un-invoiced Inward & Outward rows (consumed DCs disappear automatically)
  const availableInwards = useMemo(
    () =>
      rawInwards.filter(
        (r) => (r.qtyReceived ?? 0) > 0 && !consumedInwardIdSet.has(r.id)
      ),
    [rawInwards, consumedInwardIdSet]
  );

  const availableOutwards = useMemo(
    () =>
      rawOutwards.filter(
        (r) => (r.qtyDispatched ?? 0) > 0 && !consumedOutwardIdSet.has(r.id)
      ),
    [rawOutwards, consumedOutwardIdSet]
  );

  const availableColours = useMemo(() => {
    const s = new Set<string>();
    availableInwards.forEach((r) => r.colour && s.add(r.colour.trim()));
    availableOutwards.forEach((r) => r.colour && s.add(r.colour.trim()));
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [availableInwards, availableOutwards]);

  // Filter table rows by search & colour
  const filteredInwards = useMemo(() => {
    return availableInwards.filter((r) => {
      if (
        selectedColourFilter.length > 0 &&
        !selectedColourFilter.some((c) => c.toLowerCase() === (r.colour || '').trim().toLowerCase())
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          (r.dcNo || '').toLowerCase().includes(q) ||
          (r.colour || '').toLowerCase().includes(q) ||
          (r.inwardNo || '').toLowerCase().includes(q) ||
          String(r.qtyReceived).includes(q) ||
          formatDate(r.date).toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [availableInwards, selectedColourFilter, searchQuery]);

  const filteredOutwards = useMemo(() => {
    return availableOutwards.filter((r) => {
      if (
        selectedColourFilter.length > 0 &&
        !selectedColourFilter.some((c) => c.toLowerCase() === (r.colour || '').trim().toLowerCase())
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          (r.dcNo || '').toLowerCase().includes(q) ||
          (r.colour || '').toLowerCase().includes(q) ||
          (r.outwardNo || '').toLowerCase().includes(q) ||
          String(r.qtyDispatched).includes(q) ||
          formatDate(r.date).toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [availableOutwards, selectedColourFilter, searchQuery]);

  // Paired Dual-Ledger rows
  interface DualRow {
    isSubtotal: boolean;
    subtotalColour?: string;
    inwardRow?: StatementInwardRow;
    inwardSubtotalQty?: number;
    inwardUnit?: string;
    outwardRow?: StatementOutwardRow;
    outwardSubtotalQty?: number;
    outwardUnit?: string;
  }

  const tableRows: DualRow[] = useMemo(() => {
    if (viewMode === 'chronological') {
      const len = Math.max(filteredInwards.length, filteredOutwards.length);
      const rows: DualRow[] = [];
      for (let i = 0; i < len; i++) {
        rows.push({
          isSubtotal: false,
          inwardRow: filteredInwards[i],
          outwardRow: filteredOutwards[i]
        });
      }
      return rows;
    }

    const orderedColours: string[] = [];
    const seen = new Set<string>();
    const addCol = (raw?: string) => {
      const c = (raw || 'Standard').toUpperCase();
      if (!seen.has(c)) {
        seen.add(c);
        orderedColours.push(c);
      }
    };
    filteredInwards.forEach((r) => addCol(r.colour));
    filteredOutwards.forEach((r) => addCol(r.colour));

    const inwMap = new Map<string, StatementInwardRow[]>();
    filteredInwards.forEach((r) => {
      const c = (r.colour || 'Standard').toUpperCase();
      if (!inwMap.has(c)) inwMap.set(c, []);
      inwMap.get(c)!.push(r);
    });

    const outMap = new Map<string, StatementOutwardRow[]>();
    filteredOutwards.forEach((r) => {
      const c = (r.colour || 'Standard').toUpperCase();
      if (!outMap.has(c)) outMap.set(c, []);
      outMap.get(c)!.push(r);
    });

    const list: DualRow[] = [];
    orderedColours.forEach((colName) => {
      const inwList = inwMap.get(colName) || [];
      const outList = outMap.get(colName) || [];
      const maxCount = Math.max(inwList.length, outList.length);
      let inwSub = 0;
      let outSub = 0;

      for (let i = 0; i < maxCount; i++) {
        if (inwList[i]) inwSub = round2(inwSub + (Number(inwList[i].qtyReceived) || 0));
        if (outList[i]) outSub = round2(outSub + (Number(outList[i].qtyDispatched) || 0));
        list.push({
          isSubtotal: false,
          inwardRow: inwList[i],
          outwardRow: outList[i]
        });
      }

      if (maxCount > 0) {
        list.push({
          isSubtotal: true,
          subtotalColour: colName,
          inwardSubtotalQty: inwSub,
          inwardUnit: inwList[0]?.unit || outList[0]?.unit || 'piece',
          outwardSubtotalQty: outSub,
          outwardUnit: outList[0]?.unit || inwList[0]?.unit || 'piece'
        });
      }
    });

    return list;
  }, [filteredInwards, filteredOutwards, viewMode]);

  // Selection items & strict PER-COLOUR balance validation
  const selectedInwards = useMemo(
    () => availableInwards.filter((r) => selectedInwardIds.has(r.id)),
    [availableInwards, selectedInwardIds]
  );
  const selectedOutwards = useMemo(
    () => availableOutwards.filter((r) => selectedOutwardIds.has(r.id)),
    [availableOutwards, selectedOutwardIds]
  );

  const selectedInwardTotal = useMemo(
    () => round2(selectedInwards.reduce((s, r) => s + (Number(r.qtyReceived) || 0), 0)),
    [selectedInwards]
  );
  const selectedOutwardTotal = useMemo(
    () => round2(selectedOutwards.reduce((s, r) => s + (Number(r.qtyDispatched) || 0), 0)),
    [selectedOutwards]
  );
  const selectionDiff = round2(selectedInwardTotal - selectedOutwardTotal);

  const colourMatchSummary = useMemo(() => {
    const inwMap = new Map<string, number>();
    const outMap = new Map<string, number>();
    const labelMap = new Map<string, string>();

    selectedInwards.forEach((r) => {
      const k = (r.colour || 'Standard').trim().toLowerCase();
      labelMap.set(k, (r.colour || 'Standard').trim());
      inwMap.set(k, round2((inwMap.get(k) || 0) + (Number(r.qtyReceived) || 0)));
    });
    selectedOutwards.forEach((r) => {
      const k = (r.colour || 'Standard').trim().toLowerCase();
      if (!labelMap.has(k)) labelMap.set(k, (r.colour || 'Standard').trim());
      outMap.set(k, round2((outMap.get(k) || 0) + (Number(r.qtyDispatched) || 0)));
    });

    const rows = Array.from(new Set([...inwMap.keys(), ...outMap.keys()])).map((k) => {
      const inward = inwMap.get(k) || 0;
      const outward = outMap.get(k) || 0;
      const diff = round2(inward - outward);
      const isEqual = inward > 0 && outward > 0 && Math.abs(diff) < 0.0001;
      return {
        key: k,
        colour: labelMap.get(k) || k,
        inward,
        outward,
        diff,
        isEqual
      };
    });

    const allColoursEqual =
      selectedInwards.length > 0 &&
      selectedOutwards.length > 0 &&
      rows.length > 0 &&
      rows.every((r) => r.isEqual);

    return { rows, allColoursEqual };
  }, [selectedInwards, selectedOutwards]);

  const isMatched = colourMatchSummary.allColoursEqual;

  // Toggle row selection
  const toggleInward = (id: string) => {
    setSelectedInwardIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleOutward = (id: string) => {
    setSelectedOutwardIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allFilteredInwardsSelected =
    filteredInwards.length > 0 && filteredInwards.every((r) => selectedInwardIds.has(r.id));
  const allFilteredOutwardsSelected =
    filteredOutwards.length > 0 && filteredOutwards.every((r) => selectedOutwardIds.has(r.id));

  const toggleAllInwards = () => {
    setSelectedInwardIds((prev) => {
      const next = new Set(prev);
      if (allFilteredInwardsSelected) {
        filteredInwards.forEach((r) => next.delete(r.id));
      } else {
        filteredInwards.forEach((r) => next.add(r.id));
      }
      return next;
    });
  };

  const toggleAllOutwards = () => {
    setSelectedOutwardIds((prev) => {
      const next = new Set(prev);
      if (allFilteredOutwardsSelected) {
        filteredOutwards.forEach((r) => next.delete(r.id));
      } else {
        filteredOutwards.forEach((r) => next.add(r.id));
      }
      return next;
    });
  };

  // Active PO object (uses freshly reloaded PO if user updated rates in another tab)
  const effectivePo = freshPo || selectedPo;

  // Reload latest PO rates (triggered manually or on tab focus when editing PO in separate tab)
  const reloadSelectedPoRates = React.useCallback(async () => {
    if (!selectedPo) return;
    const poId = selectedPo.id || selectedPo.poId;
    if (!poId) return;
    setIsRefreshingPo(true);
    try {
      const res = await POService.getPurchaseOrderById(poId, isDemoMode);
      if (res?.po) {
        setFreshPo(res.po);
        setDraftInvoice(null);
      }
    } catch {
      // keep existing PO snapshot
    } finally {
      setIsRefreshingPo(false);
    }
  }, [selectedPo, isDemoMode]);

  useEffect(() => {
    if (!isWizardOpen) return;
    const handleFocus = () => {
      reloadSelectedPoRates();
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [isWizardOpen, reloadSelectedPoRates]);

  // Open pop-up wizard at Step 1 (Partial vs Finalized)
  const handleOpenWizard = () => {
    if (!isMatched) return;
    setWizardStep(1);
    setInvoiceScope('partial');
    setFreshPo(selectedPo);
    setIsRateConfirmed(false);
    setEnableRoundOff(true);
    setCustomCgstRate('2.5');
    setCustomSgstRate('2.5');
    setDraftInvoice(null);
    setFormError(null);
    setIsWizardOpen(true);
  };

  // Compute effective tax rates from wizard form state
  const effectiveRates = useMemo(() => {
    if (gstMode === 'without_gst') {
      return { supplyType: 'state' as const, cgstRate: 0, sgstRate: 0, igstRate: 0, isCustom: false };
    }
    if (taxPreset === 'state_gst') {
      return { supplyType: 'state' as const, cgstRate: 9, sgstRate: 9, igstRate: 0, isCustom: false };
    }
    if (taxPreset === 'igst') {
      return { supplyType: 'igst' as const, cgstRate: 0, sgstRate: 0, igstRate: 18, isCustom: false };
    }
    return {
      supplyType: customSupplyType,
      cgstRate: customSupplyType === 'state' ? Math.max(0, Number(customCgstRate) || 0) : 0,
      sgstRate: customSupplyType === 'state' ? Math.max(0, Number(customSgstRate) || 0) : 0,
      igstRate: customSupplyType === 'igst' ? Math.max(0, Number(customIgstRate) || 0) : 0,
      isCustom: true
    };
  }, [gstMode, taxPreset, customSupplyType, customCgstRate, customSgstRate, customIgstRate]);

  // Live Step 3 Rate, Quantity, GST & Round-Off Preview calculation
  const step3Preview = useMemo(() => {
    const rawPoLines: any[] = (effectivePo as any)?.colourLines || (effectivePo as any)?.lines || [];
    const findPoLine = (poLineId: string, colour: string) => {
      if (poLineId) {
        const byId = rawPoLines.find((l) => l.id === poLineId || l.lineId === poLineId);
        if (byId) return byId;
      }
      const colLower = (colour || '').trim().toLowerCase();
      return rawPoLines.find(
        (l) => (l.colourName || l.colour || '').trim().toLowerCase() === colLower
      );
    };

    const grouped = new Map<
      string,
      { colour: string; qty: number; unit: string; rate: number; rateBasis: 'per_piece' | 'per_kg' | 'per_meter'; amount: number }
    >();

    selectedOutwards.forEach((outRow) => {
      const colName = (outRow.colour || 'Standard').trim();
      const matchedLine = findPoLine(outRow.poLineId, colName);
      const key = `${matchedLine?.id || matchedLine?.lineId || outRow.poLineId || colName}:::${colName.toLowerCase()}`;
      const qtyAdd = Number(outRow.qtyDispatched) || 0;
      const existing = grouped.get(key);
      if (existing) {
        existing.qty = round2(existing.qty + qtyAdd);
        existing.amount = calculateLineAmount(existing.qty, existing.rate, existing.rateBasis);
      } else {
        const rawBasis = String(matchedLine?.rateBasis || outRow.unit || '').toLowerCase();
        const rateBasis: 'per_piece' | 'per_kg' | 'per_meter' = rawBasis.includes('kg')
          ? 'per_kg'
          : rawBasis.includes('meter')
            ? 'per_meter'
            : 'per_piece';
        const rate = safeRound(Number(matchedLine?.rate) || 0, 2);
        const qty = round2(qtyAdd);
        grouped.set(key, {
          colour: matchedLine?.colourName || matchedLine?.colour || colName,
          qty,
          unit: matchedLine?.unit || outRow.unit || 'piece',
          rate,
          rateBasis,
          amount: calculateLineAmount(qty, rate, rateBasis)
        });
      }
    });

    const lines = Array.from(grouped.values());
    const subtotal = safeRound(lines.reduce((s, l) => s + l.amount, 0), 2);
    const taxes =
      gstMode === 'without_gst'
        ? (() => {
          const finalTotal = enableRoundOff ? Math.round(subtotal) : subtotal;
          const roundOff = enableRoundOff ? safeRound(finalTotal - subtotal, 2) : 0;
          return {
            cgstRate: 0,
            cgstAmount: 0,
            sgstRate: 0,
            sgstAmount: 0,
            igstRate: 0,
            igstAmount: 0,
            totalTax: 0,
            roundOff,
            finalTotal
          };
        })()
        : calculateInvoiceTaxes(subtotal, {
          isIntraState: effectiveRates.supplyType === 'state',
          cgstRate: effectiveRates.cgstRate,
          sgstRate: effectiveRates.sgstRate,
          igstRate: effectiveRates.igstRate,
          enableRoundOff
        });

    return { lines, subtotal, ...taxes };
  }, [effectivePo, selectedOutwards, gstMode, effectiveRates, enableRoundOff]);

  // Step 3 -> Step 4: Build draft preview inside the pop-up
  const handleBuildPreviewAndNext = async () => {
    if (!effectivePo || !selectedCompanyId) return;
    if (!isRateConfirmed) {
      setFormError('Please confirm the rate or update the PO rates before continuing.');
      return;
    }
    if (!invoiceNo.trim()) {
      setFormError('Please enter a valid Invoice Number.');
      return;
    }
    if (!invoiceDate) {
      setFormError('Please select an Invoice Date.');
      return;
    }

    setIsBuildingPreview(true);
    setFormError(null);
    try {
      const companyDisplayName =
        selectedCompany?.companyName || effectivePo.customerName || 'Customer';
      const draft = await InvoiceService.createDirectInvoiceDraft({
        po: effectivePo,
        companyId: selectedCompanyId,
        companyName: companyDisplayName,
        selectedInwards,
        selectedOutwards,
        invoiceScope,
        gstMode,
        gstSupplyType: effectiveRates.supplyType,
        cgstRate: effectiveRates.cgstRate,
        sgstRate: effectiveRates.sgstRate,
        igstRate: effectiveRates.igstRate,
        customTaxEnabled: effectiveRates.isCustom,
        enableRoundOff,
        invoiceNo: invoiceNo.trim(),
        invoiceDate,
        paymentTerms: paymentTerms.trim() || 'Against Delivery / 30 Days',
        user,
        isDemo: isDemoMode
      });
      setDraftInvoice(draft);
      setWizardStep(4);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to build invoice preview.');
    } finally {
      setIsBuildingPreview(false);
    }
  };

  // Download Statement PDF strictly for the selected colours & rows
  const handleDownloadSelectedStatement = () => {
    if (!selectedPo) return;
    const companyDisplayName =
      selectedCompany?.companyName || selectedPo.customerName || 'Customer';
    const selectedCols = Array.from(
      new Set(
        [...selectedInwards.map((r) => r.colour), ...selectedOutwards.map((r) => r.colour)]
          .map((c) => (c || '').trim())
          .filter(Boolean)
      )
    );
    StatementPdfService.downloadStatementPdf({
      companyName: companyDisplayName,
      statementDate: invoiceDate || new Date().toISOString().split('T')[0],
      styleNo: selectedPo.styleNo || selectedPo.styleNumber || '',
      poNumber: selectedPo.poNumber,
      itemName: selectedPo.itemName || 'Garments',
      inwards: selectedInwards,
      outwards: selectedOutwards,
      selectedColours: selectedCols
    });
  };

  // Step 4: Submit & Finalize Invoice (closes pop-up, clears selection, moves to Generated Invoices)
  const handleSubmitAndFinalize = async () => {
    if (!draftInvoice) return;
    setIsSubmitting(true);
    setFormError(null);
    try {
      const finalized = await InvoiceService.finalizeInvoice(draftInvoice, user, isDemoMode);
      setSelectedInwardIds(new Set());
      setSelectedOutwardIds(new Set());
      setDraftInvoice(null);
      setIsWizardOpen(false);
      setWizardStep(1);
      setHasManualInvoiceNo(false);
      setCustomCgstRate('2.5');
      setCustomSgstRate('2.5');
      onInvoiceGenerated(finalized);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to submit and generate invoice.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const grandAvailableInward = useMemo(
    () => round2(filteredInwards.reduce((s, r) => s + (Number(r.qtyReceived) || 0), 0)),
    [filteredInwards]
  );
  const grandAvailableOutward = useMemo(
    () => round2(filteredOutwards.reduce((s, r) => s + (Number(r.qtyDispatched) || 0), 0)),
    [filteredOutwards]
  );

  const isPoLockedFinalized = Boolean(selectedPo?.isFinalized || selectedPo?.status === 'Completed');

  return (
    <div className="space-y-4">
      {/* Company & PO Searchable Dropdown Selection Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 sm:p-5">
        <div className="flex flex-col md:flex-row md:items-end gap-4">
          {/* 1. Searchable Company Selector */}
          <div className="flex-1 min-w-[260px]">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1.5">
              1. Select Company / Customer <span className="text-rose-500">*</span>
            </label>
            <SearchableSelect
              value={selectedCompanyId}
              placeholder="-- Search & Select Company / Customer --"
              searchPlaceholder="Search company name or vendor code..."
              groups={[{ title: 'Customer Companies', options: companySelectOptions }]}
              onSelect={(opt) => {
                setSelectedCompanyId(opt.id);
                setSelectedPoId('');
              }}
              onClear={() => {
                setSelectedCompanyId('');
                setSelectedPoId('');
              }}
              dropdownWidth="wide"
              showSearch={true}
            />
          </div>

          {/* 2. Searchable PO Selector */}
          <div className="flex-1 min-w-[280px]">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1.5">
              2. Select Purchase Order (PO) <span className="text-rose-500">*</span>
            </label>
            <SearchableSelect
              value={selectedPoId}
              placeholder={
                !selectedCompanyId
                  ? '-- Select a Company First --'
                  : companyPOs.length === 0
                    ? '-- No Purchase Orders Found --'
                    : '-- Search & Select Purchase Order --'
              }
              searchPlaceholder="Search PO #, Style No, Item..."
              groups={[{ title: 'Purchase Orders', options: poSelectOptions }]}
              onSelect={(opt) => setSelectedPoId(opt.id)}
              onClear={() => setSelectedPoId('')}
              disabled={!selectedCompanyId}
              dropdownWidth="wide"
              showSearch={true}
              formatTriggerLabel={(opt) => (
                <span className="flex items-center gap-2 truncate">
                  <span className="font-bold text-slate-900 truncate">
                    {opt.meta?.styleNo || opt.primaryText}
                  </span>
                  {opt.meta?.poNumber && (
                    <span className="text-[11px] font-normal text-slate-500 shrink-0">
                      {opt.meta.poNumber}
                    </span>
                  )}
                  {opt.badge && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600 shrink-0">
                      {opt.badge}
                    </span>
                  )}
                </span>
              )}
            />
          </div>

          {/* Scope summary badge */}
          {selectedPo && (
            <div className="flex flex-wrap items-center gap-2 shrink-0 pb-0.5">
              {isPoLockedFinalized ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                  <Lock className="w-3.5 h-3.5" />
                  PO Finalized
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                  {poInvoiceCount > 0 ? `${poInvoiceCount} Invoice(s) Generated` : 'No Prior Invoices'}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Empty state before PO selected */}
      {!selectedPo ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-12 text-center space-y-2">
          <Scale className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-sm font-bold text-slate-800">
            Select Company &amp; Purchase Order to Load Statement Ledger
          </h3>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            Search and pick a company and PO above to view all un-invoiced Inward and Outward DC entries side by
            side. Each selected colour must have equal Inward and Outward quantities to generate an invoice.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
          {/* Minimal Header & Per-Colour Match Summary */}
          <div className="px-4 py-3.5 bg-white border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {selectedPo.poNumber}
                <span className="font-normal text-slate-400 mx-2">•</span>
                <span className="font-medium text-slate-600 text-xs">
                  Style: {selectedPo.styleNo || selectedPo.styleNumber || 'N/A'}
                </span>
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-3 px-3 py-1.5 bg-slate-50 rounded-lg border border-slate-200 text-xs text-slate-600">
                <span>
                  Inward: <strong className="text-slate-900">{selectedInwardTotal.toLocaleString('en-IN')}</strong>
                </span>
                <span className="text-slate-300">|</span>
                <span>
                  Outward: <strong className="text-slate-900">{selectedOutwardTotal.toLocaleString('en-IN')}</strong>
                </span>
                <span className="text-slate-300">|</span>
                <span>
                  Diff: <strong className="text-slate-900">{selectionDiff.toLocaleString('en-IN')}</strong>
                </span>
              </div>

              {(selectedInwards.length > 0 || selectedOutwards.length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedInwardIds(new Set());
                    setSelectedOutwardIds(new Set());
                  }}
                  className="h-8 px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg cursor-pointer transition"
                  title="Clear selection"
                >
                  Clear
                </button>
              )}

              {isMatched ? (
                <Button
                  variant="primary"
                  onClick={handleOpenWizard}
                  className="h-8 text-xs"
                >
                  Generate Invoice
                </Button>
              ) : (
                <span className="text-[11px] font-medium text-slate-500 px-2">
                  {colourMatchSummary.rows.find((r) => !r.isEqual)
                    ? (() => {
                      const bad = colourMatchSummary.rows.find((r) => !r.isEqual)!;
                      return `${bad.colour}: Inw ${bad.inward} ≠ Out ${bad.outward}`;
                    })()
                    : 'Match Inward & Outward for each colour'}
                </span>
              )}
            </div>
          </div>

          {/* Single Compact Filter Bar with Multi-Select Colour Dropdown */}
          <div className="px-4 py-2 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative min-w-[200px] flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search DC No, Colour, Qty..."
                  className="w-full h-8 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-slate-400"
                />
              </div>

              {/* Multi-Select Colour Dropdown */}
              {availableColours.length > 0 && (
                <div className="relative" ref={colourDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setIsColourDropdownOpen((prev) => !prev)}
                    className={`h-8 px-3 rounded-lg border text-xs font-medium flex items-center gap-2 cursor-pointer transition ${selectedColourFilter.length > 0 && selectedColourFilter.length < availableColours.length
                      ? 'bg-slate-100 text-slate-900 border-slate-400 font-semibold'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                  >
                    <Filter className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate max-w-[180px]">
                      {selectedColourFilter.length === 0 || selectedColourFilter.length === availableColours.length
                        ? `All Colours (${availableColours.length})`
                        : selectedColourFilter.length === 1
                          ? selectedColourFilter[0]
                          : `${selectedColourFilter.length} Colours Selected`}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform ${isColourDropdownOpen ? 'rotate-180' : ''
                        }`}
                    />
                  </button>

                  {isColourDropdownOpen && (
                    <div className="absolute left-0 top-full mt-1.5 w-64 bg-white rounded-xl border border-slate-200 shadow-lg z-40 p-2 text-xs">
                      <div className="flex items-center justify-between pb-2 mb-1.5 border-b border-slate-100 px-1">
                        <span className="font-bold text-slate-700 text-[11px] uppercase tracking-wider">
                          Select Colours
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedColourFilter([])}
                            className="text-[11px] font-semibold text-slate-700 hover:underline cursor-pointer"
                          >
                            All
                          </button>
                          {selectedColourFilter.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setSelectedColourFilter([])}
                              className="text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="max-h-56 overflow-y-auto space-y-0.5">
                        {availableColours.map((col) => {
                          const isChecked =
                            selectedColourFilter.length === 0 || selectedColourFilter.includes(col);
                          return (
                            <div
                              key={col}
                              onClick={() =>
                                setSelectedColourFilter((prev) => {
                                  if (prev.length === 0) return [col];
                                  if (prev.includes(col)) return prev.filter((c) => c !== col);
                                  const next = [...prev, col];
                                  return next.length === availableColours.length ? [] : next;
                                })
                              }
                              className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer transition"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <div
                                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition ${isChecked
                                    ? 'bg-slate-900 border-slate-900 text-white'
                                    : 'border-slate-300 bg-white'
                                    }`}
                                >
                                  {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                                </div>
                                <span className="truncate text-slate-800 font-medium">{col}</span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedColourFilter([col]);
                                }}
                                className="text-[10px] font-semibold text-slate-400 hover:text-slate-900 px-1.5 py-0.5 rounded hover:bg-slate-100 cursor-pointer shrink-0"
                              >
                                only
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-white text-xs font-medium h-8 items-center shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('colour-breakdown')}
                className={`h-full px-2.5 rounded-md text-[11px] font-semibold transition flex items-center gap-1.5 cursor-pointer ${viewMode === 'colour-breakdown'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-500 hover:text-slate-800'
                  }`}
              >
                <Layers className="w-3 h-3" />
                Colour Breakdown
              </button>
              <button
                type="button"
                onClick={() => setViewMode('chronological')}
                className={`h-full px-2.5 rounded-md text-[11px] font-semibold transition flex items-center gap-1.5 cursor-pointer ${viewMode === 'chronological'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-500 hover:text-slate-800'
                  }`}
              >
                <Clock className="w-3 h-3" />
                Chronological
              </button>
            </div>
          </div>

          {/* Dual Side-by-Side Table */}
          {loadingStatement ? (
            <div className="py-14 text-center text-xs text-slate-500">
              Loading Inward &amp; Outward DC statement for {selectedPo.poNumber}...
            </div>
          ) : isPoLockedFinalized ? (
            <div className="py-12 px-4 text-center space-y-2 bg-emerald-50/40">
              <ShieldCheck className="w-9 h-9 text-emerald-600 mx-auto" />
              <p className="text-sm font-bold text-emerald-900">
                This Purchase Order has already been marked Finalized &amp; Completed
              </p>
              <p className="text-xs text-emerald-700 max-w-md mx-auto">
                All invoicing for {selectedPo.poNumber} is locked. View generated invoices or revoke the finalized
                invoice in Generated Invoices if you need to re-open it.
              </p>
            </div>
          ) : tableRows.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2 bg-slate-50/40">
              <CheckCircle2 className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">
                {availableInwards.length === 0 && availableOutwards.length === 0 && (consumedInwardIdSet.size > 0 || consumedOutwardIdSet.size > 0)
                  ? `All Inward & Outward DCs for ${selectedPo.poNumber} have already been invoiced!`
                  : 'No un-invoiced Inward or Outward DCs available for this selection.'}
              </p>
              {(searchQuery || selectedColourFilter.length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedColourFilter([]);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1F4E79] bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
              <table className="w-full text-center text-xs border-collapse border border-slate-300 min-w-[960px]">
                <thead className="sticky top-0 z-10">
                  <tr className="border-b border-slate-300 text-xs font-bold uppercase tracking-wider">
                    <th
                      colSpan={6}
                      className="py-2.5 px-4 bg-emerald-50 text-emerald-950 border border-slate-300 border-r-4 border-r-slate-400"
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-2 text-xs sm:text-sm font-black text-emerald-900">
                          <ArrowDownLeft className="w-4 h-4 text-emerald-700" />
                          INWARD (Receipts from Customer)
                        </span>
                        <span className="text-[11px] text-emerald-700 font-semibold lowercase">
                          {filteredInwards.length} DC row(s) • {selectedInwards.length} selected
                        </span>
                      </div>
                    </th>
                    <th
                      colSpan={6}
                      className="py-2.5 px-4 bg-blue-50 text-blue-950 border border-slate-300"
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-2 text-xs sm:text-sm font-black text-blue-900">
                          <ArrowUpRight className="w-4 h-4 text-blue-700" />
                          OUTWARD (Dispatches to Customer)
                        </span>
                        <span className="text-[11px] text-blue-700 font-semibold lowercase">
                          {filteredOutwards.length} DC row(s) • {selectedOutwards.length} selected
                        </span>
                      </div>
                    </th>
                  </tr>
                  <tr className="bg-slate-100 text-slate-700 font-semibold text-[11px] uppercase border-b border-slate-300">
                    <th className="py-2 px-2 border border-slate-300 w-10">
                      <input
                        type="checkbox"
                        checked={allFilteredInwardsSelected}
                        disabled={filteredInwards.length === 0}
                        onChange={toggleAllInwards}
                        className="w-3.5 h-3.5 rounded accent-emerald-700 cursor-pointer"
                        title="Select / deselect all visible Inward DCs"
                      />
                    </th>
                    <th className="py-2 px-3 border border-slate-300 w-28">Date</th>
                    <th className="py-2 px-3 border border-slate-300 w-36">DC No.</th>
                    <th className="py-2 px-3 border border-slate-300">Colour</th>
                    <th className="py-2 px-3 border border-slate-300 w-28">Qty Received</th>
                    <th className="py-2 px-3 border border-slate-300 border-r-4 border-r-slate-400 w-16">
                      Unit
                    </th>

                    <th className="py-2 px-2 border border-slate-300 w-10">
                      <input
                        type="checkbox"
                        checked={allFilteredOutwardsSelected}
                        disabled={filteredOutwards.length === 0}
                        onChange={toggleAllOutwards}
                        className="w-3.5 h-3.5 rounded accent-[#1F4E79] cursor-pointer"
                        title="Select / deselect all visible Outward DCs"
                      />
                    </th>
                    <th className="py-2 px-3 border border-slate-300 w-28">Date</th>
                    <th className="py-2 px-3 border border-slate-300 w-36">DC No.</th>
                    <th className="py-2 px-3 border border-slate-300">Colour</th>
                    <th className="py-2 px-3 border border-slate-300 w-28">Qty Dispatched</th>
                    <th className="py-2 px-3 border border-slate-300 w-16">Unit</th>
                  </tr>
                </thead>

                <tbody>
                  {tableRows.map((rowItem, idx) => (
                    <tr
                      key={idx}
                      className={`${rowItem.isSubtotal
                        ? 'bg-slate-100 font-bold border-y border-slate-300'
                        : idx % 2 === 0
                          ? 'bg-white'
                          : 'bg-slate-50/40'
                        } hover:bg-slate-100/60 transition-colors`}
                    >
                      {/* LEFT: INWARD */}
                      {rowItem.isSubtotal ? (
                        <>
                          <td className="py-2 px-2 border border-slate-200 text-slate-400">—</td>
                          <td className="py-2 px-3 border border-slate-200 text-slate-400">—</td>
                          <td className="py-2 px-3 border border-slate-200 text-slate-400">—</td>
                          <td className="py-2 px-3 border border-slate-200 font-black text-emerald-900 uppercase text-[11px]">
                            {rowItem.subtotalColour} Total
                          </td>
                          <td className="py-2 px-3 border border-slate-200 font-black text-emerald-800 bg-emerald-100/50">
                            {(rowItem.inwardSubtotalQty || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="py-2 px-3 border border-slate-200 border-r-4 border-r-slate-400 text-emerald-800 uppercase text-[10px]">
                            {rowItem.inwardUnit}
                          </td>
                        </>
                      ) : rowItem.inwardRow ? (
                        (() => {
                          const inw = rowItem.inwardRow!;
                          const isSel = selectedInwardIds.has(inw.id);
                          const bg = isSel ? 'bg-emerald-50/80' : '';
                          return (
                            <>
                              <td
                                onClick={() => toggleInward(inw.id)}
                                className={`py-2 px-2 border border-slate-200 cursor-pointer ${bg}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSel}
                                  onChange={() => toggleInward(inw.id)}
                                  onClick={(e) => e.stopPropagation()}
                                  className="w-3.5 h-3.5 rounded accent-emerald-700 cursor-pointer"
                                />
                              </td>
                              <td
                                onClick={() => toggleInward(inw.id)}
                                className={`py-2 px-3 border border-slate-200 text-slate-600 whitespace-nowrap cursor-pointer ${bg}`}
                              >
                                {formatDate(inw.date)}
                              </td>
                              <td
                                onClick={() => toggleInward(inw.id)}
                                className={`py-2 px-3 border border-slate-200 whitespace-nowrap cursor-pointer ${bg}`}
                              >
                                <span className="font-mono font-semibold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded text-[11px]">
                                  {inw.dcNo}
                                </span>
                              </td>
                              <td
                                onClick={() => toggleInward(inw.id)}
                                className={`py-2 px-3 border border-slate-200 font-medium text-slate-900 whitespace-nowrap cursor-pointer ${bg}`}
                              >
                                {inw.colour}
                              </td>
                              <td
                                onClick={() => toggleInward(inw.id)}
                                className={`py-2 px-3 border border-slate-200 font-bold text-emerald-700 whitespace-nowrap cursor-pointer ${bg}`}
                              >
                                {inw.qtyReceived.toLocaleString('en-IN')}
                              </td>
                              <td
                                onClick={() => toggleInward(inw.id)}
                                className={`py-2 px-3 border border-slate-200 border-r-4 border-r-slate-400 text-slate-500 uppercase text-[10px] font-semibold cursor-pointer ${bg}`}
                              >
                                {inw.unit}
                              </td>
                            </>
                          );
                        })()
                      ) : (
                        <>
                          <td className="py-2 px-2 border border-slate-200 text-slate-300">—</td>
                          <td className="py-2 px-3 border border-slate-200 text-slate-300">—</td>
                          <td className="py-2 px-3 border border-slate-200 text-slate-300">—</td>
                          <td className="py-2 px-3 border border-slate-200 text-slate-300">—</td>
                          <td className="py-2 px-3 border border-slate-200 text-slate-300">—</td>
                          <td className="py-2 px-3 border border-slate-200 border-r-4 border-r-slate-400 text-slate-300">
                            —
                          </td>
                        </>
                      )}

                      {/* RIGHT: OUTWARD */}
                      {rowItem.isSubtotal ? (
                        <>
                          <td className="py-2 px-2 border border-slate-200 text-slate-400">—</td>
                          <td className="py-2 px-3 border border-slate-200 text-slate-400">—</td>
                          <td className="py-2 px-3 border border-slate-200 text-slate-400">—</td>
                          <td className="py-2 px-3 border border-slate-200 font-black text-[#1F4E79] uppercase text-[11px]">
                            {rowItem.subtotalColour} Total
                          </td>
                          <td className="py-2 px-3 border border-slate-200 font-black text-blue-900 bg-blue-100/50">
                            {(rowItem.outwardSubtotalQty || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="py-2 px-3 border border-slate-200 text-blue-800 uppercase text-[10px]">
                            {rowItem.outwardUnit}
                          </td>
                        </>
                      ) : rowItem.outwardRow ? (
                        (() => {
                          const out = rowItem.outwardRow!;
                          const isSel = selectedOutwardIds.has(out.id);
                          const bg = isSel ? 'bg-blue-50/80' : '';
                          return (
                            <>
                              <td
                                onClick={() => toggleOutward(out.id)}
                                className={`py-2 px-2 border border-slate-200 cursor-pointer ${bg}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSel}
                                  onChange={() => toggleOutward(out.id)}
                                  onClick={(e) => e.stopPropagation()}
                                  className="w-3.5 h-3.5 rounded accent-[#1F4E79] cursor-pointer"
                                />
                              </td>
                              <td
                                onClick={() => toggleOutward(out.id)}
                                className={`py-2 px-3 border border-slate-200 text-slate-600 whitespace-nowrap cursor-pointer ${bg}`}
                              >
                                {formatDate(out.date)}
                              </td>
                              <td
                                onClick={() => toggleOutward(out.id)}
                                className={`py-2 px-3 border border-slate-200 whitespace-nowrap cursor-pointer ${bg}`}
                              >
                                <span className="font-mono font-bold text-[#1F4E79] bg-blue-50 px-1.5 py-0.5 rounded text-[11px]">
                                  {out.dcNo}
                                </span>
                              </td>
                              <td
                                onClick={() => toggleOutward(out.id)}
                                className={`py-2 px-3 border border-slate-200 font-medium text-slate-900 whitespace-nowrap cursor-pointer ${bg}`}
                              >
                                {out.colour}
                              </td>
                              <td
                                onClick={() => toggleOutward(out.id)}
                                className={`py-2 px-3 border border-slate-200 font-bold text-blue-700 whitespace-nowrap cursor-pointer ${bg}`}
                              >
                                {out.qtyDispatched.toLocaleString('en-IN')}
                              </td>
                              <td
                                onClick={() => toggleOutward(out.id)}
                                className={`py-2 px-3 border border-slate-200 text-slate-500 uppercase text-[10px] font-semibold cursor-pointer ${bg}`}
                              >
                                {out.unit}
                              </td>
                            </>
                          );
                        })()
                      ) : (
                        <>
                          <td className="py-2 px-2 border border-slate-200 text-slate-300">—</td>
                          <td className="py-2 px-3 border border-slate-200 text-slate-300">—</td>
                          <td className="py-2 px-3 border border-slate-200 text-slate-300">—</td>
                          <td className="py-2 px-3 border border-slate-200 text-slate-300">—</td>
                          <td className="py-2 px-3 border border-slate-200 text-slate-300">—</td>
                          <td className="py-2 px-3 border border-slate-200 text-slate-300">—</td>
                        </>
                      )}
                    </tr>
                  ))}

                  {/* Total Row */}
                  <tr className="bg-slate-100 font-bold text-slate-900 border-t-2 border-slate-400">
                    <td colSpan={4} className="py-2.5 px-3 border border-slate-300 text-right uppercase text-[11px]">
                      Available Inward Total:
                    </td>
                    <td className="py-2.5 px-3 border border-slate-300 font-black text-emerald-800 text-sm">
                      {grandAvailableInward.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 border border-slate-300 border-r-4 border-r-slate-400 text-[10px] uppercase text-slate-600">
                      {filteredInwards[0]?.unit || 'piece'}
                    </td>

                    <td colSpan={4} className="py-2.5 px-3 border border-slate-300 text-right uppercase text-[11px]">
                      Available Outward Total:
                    </td>
                    <td className="py-2.5 px-3 border border-slate-300 font-black text-blue-800 text-sm">
                      {grandAvailableOutward.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 border border-slate-300 text-[10px] uppercase text-slate-600">
                      {filteredOutwards[0]?.unit || 'piece'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* UNIFIED FIXED-SIZE STEP-BY-STEP POP-UP SECTION FOR THE REST OF THE INVOICE WORKFLOW */}
      <Modal
        isOpen={isWizardOpen && Boolean(selectedPo)}
        onClose={() => {
          if (!isSubmitting && !isBuildingPreview) {
            setIsWizardOpen(false);
          }
        }}
        title={`Generate Invoice • ${selectedPo?.poNumber || ''}`}
        maxWidth="5xl"
      >
        <div className="h-[calc(85vh-3.5rem)] min-h-[420px] flex flex-col justify-between gap-3 text-xs text-slate-700">
          {/* Step Progress Bar inside Pop-up (fixed top) */}
          <div className="shrink-0 grid grid-cols-4 gap-1.5 bg-slate-100 p-1.5 rounded-xl border border-slate-200">
            {[
              { step: 1 as const, label: '1. Partial / Final' },
              { step: 2 as const, label: '2. With / Without GST' },
              { step: 3 as const, label: '3. Invoice Details' },
              { step: 4 as const, label: '4. Preview & Submit' }
            ].map((item) => {
              const isCurrent = wizardStep === item.step;
              const isCompleted = wizardStep > item.step;
              return (
                <div
                  key={item.step}
                  className={`py-2 px-2 rounded-lg text-center font-bold text-[11px] transition flex items-center justify-center gap-1.5 ${isCurrent
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : isCompleted
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'text-slate-500'
                    }`}
                >
                  {isCompleted && <Check className="w-3 h-3 shrink-0" />}
                  <span className="truncate">{item.label}</span>
                </div>
              );
            })}
          </div>

          {/* Simple Top Header Summary: Company Name, PO Number & Style Number (no green boxes) */}
          <div className="shrink-0 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-slate-900 text-xs sm:text-sm truncate">
              {selectedCompany?.companyName} • {effectivePo?.poNumber} • Style:{' '}
              {effectivePo?.styleNo || effectivePo?.styleNumber || 'N/A'}
            </span>
          </div>

          {/* Scrollable Step Content Container inside Pop-up (fills fixed remaining height cleanly) */}
          <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-4">

            {/* STEP 1: Partial vs Finalized Invoice */}
            {wizardStep === 1 && (
              <div className="space-y-3 py-1">
                <p className="font-bold text-slate-900 text-sm">
                  Is this a Partial Invoice or a Finalized Invoice for this PO?
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setInvoiceScope('partial')}
                    className={`p-4 rounded-xl border-2 text-left transition cursor-pointer ${invoiceScope === 'partial'
                      ? 'border-emerald-600 bg-emerald-50/70'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-slate-900 text-xs">Partial Invoice</span>
                      {invoiceScope === 'partial' && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Keep PO open for future Inward/Outward billing. Only the selected DCs will be removed from the
                      statement after generation.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setInvoiceScope('finalized')}
                    className={`p-4 rounded-xl border-2 text-left transition cursor-pointer ${invoiceScope === 'finalized'
                      ? 'border-slate-900 bg-slate-100/80'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-slate-900 text-xs">Finalized Invoice</span>
                      {invoiceScope === 'finalized' && <CheckCircle2 className="w-4 h-4 text-slate-900" />}
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Mark this as the final invoice for {selectedPo?.poNumber}. Completes &amp; locks the PO after
                      submission.
                    </p>
                  </button>
                </div>
              </div>
            )}

            {/* STEP 2: With / Without Invoice & State GST / IGST / Custom Tax % */}
            {wizardStep === 2 && (
              <div className="space-y-4 py-1">
                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 block mb-2">
                    Select Invoice Billing Mode
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setGstMode('with_gst');
                        setHasManualInvoiceNo(false);
                        setDraftInvoice(null);
                      }}
                      className={`p-3.5 rounded-xl border-2 text-left transition cursor-pointer flex items-center gap-2.5 ${gstMode === 'with_gst'
                        ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950'
                        : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                        }`}
                    >
                      <Percent className="w-4 h-4 text-emerald-600 shrink-0" />
                      <div>
                        <div className="text-xs font-bold">With Invoice (With GST)</div>
                        <div className="text-[10px] text-slate-500">Tax invoice with GST calculation</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setGstMode('without_gst');
                        setHasManualInvoiceNo(false);
                        setDraftInvoice(null);
                      }}
                      className={`p-3.5 rounded-xl border-2 text-left transition cursor-pointer flex items-center gap-2.5 ${gstMode === 'without_gst'
                        ? 'border-slate-900 bg-slate-100 text-slate-900'
                        : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                        }`}
                    >
                      <Ban className="w-4 h-4 text-slate-700 shrink-0" />
                      <div>
                        <div className="text-xs font-bold">Without Invoice (0% GST)</div>
                        <div className="text-[10px] text-slate-500">Domestic / Non-GST bill</div>
                      </div>
                    </button>
                  </div>
                </div>

                {gstMode === 'with_gst' && (
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 block">
                      Select GST Rate Option
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setTaxPreset('state_gst');
                          setDraftInvoice(null);
                        }}
                        className={`p-3 rounded-xl border-2 text-left cursor-pointer transition ${taxPreset === 'state_gst'
                          ? 'bg-blue-50/70 text-slate-900 border-[#1F4E79] font-bold'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                          }`}
                      >
                        <div className="text-xs font-bold flex items-center justify-between">
                          State GST
                          {taxPreset === 'state_gst' && <Check className="w-3.5 h-3.5 text-[#1F4E79]" />}
                        </div>
                        <div className="text-[10px] mt-0.5 text-slate-500">
                          CGST 9% + SGST 9% (18%)
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setTaxPreset('igst');
                          setDraftInvoice(null);
                        }}
                        className={`p-3 rounded-xl border-2 text-left cursor-pointer transition ${taxPreset === 'igst'
                          ? 'bg-blue-50/70 text-slate-900 border-[#1F4E79] font-bold'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                          }`}
                      >
                        <div className="text-xs font-bold flex items-center justify-between">
                          IGST
                          {taxPreset === 'igst' && <Check className="w-3.5 h-3.5 text-[#1F4E79]" />}
                        </div>
                        <div className="text-[10px] mt-0.5 text-slate-500">
                          Inter-State IGST 18%
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (taxPreset !== 'custom') {
                            setCustomCgstRate('2.5');
                            setCustomSgstRate('2.5');
                          }
                          setTaxPreset('custom');
                          setDraftInvoice(null);
                        }}
                        className={`p-3 rounded-xl border-2 text-left cursor-pointer transition ${taxPreset === 'custom'
                          ? 'bg-blue-50/70 text-slate-900 border-[#1F4E79] font-bold'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                          }`}
                      >
                        <div className="text-xs font-bold flex items-center justify-between">
                          Custom Tax %
                          {taxPreset === 'custom' && <Check className="w-3.5 h-3.5 text-[#1F4E79]" />}
                        </div>
                        <div className="text-[10px] mt-0.5 text-slate-500">
                          Enter your own %
                        </div>
                      </button>
                    </div>

                    {taxPreset === 'custom' && (
                      <div className="pt-2.5 border-t border-slate-200 space-y-2.5">
                        <div className="flex items-center gap-4 text-xs">
                          <label className="font-semibold text-slate-700">Supply Mode:</label>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="radio"
                              checked={customSupplyType === 'state'}
                              onChange={() => {
                                setCustomSupplyType('state');
                                setDraftInvoice(null);
                              }}
                            />
                            <span>State GST (CGST + SGST)</span>
                          </label>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="radio"
                              checked={customSupplyType === 'igst'}
                              onChange={() => {
                                setCustomSupplyType('igst');
                                setDraftInvoice(null);
                              }}
                            />
                            <span>IGST</span>
                          </label>
                        </div>

                        {customSupplyType === 'state' ? (
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                                CGST %
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                max="100"
                                placeholder="2.5"
                                value={customCgstRate}
                                onChange={(e) => {
                                  setCustomCgstRate(e.target.value);
                                  setDraftInvoice(null);
                                }}
                                className="w-full h-9 px-3 text-xs font-bold bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                                SGST %
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                max="100"
                                placeholder="2.5"
                                value={customSgstRate}
                                onChange={(e) => {
                                  setCustomSgstRate(e.target.value);
                                  setDraftInvoice(null);
                                }}
                                className="w-full h-9 px-3 text-xs font-bold bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900"
                              />
                            </div>
                          </div>
                        ) : (
                          <div>
                            <label className="text-[11px] font-bold text-slate-600 block mb-1">
                              IGST %
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max="100"
                              value={customIgstRate}
                              onChange={(e) => {
                                setCustomIgstRate(e.target.value);
                                setDraftInvoice(null);
                              }}
                              className="w-full h-9 px-3 text-xs font-bold bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 max-w-xs"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* STEP 3: Editable Invoice No, Date, Payment Terms + Rate/Qty/GST/Round-Off Verification */}
            {wizardStep === 3 && (
              <div className="space-y-4 py-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5 mb-1.5">
                      <Hash className="w-3.5 h-3.5 text-[#1F4E79]" />
                      Invoice Number (Editable) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={invoiceNo}
                      onChange={(e) => {
                        setInvoiceNo(e.target.value);
                        setHasManualInvoiceNo(true);
                        setDraftInvoice(null);
                      }}
                      placeholder="e.g. PTP/2026-27/0001"
                      className="w-full h-9 px-3 text-xs font-mono font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5 mb-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#1F4E79]" />
                      Invoice Date <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={invoiceDate}
                      onChange={(e) => {
                        setInvoiceDate(e.target.value);
                        setDraftInvoice(null);
                      }}
                      className="w-full h-9 px-3 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5 mb-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-[#1F4E79]" />
                    Payment Terms
                  </label>
                  <input
                    type="text"
                    value={paymentTerms}
                    onChange={(e) => {
                      setPaymentTerms(e.target.value);
                      setDraftInvoice(null);
                    }}
                    placeholder="e.g. Against Delivery / 30 Days"
                    className="w-full h-9 px-3 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {QUICK_PAYMENT_TERMS.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => {
                          setPaymentTerms(term);
                          setDraftInvoice(null);
                        }}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer border transition ${paymentTerms === term
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Rate & Quantity Preview + GST & Round-Off Preview */}
                <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                  <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-800">
                      Rate, Quantity &amp; GST Preview
                    </span>
                    <button
                      type="button"
                      onClick={reloadSelectedPoRates}
                      disabled={isRefreshingPo}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold text-[#1F4E79] bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                      title="Refresh PO rates if you edited them in another tab"
                    >
                      <RefreshCw className={`w-3 h-3 ${isRefreshingPo ? 'animate-spin' : ''}`} />
                      {isRefreshingPo ? 'Refreshing Rates...' : 'Refresh PO Rates'}
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100/80 text-slate-700 font-bold uppercase text-[10px] border-b border-slate-200">
                          <th className="py-2 px-3">Colour</th>
                          <th className="py-2 px-3 text-right">Quantity</th>
                          <th className="py-2 px-3 text-right">Rate</th>
                          <th className="py-2 px-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {step3Preview.lines.map((line, i) => (
                          <tr key={i} className="border-b border-slate-100">
                            <td className="py-2 px-3 font-semibold text-slate-900">{line.colour}</td>
                            <td className="py-2 px-3 text-right font-bold text-slate-800">
                              {line.qty.toLocaleString('en-IN')}{' '}
                              <span className="text-[10px] uppercase text-slate-500">{line.unit}</span>
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-slate-800">
                              {formatCurrency(line.rate)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                              {formatCurrency(line.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Subtotal, GST & Round Off Summary */}
                  <div className="p-3.5 bg-slate-50/70 border-t border-slate-200 space-y-1.5 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Taxable Subtotal</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {formatCurrency(step3Preview.subtotal)}
                      </span>
                    </div>

                    {gstMode === 'without_gst' ? (
                      <div className="flex justify-between text-slate-600">
                        <span>GST (Without GST Mode)</span>
                        <span className="font-mono font-semibold text-slate-700">₹0.00</span>
                      </div>
                    ) : step3Preview.igstRate > 0 ? (
                      <div className="flex justify-between text-slate-600">
                        <span>IGST ({step3Preview.igstRate}%)</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatCurrency(step3Preview.igstAmount)}
                        </span>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between text-slate-600">
                          <span>CGST ({step3Preview.cgstRate}%)</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {formatCurrency(step3Preview.cgstAmount)}
                          </span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                          <span>SGST ({step3Preview.sgstRate}%)</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {formatCurrency(step3Preview.sgstAmount)}
                          </span>
                        </div>
                      </>
                    )}

                    <div className="flex items-center justify-between pt-1">
                      <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={enableRoundOff}
                          onChange={(e) => {
                            setEnableRoundOff(e.target.checked);
                            setDraftInvoice(null);
                          }}
                          className="w-3.5 h-3.5 rounded accent-[#1F4E79] cursor-pointer"
                        />
                        <span>Round off total value</span>
                      </label>
                      <span className="font-mono font-semibold text-slate-700">
                        {step3Preview.roundOff >= 0 ? '+' : ''}
                        {step3Preview.roundOff.toFixed(2)}
                      </span>
                    </div>

                    <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
                      <span>Estimated Grand Total</span>
                      <span className="font-mono">{formatCurrency(step3Preview.finalTotal)}</span>
                    </div>
                  </div>
                </div>

                {/* Rate Confirmation Checkbox + Direct Link to Edit PO in Separate Tab */}
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                  <label className="flex items-center gap-2.5 font-bold text-slate-900 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isRateConfirmed}
                      onChange={(e) => {
                        setIsRateConfirmed(e.target.checked);
                        setFormError(null);
                      }}
                      className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                    />
                    <span>Rate is OK — Confirmed rate &amp; quantity for this invoice</span>
                  </label>

                  {!isRateConfirmed && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pl-6 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      <span>
                        Need to change any rate on <strong>{effectivePo?.poNumber}</strong>? Edit the PO in a separate
                        tab without losing your selection here.
                      </span>
                      <a
                        href={`/erp/po?editPoId=${encodeURIComponent(effectivePo?.id || effectivePo?.poId || '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 font-bold transition shrink-0"
                      >
                        <span>Edit PO in Separate Tab</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* STEP 4: Full Invoice Preview inside Pop-up (without black bar) */}
            {wizardStep === 4 && draftInvoice && (
              <div className="bg-slate-100/80 p-3 sm:p-5 rounded-xl border border-slate-200 overflow-x-auto block sm:flex sm:justify-center">
                <OfficialInvoiceDocument invoice={draftInvoice} isDraft={true} />
              </div>
            )}

            {formError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-2 text-xs text-rose-800">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}
          </div>

          {/* Pop-up Navigation Footer (pinned bottom) */}
          <div className="shrink-0 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-slate-200 bg-white">
            <div>
              {wizardStep === 1 ? (
                <Button variant="outline" onClick={() => setIsWizardOpen(false)}>
                  Cancel
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => {
                    setFormError(null);
                    setWizardStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3 | 4) : 1));
                  }}
                  disabled={isSubmitting || isBuildingPreview}
                  icon={<ArrowLeft className="w-4 h-4" />}
                >
                  Back
                </Button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {wizardStep === 1 && (
                <Button
                  variant="primary"
                  onClick={() => setWizardStep(2)}
                  icon={<ArrowRight className="w-4 h-4" />}
                >
                  Next: Billing &amp; Tax
                </Button>
              )}

              {wizardStep === 2 && (
                <Button
                  variant="primary"
                  onClick={() => setWizardStep(3)}
                  icon={<ArrowRight className="w-4 h-4" />}
                >
                  Next: Invoice Details
                </Button>
              )}

              {wizardStep === 3 && (
                <Button
                  variant="primary"
                  onClick={handleBuildPreviewAndNext}
                  disabled={!isRateConfirmed}
                  loading={isBuildingPreview}
                  icon={<ArrowRight className="w-4 h-4" />}
                >
                  Next: Preview Invoice
                </Button>
              )}

              {wizardStep === 4 && (
                <>
                  <Button
                    variant="outline"
                    onClick={handleDownloadSelectedStatement}
                    disabled={isSubmitting}
                    icon={<FileDown className="w-4 h-4 text-[#1F4E79]" />}
                  >
                    Download Statement
                  </Button>
                  <Button
                    variant="primary"
                    onClick={handleSubmitAndFinalize}
                    loading={isSubmitting}
                    icon={<Send className="w-4 h-4" />}
                    className="bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white"
                  >
                    Submit &amp; Generate Invoice
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};
