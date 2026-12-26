import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { InvoiceReadinessLine, InvoiceReadinessPOGroup } from '../../../types/invoice';
import { round2 } from '../../../utils/formatters';
import {
  Maximize2,
  Minimize2,
  Search,
  SlidersHorizontal,
  X,
  RotateCcw,
  CheckCircle2,
  Clock,
  AlertCircle
} from 'lucide-react';
import { SearchableSelect } from '../../inward/components/SearchableSelect';

interface InvoiceReportTableProps {
  groups: InvoiceReadinessPOGroup[];
  loading: boolean;
}

type StatusFilter = 'all' | 'invoiced' | 'partial' | 'ready' | 'pending';

export const InvoiceReportTable: React.FC<InvoiceReportTableProps> = ({
  groups,
  loading
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [companyFilter, setCompanyFilter] = useState<string>('all');
  const [colourFilter, setColourFilter] = useState<string>('all');
  const [processFilter, setProcessFilter] = useState<string>('all');
  const [unitFilter, setUnitFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [isFiltersOpen, setIsFiltersOpen] = useState<boolean>(false);
  const filterButtonRef = useRef<HTMLButtonElement>(null);
  const filterPopoverRef = useRef<HTMLDivElement>(null);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});
  const [isMaximized, setIsMaximized] = useState<boolean>(false);

  const updatePopoverPosition = useCallback(() => {
    if (!filterButtonRef.current) return;
    const rect = filterButtonRef.current.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const spaceBelow = viewportHeight - rect.bottom - 12;
    const openUpward = spaceBelow < 320 && rect.top > spaceBelow;

    setPopoverStyle({
      position: 'fixed',
      zIndex: 9999,
      right: Math.max(8, window.innerWidth - rect.right),
      ...(openUpward
        ? { bottom: Math.max(8, viewportHeight - rect.top + 6) }
        : { top: Math.min(viewportHeight - 80, rect.bottom + 6) })
    });
  }, []);

  useEffect(() => {
    if (!isFiltersOpen) return;
    updatePopoverPosition();
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !filterButtonRef.current?.contains(target) &&
        !filterPopoverRef.current?.contains(target)
      ) {
        setIsFiltersOpen(false);
      }
    };
    window.addEventListener('resize', updatePopoverPosition);
    window.addEventListener('scroll', updatePopoverPosition, true);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('resize', updatePopoverPosition);
      window.removeEventListener('scroll', updatePopoverPosition, true);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isFiltersOpen, updatePopoverPosition]);

  // Extract distinct dropdown filter values from groups
  const { availableCompanies, availableColours, availableProcesses, availableUnits } = useMemo(() => {
    const companies = new Set<string>();
    const colours = new Set<string>();
    const processes = new Set<string>();
    const units = new Set<string>();

    groups.forEach((grp) => {
      if (grp.companyName?.trim()) companies.add(grp.companyName.trim());
      grp.lines.forEach((l) => {
        if (l.colour?.trim()) colours.add(l.colour.trim());
        if (l.processType?.trim()) processes.add(l.processType.trim());
        if (l.unit?.trim()) units.add(l.unit.trim().toLowerCase());
      });
    });

    return {
      availableCompanies: Array.from(companies).sort((a, b) => a.localeCompare(b)),
      availableColours: Array.from(colours).sort((a, b) => a.localeCompare(b)),
      availableProcesses: Array.from(processes).sort((a, b) => a.localeCompare(b)),
      availableUnits: Array.from(units).sort((a, b) => a.localeCompare(b))
    };
  }, [groups]);

  const activePopoverFilterCount =
    (companyFilter !== 'all' ? 1 : 0) +
    (colourFilter !== 'all' ? 1 : 0) +
    (processFilter !== 'all' ? 1 : 0) +
    (unitFilter !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (fromDate || toDate ? 1 : 0);

  const hasActiveFilters = Boolean(searchQuery.trim()) || activePopoverFilterCount > 0;

  const handleResetFilters = () => {
    setSearchQuery('');
    setCompanyFilter('all');
    setColourFilter('all');
    setProcessFilter('all');
    setUnitFilter('all');
    setFromDate('');
    setToDate('');
    setStatusFilter('all');
  };

  const classifyLineStatus = (line: InvoiceReadinessLine) => {
    const invoiced = line.previouslyInvoicedQty || 0;
    const further =
      line.furtherToInvoiceQty ??
      round2(Math.max(0, Math.max(line.orderedQty, line.cumulativeOutward) - invoiced));

    if (line.isFinalizedPO || line.isInvoiced || (invoiced > 0 && further <= 0)) {
      return {
        key: 'invoiced' as const,
        label: line.isFinalizedPO ? 'Finalized & Invoiced' : 'Invoiced',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200'
      };
    }
    if (invoiced > 0) {
      return {
        key: 'partial' as const,
        label: 'Partially Invoiced',
        cls: 'bg-blue-50 text-blue-700 border-blue-200'
      };
    }
    if (line.isReadyForInvoice) {
      return {
        key: 'ready' as const,
        label: 'Ready for Invoice',
        cls: 'bg-teal-50 text-teal-700 border-teal-200'
      };
    }
    if (line.cumulativeInward > 0 && line.balanceQty > 0) {
      return {
        key: 'pending' as const,
        label: 'Pending Outward',
        cls: 'bg-amber-50 text-amber-800 border-amber-200'
      };
    }
    return {
      key: 'pending' as const,
      label: 'Pending Inward',
      cls: 'bg-slate-100 text-slate-600 border-slate-200'
    };
  };

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return groups
      .filter((grp) => {
        if (companyFilter !== 'all' && (grp.companyName || '').trim() !== companyFilter) return false;
        if (fromDate || toDate) {
          const raw = grp.latestActivityAt ? String(grp.latestActivityAt).slice(0, 10) : '';
          if (fromDate && (!raw || raw < fromDate)) return false;
          if (toDate && (!raw || raw > toDate)) return false;
        }
        return true;
      })
      .map((grp) => {
        const matchedLines = grp.lines.filter((line) => {
          const st = classifyLineStatus(line);
          if (statusFilter !== 'all' && st.key !== statusFilter) return false;
          if (colourFilter !== 'all' && (line.colour || '').trim() !== colourFilter) return false;
          if (processFilter !== 'all' && (line.processType || '').trim() !== processFilter) return false;
          if (unitFilter !== 'all' && (line.unit || '').trim().toLowerCase() !== unitFilter) return false;

          if (!q) return true;
          return (
            (line.poNumber || '').toLowerCase().includes(q) ||
            (line.styleNo || '').toLowerCase().includes(q) ||
            (line.colour || '').toLowerCase().includes(q) ||
            (line.colourCode || '').toLowerCase().includes(q) ||
            (line.processType || '').toLowerCase().includes(q) ||
            (grp.companyName || '').toLowerCase().includes(q) ||
            (line.invoiceNo || '').toLowerCase().includes(q)
          );
        });
        return { ...grp, lines: matchedLines };
      })
      .filter((grp) => grp.lines.length > 0);
  }, [groups, searchQuery, companyFilter, colourFilter, processFilter, unitFilter, fromDate, toDate, statusFilter]);

  const summary = useMemo(() => {
    let totalLines = 0;
    let totalOrdered = 0;
    let totalInward = 0;
    let totalOutward = 0;
    let totalInvoiced = 0;
    let totalFurther = 0;

    filteredGroups.forEach((grp) => {
      grp.lines.forEach((l) => {
        totalLines += 1;
        totalOrdered += Number(l.orderedQty) || 0;
        totalInward += Number(l.cumulativeInward) || 0;
        totalOutward += Number(l.cumulativeOutward) || 0;
        const inv = Number(l.previouslyInvoicedQty) || 0;
        totalInvoiced += inv;
        const fut =
          l.furtherToInvoiceQty ??
          (l.isFinalizedPO ? 0 : round2(Math.max(0, Math.max(l.orderedQty, l.cumulativeOutward) - inv)));
        totalFurther += fut;
      });
    });

    return {
      poCount: filteredGroups.length,
      totalLines,
      totalOrdered: round2(totalOrdered),
      totalInward: round2(totalInward),
      totalOutward: round2(totalOutward),
      totalInvoiced: round2(totalInvoiced),
      totalFurther: round2(totalFurther)
    };
  }, [filteredGroups]);

  return (
    <div
      className={
        isMaximized
          ? 'fixed inset-3 z-50 bg-white rounded-2xl border border-slate-300 shadow-2xl flex flex-col overflow-hidden'
          : 'bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col'
      }
    >
      {/* Simple Header */}
      <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
        <h3 className="text-sm font-bold text-slate-900">Invoice Report</h3>
        <button
          type="button"
          onClick={() => setIsMaximized((prev) => !prev)}
          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
          title={isMaximized ? 'Exit Fullscreen' : 'Maximize Table'}
        >
          {isMaximized ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Clean Toolbar: Search + Single Filters Button */}
      <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative min-w-[240px] flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search PO #, Company, Style, Colour, Inv #..."
            className="w-full h-8 pl-8 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-slate-900"
          />
        </div>

        <div className="flex items-center gap-2">
          {/* Filters Button & Portaled Popover */}
          <div className="relative">
            <button
              ref={filterButtonRef}
              type="button"
              onClick={() => setIsFiltersOpen((prev) => !prev)}
              className={`h-8 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                isFiltersOpen || activePopoverFilterCount > 0
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filters</span>
              {activePopoverFilterCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-[10px] font-bold">
                  {activePopoverFilterCount}
                </span>
              )}
            </button>

            {isFiltersOpen &&
              typeof document !== 'undefined' &&
              createPortal(
                <div
                  ref={filterPopoverRef}
                  style={popoverStyle}
                  className="w-80 sm:w-96 max-h-[82vh] overflow-y-auto bg-white rounded-xl border border-slate-200 shadow-2xl p-4 space-y-3 text-xs"
                >
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">
                    Report Filters
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsFiltersOpen(false)}
                    className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                      Company
                    </label>
                    <SearchableSelect
                      value={companyFilter}
                      placeholder={`All Companies (${availableCompanies.length})`}
                      searchPlaceholder="Search company..."
                      groups={[
                        {
                          options: [
                            { id: 'all', primaryText: `All Companies (${availableCompanies.length})` },
                            ...availableCompanies.map((comp) => ({
                              id: comp,
                              primaryText: comp
                            }))
                          ]
                        }
                      ]}
                      onSelect={(opt) => setCompanyFilter(opt.id)}
                      onClear={() => setCompanyFilter('all')}
                      dropdownWidth="wide"
                      triggerClassName="w-full h-8 px-2.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                      Colour
                    </label>
                    <select
                      value={colourFilter}
                      onChange={(e) => setColourFilter(e.target.value)}
                      className="w-full h-8 px-2.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-slate-900 cursor-pointer"
                    >
                      <option value="all">All Colours ({availableColours.length})</option>
                      {availableColours.map((col) => (
                        <option key={col} value={col}>
                          {col}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                      Process
                    </label>
                    <select
                      value={processFilter}
                      onChange={(e) => setProcessFilter(e.target.value)}
                      className="w-full h-8 px-2.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-slate-900 cursor-pointer"
                    >
                      <option value="all">All Processes ({availableProcesses.length})</option>
                      {availableProcesses.map((proc) => (
                        <option key={proc} value={proc}>
                          {proc}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                      Unit
                    </label>
                    <select
                      value={unitFilter}
                      onChange={(e) => setUnitFilter(e.target.value)}
                      className="w-full h-8 px-2.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-slate-900 cursor-pointer"
                    >
                      <option value="all">All Units</option>
                      {availableUnits.map((u) => (
                        <option key={u} value={u}>
                          {u.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                      Status
                    </label>
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                      className="w-full h-8 px-2.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-slate-900 cursor-pointer"
                    >
                      <option value="all">All Status</option>
                      <option value="invoiced">Invoiced</option>
                      <option value="partial">Partially Invoiced</option>
                      <option value="ready">Ready for Invoice</option>
                      <option value="pending">Pending</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                      From Date
                    </label>
                    <input
                      type="date"
                      value={fromDate}
                      onChange={(e) => setFromDate(e.target.value)}
                      className="w-full h-8 px-2.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-slate-900 cursor-pointer"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                      To Date
                    </label>
                    <input
                      type="date"
                      value={toDate}
                      onChange={(e) => setToDate(e.target.value)}
                      className="w-full h-8 px-2.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-slate-900 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Clear All
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsFiltersOpen(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold text-xs hover:bg-slate-800 cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
                </div>,
                document.body
              )}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-8 px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer inline-flex items-center gap-1"
              title="Reset Report Filters"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Table (exact Invoice-Eligible Items structure without checkboxes/selection buttons) */}
      <div className={`overflow-x-auto overflow-y-auto ${isMaximized ? 'flex-1' : 'max-h-[640px]'}`}>
        <table className="w-full text-left border-collapse text-xs min-w-[1250px] border border-slate-200">
          <thead className="sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79] font-bold uppercase tracking-wider text-[11px] border-b-2 border-slate-300">
            <tr>
              <th className="py-3 px-3 border-r border-slate-300 whitespace-nowrap">PO Number</th>
              <th className="py-3 px-3 border-r border-slate-300 whitespace-nowrap">Style No</th>
              <th className="py-3 px-3 border-r border-slate-300 whitespace-nowrap">Colour &amp; Code</th>
              <th className="py-3 px-3 border-r border-slate-300 whitespace-nowrap">Process</th>
              <th className="py-3 px-3 border-r border-slate-300 text-right whitespace-nowrap">Ordered</th>
              <th className="py-3 px-3 border-r border-slate-300 text-right whitespace-nowrap">Received Inward</th>
              <th className="py-3 px-3 border-r border-slate-300 text-right whitespace-nowrap">
                Order - Inward Diff
              </th>
              <th className="py-3 px-3 border-r border-slate-300 text-right whitespace-nowrap">
                Dispatched Outward
              </th>
              <th className="py-3 px-3 border-r border-slate-300 text-right whitespace-nowrap">
                Inward - Outward Diff
              </th>
              <th className="py-3 px-3 border-r border-slate-300 text-right whitespace-nowrap bg-emerald-50/70 text-emerald-900">
                Invoiced Qty
              </th>
              <th className="py-3 px-3 border-r border-slate-300 text-right whitespace-nowrap bg-amber-50/70 text-amber-900">
                Need to Invoice
              </th>
              <th className="py-3 px-3 border-r border-slate-300 text-center whitespace-nowrap">Unit</th>
              <th className="py-3 px-3 text-center whitespace-nowrap">Invoice Status</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan={13} className="py-12 text-center text-xs text-slate-500">
                  Loading Invoice Report...
                </td>
              </tr>
            ) : filteredGroups.length === 0 ? (
              <tr>
                <td colSpan={13} className="py-12 text-center text-xs text-slate-400">
                  No Purchase Order billing records match your filters.
                </td>
              </tr>
            ) : (
              filteredGroups.map((grp) => (
                <React.Fragment key={grp.poId}>
                  {/* PO Group Banner Row */}
                  <tr className="bg-slate-100/90 border-y border-slate-300">
                    <td colSpan={13} className="py-2 px-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-slate-900 text-xs">
                            PO #{grp.poNumber}
                          </span>
                          <span className="text-slate-400">•</span>
                          <span className="font-semibold text-slate-700">
                            {grp.styleNo} • {grp.itemName}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-white border border-slate-300 text-[10px] font-bold text-slate-800 uppercase">
                            {grp.companyName}
                          </span>
                        </div>
                        <span className="text-[11px] font-semibold text-slate-600">
                          {grp.lines.length} Colour Line(s)
                        </span>
                      </div>
                    </td>
                  </tr>

                  {/* PO Colour Lines */}
                  {grp.lines.map((line) => {
                    const invoiced = line.previouslyInvoicedQty || 0;
                    const further =
                      line.furtherToInvoiceQty ??
                      (line.isFinalizedPO
                        ? 0
                        : round2(
                            Math.max(0, Math.max(line.orderedQty, line.cumulativeOutward) - invoiced)
                          ));
                    const statusBadge = classifyLineStatus(line);

                    return (
                      <tr
                        key={`${grp.poId}_${line.poLineId}`}
                        className="bg-white hover:bg-slate-50/90 border-b border-slate-200 transition-colors"
                      >
                        <td className="py-2.5 px-3 border-r border-slate-200 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {line.poNumber}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 text-slate-700 whitespace-nowrap">
                          {line.styleNo}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">
                          <div className="font-bold text-slate-900">{line.colour}</div>
                          {line.colourCode && (
                            <span className="text-[10px] text-slate-500 font-mono">{line.colourCode}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold uppercase">
                            {line.processType}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 text-right font-bold text-slate-900 whitespace-nowrap">
                          {line.orderedQty.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 text-right font-bold text-slate-900 whitespace-nowrap">
                          {line.cumulativeInward.toLocaleString('en-IN')}
                        </td>
                        <td
                          className={`py-2.5 px-3 border-r border-slate-200 text-right font-bold whitespace-nowrap ${
                            line.orderedVsInwardDiff === 0 ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {line.orderedVsInwardDiff.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 text-right font-bold text-blue-700 whitespace-nowrap">
                          {line.cumulativeOutward.toLocaleString('en-IN')}
                        </td>
                        <td
                          className={`py-2.5 px-3 border-r border-slate-200 text-right font-bold whitespace-nowrap ${
                            line.balanceQty === 0 ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {line.balanceQty.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 text-right font-black text-emerald-800 bg-emerald-50/40 whitespace-nowrap">
                          <div>{invoiced.toLocaleString('en-IN')}</div>
                          {line.invoiceNo && (
                            <span className="block text-[10px] font-mono font-normal text-emerald-700">
                              {line.invoiceNo}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 text-right font-black text-amber-800 bg-amber-50/40 whitespace-nowrap">
                          {further.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 border-r border-slate-200 text-center uppercase text-[10px] font-bold text-slate-600 whitespace-nowrap">
                          {line.unit}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${statusBadge.cls}`}
                          >
                            {statusBadge.key === 'invoiced' ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : statusBadge.key === 'pending' ? (
                              <Clock className="w-3 h-3" />
                            ) : (
                              <AlertCircle className="w-3 h-3" />
                            )}
                            {statusBadge.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </React.Fragment>
              ))
            )}
          </tbody>

          {/* Summary Footer */}
          {filteredGroups.length > 0 && (
            <tfoot>
              <tr className="bg-slate-900 text-white font-bold text-xs">
                <td colSpan={4} className="py-3 px-3 text-right uppercase tracking-wider">
                  Grand Totals ({summary.totalLines} Lines):
                </td>
                <td className="py-3 px-3 text-right">{summary.totalOrdered.toLocaleString('en-IN')}</td>
                <td className="py-3 px-3 text-right">{summary.totalInward.toLocaleString('en-IN')}</td>
                <td className="py-3 px-3 text-right">—</td>
                <td className="py-3 px-3 text-right">{summary.totalOutward.toLocaleString('en-IN')}</td>
                <td className="py-3 px-3 text-right">—</td>
                <td className="py-3 px-3 text-right text-emerald-300">
                  {summary.totalInvoiced.toLocaleString('en-IN')}
                </td>
                <td className="py-3 px-3 text-right text-amber-300">
                  {summary.totalFurther.toLocaleString('en-IN')}
                </td>
                <td colSpan={2} className="py-3 px-3" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
};
