import React, { useMemo, useState } from 'react';
import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Search,
  RotateCcw,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Flame,
  Clock
} from 'lucide-react';
import { ChemicalEntryRecord } from '../../../types/chemicalEntry';
import { useAuth } from '../../../context/AuthContext';
import { formatCurrency, formatDate } from '../../../utils/formatters';
import { PdfExportButton, ExcelExportButton } from '../../../components/ui/ExportButtons';
import { TableMaximizeWrapper } from '../../../components/ui/TableMaximizeWrapper';

interface RawWoodReportProps {
  entries: ChemicalEntryRecord[];
}

type WoodReportSortField =
  | 'date'
  | 'entryNumber'
  | 'itemName'
  | 'boilerStage'
  | 'boilerNo'
  | 'operatorName'
  | 'quantity'
  | 'rate'
  | 'totalAmount';

type SortDirection = 'asc' | 'desc' | 'normal';

function calculateRunLabel(entry: ChemicalEntryRecord): string {
  if (entry.machineRunDuration) return entry.machineRunDuration;
  if (!entry.startTime || !entry.endTime) return '';
  const [sh, sm] = entry.startTime.split(':').map(Number);
  const [eh, em] = entry.endTime.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return '';
  let diff = eh * 60 + em - (sh * 60 + sm);
  if (diff < 0) diff += 24 * 60;
  const hrs = Math.round((diff / 60) * 100) / 100;
  return `${hrs.toFixed(2)} hrs`;
}

export const RawWoodReport: React.FC<RawWoodReportProps> = ({ entries }) => {
  const { canView } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [boilerFilter, setBoilerFilter] = useState<string>('ALL');
  const [materialFilter, setMaterialFilter] = useState<string>('ALL');
  const [operatorFilter, setOperatorFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [sortField, setSortField] = useState<WoodReportSortField | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>('normal');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  const woodEntries = useMemo(() => {
    return entries.filter(
      (e) => e.materialType === 'wood' || (e.entryNumber || '').startsWith('WD-')
    );
  }, [entries]);

  const filterOptions = useMemo(() => {
    const boilers = new Set<string>();
    const materials = new Set<string>();
    const operators = new Set<string>();
    woodEntries.forEach((e) => {
      const b = (e.boilerNo || e.machineNo || '').trim();
      if (b) boilers.add(b);
      const m = (e.chemicalName || '').trim();
      if (m) materials.add(m);
      const o = (e.operatorName || '').trim();
      if (o) operators.add(o);
    });
    return {
      boilers: Array.from(boilers).sort((a, b) => a.localeCompare(b)),
      materials: Array.from(materials).sort((a, b) => a.localeCompare(b)),
      operators: Array.from(operators).sort((a, b) => a.localeCompare(b))
    };
  }, [woodEntries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return woodEntries.filter((e) => {
      if (dateFrom && e.date < dateFrom) return false;
      if (dateTo && e.date > dateTo) return false;
      const boiler = (e.boilerNo || e.machineNo || '').trim();
      if (boilerFilter !== 'ALL' && boiler !== boilerFilter) return false;
      if (materialFilter !== 'ALL' && (e.chemicalName || '').trim() !== materialFilter) return false;
      if (operatorFilter !== 'ALL' && (e.operatorName || '').trim() !== operatorFilter) return false;

      if (q) {
        const hay = [
          e.entryNumber,
          e.date,
          e.chemicalName,
          e.itemCode,
          e.processType,
          boiler,
          e.operatorName,
          e.remarks
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [woodEntries, dateFrom, dateTo, boilerFilter, materialFilter, operatorFilter, searchQuery]);

  const sortedEntries = useMemo(() => {
    const list = [...filteredEntries];
    if (!sortField || sortDirection === 'normal') {
      return list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    }
    const mult = sortDirection === 'asc' ? 1 : -1;
    return list.sort((a, b) => {
      if (sortField === 'quantity' || sortField === 'rate' || sortField === 'totalAmount') {
        return ((Number(a[sortField]) || 0) - (Number(b[sortField]) || 0)) * mult;
      }
      const valA =
        sortField === 'boilerStage'
          ? a.processType || ''
          : sortField === 'boilerNo'
            ? a.boilerNo || a.machineNo || ''
            : sortField === 'itemName'
              ? a.chemicalName || ''
              : (a[sortField] as string) || '';
      const valB =
        sortField === 'boilerStage'
          ? b.processType || ''
          : sortField === 'boilerNo'
            ? b.boilerNo || b.machineNo || ''
            : sortField === 'itemName'
              ? b.chemicalName || ''
              : (b[sortField] as string) || '';
      return valA.localeCompare(valB, undefined, { numeric: true, sensitivity: 'base' }) * mult;
    });
  }, [filteredEntries, sortField, sortDirection]);

  const handleSort = (field: WoodReportSortField) => {
    if (sortField !== field) {
      setSortField(field);
      setSortDirection('asc');
    } else if (sortDirection === 'asc') {
      setSortDirection('desc');
    } else {
      setSortField(null);
      setSortDirection('normal');
    }
  };

  const renderSortIcon = (field: WoodReportSortField) => {
    if (sortField !== field || sortDirection === 'normal') {
      return <ArrowUpDown className="w-3 h-3 text-[#1F4E79]/50 shrink-0" />;
    }
    if (sortDirection === 'asc') {
      return <ArrowUp className="w-3 h-3 text-[#1F4E79] shrink-0" />;
    }
    return <ArrowDown className="w-3 h-3 text-[#1F4E79] shrink-0" />;
  };

  const summary = useMemo(() => {
    let totalWorth = 0;
    const unitTotals = new Map<string, number>();
    const boilersUsed = new Set<string>();
    const materialSummaryMap = new Map<
      string,
      { name: string; code: string; count: number; unitTotals: Map<string, number>; worth: number }
    >();

    sortedEntries.forEach((e) => {
      const qty = Number(e.quantity) || 0;
      const unit = e.unit || 't';
      const amt = Number(e.totalAmount) || 0;
      totalWorth += amt;
      unitTotals.set(unit, (unitTotals.get(unit) || 0) + qty);

      const boiler = (e.boilerNo || e.machineNo || '').trim();
      if (boiler) boilersUsed.add(boiler);

      const mKey = e.itemId || e.chemicalName;
      if (!materialSummaryMap.has(mKey)) {
        materialSummaryMap.set(mKey, {
          name: e.chemicalName || 'Raw Wood',
          code: e.itemCode || '',
          count: 0,
          unitTotals: new Map<string, number>(),
          worth: 0
        });
      }
      const mRec = materialSummaryMap.get(mKey)!;
      mRec.count += 1;
      mRec.worth += amt;
      mRec.unitTotals.set(unit, (mRec.unitTotals.get(unit) || 0) + qty);
    });

    const qtyLabel =
      Array.from(unitTotals.entries())
        .map(([u, q]) => `${q.toLocaleString('en-IN', { maximumFractionDigits: 3 })} ${u}`)
        .join(' + ') || '0';

    return {
      totalEntries: sortedEntries.length,
      qtyLabel,
      totalWorth,
      boilersCount: boilersUsed.size,
      materialBreakdown: Array.from(materialSummaryMap.values())
    };
  }, [sortedEntries]);

  const hasFilters =
    Boolean(searchQuery) ||
    boilerFilter !== 'ALL' ||
    materialFilter !== 'ALL' ||
    operatorFilter !== 'ALL' ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const handleReset = () => {
    setSearchQuery('');
    setBoilerFilter('ALL');
    setMaterialFilter('ALL');
    setOperatorFilter('ALL');
    setDateFrom('');
    setDateTo('');
    setSortField(null);
    setSortDirection('normal');
  };

  const handleExportPdf = () => {
    setExportingPdf(true);
    try {
      const jsPdfConstructor: any = (jsPDF as any).default || jsPDF;
      const doc = new jsPdfConstructor({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const runAutoTable = (autoTable as any).default || autoTable;
      const pageWidth = doc.internal.pageSize.getWidth();
      const margin = 12;

      doc.setTextColor(0, 0, 0);
      doc.setDrawColor(0, 0, 0);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text('PERLA TEXTILES PROCESSOR — RAW WOOD USAGE REPORT', pageWidth / 2, margin + 5, {
        align: 'center'
      });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      const filterLine = [
        dateFrom || dateTo ? `Period: ${dateFrom || 'Start'} to ${dateTo || 'Today'}` : 'All Dates',
        boilerFilter !== 'ALL' ? `Boiler: ${boilerFilter}` : 'All Boilers',
        materialFilter !== 'ALL' ? `Material: ${materialFilter}` : 'All Materials',
        `Total Qty: ${summary.qtyLabel}`,
        `Total Worth: ${formatCurrency(summary.totalWorth)}`
      ].join('  |  ');
      doc.text(filterLine, pageWidth / 2, margin + 11, { align: 'center' });

      const rows = sortedEntries.map((e, idx) => [
        String(idx + 1),
        formatDate(e.date),
        e.entryNumber,
        e.chemicalName,
        e.processType || 'Steam Generation',
        e.boilerNo || e.machineNo || '—',
        e.startTime || e.endTime
          ? `${e.startTime || '—'} to ${e.endTime || '—'}${calculateRunLabel(e) ? ` (${calculateRunLabel(e)})` : ''}`
          : '—',
        e.operatorName || '—',
        `${(Number(e.quantity) || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 })} ${e.unit || 't'}`,
        `Rs. ${(Number(e.rate) || 0).toFixed(2)}`,
        `Rs. ${(Number(e.totalAmount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      ]);

      runAutoTable(doc, {
        startY: margin + 15,
        margin: { left: margin, right: margin },
        head: [[
          '#',
          'Date',
          'Entry No',
          'Wood Material',
          'Boiler Stage',
          'Boiler No',
          'Timing & Run',
          'Operator',
          'Qty & Unit',
          'Rate',
          'Total Worth'
        ]],
        body: rows,
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 8,
          textColor: [0, 0, 0],
          lineColor: [0, 0, 0],
          lineWidth: 0.25,
          cellPadding: 2
        },
        headStyles: {
          fillColor: [240, 240, 240],
          textColor: [0, 0, 0],
          fontStyle: 'bold'
        },
        columnStyles: {
          0: { halign: 'center', cellWidth: 9 },
          8: { halign: 'right', fontStyle: 'bold' },
          9: { halign: 'right' },
          10: { halign: 'right', fontStyle: 'bold' }
        }
      });

      const today = new Date().toISOString().split('T')[0];
      doc.save(`Perla_Raw_Wood_Usage_Report_${today}.pdf`);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = async () => {
    setExportingExcel(true);
    try {
      const workbook = new ExcelJS.Workbook();
      const ws = workbook.addWorksheet('Raw Wood Usage Report');
      ws.columns = [
        { header: 'S.No', key: 'sno', width: 8 },
        { header: 'Date', key: 'date', width: 14 },
        { header: 'Entry Number', key: 'entryNumber', width: 18 },
        { header: 'Wood Material', key: 'chemicalName', width: 28 },
        { header: 'Boiler Stage', key: 'boilerStage', width: 24 },
        { header: 'Boiler Machine', key: 'boilerNo', width: 22 },
        { header: 'Start Time', key: 'startTime', width: 12 },
        { header: 'End Time', key: 'endTime', width: 12 },
        { header: 'Run Duration', key: 'run', width: 16 },
        { header: 'Operator', key: 'operator', width: 18 },
        { header: 'Quantity', key: 'quantity', width: 14 },
        { header: 'Unit', key: 'unit', width: 10 },
        { header: 'Rate (₹)', key: 'rate', width: 14 },
        { header: 'Total Amount (₹)', key: 'totalAmount', width: 18 },
        { header: 'Remarks', key: 'remarks', width: 26 }
      ];

      sortedEntries.forEach((e, idx) => {
        ws.addRow({
          sno: idx + 1,
          date: e.date,
          entryNumber: e.entryNumber,
          chemicalName: e.chemicalName,
          boilerStage: e.processType || 'Steam Generation (Boiler)',
          boilerNo: e.boilerNo || e.machineNo || '—',
          startTime: e.startTime || '—',
          endTime: e.endTime || '—',
          run: calculateRunLabel(e) || '—',
          operator: e.operatorName || '—',
          quantity: Number(e.quantity) || 0,
          unit: e.unit || 't',
          rate: Number(e.rate) || 0,
          totalAmount: Number(e.totalAmount) || 0,
          remarks: e.remarks || ''
        });
      });

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Perla_Raw_Wood_Usage_Report_${new Date().toISOString().split('T')[0]}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      {canView('module-dashboards') && (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Wood Entries (Filtered)
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 font-mono">
            {summary.totalEntries}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Total Wood Consumed
          </div>
          <div className="text-xl font-bold text-slate-900 mt-1.5 font-mono truncate">
            {summary.qtyLabel}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Total Fuel Worth
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 font-mono">
            {formatCurrency(summary.totalWorth)}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Boilers Operated
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 font-mono">
            {summary.boilersCount}
          </div>
        </div>
      </div>
      )}

      {/* Filters & Exports Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search wood entry, boiler, operator..."
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none"
              />
            </div>

            <select
              value={materialFilter}
              onChange={(e) => setMaterialFilter(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 bg-white cursor-pointer"
            >
              <option value="ALL">All Wood Materials</option>
              {filterOptions.materials.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>

            <select
              value={boilerFilter}
              onChange={(e) => setBoilerFilter(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 bg-white cursor-pointer"
            >
              <option value="ALL">All Boilers</option>
              {filterOptions.boilers.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            <select
              value={operatorFilter}
              onChange={(e) => setOperatorFilter(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 bg-white cursor-pointer"
            >
              <option value="ALL">All Operators</option>
              {filterOptions.operators.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 h-9">
              <span className="text-[10px] font-bold text-slate-400 uppercase">From:</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="bg-transparent text-xs text-slate-700 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 h-9">
              <span className="text-[10px] font-bold text-slate-400 uppercase">To:</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="bg-transparent text-xs text-slate-700 focus:outline-none"
              />
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={handleReset}
                className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PdfExportButton onClick={handleExportPdf} loading={exportingPdf} />
            <ExcelExportButton onClick={handleExportExcel} loading={exportingExcel} />
          </div>
        </div>
      </div>

      {/* Detailed Raw Wood Report Table */}
      <TableMaximizeWrapper
        title="Raw Wood Usage Report"
        badge={
          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-amber-100 text-amber-800">
            {sortedEntries.length} records
          </span>
        }
      >
        {(isMaximized) => (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden flex-1 flex flex-col min-h-0">
            <div
              data-table-scroll="true"
              className={`overflow-x-auto overflow-y-auto ${
                isMaximized ? 'flex-1 max-h-none' : 'max-h-[540px]'
              }`}
            >
              <table className="w-full min-w-[1040px] text-left text-xs border-collapse">
                <thead className="sticky top-0 z-20 bg-[#EBF3FA] text-[#1F4E79] font-bold uppercase tracking-wider text-[10px] border-b border-blue-200">
                  <tr>
                    <th
                      onClick={() => handleSort('date')}
                      className="px-3 py-3 border-r border-blue-200/80 cursor-pointer hover:bg-[#DCE9F5]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span>Date</span>
                        {renderSortIcon('date')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('entryNumber')}
                      className="px-3 py-3 border-r border-blue-200/80 cursor-pointer hover:bg-[#DCE9F5]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span>Entry No</span>
                        {renderSortIcon('entryNumber')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('itemName')}
                      className="px-3 py-3 border-r border-blue-200/80 cursor-pointer hover:bg-[#DCE9F5]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span>Raw Wood Material</span>
                        {renderSortIcon('itemName')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('boilerStage')}
                      className="px-3 py-3 border-r border-blue-200/80 cursor-pointer hover:bg-[#DCE9F5]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span>Boiler Stage</span>
                        {renderSortIcon('boilerStage')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('boilerNo')}
                      className="px-3 py-3 border-r border-blue-200/80 cursor-pointer hover:bg-[#DCE9F5]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span>Boiler / Machine</span>
                        {renderSortIcon('boilerNo')}
                      </div>
                    </th>
                    <th className="px-3 py-3 border-r border-blue-200/80">Timing &amp; Run</th>
                    <th
                      onClick={() => handleSort('operatorName')}
                      className="px-3 py-3 border-r border-blue-200/80 cursor-pointer hover:bg-[#DCE9F5]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span>Operator</span>
                        {renderSortIcon('operatorName')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('quantity')}
                      className="px-3 py-3 border-r border-blue-200/80 text-right cursor-pointer hover:bg-[#DCE9F5]"
                    >
                      <div className="flex items-center justify-end gap-1">
                        <span>Qty &amp; Unit</span>
                        {renderSortIcon('quantity')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('rate')}
                      className="px-3 py-3 border-r border-blue-200/80 text-right cursor-pointer hover:bg-[#DCE9F5]"
                    >
                      <div className="flex items-center justify-end gap-1">
                        <span>Rate</span>
                        {renderSortIcon('rate')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('totalAmount')}
                      className="px-3 py-3 text-right cursor-pointer hover:bg-[#DCE9F5]"
                    >
                      <div className="flex items-center justify-end gap-1">
                        <span>Total Worth</span>
                        {renderSortIcon('totalAmount')}
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sortedEntries.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-slate-400">
                        <Flame className="w-8 h-8 mx-auto mb-2 opacity-30" />
                        No raw wood consumption records match your filters.
                      </td>
                    </tr>
                  ) : (
                    sortedEntries.map((e) => {
                      const run = calculateRunLabel(e);
                      return (
                        <tr key={e.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-3 py-2.5 border-r border-slate-200 font-mono text-slate-700">
                            {formatDate(e.date)}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 font-mono font-bold text-[#1F4E79]">
                            {e.entryNumber}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 font-bold text-slate-900">
                            {e.chemicalName}
                            {e.itemCode && (
                              <span className="ml-1.5 text-[10px] font-mono font-normal text-slate-400">
                                {e.itemCode}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 text-slate-700">
                            {e.processType || 'Steam Generation (Boiler)'}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 font-semibold text-slate-800">
                            {e.boilerNo || e.machineNo || '—'}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 font-mono text-slate-600">
                            {e.startTime || e.endTime ? (
                              <div className="flex items-center gap-1 flex-wrap">
                                <Clock className="w-3 h-3 text-slate-400" />
                                <span>
                                  {e.startTime || '—'} to {e.endTime || '—'}
                                </span>
                                {run && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                                    {run}
                                  </span>
                                )}
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 font-medium text-slate-800">
                            {e.operatorName || '—'}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 text-right font-mono font-bold text-slate-900">
                            {(Number(e.quantity) || 0).toLocaleString('en-IN', {
                              maximumFractionDigits: 3
                            })}{' '}
                            {e.unit || 't'}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 text-right font-mono text-slate-600">
                            ₹{(Number(e.rate) || 0).toFixed(2)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900">
                            {formatCurrency(Number(e.totalAmount) || 0)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {sortedEntries.length > 0 && (
                  <tfoot className="sticky bottom-0 z-10 bg-slate-100 border-t-2 border-slate-300 font-bold text-xs">
                    <tr>
                      <td colSpan={7} className="px-3 py-2.5 border-r border-slate-200 text-slate-800">
                        TOTAL ({summary.totalEntries} entries)
                      </td>
                      <td className="px-3 py-2.5 border-r border-slate-200 text-right font-mono text-slate-900">
                        {summary.qtyLabel}
                      </td>
                      <td className="px-3 py-2.5 border-r border-slate-200 text-right text-slate-400">
                        —
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-900">
                        {formatCurrency(summary.totalWorth)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}
      </TableMaximizeWrapper>
    </div>
  );
};
