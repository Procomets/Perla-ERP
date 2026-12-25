import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  runTransaction,
  Timestamp
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../config/firebase';
import {
  Invoice,
  InvoiceLine,
  InvoiceEligibleItem,
  InvoiceFilterOptions,
  InvoiceMetrics,
  InvoiceAuditLog,
  InvoicePaymentRecord,
  InvoicePaymentStatus,
  RateBasis,
  InvoiceReadinessLine,
  InvoiceReadinessPOGroup
} from '../types/invoice';
import { InvoiceApprovalRecord, StatementInwardRow, StatementOutwardRow } from '../types/statement';
import { StatementService } from './statementService';
import { NumberingSeriesService } from './numberingSeriesService';
import { VendorService } from './vendorService';
import { POService } from './poService';
import { InwardService } from './inwardService';
import { OutwardService } from './outwardService';
import { InvoiceSettingsService } from './invoiceSettingsService';
import { formatCurrency, round2 } from '../utils/formatters';
import { queryCache } from '../utils/queryCache';
import type { InwardEntry } from '../types/inward';
import type { OutwardEntry } from '../types/outward';
import {
  calculateLineAmount,
  calculateInvoiceTaxes,
  convertNumberToIndianWords,
  getFinancialYear,
  isIntraStateSupply,
  safeRound
} from '../utils/taxCalculations';

const INVOICES_STORAGE_KEY = 'perla_invoices_data';
const INVOICE_AUDIT_STORAGE_KEY = 'perla_invoice_audit_logs';
const INVOICES_CACHE_KEY = 'invoices:live';

const memoryStore: Record<string, string> = {};
let memoryInvoicesCache: Invoice[] | null = null;

function safeGetStorage(key: string): string | null {
  if (memoryStore[key] !== undefined) {
    return memoryStore[key];
  }
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      const val = window.localStorage.getItem(key);
      if (val !== null) memoryStore[key] = val;
      return val;
    } catch {
      return memoryStore[key] || null;
    }
  }
  return memoryStore[key] || null;
}

function safeSetStorage(key: string, value: string): void {
  memoryStore[key] = value;
  queryCache.scheduleStorageWrite(key, undefined, value);
}

function getLocalInvoices(): Invoice[] {
  if (memoryInvoicesCache !== null) {
    return memoryInvoicesCache;
  }
  try {
    const raw = safeGetStorage(INVOICES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        memoryInvoicesCache = parsed;
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Failed to parse local invoices:', e);
  }
  return [];
}

function syncLocalInvoices(invoices: Invoice[]): void {
  memoryInvoicesCache = invoices;
  queryCache.scheduleStorageWrite(INVOICES_STORAGE_KEY, invoices);
}

function saveLocalInvoices(invoices: Invoice[]): void {
  memoryInvoicesCache = invoices;
  queryCache.invalidate('invoices:');
  queryCache.scheduleStorageWrite(INVOICES_STORAGE_KEY, invoices);
}

function getLocalAuditLogs(): InvoiceAuditLog[] {
  try {
    const raw = safeGetStorage(INVOICE_AUDIT_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Failed to parse local invoice audit logs:', e);
  }
  return [];
}

function saveLocalAuditLog(log: InvoiceAuditLog): void {
  try {
    const current = getLocalAuditLogs();
    current.unshift(log);
    safeSetStorage(INVOICE_AUDIT_STORAGE_KEY, JSON.stringify(current));
  } catch (e) {
    console.warn('Failed to save audit log locally:', e);
  }
}

export class InvoiceService {
  /**
   * Retrieves the comprehensive Colour-Wise Reconciliation & Invoice Readiness Ledger across POs.
   * Only includes POs that have at least one eligible or approved colour line.
   * Within each eligible PO, includes both eligible colour lines (ready for approval),
   * already-approved lines (ready for invoice generation), and unfinished colour lines.
   */
  static async getInvoiceReadinessLedger(
    filters?: { companyId?: string; poNumber?: string; styleNo?: string; includeAllForReport?: boolean },
    isDemo: boolean = false
  ): Promise<InvoiceReadinessPOGroup[]> {
    const [poRes, inwRes, outRes, approvals, vendorsRes, invoicesRes] = await Promise.all([
      POService.getPurchaseOrders({}, { page: 1, pageSize: 1000 }, isDemo),
      InwardService.getInwardEntries({ status: 'posted' }, { page: 1, pageSize: 1000 }, isDemo),
      OutwardService.getOutwardEntries({ status: 'posted' }, { page: 1, pageSize: 1000 }, isDemo),
      StatementService.getInvoiceApprovals(undefined, isDemo),
      VendorService.getVendors({}, { page: 1, pageSize: 1000 }, isDemo),
      this.getInvoices({}, { page: 1, pageSize: 1000 }, isDemo)
    ]);

    const pos = poRes.pos || [];
    const inwards = inwRes.inwards || [];
    const outwards = outRes.outwards || [];
    const vendors = vendorsRes.vendors || [];
    const activeInvoices = (invoicesRes.invoices || []).filter(
      (inv) => (inv.status || '').toLowerCase() !== 'cancelled'
    );

    // Aggregate invoiced quantities directly from active invoices to support both legacy approvals and direct DC invoicing
    const activeInvoiceIds = new Set<string>();
    const finalizedPoIds = new Set<string>();
    const consumedInwardIdsGlobal = new Set<string>();
    const consumedOutwardIdsGlobal = new Set<string>();
    const invoicedFromInvoicesByLineId = new Map<string, number>();
    const invoicedFromInvoicesByPoCol = new Map<string, number>();
    const latestInvoiceByPoLine = new Map<string, { invoiceId: string; invoiceNo: string }>();

    activeInvoices.forEach((inv) => {
      if (inv.id) activeInvoiceIds.add(inv.id);
      if (inv.invoiceId) activeInvoiceIds.add(inv.invoiceId);
      if (inv.invoiceScope === 'finalized') {
        (inv.purchaseOrderIds || []).forEach((pid) => finalizedPoIds.add(pid));
      }
      (inv.consumedInwardIds || []).forEach((id) => consumedInwardIdsGlobal.add(id));
      (inv.consumedOutwardIds || []).forEach((id) => consumedOutwardIdsGlobal.add(id));
      (inv.statementSnapshot?.inwards || []).forEach((r: any) => {
        if (r?.id) consumedInwardIdsGlobal.add(r.id);
      });
      (inv.statementSnapshot?.outwards || []).forEach((r: any) => {
        if (r?.id) consumedOutwardIdsGlobal.add(r.id);
      });
      (inv.lines || []).forEach((line) => {
        const q = round2(Number(line.quantity ?? line.qty) || 0);
        if (q <= 0) return;
        const invMeta = { invoiceId: inv.id || inv.invoiceId, invoiceNo: inv.invoiceNo || inv.invoiceNumber || '' };
        if (line.sourcePoLineId) {
          invoicedFromInvoicesByLineId.set(
            line.sourcePoLineId,
            round2((invoicedFromInvoicesByLineId.get(line.sourcePoLineId) || 0) + q)
          );
          latestInvoiceByPoLine.set(line.sourcePoLineId, invMeta);
        }
        const col = (line.colourSnapshot || line.colour || '').trim().toLowerCase();
        const pid = line.purchaseOrderId || (inv.purchaseOrderIds && inv.purchaseOrderIds[0]) || '';
        const pnum = (line.poNumber || inv.poNumber || '').trim().toLowerCase();
        if (pid && col) {
          const k = `${pid}:::${col}`;
          invoicedFromInvoicesByPoCol.set(k, round2((invoicedFromInvoicesByPoCol.get(k) || 0) + q));
          latestInvoiceByPoLine.set(k, invMeta);
        }
        if (pnum && col) {
          const k = `${pnum}:::${col}`;
          if (!pid) {
            invoicedFromInvoicesByPoCol.set(k, round2((invoicedFromInvoicesByPoCol.get(k) || 0) + q));
          }
          latestInvoiceByPoLine.set(k, invMeta);
        }
      });
    });

    const vendorMap = new Map<string, string>();
    vendors.forEach((v) => {
      if (v.id) vendorMap.set(v.id, v.companyName);
      if (v.vendorId) vendorMap.set(v.vendorId, v.companyName);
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
        addApprovalKey(`${(app.poNumber || '').trim().toLowerCase()}:::${app.colourName.trim().toLowerCase()}`, app);
      }
    });

    const inwardsById = new Map<string, InwardEntry[]>();
    const inwardsByNum = new Map<string, InwardEntry[]>();
    for (const inEntry of inwards) {
      if (inEntry.status !== 'posted') continue;
      if (inEntry.poId) {
        const list = inwardsById.get(inEntry.poId) || [];
        list.push(inEntry);
        inwardsById.set(inEntry.poId, list);
      }
      const pNum = (inEntry.poNumberSnapshot || inEntry.poNumber || '').trim().toLowerCase();
      if (pNum) {
        const list = inwardsByNum.get(pNum) || [];
        list.push(inEntry);
        inwardsByNum.set(pNum, list);
      }
    }

    const outwardsById = new Map<string, OutwardEntry[]>();
    const outwardsByNum = new Map<string, OutwardEntry[]>();
    for (const outEntry of outwards) {
      if (outEntry.status !== 'posted') continue;
      if (outEntry.poId) {
        const list = outwardsById.get(outEntry.poId) || [];
        list.push(outEntry);
        outwardsById.set(outEntry.poId, list);
      }
      const pNum = (outEntry.poNumberSnapshot || outEntry.poNumber || '').trim().toLowerCase();
      if (pNum) {
        const list = outwardsByNum.get(pNum) || [];
        list.push(outEntry);
        outwardsByNum.set(pNum, list);
      }
    }

    const groups: InvoiceReadinessPOGroup[] = [];

    for (const po of pos) {
      const companyId = po.customerId || po.customerVendorId || '';
      const companyName =
        vendorMap.get(companyId) ||
        po.customerName ||
        po.customerCompanyNameSnapshot ||
        'Customer';

      if (filters?.companyId && filters.companyId !== 'all') {
        const matchesComp =
          companyId === filters.companyId ||
          po.customerId === filters.companyId ||
          po.customerVendorId === filters.companyId;
        if (!matchesComp) continue;
      }
      if (filters?.poNumber && (po.poNumber || '').trim().toLowerCase() !== filters.poNumber.trim().toLowerCase()) {
        continue;
      }
      if (filters?.styleNo && (po.styleNo || po.styleNumber || '').trim().toLowerCase() !== filters.styleNo.trim().toLowerCase()) {
        continue;
      }

      const rawLines = po.colourLines || po.lines || [];
      if (rawLines.length === 0) continue;

      const poKeyId = po.id || po.poId;
      const poKeyNum = (po.poNumber || '').trim().toLowerCase();

      // Lookup matching posted inwards and outwards in O(1)
      const matchingInwards = (() => {
        const byId = (poKeyId ? inwardsById.get(poKeyId) : undefined) || [];
        const byNum = (poKeyNum ? inwardsByNum.get(poKeyNum) : undefined) || [];
        if (byId.length === 0) return byNum;
        if (byNum.length === 0) return byId;
        const merged = [...byId];
        const seen = new Set(merged);
        for (const item of byNum) {
          if (!seen.has(item)) merged.push(item);
        }
        return merged;
      })();

      const matchingOutwards = (() => {
        const byId = (poKeyId ? outwardsById.get(poKeyId) : undefined) || [];
        const byNum = (poKeyNum ? outwardsByNum.get(poKeyNum) : undefined) || [];
        if (byId.length === 0) return byNum;
        if (byNum.length === 0) return byId;
        const merged = [...byId];
        const seen = new Set(merged);
        for (const item of byNum) {
          if (!seen.has(item)) merged.push(item);
        }
        return merged;
      })();

      const poLines: InvoiceReadinessLine[] = [];
      const approvedLines: InvoiceReadinessLine[] = [];

      for (const line of rawLines) {
        const lineId = line.id || line.lineId;
        const lineColour = line.colourName || (line as any).colour || 'Standard';
        const colourLower = lineColour.trim().toLowerCase();

        // Calculate cumulative inward for this line
        let cumulativeInward = 0;
        matchingInwards.forEach((inEntry) => {
          if (inEntry.lines && inEntry.lines.length > 0) {
            inEntry.lines.forEach((l) => {
              if (
                (lineId && l.poLineId === lineId) ||
                (l.colourNameSnapshot || l.colour || '').trim().toLowerCase() === colourLower
              ) {
                cumulativeInward += Number(l.receivedQty) || 0;
              }
            });
          } else {
            cumulativeInward += Number(inEntry.totalQuantity) || inEntry.totalQtyByUnit?.piece || inEntry.totalQtyByUnit?.kg || inEntry.totalQtyByUnit?.meter || 0;
          }
        });

        // Calculate cumulative outward for this line
        let cumulativeOutward = 0;
        matchingOutwards.forEach((outEntry) => {
          if (outEntry.lines && outEntry.lines.length > 0) {
            outEntry.lines.forEach((l) => {
              if (
                (lineId && l.poLineId === lineId) ||
                (l.colourNameSnapshot || l.colour || '').trim().toLowerCase() === colourLower
              ) {
                cumulativeOutward += Number(l.dispatchQty) || 0;
              }
            });
          } else {
            cumulativeOutward += Number(outEntry.totalQuantity) || outEntry.totalQtyByUnit?.piece || outEntry.totalQtyByUnit?.kg || outEntry.totalQtyByUnit?.meter || 0;
          }
        });

        const orderedQty = round2(Number(line.quantity) || 0);
        cumulativeInward = round2(cumulativeInward);
        cumulativeOutward = round2(cumulativeOutward);
        const orderedVsInwardDiff = round2(orderedQty - cumulativeInward);
        const balanceQty = round2(cumulativeInward - cumulativeOutward);

        const candidateApprovals = [
          ...(approvalsByKey.get(lineId) || []),
          ...(approvalsByKey.get(`${poKeyId}:::${colourLower}`) || []),
          ...(approvalsByKey.get(`${poKeyNum}:::${colourLower}`) || [])
        ];
        const lineApprovalsMap = new Map<string, InvoiceApprovalRecord>();
        candidateApprovals.forEach((app) => {
          lineApprovalsMap.set(app.approvalId, app);
        });
        const lineApprovals = Array.from(lineApprovalsMap.values());

        const pendingApprovals = lineApprovals.filter((a) => a.status === 'approved' && !a.invoiceId);
        const invoicedApprovals = lineApprovals.filter((a) => a.status === 'invoiced' || Boolean(a.invoiceId));
        const uncountedApprovalQty = invoicedApprovals
          .filter((a) => !a.invoiceId || !activeInvoiceIds.has(a.invoiceId))
          .reduce((sum, a) => sum + (Number(a.approvedQuantity) || 0), 0);

        const directInvoicedQty =
          invoicedFromInvoicesByLineId.get(lineId) ??
          invoicedFromInvoicesByPoCol.get(`${poKeyId}:::${colourLower}`) ??
          invoicedFromInvoicesByPoCol.get(`${poKeyNum}:::${colourLower}`) ??
          0;

        const previouslyInvoicedQty = round2(directInvoicedQty + uncountedApprovalQty);
        const pendingApprovedQty = round2(
          pendingApprovals.reduce(
            (sum, a) => sum + (Number(a.approvedQuantity) || 0),
            0
          )
        );
        const isLineOrPoFinalized = Boolean(
          po.isFinalized ||
          po.status === 'Completed' ||
          finalizedPoIds.has(po.id) ||
          finalizedPoIds.has(poKeyId) ||
          invoicedApprovals.some((a) => Boolean(a.isFinalizedPO))
        );
        const readyForInvoiceQty = isLineOrPoFinalized
          ? 0
          : round2(Math.max(0, cumulativeOutward - previouslyInvoicedQty - pendingApprovedQty));
        const furtherToInvoiceQty = isLineOrPoFinalized
          ? 0
          : round2(Math.max(0, Math.max(orderedQty, cumulativeOutward) - previouslyInvoicedQty));

        const approvalRecord = pendingApprovals[0] || invoicedApprovals[0];
        const latestInvMeta =
          latestInvoiceByPoLine.get(lineId) ||
          latestInvoiceByPoLine.get(`${poKeyId}:::${colourLower}`) ||
          latestInvoiceByPoLine.get(`${poKeyNum}:::${colourLower}`);

        const isApprovedForInvoice = pendingApprovals.length > 0;
        const isInvoiced =
          (previouslyInvoicedQty > 0 &&
            !isApprovedForInvoice &&
            readyForInvoiceQty <= 0 &&
            (isLineOrPoFinalized ||
              previouslyInvoicedQty >= orderedQty ||
              (cumulativeInward > 0 &&
                Math.abs(cumulativeInward - cumulativeOutward) < 0.0001 &&
                previouslyInvoicedQty >= cumulativeOutward)));

        const isReadyForInvoice =
          !isLineOrPoFinalized &&
          cumulativeInward > 0 &&
          Math.abs(cumulativeInward - cumulativeOutward) < 0.0001 &&
          readyForInvoiceQty > 0;

        const isUnfinished = !isReadyForInvoice && !isApprovedForInvoice && !isInvoiced;

        const baseLine: InvoiceReadinessLine = {
          poId: po.id,
          poNumber: po.poNumber,
          customerPoNumber: po.customerPoNumber || null,
          styleNo: po.styleNo || po.styleNumber || 'N/A',
          itemName: po.itemName || 'Garments',
          companyId,
          companyName,
          poLineId: lineId,
          colour: lineColour,
          colourCode: line.colourCode || null,
          processType: line.processType || 'Standard Process',
          unit: line.unit || 'piece',
          orderedQty,
          rate: Number(line.rate) || 0,
          rateBasis: (String(line.rateBasis || '').toLowerCase().includes('kg')
            ? 'per_kg'
            : String(line.rateBasis || '').toLowerCase().includes('meter')
              ? 'per_meter'
              : 'per_piece') as RateBasis,
          hsnNo: (line as any).hsnNo,
          cumulativeInward,
          orderedVsInwardDiff,
          cumulativeOutward,
          balanceQty,
          isReadyForInvoice,
          isApprovedForInvoice,
          isInvoiced,
          isUnfinished,
          previouslyInvoicedQty,
          pendingApprovedQty,
          readyForInvoiceQty,
          furtherToInvoiceQty,
          isFinalizedPO: isLineOrPoFinalized,
          approvalId: approvalRecord?.approvalId,
          approvedAt: approvalRecord?.approvedAt,
          approvedByName: approvalRecord?.approvedByName,
          invoiceId: approvalRecord?.invoiceId || latestInvMeta?.invoiceId,
          invoiceNo: approvalRecord?.invoiceNo || latestInvMeta?.invoiceNo
        };

        poLines.push(baseLine);

        pendingApprovals.forEach((pa) => {
          approvedLines.push({
            ...baseLine,
            isApprovedForInvoice: true,
            pendingApprovedQty: round2(Number(pa.approvedQuantity) || 0),
            previouslyInvoicedQty,
            readyForInvoiceQty,
            isFinalizedPO: Boolean(pa.isFinalizedPO),
            approvalId: pa.approvalId,
            approvedAt: pa.approvedAt,
            approvedByName: pa.approvedByName
          });
        });
      }

      const eligibleLines = poLines.filter((l) => l.isReadyForInvoice);
      const unfinishedLines = poLines.filter((l) => l.isUnfinished);

      // Compute whether this PO has un-invoiced Inward & Outward DCs that can match Inward === Outward per colour
      const isPoClosedOrFinalized = Boolean(
        po.isFinalized ||
        po.status === 'Completed' ||
        po.status === 'Cancelled' ||
        finalizedPoIds.has(po.id) ||
        finalizedPoIds.has(poKeyId)
      );

      let hasEligibleUninvoicedDCs = false;
      if (!isPoClosedOrFinalized) {
        if (eligibleLines.length > 0) {
          hasEligibleUninvoicedDCs = true;
        } else {
          const unconsumedInwByCol = new Map<string, number[]>();
          const unconsumedOutByCol = new Map<string, number[]>();

          matchingInwards.forEach((inEntry) => {
            if (inEntry.lines && inEntry.lines.length > 0) {
              inEntry.lines.forEach((l) => {
                const rowId = `${inEntry.id}_${(l as any).inwardLineId || l.poLineId}`;
                if (consumedInwardIdsGlobal.has(rowId) || consumedInwardIdsGlobal.has(inEntry.id)) return;
                const q = round2(Number(l.receivedQty) || 0);
                if (q <= 0) return;
                const col = (l.colourNameSnapshot || l.colour || 'Standard').trim().toLowerCase();
                if (!unconsumedInwByCol.has(col)) unconsumedInwByCol.set(col, []);
                unconsumedInwByCol.get(col)!.push(q);
              });
            }
          });

          matchingOutwards.forEach((outEntry) => {
            if (outEntry.lines && outEntry.lines.length > 0) {
              outEntry.lines.forEach((l) => {
                const rowId = `${outEntry.id}_${(l as any).outwardLineId || l.poLineId}`;
                if (consumedOutwardIdsGlobal.has(rowId) || consumedOutwardIdsGlobal.has(outEntry.id)) return;
                const q = round2(Number(l.dispatchQty) || 0);
                if (q <= 0) return;
                const col = (l.colourNameSnapshot || l.colour || 'Standard').trim().toLowerCase();
                if (!unconsumedOutByCol.has(col)) unconsumedOutByCol.set(col, []);
                unconsumedOutByCol.get(col)!.push(q);
              });
            }
          });

          const collectSubsetSums = (vals: number[]): Set<number> => {
            let sums = new Set<number>([0]);
            const capped = vals.slice(0, 14);
            for (const v of capped) {
              const cents = Math.round(v * 100);
              const next = new Set<number>(sums);
              sums.forEach((s) => next.add(s + cents));
              sums = next;
              if (sums.size > 4000) break;
            }
            sums.delete(0);
            return sums;
          };

          for (const [col, inwVals] of unconsumedInwByCol.entries()) {
            const outVals = unconsumedOutByCol.get(col);
            if (!outVals || outVals.length === 0) continue;
            const totalInwCents = Math.round(inwVals.reduce((s, x) => s + x, 0) * 100);
            const totalOutCents = Math.round(outVals.reduce((s, x) => s + x, 0) * 100);
            if (totalInwCents > 0 && totalInwCents === totalOutCents) {
              hasEligibleUninvoicedDCs = true;
              break;
            }
            const inwSums = collectSubsetSums(inwVals);
            const outSums = collectSubsetSums(outVals);
            for (const val of inwSums) {
              if (outSums.has(val)) {
                hasEligibleUninvoicedDCs = true;
                break;
              }
            }
            if (hasEligibleUninvoicedDCs) break;
          }
        }
      }

      const hasReportActivity = poLines.some(
        (l) =>
          l.orderedQty > 0 ||
          l.cumulativeInward > 0 ||
          l.cumulativeOutward > 0 ||
          (l.previouslyInvoicedQty || 0) > 0
      );

      // Include all active/invoiced POs when building Invoice Report; otherwise only eligible/approved POs
      if (filters?.includeAllForReport ? hasReportActivity : (eligibleLines.length > 0 || approvedLines.length > 0)) {
        groups.push({
          poId: po.id,
          poNumber: po.poNumber,
          customerPoNumber: po.customerPoNumber || null,
          styleNo: po.styleNo || po.styleNumber || 'N/A',
          itemName: po.itemName || 'Garments',
          companyId,
          companyName,
          lines: poLines,
          eligibleLines,
          approvedLines,
          unfinishedLines,
          hasEligibleUninvoicedDCs,
          hasMultipleColours: poLines.length > 1,
          latestActivityAt: po.orderDate || po.createdAt
        });
      }
    }

    // Sort: POs with highest eligible lines count first, then by date
    groups.sort((a, b) => {
      if (b.eligibleLines.length !== a.eligibleLines.length) {
        return b.eligibleLines.length - a.eligibleLines.length;
      }
      return (b.latestActivityAt || '').localeCompare(a.latestActivityAt || '');
    });

    return groups;
  }

  /**
   * Retrieves all Statement colour lines approved for invoicing that have not yet been invoiced
   */
  static async getInvoiceEligibleItems(
    filters?: { companyId?: string; poNumber?: string; styleNo?: string },
    isDemo: boolean = false
  ): Promise<InvoiceEligibleItem[]> {
    // 1. Fetch approvals from Statement module and POs in parallel
    const [approvals, poResult] = await Promise.all([
      StatementService.getInvoiceApprovals(filters?.companyId, isDemo),
      POService.getPurchaseOrders({}, { page: 1, pageSize: 500 }, isDemo)
    ]);

    // Filter to only approved lines (not yet invoiced)
    const approvedLines = approvals.filter(
      (a) => a.status === 'approved' && (!a.invoiceId || a.invoiceId.trim() === '')
    );

    if (approvedLines.length === 0) {
      return [];
    }

    const pos = poResult.pos || [];

    // 2. Precompute previously invoiced totals per line/colour from invoiced approvals
    const invoicedApprovals = approvals.filter(
      (a) => a.status !== 'cancelled' && (a.status === 'invoiced' || Boolean(a.invoiceId))
    );

    // 3. Map into InvoiceEligibleItem with deduplication by approvalId (supports multiple partial batches)
    const eligible: InvoiceEligibleItem[] = [];
    const seenApprovalIds = new Set<string>();

    for (const app of approvedLines) {
      if (app.approvalId && seenApprovalIds.has(app.approvalId)) {
        continue;
      }
      if (app.approvalId) seenApprovalIds.add(app.approvalId);

      const po = pos.find((p) => p.id === app.purchaseOrderId || p.poNumber === app.poNumber);
      const poLine = po?.lines?.find((l) => l.lineId === app.poColourLineId)
                  || po?.colourLines?.find((l) => l.lineId === app.poColourLineId)
                  || po?.lines?.find((l) => (l.colourName || '').toLowerCase() === (app.colourName || '').toLowerCase())
                  || po?.colourLines?.find((l) => (l.colourName || '').toLowerCase() === (app.colourName || '').toLowerCase());

      const hsnSac = (app as any).hsnNo || poLine?.hsnNo || (poLine as any)?.hsnNo || '998821';

      const rateBasis: RateBasis =
        (poLine as any)?.rateBasis || (app as any).rateBasis || ((po as any)?.rateBasis as RateBasis) || 'per_piece';
      const washType = (poLine as any)?.processType || (po as any)?.processType || 'Standard Wash';
      const processCategory = (po as any)?.processCategory || 'washing';

      const rate = safeRound(Number(app.rate || poLine?.rate || 0), 2);
      const approvedQuantity = round2(Number(app.approvedQuantity || 0));
      const appColourLower = (app.colourName || '').trim().toLowerCase();
      const previouslyInvoicedQty = round2(
        invoicedApprovals
          .filter(
            (invApp) =>
              (app.poColourLineId && invApp.poColourLineId === app.poColourLineId) ||
              (invApp.purchaseOrderId === app.purchaseOrderId &&
                (invApp.colourName || '').trim().toLowerCase() === appColourLower)
          )
          .reduce((sum, invApp) => sum + (Number(invApp.approvedQuantity) || 0), 0)
      );
      const remainingApprovedQty = approvedQuantity;

      const estimatedTaxableAmount = calculateLineAmount(
        remainingApprovedQty,
        rate,
        rateBasis,
        (app as any).billableWeightKg
      );

      // Apply optional secondary filters
      if (filters?.poNumber && app.poNumber.toLowerCase() !== filters.poNumber.toLowerCase()) {
        continue;
      }
      if (filters?.styleNo && app.styleNo.toLowerCase() !== filters.styleNo.toLowerCase()) {
        continue;
      }

      eligible.push({
        approvalId: app.approvalId,
        poLineId: app.poColourLineId,
        companyId: app.companyId,
        companyName: app.companyName,
        poId: app.purchaseOrderId,
        poNumber: app.poNumber,
        customerPoNumber: po?.customerPoNumber || null,
        woNumber: po?.customerPoNumber || null,
        styleNo: app.styleNo,
        itemName: app.itemName,
        colour: app.colourName,
        processCategory,
        washType,
        hsnSac,
        hsnNo: hsnSac,
        approvedQuantity,
        previouslyInvoicedQty,
        remainingApprovedQty,
        unit: app.unit || 'piece',
        rate,
        rateBasis,
        billableWeightKg: (app as any).billableWeightKg,
        estimatedTaxableAmount,
        approvedAt: app.approvedAt,
        approvedByName: app.approvedByName,
        approvalStatus: app.status
      });
    }

    return eligible;
  }

  /**
   * Creates an unfinalized Invoice Draft from selected approved colour line items
   * Supports passing pre-fetched eligible items to eliminate redundant queries
   */
  static async createInvoiceDraft(
    selectedApprovalIds: string[],
    user: { uid: string; displayName?: string },
    isDemo: boolean = false,
    preloadedItems?: InvoiceEligibleItem[],
    options?: { isWithoutGst?: boolean; gstType?: 'with_gst' | 'without_gst' }
  ): Promise<Invoice> {
    if (!selectedApprovalIds || selectedApprovalIds.length === 0) {
      throw new Error('Please select at least one approved colour line item to generate an invoice.');
    }

    // 1. Fetch or use preloaded eligible items
    let selectedItems: InvoiceEligibleItem[] = [];
    if (preloadedItems && preloadedItems.length > 0) {
      selectedItems = preloadedItems.filter((item) => selectedApprovalIds.includes(item.approvalId));
    }
    if (selectedItems.length === 0) {
      const allEligible = await this.getInvoiceEligibleItems(undefined, isDemo);
      selectedItems = allEligible.filter((item) => selectedApprovalIds.includes(item.approvalId));
    }

    if (selectedItems.length === 0) {
      throw new Error('None of the selected items were found or they are no longer eligible for invoicing.');
    }

    // 2. Validate single customer consistency
    const companyId = selectedItems[0].companyId;
    const isSingleCompany = selectedItems.every((item) => item.companyId === companyId);
    if (!isSingleCompany) {
      throw new Error('All selected colour lines must belong to the same customer/company.');
    }

    // 3. Load Customer details & settings in parallel
    const [vendorsResult, settings] = await Promise.all([
      VendorService.getVendors({}, { page: 1, pageSize: 500 }, isDemo),
      InvoiceSettingsService.getSettings(isDemo)
    ]);

    const customer = vendorsResult.vendors?.find((v) => v.id === companyId || v.vendorId === companyId);

    const customerAddress =
      typeof customer?.address === 'object'
        ? `${customer.address.addressLine1 || ''} ${customer.address.addressLine2 || ''}`.trim()
        : customer?.address || 'Registered Address';

    const customerCity =
      typeof customer?.address === 'object' ? customer.address.city || '' : (customer as any)?.city || 'Chennai';
    const customerState =
      typeof customer?.address === 'object'
        ? customer.address.state || 'Tamil Nadu'
        : (customer as any)?.state || 'Tamil Nadu';
    const customerStateCode =
      typeof customer?.address === 'object'
        ? customer.address.gstStateCode || '33'
        : (customer as any)?.stateCode || '33';
    const customerGstin = customer?.taxDetails?.gstin || (customer as any)?.gstin || '33AAACA1234A1Z5';
    const customerPan = customer?.taxDetails?.pan || (customer as any)?.pan || '';

    // 5. Determine Intra-State vs Inter-State supply
    const isIntraState = isIntraStateSupply(customerStateCode, customerState, settings.stateCode);
    const isWithoutGstOption = Boolean(options?.isWithoutGst || options?.gstType === 'without_gst');

    // 6. Build Invoice Lines
    let subtotal = 0;
    const lines: InvoiceLine[] = selectedItems.map((item, idx) => {
      const cleanQty = round2(item.remainingApprovedQty);
      const cleanRate = safeRound(item.rate, 2);
      const cleanWeight =
        item.billableWeightKg !== undefined ? round2(item.billableWeightKg) : undefined;
      const lineTaxable = calculateLineAmount(
        cleanQty,
        cleanRate,
        item.rateBasis,
        cleanWeight
      );
      subtotal = safeRound(subtotal + lineTaxable, 2);

      let cgstRate = 0;
      let cgstAmount = 0;
      let sgstRate = 0;
      let sgstAmount = 0;
      let igstRate = 0;
      let igstAmount = 0;

      if (!isWithoutGstOption) {
        if (isIntraState) {
          cgstRate = settings.defaultCgstRate;
          sgstRate = settings.defaultSgstRate;
          cgstAmount = safeRound(lineTaxable * (cgstRate / 100), 2);
          sgstAmount = safeRound(lineTaxable * (sgstRate / 100), 2);
        } else {
          igstRate = settings.defaultIgstRate;
          igstAmount = safeRound(lineTaxable * (igstRate / 100), 2);
        }
      }

      return {
        lineId: `line_${Date.now()}_${idx}`,
        sourcePoLineId: item.poLineId,
        purchaseOrderId: item.poId,
        poNumber: item.poNumber,
        statementApprovalId: item.approvalId,
        styleNoSnapshot: item.styleNo,
        itemNameSnapshot: item.itemName,
        colourSnapshot: item.colour,
        processCategorySnapshot: item.processCategory,
        washTypeSnapshot: item.washType,
        description: `Textile processing – ${item.washType} – Style ${item.styleNo} – Colour ${item.colour}`,
        hsnSac: item.hsnSac || (item as any).hsnNo || settings.defaultHsnSacCode || '998821',
        colour: item.colour,
        process: item.washType,
        qty: round2(item.remainingApprovedQty),
        quantity: round2(item.remainingApprovedQty),
        unit: item.unit,
        rateBasis: item.rateBasis,
        rate: safeRound(item.rate, 2),
        billableWeightKg: item.billableWeightKg !== undefined ? round2(item.billableWeightKg) : undefined,
        amount: lineTaxable,
        taxableAmount: lineTaxable,
        cgstRate,
        cgstAmount,
        sgstRate,
        sgstAmount,
        igstRate,
        igstAmount,
        lineTotal: safeRound(lineTaxable + cgstAmount + sgstAmount + igstAmount, 2)
      };
    });

    // 7. Calculate Invoice Totals
    const taxTotals = isWithoutGstOption
      ? {
          subtotal,
          taxableAmount: subtotal,
          cgstRate: 0,
          cgstAmount: 0,
          sgstRate: 0,
          sgstAmount: 0,
          igstRate: 0,
          igstAmount: 0,
          roundOff: 0,
          finalTotal: subtotal
        }
      : calculateInvoiceTaxes(subtotal, {
          isIntraState,
          cgstRate: settings.defaultCgstRate,
          sgstRate: settings.defaultSgstRate,
          igstRate: settings.defaultIgstRate
        });

    const now = new Date();
    const financialYear = getFinancialYear(now);
    const tempId = `draft_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;

    const draftInvoice: Invoice = {
      id: tempId,
      invoiceId: tempId,
      invoiceNo: `DRAFT/${financialYear}/${String(Math.floor(1000 + Math.random() * 9000))}`,
      financialYear,
      invoiceDate: now.toISOString().split('T')[0],
      poNumber: selectedItems[0].poNumber,
      poNumbers: Array.from(new Set(selectedItems.map((s) => s.poNumber))),
      purchaseOrderIds: Array.from(new Set(selectedItems.map((s) => s.poId))),
      customerPoNumber: selectedItems.find((s) => s.customerPoNumber)?.customerPoNumber || null,
      woNumber: selectedItems.find((s) => s.customerPoNumber)?.customerPoNumber || null,
      styleNo: selectedItems[0].styleNo,
      styleNumbers: Array.from(new Set(selectedItems.map((s) => s.styleNo))),
      customerId: companyId,
      companyId,
      customerSnapshot: {
        companyName: customer?.companyName || selectedItems[0].companyName,
        address: customerAddress,
        city: customerCity,
        state: customerState,
        stateCode: customerStateCode,
        gstin: customerGstin,
        pan: customerPan,
        phone: (customer?.communication as any)?.phone || (customer?.communication as any)?.primaryPhone,
        email: (customer?.communication as any)?.email || (customer?.communication as any)?.primaryEmail
      },
      issuerSnapshot: {
        companyName: settings.companyName,
        tagline: settings.tagline,
        addressLine1: settings.addressLine1,
        addressLine2: settings.addressLine2,
        city: settings.city,
        state: settings.state,
        stateCode: settings.stateCode,
        pincode: settings.pincode,
        tin: settings.tin,
        cst: settings.cst,
        gstin: settings.gstin,
        pan: settings.pan,
        phone: settings.phone,
        email: settings.email
      },
      lines,
      currency: 'INR',
      subtotal: taxTotals.subtotal,
      taxableAmount: taxTotals.taxableAmount,
      discountAmount: 0,
      cgstRate: taxTotals.cgstRate,
      totalCgst: taxTotals.cgstAmount,
      sgstRate: taxTotals.sgstRate,
      totalSgst: taxTotals.sgstAmount,
      igstRate: taxTotals.igstRate,
      totalIgst: taxTotals.igstAmount,
      otherCharges: 0,
      roundOff: taxTotals.roundOff,
      finalTotal: taxTotals.finalTotal,
      grandTotal: taxTotals.finalTotal,
      amountInWords: convertNumberToIndianWords(taxTotals.finalTotal),
      isWithoutGst: isWithoutGstOption,
      gstType: isWithoutGstOption ? 'without_gst' : 'with_gst',
      isFirebaseOnly: isWithoutGstOption,
      bankDetailsSnapshot: {
        bankName: settings.bankName,
        accountName: settings.accountName,
        accountNumber: settings.accountNumber,
        ifscCode: settings.ifscCode,
        branch: settings.bankBranch,
        upiId: settings.upiId
      },
      declarationSnapshot: settings.declaration,
      termsAndConditions: settings.termsAndConditions,
      status: 'draft',
      createdAt: now.toISOString(),
      createdBy: user.uid,
      createdByName: user.displayName || 'Authorized User'
    };

    return draftInvoice;
  }

  /**
   * Builds a draft Invoice directly from selected Inward & Outward DC rows in Section 1: Generate Invoice
   * Supports Partial vs Finalized PO flag, With GST (9%+9% SGST/CGST or 18% IGST or custom %) vs Without GST,
   * and attaches consumed Inward/Outward row IDs + Statement PDF snapshot.
   */
  static async createDirectInvoiceDraft(params: {
    po: any;
    companyId: string;
    companyName: string;
    selectedInwards: StatementInwardRow[];
    selectedOutwards: StatementOutwardRow[];
    invoiceScope: 'partial' | 'finalized';
    gstMode: 'with_gst' | 'without_gst';
    gstSupplyType: 'state' | 'igst';
    cgstRate: number;
    sgstRate: number;
    igstRate: number;
    customTaxEnabled?: boolean;
    enableRoundOff?: boolean;
    invoiceNo: string;
    invoiceDate: string;
    paymentTerms: string;
    user: { uid: string; displayName?: string };
    isDemo?: boolean;
  }): Promise<Invoice> {
    const {
      po,
      companyId,
      companyName,
      selectedInwards,
      selectedOutwards,
      invoiceScope,
      gstMode,
      gstSupplyType,
      cgstRate,
      sgstRate,
      igstRate,
      customTaxEnabled = false,
      enableRoundOff = true,
      invoiceNo,
      invoiceDate,
      paymentTerms,
      user,
      isDemo = false
    } = params;

    if (!selectedInwards.length || !selectedOutwards.length) {
      throw new Error('Select matching Inward and Outward entries first.');
    }

    const totalInward = round2(selectedInwards.reduce((s, r) => s + (Number(r.qtyReceived) || 0), 0));
    const totalOutward = round2(selectedOutwards.reduce((s, r) => s + (Number(r.qtyDispatched) || 0), 0));
    if (totalInward <= 0 || Math.abs(totalInward - totalOutward) > 0.0001) {
      throw new Error('Selected Inward and Outward quantities must match (Difference = 0).');
    }

    // Enforce per-colour equality: every selected colour must have Inward qty === Outward qty
    const inwByCol = new Map<string, number>();
    const outByCol = new Map<string, number>();
    const colLabelMap = new Map<string, string>();
    selectedInwards.forEach((r) => {
      const k = (r.colour || 'Standard').trim().toLowerCase();
      colLabelMap.set(k, (r.colour || 'Standard').trim());
      inwByCol.set(k, round2((inwByCol.get(k) || 0) + (Number(r.qtyReceived) || 0)));
    });
    selectedOutwards.forEach((r) => {
      const k = (r.colour || 'Standard').trim().toLowerCase();
      if (!colLabelMap.has(k)) colLabelMap.set(k, (r.colour || 'Standard').trim());
      outByCol.set(k, round2((outByCol.get(k) || 0) + (Number(r.qtyDispatched) || 0)));
    });
    const allColourKeys = new Set([...inwByCol.keys(), ...outByCol.keys()]);
    for (const k of allColourKeys) {
      const inwQty = inwByCol.get(k) || 0;
      const outQty = outByCol.get(k) || 0;
      if (inwQty <= 0 || outQty <= 0 || Math.abs(inwQty - outQty) > 0.0001) {
        const label = colLabelMap.get(k) || k;
        throw new Error(
          `Inward (${inwQty}) and Outward (${outQty}) must be equal for colour "${label}".`
        );
      }
    }

    const [vendorsResult, settings] = await Promise.all([
      VendorService.getVendors({}, { page: 1, pageSize: 500 }, isDemo),
      InvoiceSettingsService.getSettings(isDemo)
    ]);

    const customer = vendorsResult.vendors?.find(
      (v) => v.id === companyId || v.vendorId === companyId
    );

    const customerAddress =
      typeof customer?.address === 'object'
        ? `${customer.address.addressLine1 || ''} ${customer.address.addressLine2 || ''}`.trim()
        : (customer as any)?.address || 'Registered Address';

    const customerCity =
      typeof customer?.address === 'object' ? customer.address.city || '' : (customer as any)?.city || 'Chennai';
    const customerState =
      typeof customer?.address === 'object'
        ? customer.address.state || 'Tamil Nadu'
        : (customer as any)?.state || 'Tamil Nadu';
    const customerStateCode =
      typeof customer?.address === 'object'
        ? customer.address.gstStateCode || '33'
        : (customer as any)?.stateCode || '33';
    const customerGstin = customer?.taxDetails?.gstin || (customer as any)?.gstin || '33AAACA1234A1Z5';
    const customerPan = customer?.taxDetails?.pan || (customer as any)?.pan || '';

    const rawPoLines: any[] = po?.colourLines || po?.lines || [];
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

    // Group selected Outward rows by (poLineId || colour) so each colour bills at its PO line rate
    const groupedMap = new Map<
      string,
      { poLineId: string; colour: string; qty: number; unit: string; poLine: any }
    >();
    selectedOutwards.forEach((outRow) => {
      const colName = (outRow.colour || 'Standard').trim();
      const matchedLine = findPoLine(outRow.poLineId, colName);
      const resolvedPoLineId = matchedLine?.id || matchedLine?.lineId || outRow.poLineId || colName;
      const key = `${resolvedPoLineId}:::${colName.toLowerCase()}`;
      const existing = groupedMap.get(key);
      if (existing) {
        existing.qty = round2(existing.qty + (Number(outRow.qtyDispatched) || 0));
      } else {
        groupedMap.set(key, {
          poLineId: resolvedPoLineId,
          colour: matchedLine?.colourName || matchedLine?.colour || colName,
          qty: round2(Number(outRow.qtyDispatched) || 0),
          unit: matchedLine?.unit || outRow.unit || 'piece',
          poLine: matchedLine
        });
      }
    });

    const isWithoutGstOption = gstMode === 'without_gst';
    const isIntraState = gstSupplyType === 'state';
    const appliedCgstRate = !isWithoutGstOption && isIntraState ? safeRound(Number(cgstRate) || 0, 2) : 0;
    const appliedSgstRate = !isWithoutGstOption && isIntraState ? safeRound(Number(sgstRate) || 0, 2) : 0;
    const appliedIgstRate = !isWithoutGstOption && !isIntraState ? safeRound(Number(igstRate) || 0, 2) : 0;

    let subtotal = 0;
    const styleNo = po?.styleNo || po?.styleNumber || selectedOutwards[0]?.styleNo || selectedInwards[0]?.styleNo || 'N/A';
    const itemName = po?.itemName || 'Garments';
    const poNumber = po?.poNumber || selectedOutwards[0]?.poNumber || '';
    const poId = po?.id || po?.poId || selectedOutwards[0]?.poId || '';

    const lines: InvoiceLine[] = Array.from(groupedMap.values()).map((grp, idx) => {
      const rawBasis = String(grp.poLine?.rateBasis || grp.unit || '').toLowerCase();
      const rateBasis: RateBasis = rawBasis.includes('kg')
        ? 'per_kg'
        : rawBasis.includes('meter')
          ? 'per_meter'
          : 'per_piece';
      const cleanRate = safeRound(Number(grp.poLine?.rate) || 0, 2);
      const cleanQty = round2(grp.qty);
      const lineTaxable = calculateLineAmount(cleanQty, cleanRate, rateBasis);
      subtotal = safeRound(subtotal + lineTaxable, 2);

      const cgstAmount = safeRound(lineTaxable * (appliedCgstRate / 100), 2);
      const sgstAmount = safeRound(lineTaxable * (appliedSgstRate / 100), 2);
      const igstAmount = safeRound(lineTaxable * (appliedIgstRate / 100), 2);
      const washType = grp.poLine?.processType || 'Textile Processing';
      const hsnSac = grp.poLine?.hsnNo || settings.defaultHsnSacCode || '998821';

      return {
        lineId: `line_${Date.now()}_${idx}`,
        sourcePoLineId: grp.poLineId,
        purchaseOrderId: poId,
        poNumber,
        statementApprovalId: '',
        styleNoSnapshot: styleNo,
        itemNameSnapshot: itemName,
        colourSnapshot: grp.colour,
        processCategorySnapshot: washType,
        washTypeSnapshot: washType,
        description: `Textile processing – ${washType} – Style ${styleNo} – Colour ${grp.colour}`,
        hsnSac,
        colour: grp.colour,
        process: washType,
        qty: cleanQty,
        quantity: cleanQty,
        unit: grp.unit,
        rateBasis,
        rate: cleanRate,
        amount: lineTaxable,
        taxableAmount: lineTaxable,
        cgstRate: appliedCgstRate,
        cgstAmount,
        sgstRate: appliedSgstRate,
        sgstAmount,
        igstRate: appliedIgstRate,
        igstAmount,
        lineTotal: safeRound(lineTaxable + cgstAmount + sgstAmount + igstAmount, 2)
      };
    });

    const taxTotals = isWithoutGstOption
      ? (() => {
          const rounded = enableRoundOff ? Math.round(subtotal) : subtotal;
          const rOff = enableRoundOff ? safeRound(rounded - subtotal, 2) : 0;
          return {
            subtotal,
            taxableAmount: subtotal,
            cgstRate: 0,
            cgstAmount: 0,
            sgstRate: 0,
            sgstAmount: 0,
            igstRate: 0,
            igstAmount: 0,
            roundOff: rOff,
            finalTotal: rounded
          };
        })()
      : calculateInvoiceTaxes(subtotal, {
          isIntraState,
          cgstRate: appliedCgstRate,
          sgstRate: appliedSgstRate,
          igstRate: appliedIgstRate,
          enableRoundOff
        });

    const effectiveDate = invoiceDate || new Date().toISOString().split('T')[0];
    const financialYear = getFinancialYear(effectiveDate);
    const now = new Date();
    const tempId = `draft_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
    const cleanInvoiceNo = (invoiceNo || '').trim();
    const selectedColours = Array.from(
      new Set(
        [...selectedInwards.map((r) => r.colour), ...selectedOutwards.map((r) => r.colour)]
          .map((c) => (c || '').trim())
          .filter(Boolean)
      )
    );

    const draftInvoice: Invoice = {
      id: tempId,
      invoiceId: tempId,
      invoiceNo: cleanInvoiceNo,
      invoiceNumber: cleanInvoiceNo,
      financialYear,
      invoiceDate: effectiveDate,
      poNumber,
      poNumbers: poNumber ? [poNumber] : [],
      purchaseOrderIds: poId ? [poId] : [],
      customerPoNumber: po?.customerPoNumber || null,
      woNumber: po?.customerPoNumber || null,
      styleNo,
      styleNumbers: styleNo ? [styleNo] : [],
      customerId: companyId,
      companyId,
      customerSnapshot: {
        companyName: customer?.companyName || companyName,
        address: customerAddress,
        city: customerCity,
        state: customerState,
        stateCode: customerStateCode,
        gstin: customerGstin,
        pan: customerPan,
        phone: (customer?.communication as any)?.officePhone || (customer?.communication as any)?.phone || '',
        email: (customer?.communication as any)?.officialEmail || (customer?.communication as any)?.email || ''
      },
      issuerSnapshot: {
        companyName: settings.companyName,
        tagline: settings.tagline,
        addressLine1: settings.addressLine1,
        addressLine2: settings.addressLine2,
        city: settings.city,
        state: settings.state,
        stateCode: settings.stateCode,
        pincode: settings.pincode,
        tin: settings.tin || '',
        cst: settings.cst || '',
        gstin: settings.gstin,
        pan: settings.pan || '',
        phone: settings.phone,
        email: settings.email
      },
      lines,
      currency: 'INR',
      subtotal: taxTotals.subtotal,
      taxableAmount: taxTotals.taxableAmount,
      discountAmount: 0,
      cgstRate: taxTotals.cgstRate,
      totalCgst: taxTotals.cgstAmount,
      sgstRate: taxTotals.sgstRate,
      totalSgst: taxTotals.sgstAmount,
      igstRate: taxTotals.igstRate,
      totalIgst: taxTotals.igstAmount,
      otherCharges: 0,
      roundOff: taxTotals.roundOff,
      finalTotal: taxTotals.finalTotal,
      grandTotal: taxTotals.finalTotal,
      amountInWords: convertNumberToIndianWords(taxTotals.finalTotal),
      modeOfPayment: paymentTerms || 'Against Delivery / 30 Days',
      paymentTerms: paymentTerms || 'Against Delivery / 30 Days',
      isWithoutGst: isWithoutGstOption,
      gstType: isWithoutGstOption ? 'without_gst' : 'with_gst',
      isFirebaseOnly: isWithoutGstOption,
      invoiceScope,
      gstSupplyType: isWithoutGstOption ? 'none' : gstSupplyType,
      customTaxEnabled,
      consumedInwardIds: selectedInwards.map((r) => r.id),
      consumedOutwardIds: selectedOutwards.map((r) => r.id),
      statementSnapshot: JSON.parse(
        JSON.stringify({
          companyName: customer?.companyName || companyName,
          statementDate: effectiveDate,
          styleNo,
          poNumber,
          itemName,
          inwards: selectedInwards,
          outwards: selectedOutwards,
          selectedColours
        })
      ),
      bankDetailsSnapshot: {
        bankName: settings.bankName,
        accountName: settings.accountName,
        accountNumber: settings.accountNumber,
        ifscCode: settings.ifscCode,
        branch: settings.bankBranch,
        upiId: settings.upiId
      },
      declarationSnapshot: settings.declaration,
      termsAndConditions: settings.termsAndConditions,
      status: 'draft',
      createdAt: now.toISOString(),
      createdBy: user.uid,
      createdByName: user.displayName || 'Authorized User'
    };

    return draftInvoice;
  }

  /**
   * Read-only preview of the next invoice number without mutating Firestore/local counters.
   * Ensures editable Invoice No inputs pre-fill accurately without burning sequence numbers on cancel.
   */
  static async peekNextInvoiceNumber(
    financialYear: string,
    isDemo: boolean = false,
    isDomestic: boolean = false
  ): Promise<string> {
    const cfg = await NumberingSeriesService.getConfig(
      isDomestic ? 'invoice_domestic' : 'invoice_gst',
      isDemo
    );
    const seriesRegex = NumberingSeriesService.buildMatchRegex(cfg, { fy: financialYear });
    const counterDocId = isDomestic
      ? `invoice_domestic_${financialYear}`
      : `invoice_${financialYear}`;

    let minSeq = 0;
    try {
      const localExisting = getLocalInvoices();
      for (const inv of localExisting) {
        const m = (inv?.invoiceNo || inv?.invoiceNumber || '').trim().match(seriesRegex);
        if (m) minSeq = Math.max(minSeq, parseInt(m[1], 10) || 0);
      }
      if (!isDomestic && typeof localStorage !== 'undefined') {
        const smpRaw = localStorage.getItem('perla_sample_invoices_cache_v1');
        if (smpRaw) {
          const smpList = JSON.parse(smpRaw);
          if (Array.isArray(smpList)) {
            for (const s of smpList) {
              const m = (s?.invoiceNo || '').trim().match(seriesRegex);
              if (m) minSeq = Math.max(minSeq, parseInt(m[1], 10) || 0);
            }
          }
        }
      }
    } catch {}

    if (!isDemo) {
      try {
        const counterRef = doc(db, 'invoice_counters', counterDocId);
        const snap = await getDoc(counterRef);
        const current = snap.exists() ? (snap.data().currentSequence || 0) : 0;
        const next = Math.max(current, minSeq) + 1;
        return NumberingSeriesService.formatNumber(cfg, next, { fy: financialYear });
      } catch (err) {
        console.warn('Firestore peek invoice counter failed, falling back to local counter:', err);
      }
    }

    const key = isDomestic
      ? `perla_inv_domestic_counter_${financialYear}`
      : `perla_inv_counter_${financialYear}`;
    let currentLocal = 0;
    try {
      const stored = safeGetStorage(key);
      if (stored) currentLocal = parseInt(stored, 10) || 0;
    } catch {}
    const nextLocal = Math.max(currentLocal, minSeq) + 1;
    return NumberingSeriesService.formatNumber(cfg, nextLocal, { fy: financialYear });
  }

  /**
   * Generates next atomic unique invoice number for the given financial year
   */
  static async getNextInvoiceNumber(
    financialYear: string,
    isDemo: boolean = false,
    isDomestic: boolean = false
  ): Promise<string> {
    const cfg = await NumberingSeriesService.getConfig(
      isDomestic ? 'invoice_domestic' : 'invoice_gst',
      isDemo
    );
    const resolvedPrefix = NumberingSeriesService.resolveTokens(cfg.prefix, { fy: financialYear });
    const seriesLabel = resolvedPrefix.replace(/\/+$/, '');
    const seriesRegex = NumberingSeriesService.buildMatchRegex(cfg, { fy: financialYear });
    const counterDocId = isDomestic
      ? `invoice_domestic_${financialYear}`
      : `invoice_${financialYear}`;

    if (!isDemo) {
      try {
        let minSeq = 0;
        if (!isDomestic && typeof localStorage !== 'undefined') {
          try {
            const smpRaw = localStorage.getItem('perla_sample_invoices_cache_v1');
            if (smpRaw) {
              const smpList = JSON.parse(smpRaw);
              if (Array.isArray(smpList)) {
                for (const s of smpList) {
                  const m = (s?.invoiceNo || '').trim().match(seriesRegex);
                  if (m) minSeq = Math.max(minSeq, parseInt(m[1], 10) || 0);
                }
              }
            }
          } catch {}
        }

        const counterRef = doc(db, 'invoice_counters', counterDocId);
        const newCount = await runTransaction(db, async (txn) => {
          const snap = await txn.get(counterRef);
          let current = 0;
          if (snap.exists()) {
            current = snap.data().currentSequence || 0;
          }
          const next = Math.max(current, minSeq) + 1;
          txn.set(
            counterRef,
            { currentSequence: next, financialYear, series: seriesLabel, updatedAt: Timestamp.now() },
            { merge: true }
          );
          return next;
        });

        return NumberingSeriesService.formatNumber(cfg, newCount, { fy: financialYear });
      } catch (err) {
        console.warn('Firestore atomic invoice counter failed, falling back to local counter:', err);
      }
    }

    // Local sequence counter fallback
    const key = isDomestic
      ? `perla_inv_domestic_counter_${financialYear}`
      : `perla_inv_counter_${financialYear}`;
    let count = 1;
    try {
      const stored = safeGetStorage(key);
      if (stored) {
        count = parseInt(stored, 10) + 1;
      }
      safeSetStorage(key, count.toString());
    } catch (e) {
      count = getLocalInvoices().length + 1;
    }

    return NumberingSeriesService.formatNumber(cfg, count, { fy: financialYear });
  }

  /**
   * Finalizes an invoice draft:
   * 1. Revalidates eligibility to prevent duplicate invoicing
   * 2. Atomically consumes approved quantities from Statement module
   * 3. Allocates unique financial-year invoice number (e.g. PTP/2026-27/0001)
   * 4. Stores immutable finalized invoice snapshot
   * 5. Records audit log
   */
  static async finalizeInvoice(
    draftInvoice: Invoice,
    user: { uid: string; displayName?: string },
    isDemo: boolean = false
  ): Promise<Invoice> {
    const now = new Date();
    const financialYear = draftInvoice.financialYear || getFinancialYear(now);

    // 1. Allocate next sequence number if not already assigned a valid number
    const userChosenInvoiceNo =
      draftInvoice.invoiceNo &&
      !draftInvoice.invoiceNo.toLowerCase().includes('draft') &&
      !draftInvoice.invoiceNo.toLowerCase().includes('pending')
        ? draftInvoice.invoiceNo
        : null;

    const isWithoutGst = Boolean(
      draftInvoice.isWithoutGst ||
      draftInvoice.gstType === 'without_gst' ||
      (Number(draftInvoice.totalCgst) === 0 && Number(draftInvoice.totalSgst) === 0 && Number(draftInvoice.totalIgst) === 0 && Number(draftInvoice.cgstRate) === 0)
    );

    const finalInvoiceNo =
      userChosenInvoiceNo || (await this.getNextInvoiceNumber(financialYear, isDemo, isWithoutGst));
    const finalInvoiceId = `inv_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;

    // If user accepted or entered a numbered invoice in our configured series, ensure counter advances cleanly
    if (userChosenInvoiceNo) {
      const cfg = await NumberingSeriesService.getConfig(
        isWithoutGst ? 'invoice_domestic' : 'invoice_gst',
        isDemo
      );
      const seriesLabel = NumberingSeriesService.resolveTokens(cfg.prefix, { fy: financialYear }).replace(/\/+$/, '');
      const match = userChosenInvoiceNo
        .trim()
        .match(NumberingSeriesService.buildMatchRegex(cfg, { fy: financialYear }));
      if (match) {
        const usedSeq = parseInt(match[1], 10) || 0;
        if (usedSeq > 0) {
          const counterDocId = isWithoutGst
            ? `invoice_domestic_${financialYear}`
            : `invoice_${financialYear}`;
          if (!isDemo) {
            try {
              const counterRef = doc(db, 'invoice_counters', counterDocId);
              await runTransaction(db, async (txn) => {
                const snap = await txn.get(counterRef);
                const curr = snap.exists() ? (snap.data().currentSequence || 0) : 0;
                if (usedSeq > curr) {
                  txn.set(
                    counterRef,
                    { currentSequence: usedSeq, financialYear, series: seriesLabel, updatedAt: Timestamp.now() },
                    { merge: true }
                  );
                }
              });
            } catch {}
          }
          const key = isWithoutGst
            ? `perla_inv_domestic_counter_${financialYear}`
            : `perla_inv_counter_${financialYear}`;
          try {
            const currLocal = parseInt(safeGetStorage(key) || '0', 10) || 0;
            if (usedSeq > currLocal) safeSetStorage(key, String(usedSeq));
          } catch {}
        }
      }
    }

    const finalizedInvoice: Invoice = {
      ...draftInvoice,
      id: finalInvoiceId,
      invoiceId: finalInvoiceId,
      invoiceNo: finalInvoiceNo,
      invoiceNumber: finalInvoiceNo,
      invoiceDate: draftInvoice.invoiceDate || now.toISOString().split('T')[0],
      modeOfPayment: draftInvoice.modeOfPayment || draftInvoice.paymentTerms || 'Against Delivery / 30 Days',
      paymentTerms: draftInvoice.modeOfPayment || draftInvoice.paymentTerms || 'Against Delivery / 30 Days',
      isWithoutGst,
      gstType: isWithoutGst ? 'without_gst' : 'with_gst',
      isFirebaseOnly: isWithoutGst,
      cgstRate: isWithoutGst ? 0 : draftInvoice.cgstRate,
      totalCgst: isWithoutGst ? 0 : draftInvoice.totalCgst,
      sgstRate: isWithoutGst ? 0 : draftInvoice.sgstRate,
      totalSgst: isWithoutGst ? 0 : draftInvoice.totalSgst,
      igstRate: isWithoutGst ? 0 : draftInvoice.igstRate,
      totalIgst: isWithoutGst ? 0 : draftInvoice.totalIgst,
      roundOff: draftInvoice.roundOff ?? 0,
      finalTotal: draftInvoice.finalTotal ?? (Number(draftInvoice.subtotal) || 0),
      grandTotal: draftInvoice.grandTotal ?? draftInvoice.finalTotal ?? (Number(draftInvoice.subtotal) || 0),
      status: 'finalized',
      finalizedBy: user.uid,
      finalizedByName: user.displayName || 'Authorized User',
      finalizedAt: now.toISOString(),
      updatedAt: now.toISOString()
    };

    // 2. Persist to Firestore if not demo
    if (!isDemo) {
      try {
        const invDocRef = doc(db, 'invoices', finalInvoiceId);
        await setDoc(invDocRef, JSON.parse(JSON.stringify(finalizedInvoice)));

        // Subcollection: lines
        for (const line of finalizedInvoice.lines) {
          const lineDocRef = doc(db, 'invoices', finalInvoiceId, 'lines', line.lineId);
          await setDoc(
            lineDocRef,
            JSON.parse(
              JSON.stringify({
                ...line,
                invoiceId: finalInvoiceId,
                createdAt: now.toISOString()
              })
            )
          );
        }
      } catch (err) {
        console.warn('Failed to save finalized invoice in Firestore:', err);
      }
    }

    // 3. Mark approval lines as invoiced if linked to Statement approvals
    const approvalMappings = finalizedInvoice.lines
      .filter((l) => Boolean(l.statementApprovalId))
      .map((l) => ({
        poLineId: l.sourcePoLineId,
        approvalId: l.statementApprovalId
      }));
    if (approvalMappings.length > 0) {
      await StatementService.markApprovalsBatch(
        approvalMappings,
        finalInvoiceId,
        finalInvoiceNo,
        finalizedInvoice.invoiceDate,
        isDemo
      );
    }

    // 3b. If Finalized Invoice for the PO, mark PO completed and locked
    if (finalizedInvoice.invoiceScope === 'finalized' && finalizedInvoice.purchaseOrderIds?.length) {
      for (const poId of finalizedInvoice.purchaseOrderIds) {
        try {
          await POService.updatePurchaseOrder(
            poId,
            {
              status: 'Completed',
              isFinalized: true,
              finalizedAt: now.toISOString(),
              finalizedBy: user.uid,
              finalizedByName: user.displayName || 'Authorized User'
            },
            user,
            isDemo
          );
        } catch (err) {
          console.warn('Could not mark PO finalized after invoice submit:', err);
        }
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('perla:invoices-updated'));
    }

    // 4. Save to Local Storage cache
    const existing = getLocalInvoices().filter((inv) => inv.id !== draftInvoice.id);
    existing.unshift(finalizedInvoice);
    saveLocalInvoices(existing);

    // 5. Record Audit Log
    const auditLog: InvoiceAuditLog = {
      auditId: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      invoiceId: finalInvoiceId,
      invoiceNo: finalInvoiceNo,
      action: 'finalized',
      userId: user.uid,
      userName: user.displayName || 'Authorized User',
      timestamp: now.toISOString(),
      summary: `Invoice ${finalInvoiceNo} finalized for ${finalizedInvoice.customerSnapshot.companyName} (${formatCurrency(finalizedInvoice.finalTotal)})`,
      details: {
        totalAmount: finalizedInvoice.finalTotal,
        lineCount: finalizedInvoice.lines.length,
        customer: finalizedInvoice.customerSnapshot.companyName
      }
    };
    saveLocalAuditLog(auditLog);

    if (!isDemo) {
      try {
        const auditRef = doc(db, 'invoice_audit_logs', auditLog.auditId);
        await setDoc(auditRef, auditLog);
      } catch (e) {
        console.warn('Failed to write invoice audit log to Firestore:', e);
      }
    }

    return finalizedInvoice;
  }

  static getCachedInvoices(ttlMs: number = 45_000): Invoice[] | null {
    return queryCache.getCachedSync<Invoice[]>(INVOICES_CACHE_KEY, ttlMs);
  }

  static clearCache(): void {
    queryCache.invalidate('invoices:');
  }

  /**
   * Retrieves invoices with filtering and pagination
   */
  static async getInvoices(
    filters?: InvoiceFilterOptions,
    pagination: { page: number; pageSize: number } = { page: 1, pageSize: 20 },
    isDemo: boolean = false
  ): Promise<{ invoices: Invoice[]; totalCount: number }> {
    let list: Invoice[] = [];

    if (!isDemo) {
      try {
        list = await queryCache.getOrFetch(
          INVOICES_CACHE_KEY,
          async () => {
            let snap;
            try {
              const q = query(collection(db, 'invoices'), orderBy('createdAt', 'desc'));
              snap = await getDocs(q);
            } catch {
              snap = await getDocs(collection(db, 'invoices'));
            }

            const fetched = snap.docs.map((d) => {
              const data = d.data();
              return {
                ...data,
                id: d.id,
                invoiceId: data.invoiceId || d.id
              } as Invoice;
            });

            // In-memory sort chronologically descending
            fetched.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
            syncLocalInvoices(fetched);
            return fetched;
          },
          { ttlMs: 45_000 }
        );
      } catch (err) {
        // Genuine network/permission error only
        console.warn('Firestore getInvoices error, falling back to local storage cache:', err);
        list = getLocalInvoices();
      }
    } else {
      list = getLocalInvoices();
    }

    // Apply Filters
    let filtered = [...list];

    if (filters?.searchQuery) {
      const q = filters.searchQuery.toLowerCase().trim();
      filtered = filtered.filter(
        (inv) =>
          inv.invoiceNo?.toLowerCase().includes(q) ||
          inv.customerSnapshot?.companyName?.toLowerCase().includes(q) ||
          inv.poNumber?.toLowerCase().includes(q) ||
          inv.styleNo?.toLowerCase().includes(q)
      );
    }

    if (filters?.companyId) {
      filtered = filtered.filter(
        (inv) => inv.customerId === filters.companyId || inv.companyId === filters.companyId
      );
    }

    if (filters?.poNumber) {
      filtered = filtered.filter(
        (inv) =>
          inv.poNumber?.toLowerCase() === filters.poNumber?.toLowerCase() ||
          inv.poNumbers?.some((p) => p.toLowerCase() === filters.poNumber?.toLowerCase())
      );
    }

    if (filters?.styleNo) {
      filtered = filtered.filter(
        (inv) =>
          inv.styleNo?.toLowerCase() === filters.styleNo?.toLowerCase() ||
          inv.styleNumbers?.some((s) => s.toLowerCase() === filters.styleNo?.toLowerCase())
      );
    }

    if (filters?.status && filters.status !== 'all') {
      filtered = filtered.filter((inv) => inv.status.toLowerCase() === filters.status?.toLowerCase());
    }

    if (filters?.startDate) {
      filtered = filtered.filter((inv) => inv.invoiceDate >= filters.startDate!);
    }

    if (filters?.endDate) {
      filtered = filtered.filter((inv) => inv.invoiceDate <= filters.endDate!);
    }

    const totalCount = filtered.length;
    const startIndex = (pagination.page - 1) * pagination.pageSize;
    const paginated = filtered.slice(startIndex, startIndex + pagination.pageSize);

    return { invoices: paginated, totalCount };
  }

  /**
   * Retrieves single invoice by ID
   */
  static async getInvoiceById(invoiceId: string, isDemo: boolean = false): Promise<Invoice | null> {
    if (!isDemo) {
      try {
        const docRef = doc(db, 'invoices', invoiceId);
        const snap = await getDoc(docRef);
        if (snap.exists()) {
          return snap.data() as Invoice;
        }
      } catch (e) {
        console.warn('Failed to fetch invoice from Firestore:', e);
      }
      return null;
    }

    const local = getLocalInvoices().find((inv) => inv.id === invoiceId || inv.invoiceId === invoiceId);
    return local || null;
  }

  /**
   * Cancels an invoice without deleting historical records
   */
  static async cancelInvoice(
    invoiceId: string,
    reason: string,
    user: { uid: string; displayName?: string },
    isDemo: boolean = false
  ): Promise<Invoice> {
    if (!reason || reason.trim() === '') {
      throw new Error('A cancellation reason is required to cancel an invoice.');
    }

    const target = await this.getInvoiceById(invoiceId, isDemo);
    if (!target) {
      throw new Error(`Invoice with ID ${invoiceId} not found.`);
    }

    if (target.status === 'cancelled' || target.status === 'Cancelled') {
      throw new Error('This invoice has already been cancelled.');
    }

    const now = new Date().toISOString();
    const updatedInvoice: Invoice = {
      ...target,
      status: 'cancelled',
      cancelledBy: user.uid,
      cancelledByName: user.displayName || 'Authorized User',
      cancelledAt: now,
      cancellationReason: reason,
      updatedAt: now
    };

    if (!isDemo) {
      try {
        const docRef = doc(db, 'invoices', invoiceId);
        await updateDoc(docRef, {
          status: 'cancelled',
          cancelledBy: user.uid,
          cancelledByName: user.displayName || 'Authorized User',
          cancelledAt: now,
          cancellationReason: reason,
          updatedAt: now
        });
      } catch (err) {
        console.warn('Failed to update cancelled invoice status in Firestore:', err);
      }
    }

    // Update local storage cache
    const current = getLocalInvoices().map((inv) => (inv.id === invoiceId ? updatedInvoice : inv));
    saveLocalInvoices(current);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('perla:invoices-updated'));
    }

    // Record audit log
    const auditLog: InvoiceAuditLog = {
      auditId: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      invoiceId,
      invoiceNo: target.invoiceNo,
      action: 'cancelled',
      userId: user.uid,
      userName: user.displayName || 'Authorized User',
      timestamp: now,
      summary: `Invoice ${target.invoiceNo} cancelled by ${user.displayName || 'Authorized User'}. Reason: ${reason}`
    };
    saveLocalAuditLog(auditLog);

    return updatedInvoice;
  }

  /**
   * Revokes an invoice (Admin only, password-protected):
   * - Reverts linked Statement approval records back to 'approved' (ready for invoice generation)
   * - Removes the invoice and its line subcollection from Firestore & local cache
   * - Dispatches 'perla:invoices-updated' so PO locks refresh
   */
  static async revokeInvoice(
    invoiceId: string,
    user: { uid: string; displayName?: string },
    isDemo: boolean = false
  ): Promise<Invoice> {
    const target = await this.getInvoiceById(invoiceId, isDemo);
    if (!target) {
      throw new Error(`Invoice with ID ${invoiceId} not found.`);
    }

    const approvalIds = (target.lines || [])
      .map((l) => l.statementApprovalId)
      .filter((id): id is string => Boolean(id));

    // 1. Revert Statement approval records back to 'approved'
    await StatementService.revertApprovalsForInvoice(invoiceId, approvalIds, isDemo);

    // 2. Delete from Firestore (subcollection lines + invoice doc)
    if (!isDemo) {
      try {
        const linesSnap = await getDocs(collection(db, 'invoices', invoiceId, 'lines'));
        await Promise.all(linesSnap.docs.map((d) => deleteDoc(d.ref)));
        await deleteDoc(doc(db, 'invoices', invoiceId));
      } catch (err) {
        console.warn('Failed to delete revoked invoice from Firestore:', err);
        throw new Error('Failed to remove invoice from database. Please try again.');
      }
    }

    // 3. Remove from local storage cache
    const remaining = getLocalInvoices().filter((inv) => inv.id !== invoiceId && inv.invoiceId !== invoiceId);
    saveLocalInvoices(remaining);

    // 3b. If this was a finalized-PO invoice, unlock PO if no other active finalized invoice covers it
    if (target.invoiceScope === 'finalized' && target.purchaseOrderIds?.length) {
      for (const poId of target.purchaseOrderIds) {
        const stillFinalized = remaining.some(
          (inv) =>
            inv.status !== 'cancelled' &&
            inv.invoiceScope === 'finalized' &&
            inv.purchaseOrderIds?.includes(poId)
        );
        if (!stillFinalized) {
          try {
            await POService.updatePurchaseOrder(poId, { isFinalized: false, status: 'In Progress' }, user, isDemo);
          } catch (err) {
            console.warn('Could not unlock PO on invoice revoke:', err);
          }
        }
      }
    }

    // 4. Notify listeners (e.g. POLockService)
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('perla:invoices-updated'));
    }

    // 5. Record audit log
    const now = new Date().toISOString();
    saveLocalAuditLog({
      auditId: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      invoiceId,
      invoiceNo: target.invoiceNo,
      action: 'revoked',
      userId: user.uid,
      userName: user.displayName || 'Admin User',
      timestamp: now,
      summary: `Invoice ${target.invoiceNo} revoked by ${user.displayName || 'Admin User'}`
    });

    return target;
  }

  /**
   * Updates an existing invoice with new data (Admin only)
   * Persists to Firestore database and local cache
   */
  static async updateInvoice(
    invoice: Invoice,
    user: { uid: string; displayName?: string },
    isDemo: boolean = false
  ): Promise<Invoice> {
    const now = new Date().toISOString();
    const updatedInvoice: Invoice = {
      ...invoice,
      updatedAt: now
    };

    // 1. Persist to Firestore database if not demo mode
    if (!isDemo) {
      try {
        const invDocRef = doc(db, 'invoices', invoice.id);
        await setDoc(invDocRef, updatedInvoice, { merge: true });

        // Update lines subcollection
        if (invoice.lines && invoice.lines.length > 0) {
          for (const line of invoice.lines) {
            const lineId = line.lineId || `line_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
            const lineDocRef = doc(db, 'invoices', invoice.id, 'lines', lineId);
            await setDoc(
              lineDocRef,
              {
                ...line,
                lineId,
                invoiceId: invoice.id,
                updatedAt: now
              },
              { merge: true }
            );
          }
        }
      } catch (err) {
        console.warn('Failed to update invoice in Firestore:', err);
      }
    }

    // 2. Update local storage cache
    const existing = getLocalInvoices();
    const index = existing.findIndex((inv) => inv.id === invoice.id);
    if (index >= 0) {
      existing[index] = updatedInvoice;
    } else {
      existing.unshift(updatedInvoice);
    }
    saveLocalInvoices(existing);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('perla:invoices-updated'));
    }

    // 3. Record audit log
    const auditLog: InvoiceAuditLog = {
      auditId: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      invoiceId: invoice.id,
      invoiceNo: invoice.invoiceNo,
      action: 'updated',
      userId: user.uid,
      userName: user.displayName || 'Admin User',
      timestamp: now,
      summary: `Invoice ${invoice.invoiceNo} modified and updated permanently by ${user.displayName || 'Admin User'}.`
    };
    saveLocalAuditLog(auditLog);

    return updatedInvoice;
  }

  /**
   * Computes invoice dashboard metrics from actual invoice records
   */
  static calculateDashboardMetrics(invoices: Invoice[]): InvoiceMetrics {
    let totalInvoices = 0;
    let totalInvoiceValue = 0;
    let totalTaxableValue = 0;
    let totalGstCollected = 0;
    let draftCount = 0;
    let finalizedCount = 0;
    let cancelledCount = 0;

    for (const inv of invoices) {
      totalInvoices++;
      const statusLower = inv.status.toLowerCase();

      if (statusLower === 'finalized') {
        finalizedCount++;
        totalInvoiceValue = safeRound(totalInvoiceValue + (inv.finalTotal || inv.grandTotal || 0), 2);
        totalTaxableValue = safeRound(totalTaxableValue + (inv.subtotal || inv.taxableAmount || 0), 2);
        const gst = (inv.totalCgst || 0) + (inv.totalSgst || 0) + (inv.totalIgst || 0);
        totalGstCollected = safeRound(totalGstCollected + gst, 2);
      } else if (statusLower === 'draft') {
        draftCount++;
      } else if (statusLower === 'cancelled') {
        cancelledCount++;
      }
    }

    return {
      totalInvoices,
      totalInvoiceValue,
      totalTaxableValue,
      totalGstCollected,
      draftCount,
      finalizedCount,
      cancelledCount
    };
  }

  /**
   * Records a received payment against a finalized Tax Invoice or active Sample Invoice.
   * Uses the `recordInvoicePayment` Cloud Function first, falling back to an atomic Firestore transaction.
   */
  static async recordPayment(
    payload: {
      invoiceId: string;
      isSample?: boolean;
      date: string;
      amount: number;
      mode: InvoicePaymentRecord['mode'];
      reference?: string;
      notes?: string;
    },
    user: { uid: string; displayName?: string; email?: string },
    isDemo: boolean = false
  ): Promise<{
    paidAmount: number;
    paymentStatus: InvoicePaymentStatus;
    payments: InvoicePaymentRecord[];
  }> {
    const cleanAmount = Math.round((Number(payload.amount) || 0) * 100) / 100;
    if (cleanAmount <= 0) {
      throw new Error('Payment amount must be greater than zero.');
    }

    const collectionName = payload.isSample ? 'sample_invoices' : 'invoices';
    const paymentId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const now = new Date().toISOString();
    const newRecord: InvoicePaymentRecord = {
      paymentId,
      date: payload.date || now.split('T')[0],
      amount: cleanAmount,
      mode: payload.mode || 'Bank Transfer',
      reference: (payload.reference || '').trim(),
      notes: (payload.notes || '').trim(),
      recordedBy: user.uid || 'user',
      recordedByName: user.displayName || user.email || 'Authorized User',
      recordedAt: now
    };

    if (!isDemo) {
      try {
        if (functions) {
          const fn = httpsCallable(functions, 'recordInvoicePayment');
          const res: any = await fn({ ...payload, paymentId, amount: cleanAmount });
          if (res.data?.success) {
            return {
              paidAmount: Number(res.data.paidAmount || 0),
              paymentStatus: (res.data.paymentStatus || 'Partial') as InvoicePaymentStatus,
              payments: (res.data.payments || [newRecord]) as InvoicePaymentRecord[]
            };
          }
        }
      } catch (cfErr: any) {
        if (cfErr?.message?.includes('exceeds') || cfErr?.message?.includes('Cancelled')) {
          throw new Error(cfErr.message);
        }
        console.warn('recordInvoicePayment CF unavailable, running Firestore transaction:', cfErr);
      }

      const invRef = doc(db, collectionName, payload.invoiceId);
      return await runTransaction(db, async (txn) => {
        const snap = await txn.get(invRef);
        if (!snap.exists()) {
          throw new Error('Invoice not found in Firestore.');
        }
        const data = snap.data() as any;
        const statusLower = String(data.status || '').toLowerCase();
        if (statusLower === 'cancelled' || statusLower === 'draft') {
          throw new Error('Payments can only be recorded against finalized/active invoices.');
        }

        const total = Number(data.finalTotal ?? data.grandTotal ?? data.totalAmount ?? 0);
        const existingPayments: InvoicePaymentRecord[] = Array.isArray(data.payments)
          ? data.payments
          : [];
        if (existingPayments.some((p) => p.paymentId === paymentId)) {
          throw new Error('Duplicate payment entry detected.');
        }

        const existingPaid = existingPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const nextPaid = Math.round((existingPaid + cleanAmount) * 100) / 100;
        if (nextPaid - total > 0.01) {
          throw new Error(
            `Payment exceeds remaining balance (${Math.max(0, Math.round((total - existingPaid) * 100) / 100)}).`
          );
        }

        const paymentStatus: InvoicePaymentStatus =
          nextPaid >= total - 0.01 ? 'Paid' : nextPaid > 0 ? 'Partial' : 'Unpaid';
        const nextPayments = [...existingPayments, newRecord];

        txn.update(invRef, {
          payments: nextPayments,
          paidAmount: nextPaid,
          paymentStatus,
          updatedAt: now
        });

        if (!payload.isSample) {
          const local = getLocalInvoices();
          saveLocalInvoices(
            local.map((inv) =>
              inv.id === payload.invoiceId
                ? { ...inv, payments: nextPayments, paidAmount: nextPaid, paymentStatus, updatedAt: now }
                : inv
            )
          );
        } else {
          queryCache.invalidate('invoices:');
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('perla:invoices-updated'));
        }

        return { paidAmount: nextPaid, paymentStatus, payments: nextPayments };
      });
    }

    return {
      paidAmount: cleanAmount,
      paymentStatus: 'Partial',
      payments: [newRecord]
    };
  }
}
