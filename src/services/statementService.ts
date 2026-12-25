import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  writeBatch,
  deleteField,
  query,
  where,
  orderBy,
  Timestamp
} from 'firebase/firestore';
import { db } from '../config/firebase';
import {
  StatementFilterParams,
  StatementInwardRow,
  StatementOutwardRow,
  StatementColourLineDetail,
  StatementUnitTotal,
  StatementDataResponse,
  InvoiceApprovalRecord,
  InvoiceHistoryItem
} from '../types/statement';
import { PurchaseOrder } from '../types/po';
import { Vendor } from '../types/vendor';
import { InwardEntry } from '../types/inward';
import { OutwardEntry } from '../types/outward';
import { Invoice } from '../types/invoice';
import { VendorService } from './vendorService';
import { round2 } from '../utils/formatters';
import { POService } from './poService';
import { InwardService } from './inwardService';
import { OutwardService } from './outwardService';
import { queryCache } from '../utils/queryCache';

const APPROVALS_STORAGE_KEY = 'perla_invoice_approvals';
const APPROVALS_CACHE_KEY = 'approvals:live';
let memoryApprovalsCache: InvoiceApprovalRecord[] | null = null;

function getLocalApprovals(): InvoiceApprovalRecord[] {
  if (memoryApprovalsCache !== null) {
    return memoryApprovalsCache;
  }
  try {
    const raw = localStorage.getItem(APPROVALS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        memoryApprovalsCache = parsed;
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Failed to parse local approvals:', e);
  }
  return [];
}

function syncLocalApprovals(approvals: InvoiceApprovalRecord[]): void {
  memoryApprovalsCache = approvals;
  queryCache.scheduleStorageWrite(APPROVALS_STORAGE_KEY, approvals);
}

function saveLocalApprovals(approvals: InvoiceApprovalRecord[]): void {
  memoryApprovalsCache = approvals;
  queryCache.invalidate('approvals:');
  queryCache.scheduleStorageWrite(APPROVALS_STORAGE_KEY, approvals);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('perla:approvals-updated'));
  }
}

export class StatementService {
  /**
   * Fetches filter options: companies, and if company selected, its styles, items, and POs
   */
  static async getFilterOptions(companyId?: string, isDemo: boolean = false): Promise<{
    companies: Vendor[];
    styles: string[];
    items: string[];
    purchaseOrders: { id: string; poNumber: string; styleNo: string; itemName: string }[];
  }> {
    // 1. Load companies that are customer or both
    const vendorResult = await VendorService.getVendors({}, { page: 1, pageSize: 500 }, isDemo);
    const companies = (vendorResult.vendors || []).filter(
      (v) => v.vendorType === 'customer' || v.vendorType === 'both' || (v as any).roles?.includes('Customer')
    ).sort((a, b) => a.companyName.localeCompare(b.companyName));

    if (!companyId) {
      return { companies, styles: [], items: [], purchaseOrders: [] };
    }

    // 2. Load POs for this company
    const poResult = await POService.getPurchaseOrders(
      {},
      { page: 1, pageSize: 1000 },
      isDemo
    );
    const targetComp = companies.find((c) => c.id === companyId || c.vendorId === companyId);
    const targetName = (targetComp?.companyName || '').toLowerCase();
    const companyPos = (poResult.pos || []).filter(
      (p) =>
        p.customerId === companyId ||
        p.customerVendorId === companyId ||
        (targetComp?.vendorId && (p.customerId === targetComp.vendorId || p.customerVendorId === targetComp.vendorId)) ||
        (targetComp?.id && (p.customerId === targetComp.id || p.customerVendorId === targetComp.id)) ||
        (targetName && (p.customerName || p.customerCompanyNameSnapshot || '').toLowerCase() === targetName)
    );

    const styleSet = new Set<string>();
    const itemSet = new Set<string>();
    const purchaseOrders: { id: string; poNumber: string; styleNo: string; itemName: string }[] = [];

    companyPos.forEach((po) => {
      if (po.styleNo || po.styleNumber) styleSet.add(po.styleNo || po.styleNumber || '');
      if (po.itemName) itemSet.add(po.itemName);
      purchaseOrders.push({
        id: po.id,
        poNumber: po.poNumber,
        styleNo: po.styleNo || po.styleNumber || '',
        itemName: po.itemName || 'Garments'
      });
    });

    return {
      companies,
      styles: Array.from(styleSet).filter(Boolean).sort(),
      items: Array.from(itemSet).filter(Boolean).sort(),
      purchaseOrders
    };
  }

  /**
   * Queries authoritative live Inward and Outward entries to build dual-section Statement data
   */
  static async getStatementData(
    filters: StatementFilterParams,
    isDemo: boolean = false
  ): Promise<StatementDataResponse> {
    if (!filters.companyId) {
      throw new Error('Please select a Customer Company to generate statement.');
    }

    // 1-5. Concurrently load Company Details, POs, Inwards, Outwards, and Approvals
    const [companyRes, poRes, inwRes, outRes, approvals] = await Promise.all([
      VendorService.getVendorById(filters.companyId, isDemo),
      POService.getPurchaseOrders({}, { page: 1, pageSize: 1000 }, isDemo),
      InwardService.getInwardEntries({ status: 'posted' }, { page: 1, pageSize: 1000 }, isDemo),
      OutwardService.getOutwardEntries({ status: 'posted' }, { page: 1, pageSize: 1000 }, isDemo),
      this.getInvoiceApprovals(filters.companyId, isDemo)
    ]);

    const companyName = companyRes?.vendor?.companyName || 'Selected Customer';

    // 2. Filter eligible Purchase Orders for this company & filters in memory
    let matchedPOs = (poRes.pos || []).filter((p) => {
      const matchComp =
        p.customerId === filters.companyId ||
        p.customerVendorId === filters.companyId ||
        (companyRes?.vendor?.vendorId && (p.customerId === companyRes.vendor.vendorId || p.customerVendorId === companyRes.vendor.vendorId)) ||
        (companyRes?.vendor?.id && (p.customerId === companyRes.vendor.id || p.customerVendorId === companyRes.vendor.id)) ||
        (p.customerName && p.customerName.toLowerCase() === companyName.toLowerCase()) ||
        (p.customerCompanyNameSnapshot && p.customerCompanyNameSnapshot.toLowerCase() === companyName.toLowerCase());
      if (!matchComp) return false;

      if (filters.styleNo && filters.styleNo !== 'all') {
        const poStyle = (p.styleNo || p.styleNumber || '').trim().toLowerCase();
        if (poStyle !== filters.styleNo.trim().toLowerCase()) return false;
      }

      if (filters.itemName && filters.itemName !== 'all') {
        const poItem = (p.itemName || '').trim().toLowerCase();
        if (poItem !== filters.itemName.trim().toLowerCase()) return false;
      }

      if (filters.poId && filters.poId !== 'all') {
        if (p.id !== filters.poId && p.poId !== filters.poId && p.poNumber !== filters.poNumber) return false;
      }

      return true;
    });

    const poIds = new Set(matchedPOs.map((p) => p.id).concat(matchedPOs.map((p) => p.poId || '')));
    const poNumbers = new Set(matchedPOs.map((p) => p.poNumber?.trim().toLowerCase()).filter(Boolean));

    // 3. Filter posted Inward Entries in memory
    const postedInwards = (inwRes.inwards || []).filter((inw) => {
      if (inw.status !== 'posted') return false;
      const inwPoId = inw.poId;
      const inwPoNum = (inw.poNumberSnapshot || inw.poNumber || '').trim().toLowerCase();
      return (inwPoId && poIds.has(inwPoId)) || (inwPoNum && poNumbers.has(inwPoNum));
    });

    // 4. Filter posted Outward Entries in memory
    const postedOutwards = (outRes.outwards || []).filter((outw) => {
      if (outw.status !== 'posted') return false;
      const outPoId = outw.poId;
      const outPoNum = (outw.poNumberSnapshot || outw.poNumber || '').trim().toLowerCase();
      return (outPoId && poIds.has(outPoId)) || (outPoNum && poNumbers.has(outPoNum));
    });
    const approvalsByKey = new Map<string, InvoiceApprovalRecord[]>();
    const addApprovalKey = (key: string, app: InvoiceApprovalRecord) => {
      const existing = approvalsByKey.get(key) || [];
      if (!existing.some((e) => e.approvalId === app.approvalId)) {
        existing.push(app);
        approvalsByKey.set(key, existing);
      }
    };
    approvals.forEach((app) => {
      if (app.status === 'cancelled') return;
      if (app.poColourLineId) {
        addApprovalKey(app.poColourLineId, app);
      }
      if (app.purchaseOrderId && app.colourName) {
        addApprovalKey(`${app.purchaseOrderId}:::${app.colourName.trim().toLowerCase()}`, app);
      }
      if (app.poNumber && app.colourName) {
        addApprovalKey(`${app.poNumber.trim().toLowerCase()}:::${app.colourName.trim().toLowerCase()}`, app);
      }
    });

    // 6. Build Left Side (INWARD Rows) - strictly non-zero quantities only
    const inwardRows: StatementInwardRow[] = [];
    postedInwards.forEach((inEntry) => {
      const inwDate = inEntry.customerDate || inEntry.inwardDate || '';
      const dcNo = inEntry.customerDcNo || inEntry.inwardNo;
      const matchedPo = matchedPOs.find(
        (p) => p.id === inEntry.poId || p.poId === inEntry.poId || p.poNumber === inEntry.poNumberSnapshot || p.poNumber === inEntry.poNumber
      );
      const styleNo = inEntry.styleNoSnapshot || inEntry.styleNo || matchedPo?.styleNo || matchedPo?.styleNumber || '';
      const poNumber = inEntry.poNumberSnapshot || inEntry.poNumber || matchedPo?.poNumber || '';

      if (inEntry.lines && inEntry.lines.length > 0) {
        inEntry.lines.forEach((l) => {
          const qty = Number(l.receivedQty) || 0;
          // Filter out any 0 quantity entries from inward statement
          if (qty > 0) {
            inwardRows.push({
              id: `${inEntry.id}_${l.inwardLineId || l.poLineId}`,
              inwardId: inEntry.inwardId || inEntry.id,
              inwardNo: inEntry.inwardNo,
              date: inwDate,
              dcNo,
              poId: inEntry.poId,
              poLineId: l.poLineId,
              colour: l.colourNameSnapshot || l.colour || 'Standard',
              qtyReceived: qty,
              unit: l.unit || 'piece',
              status: inEntry.status,
              styleNo,
              poNumber
            });
          }
        });
      } else {
        // Fallback for single document entry
        const qty = Number(inEntry.totalQuantity) || inEntry.totalQtyByUnit?.piece || inEntry.totalQtyByUnit?.kg || inEntry.totalQtyByUnit?.meter || 0;
        if (qty > 0) {
          inwardRows.push({
            id: inEntry.id,
            inwardId: inEntry.inwardId || inEntry.id,
            inwardNo: inEntry.inwardNo,
            date: inwDate,
            dcNo,
            poId: inEntry.poId,
            poLineId: 'default',
            colour: 'All Colours',
            qtyReceived: qty,
            unit: inEntry.totalQtyByUnit?.kg ? 'kg' : inEntry.totalQtyByUnit?.meter ? 'meter' : 'piece',
            status: inEntry.status,
            styleNo,
            poNumber
          });
        }
      }
    });

    // Sort Inward chronologically (oldest first)
    inwardRows.sort((a, b) => a.date.localeCompare(b.date));

    // 7. Build Right Side (OUTWARD Rows) - strictly non-zero quantities only
    const outwardRows: StatementOutwardRow[] = [];
    postedOutwards.forEach((outEntry) => {
      const outDate = outEntry.outwardDate || (outEntry as any).ourDate || outEntry.createdAt || '';
      const dcNo = outEntry.ourDcNo || outEntry.outwardNo;
      const matchedPo = matchedPOs.find(
        (p) => p.id === outEntry.poId || p.poId === outEntry.poId || p.poNumber === outEntry.poNumberSnapshot || p.poNumber === outEntry.poNumber
      );
      const styleNo = outEntry.styleNoSnapshot || outEntry.styleNo || matchedPo?.styleNo || matchedPo?.styleNumber || '';
      const poNumber = outEntry.poNumberSnapshot || outEntry.poNumber || matchedPo?.poNumber || '';

      if (outEntry.lines && outEntry.lines.length > 0) {
        outEntry.lines.forEach((l) => {
          const qty = Number(l.dispatchQty) || 0;
          // Filter out any 0 quantity entries from outward statement
          if (qty > 0) {
            outwardRows.push({
              id: `${outEntry.id}_${l.outwardLineId || l.poLineId}`,
              outwardId: outEntry.outwardId || outEntry.id,
              outwardNo: outEntry.outwardNo,
              date: outDate,
              dcNo,
              poId: outEntry.poId,
              poLineId: l.poLineId,
              colour: l.colourNameSnapshot || l.colour || 'Standard',
              qtyDispatched: qty,
              unit: l.unit || 'piece',
              status: outEntry.status,
              styleNo,
              poNumber
            });
          }
        });
      } else {
        const qty = Number(outEntry.totalQuantity) || outEntry.totalQtyByUnit?.piece || outEntry.totalQtyByUnit?.kg || outEntry.totalQtyByUnit?.meter || 0;
        if (qty > 0) {
          outwardRows.push({
            id: outEntry.id,
            outwardId: outEntry.outwardId || outEntry.id,
            outwardNo: outEntry.outwardNo,
            date: outDate,
            dcNo,
            poId: outEntry.poId,
            poLineId: 'default',
            colour: 'All Colours',
            qtyDispatched: qty,
            unit: outEntry.totalQtyByUnit?.kg ? 'kg' : outEntry.totalQtyByUnit?.meter ? 'meter' : 'piece',
            status: outEntry.status,
            styleNo,
            poNumber
          });
        }
      }
    });

    // Sort Outward chronologically (oldest first)
    outwardRows.sort((a, b) => a.date.localeCompare(b.date));

    // 8. Build Colour-Wise Reconciliation Ledger
    const colourLines: StatementColourLineDetail[] = [];

    matchedPOs.forEach((po) => {
      const rawLines = po.colourLines || po.lines || [];
      const poLineIdSet = new Set<string>(
        rawLines.map((l) => l.id || l.lineId).filter(Boolean) as string[]
      );
      rawLines.forEach((line) => {
        const lineId = line.id || line.lineId;
        const lineColourName = line.colourName || (line as any).colour || 'Standard';

        // Calculate cumulative inward for this colour line (prioritize exact line ID to prevent cross-line colour collision)
        let cumulativeInward = 0;
        inwardRows.forEach((inRow) => {
          if (inRow.poLineId && poLineIdSet.has(inRow.poLineId)) {
            if (inRow.poLineId === lineId) cumulativeInward += inRow.qtyReceived;
          } else if (
            (inRow.poId === po.id || (inRow.poNumber && inRow.poNumber === po.poNumber)) &&
            inRow.colour.toLowerCase() === lineColourName.toLowerCase()
          ) {
            cumulativeInward += inRow.qtyReceived;
          }
        });

        // Calculate cumulative outward for this colour line (prioritize exact line ID to prevent cross-line colour collision)
        let cumulativeOutward = 0;
        outwardRows.forEach((outRow) => {
          if (outRow.poLineId && poLineIdSet.has(outRow.poLineId)) {
            if (outRow.poLineId === lineId) cumulativeOutward += outRow.qtyDispatched;
          } else if (
            (outRow.poId === po.id || (outRow.poNumber && outRow.poNumber === po.poNumber)) &&
            outRow.colour.toLowerCase() === lineColourName.toLowerCase()
          ) {
            cumulativeOutward += outRow.qtyDispatched;
          }
        });

        cumulativeInward = round2(cumulativeInward);
        cumulativeOutward = round2(cumulativeOutward);
        const balanceQty = round2(cumulativeInward - cumulativeOutward);
        const orderedQty = round2(Number(line.quantity) || 0);
        const colourLower = lineColourName.trim().toLowerCase();
        const poNumLower = (po.poNumber || '').trim().toLowerCase();
        const candidateApprovals = [
          ...(approvalsByKey.get(lineId) || []),
          ...(approvalsByKey.get(`${po.id}:::${colourLower}`) || []),
          ...(approvalsByKey.get(`${poNumLower}:::${colourLower}`) || [])
        ];
        const lineApprovalsMap = new Map<string, InvoiceApprovalRecord>();
        candidateApprovals.forEach((app) => lineApprovalsMap.set(app.approvalId, app));
        const lineApprovals = Array.from(lineApprovalsMap.values());

        const pendingApprovals = lineApprovals.filter((a) => a.status === 'approved' && !a.invoiceId);
        const invoicedApprovals = lineApprovals.filter((a) => a.status === 'invoiced' || Boolean(a.invoiceId));
        const previouslyInvoicedQty = round2(
          invoicedApprovals.reduce((sum, a) => sum + (Number(a.approvedQuantity) || 0), 0)
        );
        const pendingApprovedQty = round2(
          pendingApprovals.reduce((sum, a) => sum + (Number(a.approvedQuantity) || 0), 0)
        );
        const readyForInvoiceQty = round2(Math.max(0, cumulativeOutward - previouslyInvoicedQty - pendingApprovedQty));
        const approvalRecord = pendingApprovals[0] || invoicedApprovals[0];

        const isApprovedForInvoice = pendingApprovals.length > 0;
        const isInvoiced = invoicedApprovals.length > 0 && !isApprovedForInvoice && readyForInvoiceQty <= 0;

        // Invoice Eligibility Rule:
        // cumulativeInward > 0 AND cumulativeInward === cumulativeOutward AND remaining ready qty > 0
        const isReadyForInvoice =
          cumulativeInward > 0 &&
          Math.abs(cumulativeInward - cumulativeOutward) < 0.0001 &&
          readyForInvoiceQty > 0;

        colourLines.push({
          poId: po.id,
          poNumber: po.poNumber,
          styleNo: po.styleNo || po.styleNumber || 'N/A',
          itemName: po.itemName || 'Garments',
          poLineId: lineId,
          colour: lineColourName,
          colourCode: line.colourCode || null,
          processType: line.processType || 'Standard Process',
          unit: line.unit || 'piece',
          orderedQty,
          rate: round2(Number(line.rate) || 0),
          hsnNo: (line as any).hsnNo || undefined,
          cumulativeInward,
          orderedVsInwardDiff: round2(orderedQty - cumulativeInward),
          cumulativeOutward,
          balanceQty,
          isReadyForInvoice,
          isApprovedForInvoice,
          isInvoiced,
          previouslyInvoicedQty,
          pendingApprovedQty,
          readyForInvoiceQty,
          approvalId: approvalRecord?.approvalId,
          approvedAt: approvalRecord?.approvedAt,
          invoiceId: approvalRecord?.invoiceId,
          invoiceNo: approvalRecord?.invoiceNo
        });
      });
    });

    // 9. Calculate Unit-Wise Bottom Summaries (Strict separation of piece, kg, and meter)
    let pieceOrdered = 0;
    let kgOrdered = 0;
    let meterOrdered = 0;
    matchedPOs.forEach((po) => {
      const rawLines = po.colourLines || po.lines || [];
      rawLines.forEach((l) => {
        const u = l.unit || 'piece';
        const q = Number(l.quantity) || 0;
        if (u === 'kg') kgOrdered += q;
        else if (u === 'meter') meterOrdered += q;
        else pieceOrdered += q;
      });
    });

    let pieceInward = 0;
    let pieceOutward = 0;
    let kgInward = 0;
    let kgOutward = 0;
    let meterInward = 0;
    let meterOutward = 0;

    inwardRows.forEach((r) => {
      if (r.unit === 'kg') kgInward += r.qtyReceived;
      else if (r.unit === 'meter') meterInward += r.qtyReceived;
      else pieceInward += r.qtyReceived;
    });

    outwardRows.forEach((r) => {
      if (r.unit === 'kg') kgOutward += r.qtyDispatched;
      else if (r.unit === 'meter') meterOutward += r.qtyDispatched;
      else pieceOutward += r.qtyDispatched;
    });

    const unitTotals: StatementUnitTotal[] = [];
    if (pieceOrdered > 0 || pieceInward > 0 || pieceOutward > 0 || colourLines.some((c) => c.unit === 'piece')) {
      unitTotals.push({
        unit: 'piece',
        totalOrdered: pieceOrdered,
        totalInward: pieceInward,
        orderVsInwardDiff: pieceOrdered - pieceInward,
        totalOutward: pieceOutward,
        balance: pieceInward - pieceOutward
      });
    }

    if (kgOrdered > 0 || kgInward > 0 || kgOutward > 0 || colourLines.some((c) => c.unit === 'kg')) {
      unitTotals.push({
        unit: 'kg',
        totalOrdered: Math.round(kgOrdered * 100) / 100,
        totalInward: Math.round(kgInward * 100) / 100,
        orderVsInwardDiff: Math.round((kgOrdered - kgInward) * 100) / 100,
        totalOutward: Math.round(kgOutward * 100) / 100,
        balance: Math.round((kgInward - kgOutward) * 100) / 100
      });
    }

    if (meterOrdered > 0 || meterInward > 0 || meterOutward > 0 || colourLines.some((c) => c.unit === 'meter')) {
      unitTotals.push({
        unit: 'meter',
        totalOrdered: Math.round(meterOrdered * 100) / 100,
        totalInward: Math.round(meterInward * 100) / 100,
        orderVsInwardDiff: Math.round((meterOrdered - meterInward) * 100) / 100,
        totalOutward: Math.round(meterOutward * 100) / 100,
        balance: Math.round((meterInward - meterOutward) * 100) / 100
      });
    }

    // Default to piece summary if everything is empty
    if (unitTotals.length === 0) {
      unitTotals.push({
        unit: 'piece',
        totalOrdered: 0,
        totalInward: 0,
        orderVsInwardDiff: 0,
        totalOutward: 0,
        balance: 0
      });
    }

    return {
      companyId: filters.companyId,
      companyName,
      styleNo: filters.styleNo,
      itemName: filters.itemName,
      poId: filters.poId,
      poNumber: filters.poNumber,
      inwards: inwardRows,
      outwards: outwardRows,
      colourLines,
      unitTotals,
      hasTransactions: inwardRows.length > 0 || outwardRows.length > 0
    };
  }

  /**
   * Approves an eligible colour line for invoicing (Explicit action with re-validation)
   */
  static async approveStatementLineForInvoice(
    params: {
      poId: string;
      poLineId: string;
      companyId?: string;
      isFinalizedPO?: boolean;
      quantityToInvoice?: number;
    },
    user: { uid: string; displayName?: string },
    isDemo: boolean = false
  ): Promise<InvoiceApprovalRecord> {
    let companyId = params.companyId;
    if (!companyId) {
      const poRes = await POService.getPurchaseOrders({}, { page: 1, pageSize: 1000 }, isDemo);
      const matched = poRes.pos.find((p) => p.id === params.poId || p.poId === params.poId || p.poNumber === params.poId);
      companyId = matched?.customerId || matched?.customerVendorId || '';
    }

    // 1. Fetch current authoritative Statement data to re-validate eligibility
    const statement = await this.getStatementData({ companyId, poId: params.poId }, isDemo);
    const line = statement.colourLines.find((l) => l.poLineId === params.poLineId);

    if (!line) {
      throw new Error(`Colour line with ID ${params.poLineId} was not found on Purchase Order.`);
    }

    if (line.cumulativeInward <= 0) {
      throw new Error('Cannot approve for invoice: No inward receipts recorded.');
    }

    if (Math.abs(line.cumulativeInward - line.cumulativeOutward) >= 0.0001) {
      throw new Error(
        `Cannot approve for invoice: Quantities do not match! Received: ${line.cumulativeInward} ${line.unit}, Dispatched: ${line.cumulativeOutward} ${line.unit}.`
      );
    }

    // Direct check against existing approvals to guard against duplicate pending approvals
    // while allowing incremental mid-PO approvals when new inward/outward arrives.
    const existingApprovals = await this.getInvoiceApprovals(companyId || params.companyId, isDemo);
    const lineApprovals = existingApprovals.filter(
      (a) =>
        a.status !== 'cancelled' &&
        (a.poColourLineId === params.poLineId ||
          (a.purchaseOrderId === line.poId && a.colourName?.toLowerCase() === line.colour?.toLowerCase()) ||
          (a.poNumber === line.poNumber && a.colourName?.toLowerCase() === line.colour?.toLowerCase()))
    );

    const previouslyInvoicedQty = round2(
      lineApprovals
        .filter((a) => a.status === 'invoiced' || Boolean(a.invoiceId))
        .reduce((sum, a) => sum + (Number(a.approvedQuantity) || 0), 0)
    );

    const pendingApprovedQty = round2(
      lineApprovals
        .filter((a) => a.status === 'approved' && !a.invoiceId)
        .reduce((sum, a) => sum + (Number(a.approvedQuantity) || 0), 0)
    );

    const availableReadyQty = round2(
      Math.max(0, (Number(line.cumulativeOutward) || 0) - previouslyInvoicedQty - pendingApprovedQty)
    );

    if (availableReadyQty <= 0) {
      const lastInv = lineApprovals.find((a) => a.status === 'invoiced' || Boolean(a.invoiceId));
      throw new Error(
        `All dispatched quantity (${line.cumulativeOutward} ${line.unit}) is already invoiced or queued in Invoice Generation${lastInv?.invoiceNo ? ` (Invoice: ${lastInv.invoiceNo})` : ''}.`
      );
    }

    let qtyToApprove = availableReadyQty;
    if (params.quantityToInvoice !== undefined) {
      const requestedQty = round2(Number(params.quantityToInvoice) || 0);
      if (requestedQty <= 0) {
        throw new Error(`Quantity to invoice for ${line.colour} must be greater than 0.`);
      }
      if (requestedQty > availableReadyQty + 0.0001) {
        throw new Error(
          `Requested quantity (${requestedQty} ${line.unit}) exceeds available ready quantity (${availableReadyQty} ${line.unit}) for ${line.colour}.`
        );
      }
      qtyToApprove = round2(Math.min(requestedQty, availableReadyQty));
    }

    const now = new Date().toISOString();
    // Unique approval ID per incremental batch so multiple mid-PO / partial invoices can be approved for the same colour line
    const approvalId = `appr_${line.poId}_${params.poLineId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`.replace(/[^a-zA-Z0-9_-]/g, '_');

    const approvalRecord: InvoiceApprovalRecord = {
      approvalId,
      companyId: companyId || params.companyId || '',
      companyName: statement.companyName,
      purchaseOrderId: line.poId,
      poNumber: line.poNumber,
      styleNo: line.styleNo,
      itemName: line.itemName,
      poColourLineId: line.poLineId,
      colourName: line.colour,
      hsnNo: (line as any).hsnNo || undefined,
      unit: line.unit,
      rate: line.rate,
      approvedQuantity: qtyToApprove,
      previouslyInvoicedQtyAtApproval: previouslyInvoicedQty,
      totalInwardAtApproval: line.cumulativeInward,
      totalOutwardAtApproval: line.cumulativeOutward,
      status: 'approved',
      isFinalizedPO: Boolean(params.isFinalizedPO),
      invoiceType: params.isFinalizedPO ? 'finalized' : 'partial',
      approvedBy: user.uid,
      approvedByName: user.displayName || 'Authorized User',
      approvedAt: now,
      createdAt: now,
      updatedAt: now
    };

    if (!isDemo) {
      try {
        const docRef = doc(db, 'invoice_approvals', approvalId);
        await setDoc(docRef, approvalRecord, { merge: true });
      } catch (err) {
        console.warn('Firestore write to invoice_approvals failed, storing locally:', err);
      }
    }

    // Persist locally while preserving historical 'invoiced' records for this line
    const current = getLocalApprovals().filter((a) => a.approvalId !== approvalId);
    current.push(approvalRecord);
    saveLocalApprovals(current);

    return approvalRecord;
  }

  /**
   * Approves selected colour lines for Invoice Generation, optionally finalizing the PO(s)
   * and syncing PO order quantities to dispatched quantities when requested.
   */
  static async approveSelectedLinesForInvoice(
    params: {
      items: { poId: string; poLineId: string; companyId?: string; quantityToInvoice?: number }[];
      isFinalizedPO: boolean;
      syncPoQtyToDispatched?: boolean;
    },
    user: { uid: string; displayName?: string; role?: string },
    isDemo: boolean = false
  ): Promise<{ approvedRecords: InvoiceApprovalRecord[] }> {
    // Update PO quantity & status BEFORE writing isFinalizedPO approval so POLockService does not block updatePurchaseOrder
    if (params.isFinalizedPO) {
      const distinctPoIds = Array.from(new Set(params.items.map((i) => i.poId).filter(Boolean)));
      for (const poId of distinctPoIds) {
        const poRes = await POService.getPurchaseOrderById(poId, isDemo);
        if (!poRes.po) continue;

        const companyId = poRes.po.customerId || poRes.po.customerVendorId || '';
        const statement = params.syncPoQtyToDispatched
          ? await this.getStatementData({ companyId, poId }, isDemo)
          : null;

        let updatedColourLines = poRes.po.colourLines || poRes.po.lines || [];
        if (params.syncPoQtyToDispatched && statement) {
          updatedColourLines = updatedColourLines.map((cl) => {
            const clId = cl.id || cl.lineId;
            const stmtLine = statement.colourLines.find(
              (sl) =>
                sl.poLineId === clId ||
                sl.colour?.trim().toLowerCase() === cl.colourName?.trim().toLowerCase()
            );
            if (stmtLine && stmtLine.cumulativeOutward > 0 && Number(cl.quantity) !== Number(stmtLine.cumulativeOutward)) {
              return {
                ...cl,
                quantity: stmtLine.cumulativeOutward
              };
            }
            return cl;
          });
        }

        await POService.updatePurchaseOrder(
          poId,
          {
            ...(params.syncPoQtyToDispatched ? { colourLines: updatedColourLines } : {}),
            status: 'Completed',
            isFinalized: true,
            finalizedAt: new Date().toISOString()
          } as any,
          user,
          isDemo
        );
      }
    }

    const approvedRecords: InvoiceApprovalRecord[] = [];
    for (const item of params.items) {
      const rec = await this.approveStatementLineForInvoice(
        {
          poId: item.poId,
          poLineId: item.poLineId,
          companyId: item.companyId,
          isFinalizedPO: params.isFinalizedPO,
          quantityToInvoice: item.quantityToInvoice
        },
        user,
        isDemo
      );
      approvedRecords.push(rec);
    }

    return { approvedRecords };
  }

  /**
   * Approves all eligible colour lines for an entire Purchase Order.
   * Note: Any colour lines that have ALREADY been moved to invoice generation
   * (or already invoiced) are skipped and NOT re-stored or duplicated.
   */
  static async approveEntirePOForInvoice(
    params: {
      poId: string;
      companyId?: string;
    },
    user: { uid: string; displayName?: string },
    isDemo: boolean = false
  ): Promise<{ approvedRecords: InvoiceApprovalRecord[]; skippedLineCount: number }> {
    let companyId = params.companyId;
    if (!companyId) {
      const poRes = await POService.getPurchaseOrders({}, { page: 1, pageSize: 1000 }, isDemo);
      const matched = poRes.pos.find((p) => p.id === params.poId || p.poId === params.poId || p.poNumber === params.poId);
      companyId = matched?.customerId || matched?.customerVendorId || '';
    }

    const statement = await this.getStatementData({ companyId, poId: params.poId }, isDemo);
    const poLines = statement.colourLines.filter(
      (l) => l.poId === params.poId || l.poNumber === params.poId
    );

    if (poLines.length === 0) {
      throw new Error('No colour lines found for this Purchase Order.');
    }

    // Filter to only lines that are strictly ready for invoice and not already approved or invoiced
    const eligibleLines = poLines.filter(
      (l) => l.isReadyForInvoice && !l.isApprovedForInvoice && !l.isInvoiced
    );

    if (eligibleLines.length === 0) {
      const alreadyMoved = poLines.filter((l) => l.isApprovedForInvoice || l.isInvoiced);
      if (alreadyMoved.length > 0) {
        throw new Error('All eligible colour lines for this PO have already been approved and moved to Invoice module.');
      }
      throw new Error(
        'No colour lines in this PO meet invoice eligibility criteria (inward received must strictly match outward dispatched).'
      );
    }

    const approvedRecords: InvoiceApprovalRecord[] = [];
    for (const line of eligibleLines) {
      const rec = await this.approveStatementLineForInvoice(
        {
          poId: line.poId,
          poLineId: line.poLineId,
          companyId: params.companyId
        },
        user,
        isDemo
      );
      approvedRecords.push(rec);
    }

    const skippedLineCount = poLines.length - eligibleLines.length;
    return { approvedRecords, skippedLineCount };
  }

  /**
   * Retrieves all Invoice Approvals from Firestore / LocalStorage (with memory cache)
   */
  static async getInvoiceApprovals(companyId?: string, isDemo: boolean = false): Promise<InvoiceApprovalRecord[]> {
    let list: InvoiceApprovalRecord[] = [];

    if (!isDemo) {
      try {
        list = await queryCache.getOrFetch(
          APPROVALS_CACHE_KEY,
          async () => {
            // Query full collection once and filter companyId in memory so all modules share 1 read
            const snap = await getDocs(collection(db, 'invoice_approvals'));
            // Always trust Firestore (even if empty = all records deleted).
            const fetched = snap.docs.map((d) => {
              const data = d.data();
              return {
                approvalId: data.approvalId || d.id,
                ...data,
                id: d.id
              } as unknown as InvoiceApprovalRecord;
            });
            syncLocalApprovals(fetched);
            return fetched;
          },
          { ttlMs: 45_000 }
        );
      } catch (e) {
        console.warn('Firestore getInvoiceApprovals error:', e);
        list = getLocalApprovals();
      }
    } else {
      list = getLocalApprovals();
    }

    // Sort chronologically descending in memory
    const sorted = [...list].sort((a, b) =>
      (b.approvedAt || b.createdAt || '').localeCompare(a.approvedAt || a.createdAt || '')
    );

    // Deduplicate approvals by approvalId so multiple incremental invoices on the same PO colour line are preserved
    const dedupedMap = new Map<string, InvoiceApprovalRecord>();
    for (const app of sorted) {
      const appKey = app.approvalId || (app as any).id || `${app.poColourLineId}_${app.createdAt}`;
      const existing = dedupedMap.get(appKey);
      if (!existing) {
        dedupedMap.set(appKey, app);
      } else if (app.status === 'invoiced' && existing.status !== 'invoiced') {
        dedupedMap.set(appKey, app);
      }
    }

    const uniqueList = Array.from(dedupedMap.values());

    if (companyId) {
      return uniqueList.filter((a) => a.companyId === companyId);
    }
    return uniqueList;
  }

  /**
   * Returns list of approved PO Line IDs for checking in Invoice module
   */
  static async getApprovedPoLineIds(isDemo: boolean = false): Promise<string[]> {
    const approvals = await this.getInvoiceApprovals(undefined, isDemo);
    return approvals
      .filter((a) => a.status === 'approved' || a.status === 'invoiced')
      .map((a) => a.poColourLineId);
  }

  /**
   * Batch marks multiple approval records as invoiced in a single atomic batch
   */
  static async markApprovalsBatch(
    items: { poLineId?: string; approvalId?: string }[],
    invoiceId: string,
    invoiceNo: string,
    invoiceDate: string,
    isDemo: boolean = false
  ): Promise<void> {
    const list = getLocalApprovals();
    const poLineIdsWithoutApprovalId = new Set(
      items.filter((i) => !i.approvalId && i.poLineId).map((i) => i.poLineId as string)
    );
    const approvalIds = new Set(items.map((i) => i.approvalId).filter(Boolean));

    const updated = list.map((app) => {
      const matchesByApprovalId = Boolean(app.approvalId && approvalIds.has(app.approvalId));
      const matchesPendingByLineId =
        app.status === 'approved' &&
        poLineIdsWithoutApprovalId.size > 0 &&
        ((app.poColourLineId && poLineIdsWithoutApprovalId.has(app.poColourLineId)) ||
          (app.approvalId &&
            items.some((i) => !i.approvalId && i.poLineId && app.approvalId.includes(i.poLineId))));

      if (matchesByApprovalId || matchesPendingByLineId) {
        return {
          ...app,
          status: 'invoiced' as const,
          invoiceId,
          invoiceNo,
          invoiceDate,
          updatedAt: new Date().toISOString()
        };
      }
      return app;
    });
    saveLocalApprovals(updated);

    if (!isDemo) {
      try {
        const batch = writeBatch(db);
        const docIdsToUpdate = new Set<string>();

        // Include any directly known approval IDs
        for (const id of approvalIds) {
          if (id) docIdsToUpdate.add(id);
        }

        // Query by poColourLineId in parallel only for items missing an explicit approvalId (and only pending 'approved' docs)
        const missingLineIds = Array.from(
          new Set(items.filter((i) => !i.approvalId && i.poLineId).map((i) => i.poLineId as string))
        );
        if (missingLineIds.length > 0) {
          await Promise.all(
            missingLineIds.map(async (lineId) => {
              try {
                const q = query(collection(db, 'invoice_approvals'), where('poColourLineId', '==', lineId));
                const snap = await getDocs(q);
                snap.docs.forEach((d) => {
                  const data = d.data() as any;
                  if (data?.status === 'approved') {
                    docIdsToUpdate.add(d.id);
                  }
                });
              } catch (e) {
                console.warn('Error querying approvals for lineId:', lineId, e);
              }
            })
          );
        }

        for (const docId of docIdsToUpdate) {
          const docRef = doc(db, 'invoice_approvals', docId);
          batch.update(docRef, {
            status: 'invoiced',
            invoiceId,
            invoiceNo,
            invoiceDate,
            updatedAt: Timestamp.now()
          });
        }

        await batch.commit();
      } catch (err) {
        console.warn('Firestore batch markApprovalsBatch error:', err);
      }
    }
  }

  /**
   * Reverts invoiced approval records back to 'approved' when an invoice is revoked
   */
  static async revertApprovalsForInvoice(
    invoiceId: string,
    approvalIds: string[] = [],
    isDemo: boolean = false
  ): Promise<void> {
    const idSet = new Set(approvalIds.filter(Boolean));
    const list = getLocalApprovals();
    const updated = list.map((app) => {
      const matches = app.invoiceId === invoiceId || (app.approvalId && idSet.has(app.approvalId));
      if (matches && (app.status === 'invoiced' || app.invoiceId === invoiceId)) {
        const next = { ...app, status: 'approved' as const, updatedAt: new Date().toISOString() };
        delete next.invoiceId;
        delete next.invoiceNo;
        delete next.invoiceDate;
        return next;
      }
      return app;
    });
    saveLocalApprovals(updated);

    if (!isDemo) {
      try {
        const batch = writeBatch(db);
        const docIdsToRevert = new Set<string>(idSet);

        const q = query(collection(db, 'invoice_approvals'), where('invoiceId', '==', invoiceId));
        const snap = await getDocs(q);
        snap.docs.forEach((d) => docIdsToRevert.add(d.id));

        for (const docId of docIdsToRevert) {
          const docRef = doc(db, 'invoice_approvals', docId);
          batch.update(docRef, {
            status: 'approved',
            invoiceId: deleteField(),
            invoiceNo: deleteField(),
            invoiceDate: deleteField(),
            updatedAt: Timestamp.now()
          });
        }

        if (docIdsToRevert.size > 0) {
          await batch.commit();
        }
      } catch (err) {
        console.warn('Firestore batch revertApprovalsForInvoice error:', err);
      }
    }
  }

  /**
   * Marks an approval record as invoiced when an invoice is created in Invoice Module
   */
  static async markApprovalAsInvoiced(
    poLineId: string,
    invoiceId: string,
    invoiceNo: string,
    invoiceDate: string,
    isDemo: boolean = false
  ): Promise<void> {
    return this.markApprovalsBatch([{ poLineId }], invoiceId, invoiceNo, invoiceDate, isDemo);
  }

  /**
   * Retrieves Invoice History (Grouped previously invoiced colour lines)
   */
  static async getInvoiceHistory(companyId?: string, isDemo: boolean = false): Promise<InvoiceHistoryItem[]> {
    const approvals = await this.getInvoiceApprovals(companyId, isDemo);
    const invoicedRecords = approvals.filter((a) => a.status === 'invoiced' || a.invoiceId);

    return invoicedRecords.map((rec) => ({
      approvalId: rec.approvalId,
      invoiceId: rec.invoiceId,
      invoiceNo: rec.invoiceNo || 'INV-FINALIZED',
      invoiceDate: rec.invoiceDate || rec.updatedAt.split('T')[0],
      companyId: rec.companyId,
      companyName: rec.companyName,
      poId: rec.purchaseOrderId,
      poNumber: rec.poNumber,
      styleNo: rec.styleNo,
      itemName: rec.itemName,
      colour: rec.colourName,
      quantity: rec.approvedQuantity,
      unit: rec.unit,
      rate: rec.rate || 0,
      amount: (rec.approvedQuantity || 0) * (rec.rate || 0),
      status: 'Invoiced',
      approvedAt: rec.approvedAt,
      approvedByName: rec.approvedByName
    }));
  }

  /**
   * Generates CSV string for Export Statement
   */
  static exportStatementToCsv(data: StatementDataResponse): string {
    const lines: string[] = [];

    // Header block
    lines.push(`PERLA TEXTILES PROCESSOR — RECONCILIATION STATEMENT`);
    lines.push(`Company Name:,"${data.companyName}"`);
    lines.push(`Style No:,"${data.styleNo || 'All Styles'}"`);
    lines.push(`Item Name:,"${data.itemName || 'All Items'}"`);
    lines.push(`PO Number:,"${data.poNumber || 'All POs'}"`);
    lines.push(`Generated On:,"${new Date().toLocaleString()}"`);
    lines.push('');

    // Colour-wise Summary Table
    lines.push('--- COLOUR-WISE RECONCILIATION SUMMARY ---');
    lines.push('PO Number,Style No,Item Name,Colour,Process,Ordered Qty,Unit,Rate (INR),Total Inward,Total Outward,Balance Qty,Invoice Status');
    data.colourLines.forEach((c) => {
      const statusStr = c.isInvoiced ? 'Invoiced' : c.isApprovedForInvoice ? 'Approved for Invoice' : c.isReadyForInvoice ? 'Ready for Invoice' : 'In Progress';
      lines.push(
        `"${c.poNumber}","${c.styleNo}","${c.itemName}","${c.colour}","${c.processType}",${c.orderedQty},"${c.unit}",${c.rate},${c.cumulativeInward},${c.cumulativeOutward},${c.balanceQty},"${statusStr}"`
      );
    });
    lines.push('');

    // Bottom Unit Totals
    lines.push('--- UNIT-WISE TOTALS ---');
    lines.push('Unit,Total Received (Inward),Total Dispatched (Outward),Remaining Balance');
    data.unitTotals.forEach((u) => {
      lines.push(`"${u.unit.toUpperCase()}",${u.totalInward},${u.totalOutward},${u.balance}`);
    });
    lines.push('');

    // Detailed Side-by-Side Transactions Table with Colour Breakdown and Subtotals
    lines.push('--- RECONCILIATION STATEMENT (INWARD vs OUTWARD WITH COLOUR BREAKDOWN) ---');
    lines.push('S.No,INWARD Date,INWARD DC No,Style No,INWARD Colour,INWARD Qty,INWARD Unit, ,OUTWARD Date,OUTWARD Colour,OUTWARD DC No,OUTWARD Qty,OUTWARD Unit');

    const validInwards = data.inwards.filter((r) => r.qtyReceived > 0);
    const validOutwards = data.outwards.filter((r) => r.qtyDispatched > 0);

    // Group outward by colour
    const colourGroups = new Map<string, StatementOutwardRow[]>();
    validOutwards.forEach((out) => {
      const col = (out.colour || 'Standard').toUpperCase();
      if (!colourGroups.has(col)) {
        colourGroups.set(col, []);
      }
      colourGroups.get(col)!.push(out);
    });

    interface OutwardCsvItem {
      isSubtotal?: boolean;
      date: string;
      colour: string;
      dcNo: string;
      qty: number;
      unit: string;
    }

    const outwardDisplayItems: OutwardCsvItem[] = [];
    let grandOutwardQty = 0;

    colourGroups.forEach((entries, colourName) => {
      let groupSubtotal = 0;
      entries.forEach((e) => {
        groupSubtotal += e.qtyDispatched;
        outwardDisplayItems.push({
          date: e.date,
          colour: e.colour,
          dcNo: e.dcNo,
          qty: e.qtyDispatched,
          unit: e.unit
        });
      });
      grandOutwardQty += groupSubtotal;
      // Add colour subtotal row
      outwardDisplayItems.push({
        isSubtotal: true,
        date: '',
        colour: `${colourName} TOTAL`,
        dcNo: '',
        qty: groupSubtotal,
        unit: entries[0]?.unit || 'piece'
      });
    });

    let grandInwardQty = 0;
    const maxRows = Math.max(validInwards.length, outwardDisplayItems.length);

    for (let i = 0; i < maxRows; i++) {
      const inRow = validInwards[i];
      const outRow = outwardDisplayItems[i];

      let inSno = '';
      let inDate = '';
      let inDc = '';
      let inStyle = '';
      let inCol = '';
      let inQty = '';
      let inUnit = '';

      if (inRow) {
        grandInwardQty += inRow.qtyReceived;
        inSno = String(i + 1);
        inDate = inRow.date;
        inDc = inRow.dcNo;
        inStyle = inRow.styleNo || data.styleNo || '';
        inCol = inRow.colour;
        inQty = String(inRow.qtyReceived);
        inUnit = inRow.unit;
      }

      let outDate = '';
      let outCol = '';
      let outDc = '';
      let outQty = '';
      let outUnit = '';

      if (outRow) {
        outDate = outRow.date;
        outCol = outRow.colour;
        outDc = outRow.dcNo;
        outQty = String(outRow.qty);
        outUnit = outRow.unit;
      }

      lines.push(
        `"${inSno}","${inDate}","${inDc}","${inStyle}","${inCol}",${inQty},"${inUnit}",|,"${outDate}","${outCol}","${outDc}",${outQty},"${outUnit}"`
      );
    }

    const inUnits = Array.from(new Set(validInwards.map((r) => r.unit).filter(Boolean))).join(' / ') || 'piece';
    const outUnits = Array.from(new Set(outwardDisplayItems.map((r) => r.unit).filter(Boolean))).join(' / ') || 'piece';

    // Grand Total summary line
    lines.push(
      `"","","Total","","Total Inward",${grandInwardQty},"${inUnits}",|,"","","Total Outward",${grandOutwardQty},"${outUnits}"`
    );

    return lines.join('\n');
  }
}
