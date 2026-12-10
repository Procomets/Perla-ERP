import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  StatementInwardRow,
  StatementOutwardRow,
  StatementUnitTotal
} from '../../../types/statement';
import { formatDate, round2 } from '../../../utils/formatters';
import { StatementPdfService } from '../../../services/statementPdfService';
import { PdfExportButton, ExcelExportButton } from '../../../components/ui/ExportButtons';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Scale,
  PackageCheck,
  Search,
  Palette,
  Calendar,
  X,
  RotateCcw,
  ChevronDown,
  Check,
  Layers,
  Clock,
  FileDown,
  Receipt
} from 'lucide-react';

interface StatementLedgerTableProps {
  inwards: StatementInwardRow[];
  outwards: StatementOutwardRow[];
  unitTotals: StatementUnitTotal[];
  companyName: string;
  styleNo?: string;
  poNumber?: string;
  itemName?: string;
  onExportCsv?: () => void;
  onGeneratePartialInvoice?: (
    selectedOutwards: StatementOutwardRow[],
    selectedInwards: StatementInwardRow[]
  ) => void;
}

export const StatementLedgerTable: React.FC<StatementLedgerTableProps> = ({
  inwards,
  outwards,
  unitTotals,
  companyName,
  styleNo,
  poNumber,
  itemName,
  onExportCsv,
  onGeneratePartialInvoice
}) => {
  // Section-specific filter states
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedColours, setSelectedColours] = useState<string[]>([]);
  const [isColourDropdownOpen, setIsColourDropdownOpen] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // View Mode: 'colour-breakdown' (grouped by colour with subtotals matching paper statement) or 'chronological'
  const [viewMode, setViewMode] = useState<'colour-breakdown' | 'chronological'>('colour-breakdown');

  // Statement Date state (editable by user, used for statement header and PDF export)
  const [statementDate, setStatementDate] = useState<string>(
    () => new Date().toISOString().split('T')[0]
  );

  // Independent row selection for Inward (left) and Outward (right) ledger transactions
  const [selectedInwardIds, setSelectedInwardIds] = useState<Set<string>>(new Set());
  const [selectedOutwardIds, setSelectedOutwardIds] = useState<Set<string>>(new Set());

  const colourDropdownRef = useRef<HTMLDivElement>(null);

  // Reset selections when dataset or PO scope changes
  useEffect(() => {
    setSelectedInwardIds(new Set());
    setSelectedOutwardIds(new Set());
  }, [companyName, poNumber, styleNo, inwards, outwards]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        colourDropdownRef.current &&
        !colourDropdownRef.current.contains(event.target as Node)
      ) {
        setIsColourDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Extract distinct colours present across inward and outward data (strictly non-zero)
  const availableColours = useMemo(() => {
    const set = new Set<string>();
    inwards.forEach((row) => {
      if ((row.qtyReceived ?? 0) > 0 && row.colour && row.colour.trim() && row.colour.trim() !== 'All Colours') {
        set.add(row.colour.trim());
      }
    });
    outwards.forEach((row) => {
      if ((row.qtyDispatched ?? 0) > 0 && row.colour && row.colour.trim() && row.colour.trim() !== 'All Colours') {
        set.add(row.colour.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [inwards, outwards]);

  // Count occurrences per colour for badging in dropdown
  const colourCounts = useMemo(() => {
    const counts: Record<string, { inward: number; outward: number }> = {};
    availableColours.forEach((col) => {
      counts[col] = { inward: 0, outward: 0 };
    });
    inwards.forEach((r) => {
      if ((r.qtyReceived ?? 0) > 0 && r.colour && counts[r.colour.trim()]) {
        counts[r.colour.trim()].inward += 1;
      }
    });
    outwards.forEach((r) => {
      if ((r.qtyDispatched ?? 0) > 0 && r.colour && counts[r.colour.trim()]) {
        counts[r.colour.trim()].outward += 1;
      }
    });
    return counts;
  }, [availableColours, inwards, outwards]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
    (selectedColours.length > 0 && selectedColours.length < availableColours.length) ||
    fromDate ||
    toDate
  );

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedColours([]);
    setFromDate('');
    setToDate('');
  };

  const handleToggleColour = (colour: string) => {
    setSelectedColours((prev) => {
      if (prev.length === 0) {
        // If all colours were active, clicking one selects only that one
        return [colour];
      }
      if (prev.includes(colour)) {
        const next = prev.filter((c) => c !== colour);
        return next;
      } else {
        const next = [...prev, colour];
        // If user selected all of them, reset to empty (means all)
        if (next.length === availableColours.length) {
          return [];
        }
        return next;
      }
    });
  };

  const handleSelectOnlyColour = (colour: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedColours([colour]);
    setIsColourDropdownOpen(false);
  };

  const handleSelectAllColours = () => {
    setSelectedColours([]);
  };

  // Helper to extract YYYY-MM-DD from various date formats
  const parseRowDateString = (rawDate: any): string => {
    if (!rawDate) return '';
    if (typeof rawDate === 'string') {
      const match = rawDate.match(/^(\d{4}-\d{2}-\d{2})/);
      if (match) return match[1];
    }
    try {
      const d = new Date(rawDate);
      if (!isNaN(d.getTime())) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      }
    } catch {
      return '';
    }
    return '';
  };

  // Filter Inward rows (strictly non-zero)
  const filteredInwards = useMemo(() => {
    return inwards.filter((row) => {
      // 1. Omit 0 quantity entries
      if ((row.qtyReceived ?? 0) <= 0) return false;

      // 2. Multi-Colour filter (1 or more colours)
      if (selectedColours.length > 0 && selectedColours.length < availableColours.length) {
        const selectedLower = selectedColours.map((c) => c.toLowerCase());
        if (!selectedLower.includes(row.colour?.trim().toLowerCase())) {
          return false;
        }
      }

      // 3. Date filter
      if (fromDate || toDate) {
        const rowDate = parseRowDateString(row.date);
        if (fromDate && (!rowDate || rowDate < fromDate)) return false;
        if (toDate && (!rowDate || rowDate > toDate)) return false;
      }

      // 4. Search query
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const dcMatch = row.dcNo?.toLowerCase().includes(q);
        const colourMatch = row.colour?.toLowerCase().includes(q);
        const inwardNoMatch = row.inwardNo?.toLowerCase().includes(q);
        const styleMatch = row.styleNo?.toLowerCase().includes(q);
        const qtyMatch = row.qtyReceived?.toString().includes(q);
        const unitMatch = row.unit?.toLowerCase().includes(q);
        const formattedDateMatch = formatDate(row.date)?.toLowerCase().includes(q);
        if (
          !dcMatch &&
          !colourMatch &&
          !inwardNoMatch &&
          !styleMatch &&
          !qtyMatch &&
          !unitMatch &&
          !formattedDateMatch
        ) {
          return false;
        }
      }
      return true;
    });
  }, [inwards, selectedColours, availableColours.length, fromDate, toDate, searchQuery]);

  // Filter Outward rows (strictly non-zero)
  const filteredOutwards = useMemo(() => {
    return outwards.filter((row) => {
      // 1. Omit 0 quantity entries
      if ((row.qtyDispatched ?? 0) <= 0) return false;

      // 2. Multi-Colour filter (1 or more colours)
      if (selectedColours.length > 0 && selectedColours.length < availableColours.length) {
        const selectedLower = selectedColours.map((c) => c.toLowerCase());
        if (!selectedLower.includes(row.colour?.trim().toLowerCase())) {
          return false;
        }
      }

      // 3. Date filter
      if (fromDate || toDate) {
        const rowDate = parseRowDateString(row.date);
        if (fromDate && (!rowDate || rowDate < fromDate)) return false;
        if (toDate && (!rowDate || rowDate > toDate)) return false;
      }

      // 4. Search query
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const dcMatch = row.dcNo?.toLowerCase().includes(q);
        const colourMatch = row.colour?.toLowerCase().includes(q);
        const outwardNoMatch = row.outwardNo?.toLowerCase().includes(q);
        const styleMatch = row.styleNo?.toLowerCase().includes(q);
        const qtyMatch = row.qtyDispatched?.toString().includes(q);
        const unitMatch = row.unit?.toLowerCase().includes(q);
        const formattedDateMatch = formatDate(row.date)?.toLowerCase().includes(q);
        if (
          !dcMatch &&
          !colourMatch &&
          !outwardNoMatch &&
          !styleMatch &&
          !qtyMatch &&
          !unitMatch &&
          !formattedDateMatch
        ) {
          return false;
        }
      }
      return true;
    });
  }, [outwards, selectedColours, availableColours.length, fromDate, toDate, searchQuery]);

  // Paired Dual Ledger table row model ensuring exact horizontal alignment between Inward & Outward
  interface DualLedgerTableRow {
    isSubtotal: boolean;
    subtotalColour?: string;
    inwardRow?: StatementInwardRow;
    inwardSubtotalQty?: number;
    inwardUnit?: string;
    outwardRow?: StatementOutwardRow;
    outwardSubtotalQty?: number;
    outwardUnit?: string;
  }

  const tableRows: DualLedgerTableRow[] = useMemo(() => {
    if (viewMode === 'chronological') {
      const maxLen = Math.max(filteredInwards.length, filteredOutwards.length);
      const list: DualLedgerTableRow[] = [];
      for (let i = 0; i < maxLen; i++) {
        list.push({
          isSubtotal: false,
          inwardRow: filteredInwards[i],
          outwardRow: filteredOutwards[i]
        });
      }
      return list;
    }

    // --- COLOUR BREAKDOWN MODE (Aligned colour-by-colour) ---
    const orderedColours: string[] = [];
    const seenColours = new Set<string>();

    filteredInwards.forEach((row) => {
      const col = (row.colour || 'Standard').toUpperCase();
      if (!seenColours.has(col)) {
        seenColours.add(col);
        orderedColours.push(col);
      }
    });

    filteredOutwards.forEach((row) => {
      const col = (row.colour || 'Standard').toUpperCase();
      if (!seenColours.has(col)) {
        seenColours.add(col);
        orderedColours.push(col);
      }
    });

    const inwardsByColour = new Map<string, StatementInwardRow[]>();
    filteredInwards.forEach((row) => {
      const col = (row.colour || 'Standard').toUpperCase();
      if (!inwardsByColour.has(col)) inwardsByColour.set(col, []);
      inwardsByColour.get(col)!.push(row);
    });

    const outwardsByColour = new Map<string, StatementOutwardRow[]>();
    filteredOutwards.forEach((row) => {
      const col = (row.colour || 'Standard').toUpperCase();
      if (!outwardsByColour.has(col)) outwardsByColour.set(col, []);
      outwardsByColour.get(col)!.push(row);
    });

    const list: DualLedgerTableRow[] = [];

    orderedColours.forEach((colName) => {
      const inwList = inwardsByColour.get(colName) || [];
      const outList = outwardsByColour.get(colName) || [];
      const maxCount = Math.max(inwList.length, outList.length);

      let inwSubtotal = 0;
      let outSubtotal = 0;

      for (let i = 0; i < maxCount; i++) {
        const inw = inwList[i];
        const out = outList[i];
        if (inw) inwSubtotal += inw.qtyReceived;
        if (out) outSubtotal += out.qtyDispatched;

        list.push({
          isSubtotal: false,
          inwardRow: inw,
          outwardRow: out
        });
      }

      // Aligned Colour Breakdown Row for BOTH Inward & Outward
      list.push({
        isSubtotal: true,
        subtotalColour: colName,
        inwardSubtotalQty: round2(inwSubtotal),
        inwardUnit: inwList[0]?.unit || 'piece',
        outwardSubtotalQty: round2(outSubtotal),
        outwardUnit: outList[0]?.unit || 'piece'
      });
    });

    return list;
  }, [filteredInwards, filteredOutwards, viewMode]);

  const maxRows = tableRows.length;

  // Compute summary totals for filtered rows
  const displayedUnitTotals = useMemo(() => {
    return unitTotals.map((tot) => {
      const filteredInward = filteredInwards
        .filter((r) => r.unit === tot.unit)
        .reduce((sum, r) => sum + r.qtyReceived, 0);
      const filteredOutward = filteredOutwards
        .filter((r) => r.unit === tot.unit)
        .reduce((sum, r) => sum + r.qtyDispatched, 0);
      const roundedInward = round2(filteredInward);
      const roundedOutward = round2(filteredOutward);
      const balance = round2(roundedInward - roundedOutward);

      return {
        ...tot,
        totalInward: roundedInward,
        totalOutward: roundedOutward,
        balance,
        orderVsInwardDiff: round2(tot.totalOrdered - roundedInward)
      };
    });
  }, [unitTotals, filteredInwards, filteredOutwards]);

  // Grand totals across all filtered rows
  const grandTotalInward = useMemo(
    () => round2(filteredInwards.reduce((sum, r) => sum + r.qtyReceived, 0)),
    [filteredInwards]
  );
  const grandTotalOutward = useMemo(
    () => round2(filteredOutwards.reduce((sum, r) => sum + r.qtyDispatched, 0)),
    [filteredOutwards]
  );

  // Selected Inward & Outward rows (for selective statement PDF generation)
  const selectedInwards = useMemo(
    () => filteredInwards.filter((r) => selectedInwardIds.has(r.id)),
    [filteredInwards, selectedInwardIds]
  );
  const selectedOutwards = useMemo(
    () => filteredOutwards.filter((r) => selectedOutwardIds.has(r.id)),
    [filteredOutwards, selectedOutwardIds]
  );
  const totalSelectedCount = selectedInwards.length + selectedOutwards.length;

  const allInwardsSelected =
    filteredInwards.length > 0 && filteredInwards.every((r) => selectedInwardIds.has(r.id));
  const allOutwardsSelected =
    filteredOutwards.length > 0 && filteredOutwards.every((r) => selectedOutwardIds.has(r.id));

  const toggleSelectInward = (id: string) => {
    setSelectedInwardIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllInwards = () => {
    setSelectedInwardIds((prev) => {
      const next = new Set(prev);
      if (allInwardsSelected) {
        filteredInwards.forEach((r) => next.delete(r.id));
      } else {
        filteredInwards.forEach((r) => next.add(r.id));
      }
      return next;
    });
  };

  const toggleSelectOutward = (id: string) => {
    setSelectedOutwardIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllOutwards = () => {
    setSelectedOutwardIds((prev) => {
      const next = new Set(prev);
      if (allOutwardsSelected) {
        filteredOutwards.forEach((r) => next.delete(r.id));
      } else {
        filteredOutwards.forEach((r) => next.add(r.id));
      }
      return next;
    });
  };

  // Download PDF Handler (Full / Filtered view)
  const handleDownloadPdf = () => {
    StatementPdfService.downloadStatementPdf({
      companyName,
      statementDate: statementDate ? formatDate(statementDate) : undefined,
      styleNo,
      poNumber,
      itemName,
      inwards: filteredInwards,
      outwards: filteredOutwards,
      selectedColours: selectedColours.length > 0 ? selectedColours : undefined
    });
  };

  // Generate Statement PDF Handler (Strictly for selected Inward & Outward rows)
  const handleDownloadSelectedPdf = () => {
    if (selectedInwards.length === 0 && selectedOutwards.length === 0) return;
    const derivedColours = Array.from(
      new Set(
        [...selectedInwards.map((r) => r.colour), ...selectedOutwards.map((r) => r.colour)]
          .map((c) => (c || '').trim())
          .filter((c) => c && c !== 'All Colours')
      )
    );
    StatementPdfService.downloadStatementPdf({
      companyName,
      statementDate: statementDate ? formatDate(statementDate) : undefined,
      styleNo,
      poNumber,
      itemName,
      inwards: selectedInwards,
      outwards: selectedOutwards,
      selectedColours: derivedColours.length > 0 ? derivedColours : undefined
    });
  };

  // Export Excel / CSV Handler
  const handleExportCsvAction = () => {
    if (onExportCsv) {
      onExportCsv();
      return;
    }
    const csvRows: string[] = [];
    csvRows.push(`PERLA TEXTILES PROCESSOR — RECONCILIATION STATEMENT`);
    csvRows.push(`Company Name:,"${companyName}"`);
    csvRows.push(`Style No:,"${styleNo || 'All Styles'}"`);
    csvRows.push(`PO Number:,"${poNumber || 'All POs'}"`);
    csvRows.push(`Item Name:,"${itemName || 'All Items'}"`);
    csvRows.push(`Statement Date:,"${statementDate}"`);
    csvRows.push('');
    csvRows.push('Type,DC No,Date,Colour,Quantity,Unit');
    filteredInwards.forEach((inw) => {
      csvRows.push(`"Inward","${inw.dcNo || inw.inwardNo}","${inw.date}","${inw.colour}",${inw.qtyReceived},"${inw.unit}"`);
    });
    filteredOutwards.forEach((outw) => {
      csvRows.push(`"Outward","${outw.dcNo || outw.outwardNo}","${outw.date}","${outw.colour}",${outw.qtyDispatched},"${outw.unit}"`);
    });
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Statement_${companyName.replace(/[^a-zA-Z0-9]/g, '_')}_${statementDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Colour button label computation
  const colourButtonLabel = useMemo(() => {
    if (availableColours.length === 0) return 'No Colours';
    if (selectedColours.length === 0 || selectedColours.length === availableColours.length) {
      return `All Colours (${availableColours.length})`;
    }
    if (selectedColours.length === 1) {
      return selectedColours[0];
    }
    return `${selectedColours.length} Colours (${selectedColours.slice(0, 2).join(', ')}${
      selectedColours.length > 2 ? ` +${selectedColours.length - 2}` : ''
    })`;
  }, [availableColours.length, selectedColours]);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
      {/* Table Header Banner */}
      <div className="p-4 bg-slate-50/90 border-b border-slate-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-[#1F4E79]" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Side-by-Side Dual Ledger Reconciliation Table
          </h3>
        </div>

        {/* Action Controls: Counts, Statement Date, PDF Download */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Inward / Outward counts */}
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-3 mr-1">
            <span className="flex items-center gap-1 text-emerald-800">
              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
              {hasActiveFilters ? `${filteredInwards.length} of ${inwards.length}` : inwards.length} Inward DC(s)
            </span>
            <span className="flex items-center gap-1 text-blue-800">
              <ArrowUpRight className="w-3.5 h-3.5 text-blue-600" />
              {hasActiveFilters ? `${filteredOutwards.length} of ${outwards.length}` : outwards.length} Outward DC(s)
            </span>
          </div>

          {/* Statement Date Picker */}
          <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-2.5 h-8 shadow-2xs">
            <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider whitespace-nowrap">
              Statement Date:
            </span>
            <input
              type="date"
              value={statementDate}
              onChange={(e) => setStatementDate(e.target.value)}
              className="text-xs font-semibold text-slate-900 bg-transparent focus:outline-none cursor-pointer"
              title="Change statement date for header and PDF download"
            />
          </div>

          {/* PDF Download Button, Selected Statement PDF Button & Excel Export Button */}
          <button
            type="button"
            onClick={handleDownloadSelectedPdf}
            disabled={totalSelectedCount === 0}
            title={
              totalSelectedCount > 0
                ? `Generate statement PDF with ${selectedInwards.length} selected Inward(s) and ${selectedOutwards.length} selected Outward(s)`
                : 'Select one or more Inward / Outward rows in the table below to export a custom PDF statement'
            }
            className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold text-white bg-[#1F4E79] hover:bg-[#163a5c] active:bg-[#0f2b46] border border-[#163a5c]/60 shadow-2xs transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed select-none"
          >
            <FileDown className="w-3.5 h-3.5 shrink-0" />
            <span>
              {totalSelectedCount > 0
                ? `Generate Selected Statement (${selectedInwards.length} Inw / ${selectedOutwards.length} Out)`
                : 'Generate Selected Statement (PDF)'}
            </span>
          </button>

          {onGeneratePartialInvoice && (
            <button
              type="button"
              onClick={() => onGeneratePartialInvoice(selectedOutwards, selectedInwards)}
              disabled={totalSelectedCount === 0}
              title={
                totalSelectedCount > 0
                  ? 'Generate a non-stored Partial Invoice PDF for only the selected colour(s) & quantity'
                  : 'Select one or more rows below to generate a Partial Invoice'
              }
              className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold text-white bg-black hover:bg-neutral-800 border border-black shadow-2xs transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed select-none"
            >
              <Receipt className="w-3.5 h-3.5 shrink-0" />
              <span>Generate Partial Invoice</span>
            </button>
          )}

          {totalSelectedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedInwardIds(new Set());
                setSelectedOutwardIds(new Set());
              }}
              title="Clear selected inward & outward rows"
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-semibold text-slate-600 bg-white hover:bg-slate-100 border border-slate-300 shadow-2xs transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}

          <PdfExportButton
            size="sm"
            onClick={handleDownloadPdf}
            disabled={filteredInwards.length === 0 && filteredOutwards.length === 0}
            label="Download Statement (PDF)"
            title="Download full reconciliation statement PDF matching delivery statement format"
          />

          <ExcelExportButton
            size="sm"
            onClick={handleExportCsvAction}
            disabled={filteredInwards.length === 0 && filteredOutwards.length === 0}
            label="Export Excel"
            title="Export statement to Excel / CSV"
          />
        </div>
      </div>

      {/* Section-Specific Filter Bar: Search, Multi-Colour Filter, Date-Wise */}
      <div className="p-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 w-full min-w-0 sm:min-w-[280px]">
          {/* 1. Search Bar */}
          <div className="relative flex-1 sm:flex-initial sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search DC No, Colour, Qty..."
              className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1F4E79] focus:border-[#1F4E79] transition shadow-2xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* 2. Multi-Colour Filter (Supports 1 or more colours) */}
          <div className="relative" ref={colourDropdownRef}>
            <button
              type="button"
              onClick={() => setIsColourDropdownOpen((prev) => !prev)}
              className={`flex items-center gap-2 bg-white border rounded-lg px-2.5 py-1 text-xs font-semibold shadow-2xs transition cursor-pointer ${
                selectedColours.length > 0 && selectedColours.length < availableColours.length
                  ? 'border-[#1F4E79] text-[#1F4E79] bg-blue-50/40 ring-1 ring-[#1F4E79]'
                  : 'border-slate-300 text-slate-800 hover:border-slate-400'
              }`}
            >
              <Palette className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">Colour:</span>
              <span className="max-w-[170px] truncate">{colourButtonLabel}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                  isColourDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {/* Floating Multi-Select Dropdown Menu */}
            {isColourDropdownOpen && (
              <div className="absolute left-0 top-full mt-1.5 w-72 bg-white rounded-xl border border-slate-200 shadow-xl z-50 p-2 text-xs">
                {/* Header with actions */}
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 px-1">
                  <span className="font-bold text-slate-800 text-[11px] uppercase tracking-wider">
                    Filter by Colour (Multi-select)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleSelectAllColours}
                      className="text-[11px] text-[#1F4E79] hover:underline font-bold cursor-pointer"
                    >
                      Select All
                    </button>
                    <span className="text-slate-300">•</span>
                    <button
                      type="button"
                      onClick={() => setSelectedColours([])}
                      className="text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {/* Colour Checkbox List */}
                <div className="max-h-56 overflow-y-auto space-y-1 py-1">
                  {availableColours.length === 0 ? (
                    <p className="text-slate-400 text-center py-3 text-xs italic">No colours available</p>
                  ) : (
                    availableColours.map((col) => {
                      const isSelected =
                        selectedColours.length === 0 || selectedColours.includes(col);
                      const isStrictlyFiltered =
                        selectedColours.length > 0 && selectedColours.includes(col);
                      const counts = colourCounts[col];

                      return (
                        <div
                          key={col}
                          onClick={() => handleToggleColour(col)}
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg cursor-pointer transition ${
                            isStrictlyFiltered
                              ? 'bg-blue-50/80 text-blue-950 font-bold'
                              : isSelected
                              ? 'hover:bg-slate-50 text-slate-800'
                              : 'text-slate-400 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition ${
                                isSelected
                                  ? 'bg-[#1F4E79] border-[#1F4E79] text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                            </div>
                            <span className="truncate">{col}</span>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {counts && (
                              <span className="text-[10px] text-slate-400 font-medium">
                                ↓{counts.inward} ↑{counts.outward}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={(e) => handleSelectOnlyColour(col, e)}
                              className="text-[10px] font-bold text-slate-400 hover:text-[#1F4E79] px-1 py-0.5 rounded hover:bg-slate-200/60 transition cursor-pointer"
                              title={`Select only ${col}`}
                            >
                              only
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Footer status */}
                <div className="pt-2 mt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 px-1">
                  <span>
                    {selectedColours.length === 0 || selectedColours.length === availableColours.length
                      ? `All ${availableColours.length} colours shown`
                      : `${selectedColours.length} of ${availableColours.length} colours selected`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsColourDropdownOpen(false)}
                    className="font-bold text-[#1F4E79] hover:underline cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 3. Date-Wise Filter */}
          <div className="flex items-center gap-2 bg-white border border-slate-300 rounded-lg px-2.5 py-1 shadow-2xs">
            <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">Date:</span>
            <div className="flex items-center gap-1">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                title="From Date"
                className="text-xs font-medium text-slate-800 bg-transparent focus:outline-none cursor-pointer"
              />
              <span className="text-slate-400 text-xs">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                title="To Date"
                className="text-xs font-medium text-slate-800 bg-transparent focus:outline-none cursor-pointer"
              />
              {(fromDate || toDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setFromDate('');
                    setToDate('');
                  }}
                  className="text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer ml-0.5"
                  title="Clear date filter"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Side: Matched Counts & View Mode Toggle (replaces reset button near filters) */}
        <div className="flex items-center gap-2">
          {hasActiveFilters && (
            <span className="text-[11px] font-bold text-[#1F4E79] bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg">
              Matched: {filteredInwards.length} Inward • {filteredOutwards.length} Outward
            </span>
          )}

          {/* View Mode Toggle: Colour Breakdown vs Chronological */}
          <div className="inline-flex rounded-lg border border-slate-300 p-0.5 bg-slate-100 text-xs font-semibold h-8 items-center">
            <button
              type="button"
              onClick={() => setViewMode('colour-breakdown')}
              className={`h-full px-2.5 rounded-md text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'colour-breakdown'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Group both inward and outward dispatches by colour with matching aligned subtotals"
            >
              <Layers className="w-3 h-3 text-[#1F4E79]" />
              Colour Breakdown
            </button>
            <button
              type="button"
              onClick={() => setViewMode('chronological')}
              className={`h-full px-2.5 rounded-md text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'chronological'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Show transactions in pure chronological order"
            >
              <Clock className="w-3 h-3 text-slate-500" />
              Chronological
            </button>
          </div>
        </div>
      </div>

      {/* Main Dual-Section Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-center text-xs border-collapse border border-slate-300 min-w-[950px]">
          <thead>
            {/* Top Super-Header Row */}
            <tr className="border-b border-slate-300 text-xs font-bold uppercase tracking-wider">
              {/* Left Section Heading */}
              <th
                colSpan={6}
                className="py-3 px-4 bg-emerald-50 text-emerald-950 border border-slate-300 border-r-4 border-r-slate-400"
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-sm font-black text-emerald-900">
                    <ArrowDownLeft className="w-4 h-4 text-emerald-700" />
                    INWARD (Receipts from Customer)
                  </span>
                  <span className="text-[11px] text-emerald-700 font-semibold lowercase">
                    {filteredInwards.length} transaction(s){hasActiveFilters && ` (of ${inwards.length})`}
                    {selectedInwards.length > 0 && ` • ${selectedInwards.length} selected`}
                    {viewMode === 'colour-breakdown' && ' • Grouped by Colour'}
                  </span>
                </div>
              </th>

              {/* Right Section Heading */}
              <th
                colSpan={6}
                className="py-3 px-4 bg-blue-50 text-blue-950 border border-slate-300"
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-sm font-black text-blue-900">
                    <ArrowUpRight className="w-4 h-4 text-blue-700" />
                    OUTWARD (Dispatches to Customer)
                  </span>
                  <span className="text-[11px] text-blue-700 font-semibold lowercase">
                    {filteredOutwards.length} transaction(s){hasActiveFilters && ` (of ${outwards.length})`}
                    {selectedOutwards.length > 0 && ` • ${selectedOutwards.length} selected`}
                    {viewMode === 'colour-breakdown' && ' • Grouped by Colour'}
                  </span>
                </div>
              </th>
            </tr>

            {/* Column Headers */}
            <tr className="bg-slate-100 text-slate-700 font-semibold text-[11px] uppercase border-b border-slate-300">
              {/* Inward Columns */}
              <th className="py-2.5 px-2 border border-slate-300 text-center w-10 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={allInwardsSelected}
                  disabled={filteredInwards.length === 0}
                  onChange={toggleSelectAllInwards}
                  className="w-3.5 h-3.5 rounded border-slate-400 accent-emerald-700 cursor-pointer"
                  title="Select / deselect all Inward transactions"
                />
              </th>
              <th className="py-2.5 px-3 border border-slate-300 text-center w-28 whitespace-nowrap">Date</th>
              <th className="py-2.5 px-3 border border-slate-300 text-center w-36 whitespace-nowrap">DC No.</th>
              <th className="py-2.5 px-3 border border-slate-300 text-center whitespace-nowrap">Colour</th>
              <th className="py-2.5 px-3 border border-slate-300 text-center w-28 whitespace-nowrap">Qty Received</th>
              <th className="py-2.5 px-3 border border-slate-300 border-r-4 border-r-slate-400 text-center w-16 whitespace-nowrap">Unit</th>

              {/* Outward Columns */}
              <th className="py-2.5 px-2 border border-slate-300 text-center w-10 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={allOutwardsSelected}
                  disabled={filteredOutwards.length === 0}
                  onChange={toggleSelectAllOutwards}
                  className="w-3.5 h-3.5 rounded border-slate-400 accent-[#1F4E79] cursor-pointer"
                  title="Select / deselect all Outward transactions"
                />
              </th>
              <th className="py-2.5 px-3 border border-slate-300 text-center w-28 whitespace-nowrap">Date</th>
              <th className="py-2.5 px-3 border border-slate-300 text-center w-36 whitespace-nowrap">DC No.</th>
              <th className="py-2.5 px-3 border border-slate-300 text-center whitespace-nowrap">Colour</th>
              <th className="py-2.5 px-3 border border-slate-300 text-center w-28 whitespace-nowrap">Qty Dispatched</th>
              <th className="py-2.5 px-3 border border-slate-300 text-center w-16 whitespace-nowrap">Unit</th>
            </tr>
          </thead>

          <tbody>
            {maxRows === 0 ? (
              <tr>
                <td
                  colSpan={12}
                  className="py-12 text-center text-xs text-slate-400 bg-slate-50/30 border border-slate-200"
                >
                  <PackageCheck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  {hasActiveFilters ? (
                    <div className="space-y-2">
                      <p className="font-semibold text-slate-600">No transactions match your filter criteria.</p>
                      <p className="text-[11px] text-slate-400">
                        Try adjusting your search query, colour selection, or date range.
                      </p>
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1F4E79] bg-blue-50 hover:bg-blue-100 rounded-lg transition cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset Table Filters
                      </button>
                    </div>
                  ) : (
                    'No non-zero transactions recorded yet for this scope. Select a Customer and Purchase Order to view live reconciliation ledger.'
                  )}
                </td>
              </tr>
            ) : (
              tableRows.map((rowItem, idx) => {
                const isEven = idx % 2 === 0;

                return (
                  <tr
                    key={idx}
                    className={`${
                      rowItem.isSubtotal
                        ? 'bg-slate-100/90 font-bold border-y border-slate-300'
                        : isEven
                        ? 'bg-white'
                        : 'bg-slate-50/40'
                    } hover:bg-slate-100/60 transition-colors`}
                  >
                    {/* --- LEFT SECTION: INWARD --- */}
                    {rowItem.isSubtotal ? (
                      <>
                        <td className="py-2 px-2 border border-slate-200 text-center text-slate-400 italic text-[11px] whitespace-nowrap">
                          —
                        </td>
                        <td className="py-2 px-3 border border-slate-200 text-center text-slate-400 italic text-[11px] whitespace-nowrap">
                          —
                        </td>
                        <td className="py-2 px-3 border border-slate-200 text-center text-slate-400 italic text-[11px] whitespace-nowrap">
                          —
                        </td>
                        <td className="py-2 px-3 border border-slate-200 text-center font-black text-emerald-900 whitespace-nowrap uppercase tracking-wider text-[11px]">
                          {rowItem.subtotalColour} Total
                        </td>
                        <td className="py-2 px-3 border border-slate-200 text-center font-black text-emerald-800 bg-emerald-100/50 whitespace-nowrap text-xs">
                          {(rowItem.inwardSubtotalQty || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2 px-3 border border-slate-200 border-r-4 border-r-slate-400 text-center text-emerald-800 uppercase font-bold text-[10px] whitespace-nowrap">
                          {rowItem.inwardUnit}
                        </td>
                      </>
                    ) : rowItem.inwardRow ? (
                      (() => {
                        const inw = rowItem.inwardRow!;
                        const isInwSelected = selectedInwardIds.has(inw.id);
                        const inwBg = isInwSelected ? 'bg-emerald-50/80' : '';
                        return (
                          <>
                            <td
                              onClick={() => toggleSelectInward(inw.id)}
                              className={`py-2 px-2 border border-slate-200 text-center cursor-pointer ${inwBg}`}
                            >
                              <input
                                type="checkbox"
                                checked={isInwSelected}
                                onChange={() => toggleSelectInward(inw.id)}
                                onClick={(e) => e.stopPropagation()}
                                className="w-3.5 h-3.5 rounded border-slate-300 accent-emerald-700 cursor-pointer"
                                title={`Select Inward DC ${inw.dcNo}`}
                              />
                            </td>
                            <td
                              onClick={() => toggleSelectInward(inw.id)}
                              className={`py-2 px-3 border border-slate-200 text-center text-slate-600 whitespace-nowrap cursor-pointer ${inwBg}`}
                            >
                              {formatDate(inw.date)}
                            </td>
                            <td
                              onClick={() => toggleSelectInward(inw.id)}
                              className={`py-2 px-3 border border-slate-200 text-center font-semibold text-slate-800 whitespace-nowrap cursor-pointer ${inwBg}`}
                            >
                              <span className="font-mono text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded text-[11px]">
                                {inw.dcNo}
                              </span>
                            </td>
                            <td
                              onClick={() => toggleSelectInward(inw.id)}
                              className={`py-2 px-3 border border-slate-200 text-center font-medium text-slate-900 whitespace-nowrap cursor-pointer ${inwBg}`}
                            >
                              {inw.colour}
                            </td>
                            <td
                              onClick={() => toggleSelectInward(inw.id)}
                              className={`py-2 px-3 border border-slate-200 text-center font-bold text-emerald-700 whitespace-nowrap cursor-pointer ${inwBg}`}
                            >
                              {inw.qtyReceived.toLocaleString('en-IN')}
                            </td>
                            <td
                              onClick={() => toggleSelectInward(inw.id)}
                              className={`py-2 px-3 border border-slate-200 border-r-4 border-r-slate-400 text-center text-slate-500 uppercase font-semibold text-[10px] whitespace-nowrap cursor-pointer ${inwBg}`}
                            >
                              {inw.unit}
                            </td>
                          </>
                        );
                      })()
                    ) : (
                      <>
                        <td className="py-2 px-2 border border-slate-200 text-slate-300 italic text-[11px] text-center whitespace-nowrap">—</td>
                        <td className="py-2 px-3 border border-slate-200 text-slate-300 italic text-[11px] text-center whitespace-nowrap">—</td>
                        <td className="py-2 px-3 border border-slate-200 text-slate-300 italic text-[11px] text-center whitespace-nowrap">—</td>
                        <td className="py-2 px-3 border border-slate-200 text-slate-300 italic text-[11px] text-center whitespace-nowrap">—</td>
                        <td className="py-2 px-3 border border-slate-200 text-slate-300 italic text-[11px] text-center whitespace-nowrap">—</td>
                        <td className="py-2 px-3 border border-slate-200 border-r-4 border-r-slate-400 text-slate-300 italic text-[11px] text-center whitespace-nowrap">—</td>
                      </>
                    )}

                    {/* --- RIGHT SECTION: OUTWARD --- */}
                    {rowItem.isSubtotal ? (
                      <>
                        <td className="py-2 px-2 border border-slate-200 text-center text-slate-400 italic text-[11px] whitespace-nowrap">
                          —
                        </td>
                        <td className="py-2 px-3 border border-slate-200 text-center text-slate-400 italic text-[11px] whitespace-nowrap">
                          —
                        </td>
                        <td className="py-2 px-3 border border-slate-200 text-center text-slate-400 italic text-[11px] whitespace-nowrap">
                          —
                        </td>
                        <td className="py-2 px-3 border border-slate-200 text-center font-black text-[#1F4E79] whitespace-nowrap uppercase tracking-wider text-[11px]">
                          {rowItem.subtotalColour} Total
                        </td>
                        <td className="py-2 px-3 border border-slate-200 text-center font-black text-blue-900 bg-blue-100/50 whitespace-nowrap text-xs">
                          {(rowItem.outwardSubtotalQty || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2 px-3 border border-slate-200 text-center text-blue-800 uppercase font-bold text-[10px] whitespace-nowrap">
                          {rowItem.outwardUnit}
                        </td>
                      </>
                    ) : rowItem.outwardRow ? (
                      (() => {
                        const out = rowItem.outwardRow!;
                        const isOutSelected = selectedOutwardIds.has(out.id);
                        const outBg = isOutSelected ? 'bg-blue-50/80' : '';
                        return (
                          <>
                            <td
                              onClick={() => toggleSelectOutward(out.id)}
                              className={`py-2 px-2 border border-slate-200 text-center cursor-pointer ${outBg}`}
                            >
                              <input
                                type="checkbox"
                                checked={isOutSelected}
                                onChange={() => toggleSelectOutward(out.id)}
                                onClick={(e) => e.stopPropagation()}
                                className="w-3.5 h-3.5 rounded border-slate-300 accent-[#1F4E79] cursor-pointer"
                                title={`Select Outward DC ${out.dcNo}`}
                              />
                            </td>
                            <td
                              onClick={() => toggleSelectOutward(out.id)}
                              className={`py-2 px-3 border border-slate-200 text-center text-slate-600 whitespace-nowrap cursor-pointer ${outBg}`}
                            >
                              {formatDate(out.date)}
                            </td>
                            <td
                              onClick={() => toggleSelectOutward(out.id)}
                              className={`py-2 px-3 border border-slate-200 text-center font-semibold text-slate-800 whitespace-nowrap cursor-pointer ${outBg}`}
                            >
                              <span className="font-mono text-[#1F4E79] bg-blue-50 px-1.5 py-0.5 rounded text-[11px] font-bold">
                                {out.dcNo}
                              </span>
                            </td>
                            <td
                              onClick={() => toggleSelectOutward(out.id)}
                              className={`py-2 px-3 border border-slate-200 text-center font-medium text-slate-900 whitespace-nowrap cursor-pointer ${outBg}`}
                            >
                              {out.colour}
                            </td>
                            <td
                              onClick={() => toggleSelectOutward(out.id)}
                              className={`py-2 px-3 border border-slate-200 text-center font-bold text-blue-700 whitespace-nowrap cursor-pointer ${outBg}`}
                            >
                              {out.qtyDispatched.toLocaleString('en-IN')}
                            </td>
                            <td
                              onClick={() => toggleSelectOutward(out.id)}
                              className={`py-2 px-3 border border-slate-200 text-center text-slate-500 uppercase font-semibold text-[10px] whitespace-nowrap cursor-pointer ${outBg}`}
                            >
                              {out.unit}
                            </td>
                          </>
                        );
                      })()
                    ) : (
                      <>
                        <td className="py-2 px-2 border border-slate-200 text-slate-300 italic text-[11px] text-center whitespace-nowrap">—</td>
                        <td className="py-2 px-3 border border-slate-200 text-slate-300 italic text-[11px] text-center whitespace-nowrap">—</td>
                        <td className="py-2 px-3 border border-slate-200 text-slate-300 italic text-[11px] text-center whitespace-nowrap">—</td>
                        <td className="py-2 px-3 border border-slate-200 text-slate-300 italic text-[11px] text-center whitespace-nowrap">—</td>
                        <td className="py-2 px-3 border border-slate-200 text-slate-300 italic text-[11px] text-center whitespace-nowrap">—</td>
                        <td className="py-2 px-3 border border-slate-200 text-slate-300 italic text-[11px] text-center whitespace-nowrap">—</td>
                      </>
                    )}
                  </tr>
                );
              })
            )}

            {/* Bottom Grand Total Row (always visible when rows exist) */}
            {maxRows > 0 && (
              <tr className="bg-slate-100 font-bold text-slate-900 border-t-2 border-slate-400">
                {/* Inward Total */}
                <td colSpan={4} className="py-2.5 px-3 border border-slate-300 text-right uppercase tracking-wider text-[11px]">
                  Total Inward Receipts:
                </td>
                <td className="py-2.5 px-3 border border-slate-300 text-center font-black text-emerald-800 text-sm">
                  {grandTotalInward.toLocaleString('en-IN')}
                </td>
                <td className="py-2.5 px-3 border border-slate-300 border-r-4 border-r-slate-400 text-center text-slate-600 uppercase text-[10px]">
                  {Array.from(new Set(filteredInwards.map((r) => r.unit).filter(Boolean))).join(' / ') || 'piece'}
                </td>

                {/* Outward Total */}
                <td colSpan={4} className="py-2.5 px-3 border border-slate-300 text-right uppercase tracking-wider text-[11px]">
                  Total Outward Dispatches:
                </td>
                <td className="py-2.5 px-3 border border-slate-300 text-center font-black text-blue-800 text-sm">
                  {grandTotalOutward.toLocaleString('en-IN')}
                </td>
                <td className="py-2.5 px-3 border border-slate-300 text-center text-slate-600 uppercase text-[10px]">
                  {Array.from(new Set(filteredOutwards.map((r) => r.unit).filter(Boolean))).join(' / ') || 'piece'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* D. Quantity Summary at the Bottom */}
      <div className="p-5 bg-gradient-to-r from-slate-50 via-white to-slate-50 border-t border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
            Statement Totals & Balance Reconciliation Summary
            {hasActiveFilters && (
              <span className="text-[10px] font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full normal-case">
                Filtered View
              </span>
            )}
          </span>
          <span className="text-[11px] text-slate-500">
            Strict unit separation (Pieces, Kilograms & Meters reconciled independently)
          </span>
        </div>

        <div className={displayedUnitTotals.length >= 3 ? 'grid grid-cols-1 md:grid-cols-3 gap-4' : 'grid grid-cols-1 md:grid-cols-2 gap-4'}>
          {displayedUnitTotals.map((tot) => {
            const isBalanced = tot.balance === 0 && tot.totalInward > 0;
            return (
              <div
                key={tot.unit}
                className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs space-y-3"
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-xs font-bold uppercase text-slate-900 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#1F4E79]"></span>
                    Unit: {tot.unit.toUpperCase()} Summary
                  </span>
                  {isBalanced ? (
                    <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                      Reconciled (Balance: 0)
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                      Remaining: {tot.balance.toLocaleString('en-IN')} {tot.unit}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  {/* Total Ordered */}
                  <div className="p-2.5 bg-slate-50/80 rounded-lg border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-700 uppercase block">
                      Total Ordered
                    </span>
                    <strong className="text-base font-black text-slate-800">
                      {(tot.totalOrdered || 0).toLocaleString('en-IN')}
                    </strong>
                    <span className="text-[10px] text-slate-500 block">{tot.unit}</span>
                  </div>

                  {/* Total Inward */}
                  <div className="p-2.5 bg-emerald-50/60 rounded-lg border border-emerald-100">
                    <span className="text-[10px] font-bold text-emerald-800 uppercase block">
                      Total Inward
                    </span>
                    <strong className="text-base font-black text-emerald-700">
                      {tot.totalInward.toLocaleString('en-IN')}
                    </strong>
                    <span className="text-[10px] text-emerald-600 block">
                      {tot.orderVsInwardDiff === 0
                        ? '0 Pending (Complete)'
                        : tot.orderVsInwardDiff > 0
                        ? `${tot.orderVsInwardDiff} Pending Inward`
                        : `${Math.abs(tot.orderVsInwardDiff)} Excess Inward`}
                    </span>
                  </div>

                  {/* Total Outward */}
                  <div className="p-2.5 bg-blue-50/60 rounded-lg border border-blue-100">
                    <span className="text-[10px] font-bold text-blue-800 uppercase block">
                      Total Outward
                    </span>
                    <strong className="text-base font-black text-blue-700">
                      {tot.totalOutward.toLocaleString('en-IN')}
                    </strong>
                    <span className="text-[10px] text-blue-600 block">{tot.unit}</span>
                  </div>

                  {/* Dispatch Balance Qty (Inward - Outward) */}
                  <div
                    className={`p-2.5 rounded-lg border ${
                      isBalanced
                        ? 'bg-emerald-50/60 border-emerald-200'
                        : 'bg-amber-50/60 border-amber-200'
                    }`}
                  >
                    <span
                      className={`text-[10px] font-bold uppercase block ${
                        isBalanced ? 'text-emerald-800' : 'text-amber-800'
                      }`}
                    >
                      Dispatch Balance
                    </span>
                    <strong
                      className={`text-base font-black ${
                        isBalanced ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {tot.balance.toLocaleString('en-IN')}
                    </strong>
                    <span
                      className={`text-[10px] block ${
                        isBalanced ? 'text-emerald-600' : 'text-amber-600'
                      }`}
                    >
                      {isBalanced ? '0 Pending (Ready)' : `${tot.balance} Pending Dispatch`}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
