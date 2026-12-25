import { StatementService } from './statementService';
import { InvoiceService } from './invoiceService';
import type { PurchaseOrder } from '../types/po';

export interface POLockStatus {
  isLocked: boolean; // true if the entire PO cannot be edited (i.e. all lines invoiced)
  isFullyLocked: boolean; // true if all colour lines have been invoiced completely
  reason: string;
  status?: 'approved' | 'invoiced';
  invoiceNo?: string;
  approvalDate?: string;
  totalLines: number;
  approvedLinesCount: number;
  invoicedLinesCount: number;
  lockedLineIds: string[]; // invoiced line IDs
  lockedColourNames: string[]; // invoiced colour names
  invoicedLineIds: string[];
  invoicedColourNames: string[];
  approvedLineIds: string[];
  approvedColourNames: string[];
  invoicedInwardIds?: string[];
  invoicedInwardNos?: string[];
  invoicedInwardRowIds?: string[];
  invoicedOutwardIds?: string[];
  invoicedOutwardNos?: string[];
  invoicedOutwardRowIds?: string[];
  legacyInvoicedLineIds?: string[];
  legacyInvoicedColourNames?: string[];
  entryInvoiceNoMap?: Record<string, string>;
}

export class POLockService {
  private static cachedMap: Record<string, POLockStatus> | null = null;
  private static cacheTimestamp: number = 0;
  private static CACHE_TTL_MS = 15000; // 15 seconds TTL
  private static listenerInitialized: boolean = false;

  private static initListeners(): void {
    if (this.listenerInitialized || typeof window === 'undefined') return;
    this.listenerInitialized = true;
    window.addEventListener('perla:approvals-updated', () => {
      POLockService.clearCache();
    });
    window.addEventListener('perla:invoices-updated', () => {
      POLockService.clearCache();
    });
  }

  private static inFlightPromise: Promise<Record<string, POLockStatus>> | null = null;

  static clearCache(): void {
    this.cachedMap = null;
    this.cacheTimestamp = 0;
  }

  /**
   * Builds an index of all PO IDs and PO numbers with their line-level and
   * whole-PO lock statuses based on Statement approvals and generated Invoices.
   */
  static async getLockedPOMap(
    isDemo: boolean = false,
    forceRefresh: boolean = false,
    preloadedPOs?: PurchaseOrder[]
  ): Promise<Record<string, POLockStatus>> {
    this.initListeners();

    const now = Date.now();
    if (!forceRefresh && this.cachedMap && now - this.cacheTimestamp < 60_000) {
      return this.cachedMap;
    }

    if (!forceRefresh && this.inFlightPromise) {
      return this.inFlightPromise;
    }

    const work = this.buildLockedPOMap(isDemo, preloadedPOs);
    this.inFlightPromise = work;
    try {
      return await work;
    } finally {
      if (this.inFlightPromise === work) {
        this.inFlightPromise = null;
      }
    }
  }

  private static async buildLockedPOMap(
    isDemo: boolean = false,
    preloadedPOs?: PurchaseOrder[]
  ): Promise<Record<string, POLockStatus>> {
    const lockMap: Record<string, POLockStatus> = {};

    try {
      // 1. Fetch Statement approvals and Invoices concurrently (reusing queryCache)
      const [approvals, invResult] = await Promise.all([
        StatementService.getInvoiceApprovals(undefined, isDemo).catch((e) => {
          console.warn('Failed to load invoice approvals in POLockService:', e);
          return [];
        }),
        InvoiceService.getInvoices({}, { page: 1, pageSize: 5000 }, isDemo).catch((e) => {
          console.warn('Failed to load invoices in POLockService:', e);
          return { invoices: [], totalCount: 0 };
        })
      ]);

      // 2. Obtain POs from preloaded list or cached POService (avoids redundant full Firestore scan)
      let posToUse: PurchaseOrder[] = preloadedPOs || [];
      if (!posToUse || posToUse.length === 0) {
        try {
          const { POService } = await import('./poService');
          const poRes = await POService.getPurchaseOrders({}, { page: 1, pageSize: 5000 }, isDemo);
          posToUse = poRes.pos || [];
        } catch (e) {
          console.warn('Failed to load purchase orders in POLockService:', e);
        }
        if ((!posToUse || posToUse.length === 0) && typeof localStorage !== 'undefined') {
          try {
            const raw = localStorage.getItem('perla_erp_purchase_orders');
            if (raw) posToUse = JSON.parse(raw);
          } catch (e) {
            // ignore
          }
        }
      }

      // Map PO records for fast lookup
      const poLookup: Record<string, PurchaseOrder> = {};
      for (const po of posToUse) {
        if (po.id) poLookup[po.id] = po;
        if (po.poId) poLookup[po.poId] = po;
        if (po.poNumber) {
          poLookup[po.poNumber] = po;
          poLookup[po.poNumber.trim().toLowerCase()] = po;
        }
      }

      // Temporary aggregator per PO
      interface AggregatedPOLock {
        po?: PurchaseOrder;
        poId?: string;
        poNumber?: string;
        lockedLineIds: Set<string>;
        lockedColourNames: Set<string>;
        invoicedLineIds: Set<string>;
        invoicedColourNames: Set<string>;
        approvedLineIds: Set<string>;
        approvedColourNames: Set<string>;
        invoicedInwardIds: Set<string>;
        invoicedInwardNos: Set<string>;
        invoicedInwardRowIds: Set<string>;
        invoicedOutwardIds: Set<string>;
        invoicedOutwardNos: Set<string>;
        invoicedOutwardRowIds: Set<string>;
        legacyInvoicedLineIds: Set<string>;
        legacyInvoicedColourNames: Set<string>;
        entryInvoiceNoMap: Record<string, string>;
        hasInvoiced: boolean;
        hasFinalizedPO: boolean;
        latestInvoiceNo?: string;
        latestApprovalDate?: string;
      }

      const trackedInvoiceIds = new Set<string>();
      const aggMap: Map<string, AggregatedPOLock> = new Map();

      const getOrCreateAgg = (poId?: string, poNum?: string): AggregatedPOLock => {
        const key = poId || poNum || 'unknown';
        let existing = aggMap.get(key);
        if (!existing && poId && aggMap.has(poId)) existing = aggMap.get(poId);
        if (!existing && poNum && aggMap.has(poNum)) existing = aggMap.get(poNum);
        if (!existing && poNum && aggMap.has(poNum.trim().toLowerCase())) {
          existing = aggMap.get(poNum.trim().toLowerCase());
        }

        if (existing) {
          return existing;
        }

        let po: PurchaseOrder | undefined;
        if (poId && poLookup[poId]) {
          po = poLookup[poId];
        } else if (poNum) {
          po = poLookup[poNum] || poLookup[poNum.trim().toLowerCase()];
        }

        const newAgg: AggregatedPOLock = {
          po,
          poId: po?.id || poId,
          poNumber: po?.poNumber || poNum,
          lockedLineIds: new Set<string>(),
          lockedColourNames: new Set<string>(),
          invoicedLineIds: new Set<string>(),
          invoicedColourNames: new Set<string>(),
          approvedLineIds: new Set<string>(),
          approvedColourNames: new Set<string>(),
          invoicedInwardIds: new Set<string>(),
          invoicedInwardNos: new Set<string>(),
          invoicedInwardRowIds: new Set<string>(),
          invoicedOutwardIds: new Set<string>(),
          invoicedOutwardNos: new Set<string>(),
          invoicedOutwardRowIds: new Set<string>(),
          legacyInvoicedLineIds: new Set<string>(),
          legacyInvoicedColourNames: new Set<string>(),
          entryInvoiceNoMap: {},
          hasInvoiced: false,
          hasFinalizedPO: false
        };

        if (poId) aggMap.set(poId, newAgg);
        if (poNum) {
          aggMap.set(poNum, newAgg);
          aggMap.set(poNum.trim().toLowerCase(), newAgg);
        }
        if (po?.id) aggMap.set(po.id, newAgg);
        if (po?.poNumber) {
          aggMap.set(po.poNumber, newAgg);
          aggMap.set(po.poNumber.trim().toLowerCase(), newAgg);
        }

        return newAgg;
      };

      // 3. Process Invoices FIRST so we know which invoices have explicit DC tracking (consumedInwardIds / consumedOutwardIds / statementSnapshot)
      const invoices = invResult.invoices || [];
      for (const inv of invoices) {
        if (inv.status === 'cancelled' || (inv as any).status === 'Cancelled') {
          continue;
        }

        const invNoLabel = inv.invoiceNo || inv.invoiceNumber || 'Invoiced';
        const isFinalizedScope = inv.invoiceScope === 'finalized';
        const hasDcTracking =
          (inv.consumedInwardIds?.length || 0) > 0 ||
          (inv.consumedOutwardIds?.length || 0) > 0 ||
          (inv.statementSnapshot?.inwards?.length || 0) > 0 ||
          (inv.statementSnapshot?.outwards?.length || 0) > 0;

        if (hasDcTracking) {
          if (inv.invoiceId) trackedInvoiceIds.add(inv.invoiceId);
          if (inv.id) trackedInvoiceIds.add(inv.id);
        }

        const recordInwardDc = (agg: AggregatedPOLock, entryId?: string, entryNo?: string, rowId?: string) => {
          if (entryId) {
            agg.invoicedInwardIds.add(entryId);
            if (!agg.entryInvoiceNoMap[entryId]) agg.entryInvoiceNoMap[entryId] = invNoLabel;
          }
          if (entryNo && entryNo !== 'INW/DRAFT' && entryNo !== 'INW/PENDING') {
            agg.invoicedInwardNos.add(entryNo.trim());
            if (!agg.entryInvoiceNoMap[entryNo.trim()]) agg.entryInvoiceNoMap[entryNo.trim()] = invNoLabel;
          }
          if (rowId) {
            agg.invoicedInwardRowIds.add(rowId);
            if (!agg.entryInvoiceNoMap[rowId]) agg.entryInvoiceNoMap[rowId] = invNoLabel;
            const inwlIdx = rowId.indexOf('_inwl_');
            if (inwlIdx > 0) {
              const baseId = rowId.slice(0, inwlIdx);
              agg.invoicedInwardIds.add(baseId);
              if (!agg.entryInvoiceNoMap[baseId]) agg.entryInvoiceNoMap[baseId] = invNoLabel;
            }
          }
        };

        const recordOutwardDc = (agg: AggregatedPOLock, entryId?: string, entryNo?: string, rowId?: string) => {
          if (entryId) {
            agg.invoicedOutwardIds.add(entryId);
            if (!agg.entryInvoiceNoMap[entryId]) agg.entryInvoiceNoMap[entryId] = invNoLabel;
          }
          if (entryNo && entryNo !== 'OUT/DRAFT' && entryNo !== 'OUT/PENDING') {
            agg.invoicedOutwardNos.add(entryNo.trim());
            if (!agg.entryInvoiceNoMap[entryNo.trim()]) agg.entryInvoiceNoMap[entryNo.trim()] = invNoLabel;
          }
          if (rowId) {
            agg.invoicedOutwardRowIds.add(rowId);
            if (!agg.entryInvoiceNoMap[rowId]) agg.entryInvoiceNoMap[rowId] = invNoLabel;
            const outlIdx = rowId.indexOf('_outl_');
            if (outlIdx > 0) {
              const baseId = rowId.slice(0, outlIdx);
              agg.invoicedOutwardIds.add(baseId);
              if (!agg.entryInvoiceNoMap[baseId]) agg.entryInvoiceNoMap[baseId] = invNoLabel;
            }
          }
        };

        const invAggs: AggregatedPOLock[] = [];
        const addInvAgg = (pid?: string, pnum?: string) => {
          const agg = getOrCreateAgg(pid, pnum);
          agg.hasInvoiced = true;
          if (isFinalizedScope) agg.hasFinalizedPO = true;
          if (inv.invoiceNo) agg.latestInvoiceNo = inv.invoiceNo;
          if (inv.invoiceDate) agg.latestApprovalDate = inv.invoiceDate;
          if (!invAggs.includes(agg)) invAggs.push(agg);
          return agg;
        };

        if (inv.lines && Array.isArray(inv.lines) && inv.lines.length > 0) {
          for (const l of inv.lines) {
            const pid = l.purchaseOrderId || inv.purchaseOrderIds?.[0];
            const pnum = l.poNumber || inv.poNumber || inv.poNumbers?.[0];
            const agg = addInvAgg(pid, pnum);
            if (l.sourcePoLineId) {
              agg.invoicedLineIds.add(l.sourcePoLineId);
              agg.lockedLineIds.add(l.sourcePoLineId);
              if (!hasDcTracking) agg.legacyInvoicedLineIds.add(l.sourcePoLineId);
            }
            if (l.lineId) {
              agg.invoicedLineIds.add(l.lineId);
              agg.lockedLineIds.add(l.lineId);
            }
            const cName = (l.colour || (l as any).colourSnapshot || '').trim().toLowerCase();
            if (cName) {
              agg.invoicedColourNames.add(cName);
              agg.lockedColourNames.add(cName);
              if (!hasDcTracking) agg.legacyInvoicedColourNames.add(cName);
            }
          }
        } else {
          const pids = inv.purchaseOrderIds || ((inv as any).purchaseOrderId ? [(inv as any).purchaseOrderId] : []);
          const pnums = inv.poNumbers || (inv.poNumber ? [inv.poNumber] : []);
          for (const pid of pids) addInvAgg(pid, undefined);
          for (const pnum of pnums) addInvAgg(undefined, pnum);
        }

        // Capture exact consumed Inward / Outward entries from statementSnapshot & consumed IDs
        const primaryPid = inv.purchaseOrderIds?.[0];
        const primaryPnum = inv.poNumber || inv.poNumbers?.[0];
        for (const r of inv.statementSnapshot?.inwards || []) {
          const rowAgg = addInvAgg(r?.poId || primaryPid, r?.poNumber || primaryPnum);
          recordInwardDc(rowAgg, r?.inwardId, r?.inwardNo, r?.id);
        }
        for (const r of inv.statementSnapshot?.outwards || []) {
          const rowAgg = addInvAgg(r?.poId || primaryPid, r?.poNumber || primaryPnum);
          recordOutwardDc(rowAgg, r?.outwardId, r?.outwardNo, r?.id);
        }
        for (const cid of inv.consumedInwardIds || []) {
          const targetAggs = invAggs.length > 0 ? invAggs : [addInvAgg(primaryPid, primaryPnum)];
          targetAggs.forEach((a) => recordInwardDc(a, undefined, undefined, cid));
        }
        for (const cid of inv.consumedOutwardIds || []) {
          const targetAggs = invAggs.length > 0 ? invAggs : [addInvAgg(primaryPid, primaryPnum)];
          targetAggs.forEach((a) => recordOutwardDc(a, undefined, undefined, cid));
        }
      }

      // 4. Process Statement approvals
      for (const app of approvals) {
        if (app.status === 'approved' || app.status === 'invoiced') {
          const agg = getOrCreateAgg(app.purchaseOrderId, app.poNumber);
          if (app.poColourLineId) {
            agg.approvedLineIds.add(app.poColourLineId);
          }
          if (app.colourName) {
            agg.approvedColourNames.add(app.colourName.trim().toLowerCase());
          }
          if (app.status === 'invoiced') {
            agg.hasInvoiced = true;
            const coveredByTrackedInvoice = Boolean(app.invoiceId && trackedInvoiceIds.has(app.invoiceId));
            if (app.poColourLineId) {
              agg.invoicedLineIds.add(app.poColourLineId);
              agg.lockedLineIds.add(app.poColourLineId);
              if (!coveredByTrackedInvoice) agg.legacyInvoicedLineIds.add(app.poColourLineId);
            }
            if (app.colourName) {
              const cn = app.colourName.trim().toLowerCase();
              agg.invoicedColourNames.add(cn);
              agg.lockedColourNames.add(cn);
              if (!coveredByTrackedInvoice) agg.legacyInvoicedColourNames.add(cn);
            }
            if (app.invoiceNo) agg.latestInvoiceNo = app.invoiceNo;
          }
          if ((app as any).isFinalizedPO === true) {
            agg.hasFinalizedPO = true;
          }
          if (app.approvedAt) agg.latestApprovalDate = app.approvedAt;
        }
      }

      // 5. Finalize status for each unique aggregated PO
      const processedAggs = new Set<AggregatedPOLock>();
      for (const agg of aggMap.values()) {
        if (processedAggs.has(agg)) continue;
        processedAggs.add(agg);

        const po = agg.po;
        const poLines: any[] = po ? po.colourLines || (po as any).lines || [] : [];
        const totalLines = poLines.length;

        // Calculate count of invoiced colour lines
        let invoicedLinesCount = 0;
        let approvedLinesCount = 0;
        if (totalLines > 0) {
          invoicedLinesCount = poLines.filter((l) => {
            const lid = l.id || l.lineId;
            const cName = (l.colourName || l.colour || '').trim().toLowerCase();
            return (
              (lid && agg.invoicedLineIds.has(lid)) ||
              (cName && agg.invoicedColourNames.has(cName))
            );
          }).length;

          approvedLinesCount = poLines.filter((l) => {
            const lid = l.id || l.lineId;
            const cName = (l.colourName || l.colour || '').trim().toLowerCase();
            return (
              (lid && (agg.approvedLineIds.has(lid) || agg.invoicedLineIds.has(lid))) ||
              (cName && (agg.approvedColourNames.has(cName) || agg.invoicedColourNames.has(cName)))
            );
          }).length;
        } else {
          invoicedLinesCount = Math.max(
            agg.invoicedLineIds.size,
            agg.invoicedColourNames.size,
            agg.hasInvoiced ? 1 : 0
          );
          approvedLinesCount = Math.max(
            agg.approvedLineIds.size,
            agg.approvedColourNames.size,
            invoicedLinesCount
          );
        }

        // A PO is locked ONLY when explicitly finalized (mid-PO / partial invoices keep PO editable)
        const isExplicitlyFinalized =
          Boolean((po as any)?.isFinalized === true) ||
          po?.status === 'Completed' ||
          (po?.status as string) === 'completed' ||
          (po?.status as string) === 'closed' ||
          agg.hasFinalizedPO;
        const isFullyLocked = isExplicitlyFinalized;
        const statusType: 'approved' | 'invoiced' = agg.hasInvoiced ? 'invoiced' : 'approved';

        let reason = '';
        if (isFullyLocked) {
          reason = `Purchase Order has been finalized (${agg.latestInvoiceNo || 'Finalized'}). PO entry cannot be edited.`;
        } else if (invoicedLinesCount > 0) {
          reason = `${invoicedLinesCount} of ${totalLines} colour line(s) have mid-PO invoices (${agg.latestInvoiceNo || 'Billed'}). PO remains editable until finalized.`;
        } else if (approvedLinesCount > 0) {
          reason = `${approvedLinesCount} of ${totalLines} colour line(s) moved to invoice generation. PO remains editable until finalized.`;
        }

        const status: POLockStatus = {
          isLocked: isFullyLocked,
          isFullyLocked,
          reason,
          status: statusType,
          invoiceNo: agg.latestInvoiceNo,
          approvalDate: agg.latestApprovalDate,
          totalLines,
          approvedLinesCount,
          invoicedLinesCount,
          lockedLineIds: Array.from(agg.invoicedLineIds),
          lockedColourNames: Array.from(agg.invoicedColourNames),
          invoicedLineIds: Array.from(agg.invoicedLineIds),
          invoicedColourNames: Array.from(agg.invoicedColourNames),
          approvedLineIds: Array.from(agg.approvedLineIds),
          approvedColourNames: Array.from(agg.approvedColourNames),
          invoicedInwardIds: Array.from(agg.invoicedInwardIds),
          invoicedInwardNos: Array.from(agg.invoicedInwardNos),
          invoicedInwardRowIds: Array.from(agg.invoicedInwardRowIds),
          invoicedOutwardIds: Array.from(agg.invoicedOutwardIds),
          invoicedOutwardNos: Array.from(agg.invoicedOutwardNos),
          invoicedOutwardRowIds: Array.from(agg.invoicedOutwardRowIds),
          legacyInvoicedLineIds: Array.from(agg.legacyInvoicedLineIds),
          legacyInvoicedColourNames: Array.from(agg.legacyInvoicedColourNames),
          entryInvoiceNoMap: { ...agg.entryInvoiceNoMap }
        };

        if (agg.poId) lockMap[agg.poId] = status;
        if (agg.poNumber) {
          lockMap[agg.poNumber] = status;
          lockMap[agg.poNumber.trim().toLowerCase()] = status;
        }
        if (po?.id) lockMap[po.id] = status;
        if (po?.poNumber) {
          lockMap[po.poNumber] = status;
          lockMap[po.poNumber.trim().toLowerCase()] = status;
        }
      }
    } catch (e) {
      console.warn('Failed to build locked PO map in POLockService:', e);
    }

    this.cachedMap = lockMap;
    this.cacheTimestamp = Date.now();
    return lockMap;
  }

  /**
   * Helper function to check if a PO, Inward, or Outward record is locked.
   * Returns non-null if:
   *  - The PO itself is fully locked (finalized invoice / completed PO), OR
   *  - The target is an Inward or Outward entry that was billed in any invoice (partial or finalized).
   */
  static isLocked(
    target: {
      poId?: string;
      id?: string;
      poNumber?: string;
      poNumberSnapshot?: string;
      inwardId?: string;
      inwardNo?: string;
      outwardId?: string;
      outwardNo?: string;
      lines?: any[];
    } | null | undefined,
    lockedMap?: Record<string, POLockStatus>
  ): POLockStatus | null {
    if (!target || !lockedMap) return null;

    const isInward = 'inwardId' in target || 'inwardNo' in target;
    const isOutward = 'outwardId' in target || 'outwardNo' in target;

    const keys = [
      target.poId,
      target.poNumber,
      target.poNumberSnapshot,
      target.poNumber?.trim().toLowerCase(),
      target.poNumberSnapshot?.trim().toLowerCase(),
      ...(!isInward && !isOutward ? [target.id] : [])
    ].filter(Boolean) as string[];

    const matchingStatuses: POLockStatus[] = [];
    const seenStatus = new Set<POLockStatus>();
    for (const k of keys) {
      const entry = lockedMap[k];
      if (entry && !seenStatus.has(entry)) {
        seenStatus.add(entry);
        matchingStatuses.push(entry);
      }
    }

    // 1. Check whole-PO final lock (applies to PO, Inward, and Outward)
    for (const entry of matchingStatuses) {
      if (entry.isFullyLocked || entry.isLocked) {
        return entry;
      }
    }

    // 2. For PurchaseOrder objects themselves, partial invoices do not lock the whole PO
    if (!isInward && !isOutward) {
      return null;
    }

    // Collect fallback statuses across lockedMap too in case poId/poNumber aliases missed on the entry
    const candidateStatuses =
      matchingStatuses.length > 0 ? matchingStatuses : Array.from(new Set(Object.values(lockedMap)));

    const matchEntryInStatus = (
      entry: POLockStatus,
      entryIds: string[],
      entryNo: string | undefined,
      idsList?: string[],
      nosList?: string[],
      rowIdsList?: string[],
      qtyField: 'receivedQty' | 'dispatchQty' = 'receivedQty'
    ): string | null => {
      for (const eid of entryIds) {
        if (idsList?.includes(eid)) {
          return entry.entryInvoiceNoMap?.[eid] || entry.invoiceNo || 'Invoiced';
        }
        const matchedRow = rowIdsList?.find((rid) => rid === eid || rid.startsWith(`${eid}_`));
        if (matchedRow) {
          return (
            entry.entryInvoiceNoMap?.[matchedRow] ||
            entry.entryInvoiceNoMap?.[eid] ||
            entry.invoiceNo ||
            'Invoiced'
          );
        }
      }

      if (entryNo && nosList?.includes(entryNo)) {
        return entry.entryInvoiceNoMap?.[entryNo] || entry.invoiceNo || 'Invoiced';
      }

      // Legacy invoice fallback (invoices generated before statementSnapshot/consumedIds existed)
      if (
        (entry.legacyInvoicedLineIds?.length || 0) > 0 ||
        (entry.legacyInvoicedColourNames?.length || 0) > 0
      ) {
        const lines = Array.isArray(target.lines) ? target.lines : [];
        for (const l of lines) {
          const qty = Number(l?.[qtyField] ?? l?.quantity ?? 0) || 0;
          if (qty <= 0) continue;
          const lid = l?.poLineId || l?.lineId || '';
          const col = String(l?.colourNameSnapshot || l?.colour || '').trim().toLowerCase();
          if (
            (lid && entry.legacyInvoicedLineIds?.includes(lid)) ||
            (col && entry.legacyInvoicedColourNames?.includes(col))
          ) {
            return entry.invoiceNo || 'Invoiced';
          }
        }
      }

      return null;
    };

    if (isInward) {
      const entryIds = [target.inwardId, target.id].filter(Boolean) as string[];
      const entryNo = target.inwardNo?.trim();
      for (const entry of candidateStatuses) {
        const invLabel = matchEntryInStatus(
          entry,
          entryIds,
          entryNo,
          entry.invoicedInwardIds,
          entry.invoicedInwardNos,
          entry.invoicedInwardRowIds,
          'receivedQty'
        );
        if (invLabel) {
          return {
            ...entry,
            isLocked: true,
            reason: `Locked: This Inward receipt has been invoiced (${invLabel}). Edit and Delete are disabled.`
          };
        }
      }
    }

    if (isOutward) {
      const entryIds = [target.outwardId, target.id].filter(Boolean) as string[];
      const entryNo = target.outwardNo?.trim();
      for (const entry of candidateStatuses) {
        const invLabel = matchEntryInStatus(
          entry,
          entryIds,
          entryNo,
          entry.invoicedOutwardIds,
          entry.invoicedOutwardNos,
          entry.invoicedOutwardRowIds,
          'dispatchQty'
        );
        if (invLabel) {
          return {
            ...entry,
            isLocked: true,
            reason: `Locked: This Outward dispatch has been invoiced (${invLabel}). Edit and Delete are disabled.`
          };
        }
      }
    }

    return null;
  }

  /**
   * Returns the POLockStatus entry (whether partially or fully locked)
   */
  static getPOStatus(
    target: {
      poId?: string;
      id?: string;
      poNumber?: string;
      poNumberSnapshot?: string;
    } | null | undefined,
    lockedMap?: Record<string, POLockStatus>
  ): POLockStatus | null {
    if (!target || !lockedMap) return null;

    const keys = [
      target.poId,
      target.id,
      target.poNumber,
      target.poNumberSnapshot,
      target.poNumber?.trim().toLowerCase(),
      target.poNumberSnapshot?.trim().toLowerCase()
    ].filter(Boolean) as string[];

    for (const k of keys) {
      if (lockedMap[k]) {
        return lockedMap[k];
      }
    }
    return null;
  }

  /**
   * Helper to check if a specific colour line in a PO is locked because
   * it has been invoiced completely.
   */
  static isLineLocked(
    po: {
      poId?: string;
      id?: string;
      poNumber?: string;
      poNumberSnapshot?: string;
    } | null | undefined,
    line: {
      id?: string;
      lineId?: string;
      colourName?: string;
      colour?: string;
    } | null | undefined,
    lockedMap?: Record<string, POLockStatus>
  ): boolean {
    if (!po || !line || !lockedMap) return false;
    const poStatus = this.getPOStatus(po, lockedMap);
    if (!poStatus) return false;
    // Only lock lines when the PO itself has been finalized
    return Boolean(poStatus.isFullyLocked);
  }

  /**
   * Helper to check if a specific colour line has been approved / moved to invoice generation.
   */
  static isLineApproved(
    po: {
      poId?: string;
      id?: string;
      poNumber?: string;
      poNumberSnapshot?: string;
    } | null | undefined,
    line: {
      id?: string;
      lineId?: string;
      colourName?: string;
      colour?: string;
    } | null | undefined,
    lockedMap?: Record<string, POLockStatus>
  ): boolean {
    if (!po || !line || !lockedMap) return false;
    const poStatus = this.getPOStatus(po, lockedMap);
    if (!poStatus) return false;

    const lineId = line.id || line.lineId;
    if (lineId && poStatus.approvedLineIds && poStatus.approvedLineIds.includes(lineId)) {
      return true;
    }

    const colourName = (line.colourName || line.colour || '').trim().toLowerCase();
    if (colourName && poStatus.approvedColourNames && poStatus.approvedColourNames.includes(colourName)) {
      return true;
    }

    return false;
  }
}
