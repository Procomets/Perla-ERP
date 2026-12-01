import React, { useState, useMemo } from 'react';
import { PurchaseOrder } from '../../../types/po';
import { Vendor } from '../../../types/vendor';
import { InwardEntry } from '../../../types/inward';
import { OutwardEntry } from '../../../types/outward';
import { formatDate } from '../../../utils/formatters';
import { Search, ChevronRight, Package, X, ArrowLeft } from 'lucide-react';
import { Button } from '../../../components/ui/Button';

interface QuickOutwardViewProps {
  pos: PurchaseOrder[];
  inwards: InwardEntry[];
  outwards: OutwardEntry[];
  vendors: Vendor[];
  onSelectPo: (po: PurchaseOrder) => void;
  onBackToTable: () => void;
}

export const QuickOutwardView: React.FC<QuickOutwardViewProps> = ({
  pos,
  inwards = [],
  outwards = [],
  vendors = [],
  onSelectPo,
  onBackToTable
}) => {
  const [searchTerm, setSearchTerm] = useState('');

  // Map vendor ID/Code to Vendor for display
  const vendorMap = useMemo(() => {
    const map = new Map<string, Vendor>();
    vendors.forEach((v) => {
      if (v.id) map.set(v.id, v);
      if (v.vendorId) map.set(v.vendorId, v);
    });
    return map;
  }, [vendors]);

  // Combined list of POs: includes all POs from props plus any POs referenced in posted inward receipts
  const allPosWithInwardSources = useMemo(() => {
    const list = [...pos];
    const seenIds = new Set(list.map((p) => p.id).concat(list.map((p) => p.poId || '')));
    const seenNums = new Set(list.map((p) => p.poNumber?.trim().toLowerCase()).filter(Boolean));

    for (const inw of inwards || []) {
      if (inw.status !== 'posted') continue;
      const poNumKey = (inw.poNumber || inw.poNumberSnapshot || '').trim().toLowerCase();
      const poIdKey = inw.poId;
      if (poIdKey && !seenIds.has(poIdKey) && (!poNumKey || !seenNums.has(poNumKey))) {
        list.push({
          id: inw.poId,
          poId: inw.poId,
          poNumber: inw.poNumber || inw.poNumberSnapshot || 'PO-RECORD',
          customerId: inw.customerId || inw.customerVendorId || 'cust-default',
          customerVendorId: inw.customerVendorId || inw.customerId || 'cust-default',
          customerName: inw.customerName || inw.customerCompanyNameSnapshot || 'Customer Company',
          customerCompanyNameSnapshot: inw.customerCompanyNameSnapshot || inw.customerName || 'Customer Company',
          styleNo: inw.styleNo || inw.styleNoSnapshot || 'N/A',
          itemName: inw.itemName || inw.itemNameSnapshot || 'Garments',
          processCategory: inw.processCategory || inw.processCategorySnapshot || 'washing',
          status: 'partially_received',
          orderDate: inw.customerDate || inw.inwardDate,
          totalQuantity: inw.totalQuantity || 0,
          totalQtyByUnit: inw.totalQtyByUnit || { piece: inw.totalQuantity || 0, kg: 0 },
          lines: [],
          colourLines: [],
          schemaVersion: 1
        } as unknown as PurchaseOrder);
        seenIds.add(poIdKey);
        if (poNumKey) seenNums.add(poNumKey);
      }
    }
    return list;
  }, [pos, inwards]);

  // Compute PO stats for eligible Outward cards
  const poStatsList = useMemo(() => {
    const postedInwards = (inwards || []).filter((inw) => (inw.status || '').toLowerCase() === 'posted');
    const postedOutwards = (outwards || []).filter((outw) => (outw.status || '').toLowerCase() === 'posted');

    return allPosWithInwardSources
      .filter((p) => {
        const s = (p.status || '').toLowerCase();
        return s !== 'cancelled' && s !== 'rejected';
      })
      .map((po) => {
        const poId = po.id || po.poId;
        const poNumber = (po.poNumber || '').trim().toLowerCase();

        // 1. Inward receipts for this PO
        const matchingInwards = postedInwards.filter(
          (inw) =>
            (poId && (inw.poId === poId || inw.id === poId)) ||
            (poNumber && (inw.poNumber || inw.poNumberSnapshot || '').trim().toLowerCase() === poNumber)
        );

        // 2. Outward dispatches for this PO
        const matchingOutwards = postedOutwards.filter(
          (outw) =>
            (poId && (outw.poId === poId || outw.id === poId)) ||
            (poNumber && (outw.poNumber || outw.poNumberSnapshot || '').trim().toLowerCase() === poNumber)
        );

        // Lines in PO for ordered quantities
        const poLines = po.colourLines || po.lines || [];
        let orderedPieces = 0;
        let orderedKg = 0;
        let orderedMeters = 0;

        if (po.totalQtyByUnit) {
          orderedPieces = Number(po.totalQtyByUnit.piece || 0);
          orderedKg = Number(po.totalQtyByUnit.kg || 0);
          orderedMeters = Number(po.totalQtyByUnit.meter || 0);
        } else if (poLines.length > 0) {
          poLines.forEach((l) => {
            const u = (l.unit || '').toLowerCase();
            const q = Number(l.quantity || 0);
            if (u === 'kg') orderedKg += q;
            else if (u === 'meter') orderedMeters += q;
            else orderedPieces += q;
          });
        } else {
          orderedPieces = Number(po.totalQuantity || 0);
        }

        // Received quantities in Inward
        let receivedPieces = 0;
        let receivedKg = 0;
        let receivedMeters = 0;

        matchingInwards.forEach((inw) => {
          if (inw.lines && inw.lines.length > 0) {
            inw.lines.forEach((l) => {
              const u = (l.unit || '').toLowerCase();
              const q = Number(l.receivedQty || 0);
              if (u === 'kg') receivedKg += q;
              else if (u === 'meter') receivedMeters += q;
              else receivedPieces += q;
            });
          } else if (inw.totalQtyByUnit) {
            receivedPieces += Number(inw.totalQtyByUnit.piece || 0);
            receivedKg += Number(inw.totalQtyByUnit.kg || 0);
            receivedMeters += Number(inw.totalQtyByUnit.meter || 0);
          } else {
            receivedPieces += Number(inw.totalQuantity || 0);
          }
        });

        // Dispatched quantities in Outward
        let dispatchedPieces = 0;
        let dispatchedKg = 0;
        let dispatchedMeters = 0;

        matchingOutwards.forEach((outw) => {
          if (outw.lines && outw.lines.length > 0) {
            outw.lines.forEach((l) => {
              const u = (l.unit || '').toLowerCase();
              const q = Number(l.dispatchQty || 0);
              if (u === 'kg') dispatchedKg += q;
              else if (u === 'meter') dispatchedMeters += q;
              else dispatchedPieces += q;
            });
          } else if (outw.totalQtyByUnit) {
            dispatchedPieces += Number(outw.totalQtyByUnit.piece || 0);
            dispatchedKg += Number(outw.totalQtyByUnit.kg || 0);
            dispatchedMeters += Number(outw.totalQtyByUnit.meter || 0);
          } else {
            dispatchedPieces += Number(outw.totalQuantity || 0);
          }
        });

        // Available balance ready for Outward dispatch
        const availablePieces = Math.max(0, receivedPieces - dispatchedPieces);
        const availableKg = Math.max(0, receivedKg - dispatchedKg);
        const availableMeters = Math.max(0, receivedMeters - dispatchedMeters);
        const totalAvailable = availablePieces + availableKg + availableMeters;

        const vendor =
          vendorMap.get(po.customerId || '') ||
          vendorMap.get(po.customerVendorId || '');
        const customerName =
          vendor?.companyName ||
          po.customerName ||
          po.customerCompanyNameSnapshot ||
          'Customer';
        const vendorCode = vendor?.vendorId || po.customerCode || '';

        const processType = (po.processCategory || 'WASHING').toUpperCase();

        return {
          po,
          customerName,
          vendorCode,
          processType,
          orderedPieces,
          orderedKg,
          orderedMeters,
          receivedPieces,
          receivedKg,
          receivedMeters,
          dispatchedPieces,
          dispatchedKg,
          dispatchedMeters,
          availablePieces,
          availableKg,
          availableMeters,
          totalAvailable,
          hasPostedInward: matchingInwards.length > 0
        };
      })
      // Only keep POs that have received inward and have remaining available balance to dispatch
      .filter((stat) => stat.hasPostedInward && stat.totalAvailable > 0);
  }, [allPosWithInwardSources, inwards, outwards, vendorMap]);

  // Filter based on search query
  const filteredList = useMemo(() => {
    if (!searchTerm.trim()) return poStatsList;
    const q = searchTerm.toLowerCase();
    return poStatsList.filter((stat) => {
      const p = stat.po;
      return (
        (p.poNumber || '').toLowerCase().includes(q) ||
        (p.styleNo || p.styleNumber || '').toLowerCase().includes(q) ||
        (p.itemName || '').toLowerCase().includes(q) ||
        stat.customerName.toLowerCase().includes(q) ||
        stat.vendorCode.toLowerCase().includes(q)
      );
    });
  }, [poStatsList, searchTerm]);

  // Formatting quantity text
  const formatQtyStr = (pcs: number, kg: number, mtr: number = 0) => {
    const parts: string[] = [];
    if (pcs > 0) parts.push(`${pcs} pcs`);
    if (kg > 0) parts.push(`${kg} kg`);
    if (mtr > 0) parts.push(`${mtr} mtr`);
    return parts.join(' + ') || '0 pcs';
  };

  return (
    <div className="space-y-4">
      {/* Top Header Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            icon={<ArrowLeft className="w-4 h-4" />}
            onClick={onBackToTable}
            data-back-button="true"
            title="Back to Outward Dispatches (Esc)"
          >
            Back to Outward Dispatches
          </Button>
          <div>
            <h2 className="text-sm font-bold text-slate-800">Quick Outward — Select Purchase Order</h2>
            <p className="text-[11px] text-slate-500">
              Showing {filteredList.length} purchase orders with stock ready for dispatch
            </p>
          </div>
        </div>

        {/* Search input */}
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search PO #, Style #, Customer, or Item..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-8 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F4E79] focus:border-transparent bg-slate-50"
            autoFocus
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Grid of Cards */}
      {filteredList.length === 0 ? (
        <div className="text-center py-16 bg-white border border-dashed border-slate-200 rounded-xl">
          <Package className="w-12 h-12 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700">No Eligible Outward POs Found</p>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            {searchTerm
              ? 'No purchase orders match your search criteria.'
              : 'There are currently no purchase orders with available received inward stock pending dispatch.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredList.map((stat) => {
            const {
              po,
              customerName,
              vendorCode,
              processType,
              receivedPieces,
              receivedKg,
              receivedMeters,
              dispatchedPieces,
              dispatchedKg,
              dispatchedMeters,
              availablePieces,
              availableKg,
              availableMeters
            } = stat;

            return (
              <div
                key={po.id || po.poId}
                className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs hover:shadow-md hover:border-blue-400 transition-all flex flex-col justify-between"
              >
                <div>
                  {/* Top Header: PO No & Customer on Left, Ready Badge on Right */}
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 text-sm tracking-tight truncate">
                        {po.poNumber}
                      </div>
                      <div className="text-slate-600 font-medium text-[11px] uppercase tracking-wide truncate">
                        {customerName} {vendorCode ? `(${vendorCode})` : ''}
                      </div>
                    </div>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                      Ready For Outward
                    </span>
                  </div>

                  {/* Item / Style / Process */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="text-slate-700 text-xs truncate">
                      <span className="font-bold text-slate-800">Item: {po.itemName || '—'}</span>
                      <span className="mx-1.5 text-slate-300">•</span>
                      <span className="font-medium text-slate-600">Style: {po.styleNo || po.styleNumber || '—'}</span>
                    </div>
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold tracking-wider bg-slate-100 text-slate-700 uppercase shrink-0">
                      {processType}
                    </span>
                  </div>

                  {/* Metrics Box (Inward Received, Dispatched, Available to Dispatch) */}
                  <div className="bg-slate-50 border border-slate-100 rounded-lg p-3 grid grid-cols-3 text-center mb-4">
                    <div className="border-r border-slate-200/80 pr-2">
                      <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mb-0.5">
                        Received
                      </div>
                      <div className="font-bold text-blue-600 text-xs">
                        {formatQtyStr(receivedPieces, receivedKg, receivedMeters)}
                      </div>
                    </div>

                    <div className="border-r border-slate-200/80 px-2">
                      <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mb-0.5">
                        Dispatched
                      </div>
                      <div className="font-bold text-slate-700 text-xs">
                        {formatQtyStr(dispatchedPieces, dispatchedKg, dispatchedMeters)}
                      </div>
                    </div>

                    <div className="pl-2">
                      <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mb-0.5">
                        Available
                      </div>
                      <div className="font-bold text-emerald-600 text-xs">
                        {formatQtyStr(availablePieces, availableKg, availableMeters)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer: Order Date & Dispatch Goods Action */}
                <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 mt-1">
                  <div className="text-[11px] text-slate-500">
                    Order Date: <span className="font-medium text-slate-700">{formatDate(po.orderDate)}</span>
                  </div>

                  <button
                    onClick={() => onSelectPo(po)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1F4E79] hover:text-blue-800 transition-colors group cursor-pointer"
                  >
                    <span>Dispatch Goods</span>
                    <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

