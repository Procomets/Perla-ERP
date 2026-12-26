import React, { useMemo, useState } from 'react';
import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Search,
  SlidersHorizontal,
  Filter,
  X,
  RotateCcw,
  ArrowUp,
  ArrowDown,
  ArrowUpDown
} from 'lucide-react';
import { ChemicalEntryRecord } from '../../../types/chemicalEntry';
import { PurchaseOrder } from '../../../types/po';
import { useAuth } from '../../../context/AuthContext';
import { formatCurrency, formatDate } from '../../../utils/formatters';
import { PdfExportButton, ExcelExportButton } from '../../../components/ui/ExportButtons';
import { TableMaximizeWrapper } from '../../../components/ui/TableMaximizeWrapper';
import { SearchableSelect } from '../../inward/components/SearchableSelect';

interface ProcessEntryReportProps {
  entries: ChemicalEntryRecord[];
  purchaseOrders: PurchaseOrder[];
}

type ReportSortField =
  | 'date'
  | 'company'
  | 'stylePo'
  | 'colour'
  | 'process'
  | 'timingOperator'
  | 'entryNumber'
  | 'itemName'
  | 'quantity'
  | 'rate'
  | 'totalAmount';

type SortDirection = 'asc' | 'desc' | 'normal';

interface ReportRow {
  entry: ChemicalEntryRecord;
  materialType: 'chemical' | 'wood';
  companyName: string;
  styleNo: string;
  poNumber: string;
  colourName: string;
  processType: string;
  machineNo: string;
  timing: string;
  operatorName: string;
  quantity: number;
  unit: string;
  baseQuantity: number;
  baseUnit: string;
  rate: number;
  totalAmount: number;
  outerKey: string;
  colourKey: string;
}

interface ColourSubGroup {
  colourKey: string;
  rows: ReportRow[];
}

interface OuterProcessGroup {
  outerKey: string;
  totalRows: number;
  colourGroups: ColourSubGroup[];
}

interface ChemicalSummaryRow {
  itemKey: string;
  itemCode: string;
  itemName: string;
  materialType: 'chemical' | 'wood';
  entryCount: number;
  totalBaseQty: number;
  baseUnit: string;
  totalAmount: number;
}

const extractFromRemarks = (remarks: string | null | undefined, prefix: string): string => {
  if (!remarks) return '';
  const parts = remarks.split('|').map((p) => p.trim());
  const match = parts.find((p) => p.toLowerCase().startsWith(prefix.toLowerCase()));
  if (!match) return '';
  return match.slice(prefix.length).trim();
};

export const ProcessEntryReport: React.FC<ProcessEntryReportProps> = ({
  entries,
  purchaseOrders
}) => {
  const { canView } = useAuth();
  // Search & Top Filters (grouped inside a single Filters toggle button)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchColumn, setSearchColumn] = useState<string>('ALL');
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);
  const [companyFilter, setCompanyFilter] = useState<string>('ALL');
  const [processFilter, setProcessFilter] = useState<string>('ALL');
  const [machineFilter, setMachineFilter] = useState<string>('ALL');
  const [colourFilter, setColourFilter] = useState<string>('ALL');
  const [operatorFilter, setOperatorFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');

  // Sorting State
  const [sortField, setSortField] = useState<ReportSortField | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>('normal');

  // Column-wise Filters
  const [showColumnFilters, setShowColumnFilters] = useState(false);
  const [columnFilters, setColumnFilters] = useState({
    date: '',
    entryNumber: '',
    company: '',
    stylePo: '',
    colour: '',
    processMachine: '',
    timingOperator: '',
    itemName: '',
    quantity: '',
    rate: '',
    totalAmount: ''
  });

  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  const handleSort = (field: ReportSortField) => {
    if (sortField !== field) {
      setSortField(field);
      setSortDirection('asc');
    } else if (sortDirection === 'asc') {
      setSortDirection('desc');
    } else if (sortDirection === 'desc') {
      setSortField(null);
      setSortDirection('normal');
    } else {
      setSortDirection('asc');
    }
  };

  const renderSortIcon = (field: ReportSortField) => {
    if (sortField !== field || sortDirection === 'normal') {
      return <ArrowUpDown className="w-3 h-3 text-[#1F4E79]/50 shrink-0" />;
    }
    if (sortDirection === 'asc') {
      return <ArrowUp className="w-3 h-3 text-[#1F4E79] shrink-0" />;
    }
    return <ArrowDown className="w-3 h-3 text-[#1F4E79] shrink-0" />;
  };

  // Build lookup map from POs for fast Company resolution
  const poLookup = useMemo(() => {
    const map = new Map<string, PurchaseOrder>();
    purchaseOrders.forEach((p) => {
      if (p.id) map.set(p.id, p);
      if (p.poId) map.set(p.poId, p);
      if (p.poNumber) map.set(p.poNumber, p);
    });
    return map;
  }, [purchaseOrders]);

  // Normalize Chemical Consumption entries only (excluding firewood / raw wood entries)
  const allRows = useMemo<ReportRow[]>(() => {
    return entries
      .filter(
        (e) =>
          e.entryType === 'Consumption' &&
          e.materialType !== 'wood' &&
          !(e.entryNumber || '').startsWith('WD-')
      )
      .map((e) => {
        const materialType: 'chemical' | 'wood' = 'chemical';

        const linkedPo =
          (e.poId && poLookup.get(e.poId)) ||
          (e.poNumber && poLookup.get(e.poNumber)) ||
          undefined;

        const companyName =
          linkedPo?.customerName ||
          linkedPo?.customerCompanyNameSnapshot ||
          extractFromRemarks(e.remarks, 'Company:') ||
          '—';

        const styleNo =
          e.styleNo ||
          linkedPo?.styleNo ||
          linkedPo?.styleNumber ||
          '';

        const poNumber = e.poNumber || linkedPo?.poNumber || '';

        const colourName =
          e.batchNo ||
          extractFromRemarks(e.remarks, 'Colour:') ||
          'General';

        const processType = e.processType || 'Processing';

        const machineNo = e.machineNo || e.boilerNo || '—';

        const timing =
          e.startTime && e.endTime
            ? `${e.startTime} - ${e.endTime}`
            : e.startTime || e.endTime || '—';

        const operatorName = e.operatorName || '—';
        const quantity = Number(e.quantity) || 0;
        const unit = e.unit || 'kg';
        const baseQuantity =
          e.baseQuantity !== undefined ? Number(e.baseQuantity) || 0 : quantity;
        const baseUnit = e.baseUnit || unit;
        const rate = Number(e.rate) || 0;
        const totalAmount = Number(e.totalAmount) || Math.round(quantity * rate * 100) / 100;

        // Only span outer rows when Date, Company, and Style No are all present & identical
        const hasValidOuterKey =
          Boolean(e.date) && companyName !== '—' && Boolean(styleNo);
        const outerKey = hasValidOuterKey
          ? [e.date, companyName, styleNo].join('__')
          : `single_${e.id}`;

        // Inner key: Colour + Process + Machine + Timing + Operator (spans 2+ chemicals in same colour run)
        const colourKey = [
          colourName,
          processType,
          machineNo,
          timing,
          operatorName
        ].join('__');

        return {
          entry: e,
          materialType,
          companyName,
          styleNo,
          poNumber,
          colourName,
          processType,
          machineNo,
          timing,
          operatorName,
          quantity,
          unit,
          baseQuantity,
          baseUnit,
          rate,
          totalAmount,
          outerKey,
          colourKey
        };
      });
  }, [entries, poLookup]);

  // Dynamic sorted dropdown options
  const filterOptions = useMemo(() => {
    const companies = new Set<string>();
    const processes = new Set<string>();
    const machines = new Set<string>();
    const colours = new Set<string>();
    const operators = new Set<string>();

    allRows.forEach((r) => {
      if (r.companyName && r.companyName !== '—') companies.add(r.companyName);
      if (r.processType && r.processType !== '—') processes.add(r.processType);
      if (r.machineNo && r.machineNo !== '—') machines.add(r.machineNo);
      if (r.colourName && r.colourName !== '—') colours.add(r.colourName);
      if (r.operatorName && r.operatorName !== '—') operators.add(r.operatorName);
    });

    const sortAsc = (s: Set<string>) =>
      Array.from(s).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

    return {
      companies: sortAsc(companies),
      processes: sortAsc(processes),
      machines: sortAsc(machines),
      colours: sortAsc(colours),
      operators: sortAsc(operators)
    };
  }, [allRows]);

  // Apply all filters + search + column filters + sorting
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = allRows.filter((r) => {
      if (companyFilter !== 'ALL' && r.companyName !== companyFilter) return false;
      if (processFilter !== 'ALL' && r.processType !== processFilter) return false;
      if (machineFilter !== 'ALL' && r.machineNo !== machineFilter) return false;
      if (colourFilter !== 'ALL' && r.colourName !== colourFilter) return false;
      if (operatorFilter !== 'ALL' && r.operatorName !== operatorFilter) return false;
      if (dateFrom && r.entry.date < dateFrom) return false;
      if (dateTo && r.entry.date > dateTo) return false;

      if (q) {
        if (searchColumn === 'ALL') {
          const hay = [
            r.entry.entryNumber,
            r.entry.date,
            r.companyName,
            r.styleNo,
            r.poNumber,
            r.colourName,
            r.processType,
            r.machineNo,
            r.operatorName,
            r.entry.chemicalName,
            r.entry.itemCode
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        } else if (searchColumn === 'entryNumber') {
          if (!(r.entry.entryNumber || '').toLowerCase().includes(q)) return false;
        } else if (searchColumn === 'company') {
          if (!r.companyName.toLowerCase().includes(q)) return false;
        } else if (searchColumn === 'stylePo') {
          if (!`${r.styleNo} ${r.poNumber}`.toLowerCase().includes(q)) return false;
        } else if (searchColumn === 'colour') {
          if (!r.colourName.toLowerCase().includes(q)) return false;
        } else if (searchColumn === 'itemName') {
          if (!`${r.entry.chemicalName} ${r.entry.itemCode}`.toLowerCase().includes(q)) return false;
        } else if (searchColumn === 'process') {
          if (!r.processType.toLowerCase().includes(q)) return false;
        } else if (searchColumn === 'machine') {
          if (!r.machineNo.toLowerCase().includes(q)) return false;
        } else if (searchColumn === 'operator') {
          if (!r.operatorName.toLowerCase().includes(q)) return false;
        }
      }

      if (columnFilters.date && !`${r.entry.date} ${formatDate(r.entry.date)}`.toLowerCase().includes(columnFilters.date.toLowerCase())) return false;
      if (columnFilters.entryNumber && !(r.entry.entryNumber || '').toLowerCase().includes(columnFilters.entryNumber.toLowerCase())) return false;
      if (columnFilters.company && !r.companyName.toLowerCase().includes(columnFilters.company.toLowerCase())) return false;
      if (columnFilters.stylePo && !`${r.styleNo} ${r.poNumber}`.toLowerCase().includes(columnFilters.stylePo.toLowerCase())) return false;
      if (columnFilters.colour && !r.colourName.toLowerCase().includes(columnFilters.colour.toLowerCase())) return false;
      if (columnFilters.processMachine && !`${r.processType} ${r.machineNo}`.toLowerCase().includes(columnFilters.processMachine.toLowerCase())) return false;
      if (columnFilters.timingOperator && !`${r.timing} ${r.operatorName}`.toLowerCase().includes(columnFilters.timingOperator.toLowerCase())) return false;
      if (columnFilters.itemName && !`${r.entry.chemicalName} ${r.entry.itemCode}`.toLowerCase().includes(columnFilters.itemName.toLowerCase())) return false;
      if (columnFilters.quantity && !`${r.quantity} ${r.unit}`.toLowerCase().includes(columnFilters.quantity.toLowerCase())) return false;
      if (columnFilters.rate && !String(r.rate).toLowerCase().includes(columnFilters.rate.toLowerCase())) return false;
      if (columnFilters.totalAmount && !String(r.totalAmount).toLowerCase().includes(columnFilters.totalAmount.toLowerCase())) return false;

      return true;
    });

    const getSortValue = (r: ReportRow, field: ReportSortField): string | number => {
      switch (field) {
        case 'date': return r.entry.date || '';
        case 'company': return r.companyName || '';
        case 'stylePo': return `${r.styleNo} ${r.poNumber}`.trim();
        case 'colour': return r.colourName || '';
        case 'process': return `${r.processType} ${r.machineNo}`.trim();
        case 'timingOperator': return `${r.timing} ${r.operatorName}`.trim();
        case 'entryNumber': return r.entry.entryNumber || '';
        case 'itemName': return r.entry.chemicalName || '';
        case 'quantity': return r.quantity;
        case 'rate': return r.rate;
        case 'totalAmount': return r.totalAmount;
      }
    };

    return filtered.sort((a, b) => {
      if (sortField && sortDirection !== 'normal') {
        const valA = getSortValue(a, sortField);
        const valB = getSortValue(b, sortField);
        let cmp = 0;
        if (typeof valA === 'number' && typeof valB === 'number') {
          cmp = valA - valB;
        } else {
          cmp = String(valA).localeCompare(String(valB), undefined, {
            numeric: true,
            sensitivity: 'base'
          });
        }
        if (cmp !== 0) {
          return sortDirection === 'asc' ? cmp : -cmp;
        }
      }

      const dateCmp = (b.entry.date || '').localeCompare(a.entry.date || '');
      if (dateCmp !== 0) return dateCmp;
      const outerCmp = a.outerKey.localeCompare(b.outerKey);
      if (outerCmp !== 0) return outerCmp;
      const colourCmp = a.colourKey.localeCompare(b.colourKey);
      if (colourCmp !== 0) return colourCmp;
      return (a.entry.entryNumber || '').localeCompare(b.entry.entryNumber || '');
    });
  }, [
    allRows,
    companyFilter,
    processFilter,
    machineFilter,
    colourFilter,
    operatorFilter,
    dateFrom,
    dateTo,
    searchQuery,
    searchColumn,
    columnFilters,
    sortField,
    sortDirection
  ]);

  // 2-level nested grouping: Outer (Date + Company + StyleNo when all 3 match) -> Inner (Colour + Process/Machine + Timing/Operator)
  const groupedOuterRows = useMemo<OuterProcessGroup[]>(() => {
    const outerGroups: OuterProcessGroup[] = [];
    const outerIdxMap = new Map<string, number>();

    filteredRows.forEach((row) => {
      let oIdx = outerIdxMap.get(row.outerKey);
      if (oIdx === undefined) {
        oIdx = outerGroups.length;
        outerIdxMap.set(row.outerKey, oIdx);
        outerGroups.push({
          outerKey: row.outerKey,
          totalRows: 0,
          colourGroups: []
        });
      }

      const outer = outerGroups[oIdx];
      outer.totalRows += 1;

      const existingColour = outer.colourGroups.find((cg) => cg.colourKey === row.colourKey);
      if (existingColour) {
        existingColour.rows.push(row);
      } else {
        outer.colourGroups.push({
          colourKey: row.colourKey,
          rows: [row]
        });
      }
    });

    return outerGroups;
  }, [filteredRows]);

  // Chemical / Material-wise Total Breakdown
  const chemicalSummary = useMemo<ChemicalSummaryRow[]>(() => {
    const map = new Map<string, ChemicalSummaryRow>();
    filteredRows.forEach((r) => {
      const key = r.entry.itemId || r.entry.itemCode || r.entry.chemicalName;
      const existing = map.get(key);
      if (existing) {
        existing.entryCount += 1;
        existing.totalBaseQty = Math.round((existing.totalBaseQty + r.baseQuantity) * 1000000) / 1000000;
        existing.totalAmount = Math.round((existing.totalAmount + r.totalAmount) * 100) / 100;
      } else {
        map.set(key, {
          itemKey: key,
          itemCode: r.entry.itemCode || '',
          itemName: r.entry.chemicalName || '',
          materialType: r.materialType,
          entryCount: 1,
          totalBaseQty: r.baseQuantity,
          baseUnit: r.baseUnit,
          totalAmount: r.totalAmount
        });
      }
    });

    return Array.from(map.values()).sort((a, b) =>
      a.itemName.localeCompare(b.itemName, undefined, { sensitivity: 'base' })
    );
  }, [filteredRows]);

  // Overall Summary Totals
  const summary = useMemo(() => {
    const unitTotals = new Map<string, number>();
    const totals = filteredRows.reduce(
      (acc, r) => {
        acc.totalLines += 1;
        unitTotals.set(r.unit, (unitTotals.get(r.unit) || 0) + r.quantity);
        if (r.materialType === 'wood') {
          acc.woodAmount += r.totalAmount;
          acc.woodCount += 1;
        } else {
          acc.chemicalAmount += r.totalAmount;
          acc.chemicalCount += 1;
        }
        acc.grandTotal += r.totalAmount;
        return acc;
      },
      { totalLines: 0, chemicalCount: 0, woodCount: 0, chemicalAmount: 0, woodAmount: 0, grandTotal: 0 }
    );

    const qtySummary = Array.from(unitTotals.entries())
      .map(([u, q]) => `${q.toLocaleString('en-IN', { maximumFractionDigits: 3 })} ${u}`)
      .join(' + ');

    return { ...totals, qtySummary };
  }, [filteredRows]);

  const activeFilterCount =
    (companyFilter !== 'ALL' ? 1 : 0) +
    (processFilter !== 'ALL' ? 1 : 0) +
    (machineFilter !== 'ALL' ? 1 : 0) +
    (colourFilter !== 'ALL' ? 1 : 0) +
    (operatorFilter !== 'ALL' ? 1 : 0) +
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0);

  const hasActiveFilters =
    activeFilterCount > 0 ||
    Boolean(searchQuery.trim()) ||
    Object.values(columnFilters).some(Boolean);

  const handleClearFilters = () => {
    setSearchQuery('');
    setSearchColumn('ALL');
    setCompanyFilter('ALL');
    setProcessFilter('ALL');
    setMachineFilter('ALL');
    setColourFilter('ALL');
    setOperatorFilter('ALL');
    setDateFrom('');
    setDateTo('');
    setSortField(null);
    setSortDirection('normal');
    setColumnFilters({
      date: '',
      entryNumber: '',
      company: '',
      stylePo: '',
      colour: '',
      processMachine: '',
      timingOperator: '',
      itemName: '',
      quantity: '',
      rate: '',
      totalAmount: ''
    });
  };

  // Excel Export with 2-level nested merged cells + Chemical-wise Summary sheet
  const handleExportExcel = async () => {
    if (groupedOuterRows.length === 0) return;
    setExportingExcel(true);
    try {
      const workbook = new ExcelJS.Workbook();
      const ws = workbook.addWorksheet('Process Entry Report');

      ws.mergeCells('A1:K1');
      const titleCell = ws.getCell('A1');
      titleCell.value = 'PERLA TEXTILES PROCESSOR — PROCESS ENTRY CONSUMPTION REPORT';
      titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF1F4E79' } };
      titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(1).height = 28;

      ws.mergeCells('A2:K2');
      const subCell = ws.getCell('A2');
      subCell.value = `Generated: ${formatDate(new Date().toISOString().split('T')[0])} | Entries: ${summary.totalLines} | Total Worth: ${formatCurrency(summary.grandTotal)}`;
      subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
      subCell.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(2).height = 20;

      ws.columns = [
        { key: 'date', width: 14 },
        { key: 'company', width: 26 },
        { key: 'stylePo', width: 22 },
        { key: 'colour', width: 18 },
        { key: 'processMachine', width: 28 },
        { key: 'timingOperator', width: 22 },
        { key: 'entryNumber', width: 16 },
        { key: 'itemName', width: 26 },
        { key: 'qtyUnit', width: 14 },
        { key: 'rate', width: 14 },
        { key: 'amount', width: 16 }
      ];

      const headerRow = ws.addRow([
        'Date',
        'Company',
        'Style / PO No',
        'Colour',
        'Process & Machine',
        'Timing & Operator',
        'Entry No',
        'Chemical / Material',
        'Qty & Unit',
        'Rate / Unit (₹)',
        'Amount (₹)'
      ]);
      headerRow.height = 24;
      headerRow.eachCell((cell) => {
        cell.font = { bold: true, size: 10, color: { argb: 'FF1F4E79' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEBF3FA' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF93C5FD' } },
          bottom: { style: 'thin', color: { argb: 'FF93C5FD' } },
          left: { style: 'thin', color: { argb: 'FF93C5FD' } },
          right: { style: 'thin', color: { argb: 'FF93C5FD' } }
        };
      });

      groupedOuterRows.forEach((outer) => {
        const outerStartIdx = ws.lastRow ? ws.lastRow.number + 1 : 4;
        let isOuterFirst = true;

        outer.colourGroups.forEach((cg) => {
          const cgStartIdx = ws.lastRow ? ws.lastRow.number + 1 : 4;
          cg.rows.forEach((r, idx) => {
            const isColourFirst = idx === 0;
            const stylePoLabel = [r.styleNo ? `Style: ${r.styleNo}` : '', r.poNumber].filter(Boolean).join(' • ') || '—';
            const procMachLabel = `${r.processType}${r.machineNo !== '—' ? ` (${r.machineNo})` : ''}`;
            const timeOpLabel = `${r.timing}${r.operatorName !== '—' ? ` | Op: ${r.operatorName}` : ''}`;

            const added = ws.addRow([
              isOuterFirst ? formatDate(r.entry.date) : '',
              isOuterFirst ? r.companyName : '',
              isOuterFirst ? stylePoLabel : '',
              isColourFirst ? r.colourName : '',
              isColourFirst ? procMachLabel : '',
              isColourFirst ? timeOpLabel : '',
              r.entry.entryNumber,
              `${r.entry.chemicalName} (${r.entry.itemCode})`,
              `${r.quantity} ${r.unit}`,
              r.rate,
              r.totalAmount
            ]);

            isOuterFirst = false;

            added.eachCell((cell, colNumber) => {
              cell.font = { size: 10, color: { argb: 'FF1E293B' } };
              cell.alignment = {
                vertical: 'middle',
                horizontal: colNumber === 10 || colNumber === 11 ? 'right' : colNumber === 1 || colNumber === 9 ? 'center' : 'left',
                wrapText: true
              };
              if (colNumber === 10 || colNumber === 11) {
                cell.numFmt = '₹#,##0.00';
              }
              cell.border = {
                top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
              };
            });
          });

          const cgEndIdx = cgStartIdx + cg.rows.length - 1;
          if (cg.rows.length > 1) {
            [4, 5, 6].forEach((colIdx) => {
              ws.mergeCells(cgStartIdx, colIdx, cgEndIdx, colIdx);
            });
          }
        });

        const outerEndIdx = outerStartIdx + outer.totalRows - 1;
        if (outer.totalRows > 1) {
          [1, 2, 3].forEach((colIdx) => {
            ws.mergeCells(outerStartIdx, colIdx, outerEndIdx, colIdx);
          });
        }
      });

      const totalRow = ws.addRow([
        'GRAND TOTAL',
        '',
        '',
        '',
        '',
        '',
        `${summary.totalLines} entries`,
        '',
        summary.qtySummary,
        '',
        summary.grandTotal
      ]);
      totalRow.height = 24;
      totalRow.eachCell((cell, colNumber) => {
        cell.font = { bold: true, size: 10, color: { argb: 'FF1F4E79' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEBF3FA' } };
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNumber === 9 || colNumber === 11 ? 'right' : 'left'
        };
        if (colNumber === 11) cell.numFmt = '₹#,##0.00';
        cell.border = {
          top: { style: 'medium', color: { argb: 'FF1F4E79' } },
          bottom: { style: 'medium', color: { argb: 'FF1F4E79' } },
          left: { style: 'thin', color: { argb: 'FF93C5FD' } },
          right: { style: 'thin', color: { argb: 'FF93C5FD' } }
        };
      });

      // Sheet 2: Chemical-wise Total Summary
      const ws2 = workbook.addWorksheet('Chemical-wise Total');
      ws2.mergeCells('A1:F1');
      ws2.getCell('A1').value = 'CHEMICAL / MATERIAL-WISE CONSUMPTION TOTAL';
      ws2.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF1F4E79' } };
      ws2.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
      ws2.getRow(1).height = 26;

      ws2.columns = [
        { key: 'code', width: 16 },
        { key: 'name', width: 32 },
        { key: 'type', width: 14 },
        { key: 'count', width: 14 },
        { key: 'qty', width: 18 },
        { key: 'amount', width: 18 }
      ];

      const h2 = ws2.addRow(['Item Code', 'Chemical / Material', 'Type', 'Entries', 'Total Qty (Base Unit)', 'Total Amount (₹)']);
      h2.height = 22;
      h2.eachCell((cell) => {
        cell.font = { bold: true, size: 10, color: { argb: 'FF1F4E79' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEBF3FA' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF93C5FD' } },
          bottom: { style: 'thin', color: { argb: 'FF93C5FD' } },
          left: { style: 'thin', color: { argb: 'FF93C5FD' } },
          right: { style: 'thin', color: { argb: 'FF93C5FD' } }
        };
      });

      chemicalSummary.forEach((c) => {
        const row = ws2.addRow([
          c.itemCode,
          c.itemName,
          c.materialType === 'wood' ? 'Raw Wood' : 'Chemical',
          c.entryCount,
          `${c.totalBaseQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })} ${c.baseUnit}`,
          c.totalAmount
        ]);
        row.eachCell((cell, col) => {
          cell.font = { size: 10, color: { argb: 'FF1E293B' } };
          cell.alignment = { vertical: 'middle', horizontal: col >= 4 ? 'right' : 'left' };
          if (col === 6) cell.numFmt = '₹#,##0.00';
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
          };
        });
      });

      const t2 = ws2.addRow(['GRAND TOTAL', `${chemicalSummary.length} Items`, '', summary.totalLines, '', summary.grandTotal]);
      t2.height = 22;
      t2.eachCell((cell, col) => {
        cell.font = { bold: true, size: 10, color: { argb: 'FF1F4E79' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEBF3FA' } };
        if (col === 6) cell.numFmt = '₹#,##0.00';
        cell.border = {
          top: { style: 'medium', color: { argb: 'FF1F4E79' } },
          bottom: { style: 'medium', color: { argb: 'FF1F4E79' } },
          left: { style: 'thin', color: { argb: 'FF93C5FD' } },
          right: { style: 'thin', color: { argb: 'FF93C5FD' } }
        };
      });

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Perla_Process_Entry_Report_${new Date().toISOString().split('T')[0]}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Excel export failed:', err);
    } finally {
      setExportingExcel(false);
    }
  };

  // PDF Export with 2-level nested rowSpan + Chemical-wise Total table
  const handleExportPdf = () => {
    if (groupedOuterRows.length === 0) return;
    setExportingPdf(true);
    try {
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(31, 78, 121);
      doc.text('PERLA TEXTILES PROCESSOR', pageWidth / 2, 12, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(71, 85, 105);
      doc.text('Chemical Process Entry Consumption Report', pageWidth / 2, 17.5, {
        align: 'center'
      });

      doc.setFontSize(8);
      const filterParts = [
        `Generated: ${formatDate(new Date().toISOString().split('T')[0])}`,
        companyFilter !== 'ALL' ? `Company: ${companyFilter}` : '',
        dateFrom ? `From: ${formatDate(dateFrom)}` : '',
        dateTo ? `To: ${formatDate(dateTo)}` : '',
        `Lines: ${summary.totalLines}`,
        `Total Worth: Rs. ${summary.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      ].filter(Boolean);
      doc.text(filterParts.join('  |  '), pageWidth / 2, 22.5, { align: 'center' });

      const bodyRows: any[][] = [];
      groupedOuterRows.forEach((outer) => {
        let isOuterFirst = true;

        outer.colourGroups.forEach((cg) => {
          const cgSpan = cg.rows.length;
          cg.rows.forEach((r, idx) => {
            const stylePoLabel = [r.styleNo ? `Style: ${r.styleNo}` : '', r.poNumber].filter(Boolean).join('\n') || '—';
            const procMachLabel = `${r.processType}${r.machineNo !== '—' ? `\n${r.machineNo}` : ''}`;
            const timeOpLabel = `${r.timing}${r.operatorName !== '—' ? `\nOp: ${r.operatorName}` : ''}`;

            const row: any[] = [];
            if (isOuterFirst) {
              row.push(
                { content: formatDate(r.entry.date), rowSpan: outer.totalRows, styles: { valign: 'middle' } },
                { content: r.companyName, rowSpan: outer.totalRows, styles: { valign: 'middle' } },
                { content: stylePoLabel, rowSpan: outer.totalRows, styles: { valign: 'middle' } }
              );
              isOuterFirst = false;
            }

            if (idx === 0) {
              row.push(
                { content: cgSpan > 1 ? `${r.colourName}\n(${cgSpan} items)` : r.colourName, rowSpan: cgSpan, styles: { valign: 'middle', fontStyle: 'bold' } },
                { content: procMachLabel, rowSpan: cgSpan, styles: { valign: 'middle' } },
                { content: timeOpLabel, rowSpan: cgSpan, styles: { valign: 'middle' } }
              );
            }

            row.push(
              r.entry.entryNumber,
              `${r.entry.chemicalName}\n(${r.entry.itemCode})`,
              `${r.quantity} ${r.unit}`,
              `Rs. ${r.rate.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
              `Rs. ${r.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            );
            bodyRows.push(row);
          });
        });
      });

      bodyRows.push([
        { content: 'GRAND TOTAL', colSpan: 6, styles: { fontStyle: 'bold', fillColor: [235, 243, 250], textColor: [31, 78, 121], halign: 'left' } },
        { content: `${summary.totalLines} Entries`, styles: { fontStyle: 'bold', fillColor: [235, 243, 250], textColor: [31, 78, 121] } },
        { content: '', styles: { fillColor: [235, 243, 250] } },
        { content: summary.qtySummary, styles: { fontStyle: 'bold', fillColor: [235, 243, 250], textColor: [31, 78, 121], halign: 'right' } },
        { content: '', styles: { fillColor: [235, 243, 250] } },
        {
          content: `Rs. ${summary.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          styles: { fontStyle: 'bold', fillColor: [235, 243, 250], textColor: [31, 78, 121], halign: 'right' }
        }
      ]);

      autoTable(doc, {
        startY: 26,
        margin: { left: 8, right: 8 },
        head: [[
          'Date',
          'Company',
          'Style / PO',
          'Colour',
          'Process & Machine',
          'Timing & Op',
          'Entry No',
          'Chemical / Material',
          'Qty & Unit',
          'Rate',
          'Amount'
        ]],
        body: bodyRows,
        theme: 'grid',
        styles: {
          fontSize: 7.5,
          cellPadding: 2,
          textColor: [30, 41, 59],
          lineColor: [186, 210, 234],
          lineWidth: 0.2
        },
        headStyles: {
          fillColor: [235, 243, 250],
          textColor: [31, 78, 121],
          fontStyle: 'bold',
          fontSize: 7.5
        },
        columnStyles: {
          8: { halign: 'right' },
          9: { halign: 'right' },
          10: { halign: 'right', fontStyle: 'bold' }
        }
      });

      // Chemical-wise Summary Table
      const finalY = (doc as any).lastAutoTable?.finalY || 120;
      const chemBody: any[][] = chemicalSummary.map((c) => [
        c.itemCode,
        c.itemName,
        c.materialType === 'wood' ? 'Raw Wood' : 'Chemical',
        String(c.entryCount),
        `${c.totalBaseQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })} ${c.baseUnit}`,
        `Rs. ${c.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      ]);
      chemBody.push([
        { content: 'GRAND TOTAL', colSpan: 3, styles: { fontStyle: 'bold', fillColor: [235, 243, 250], textColor: [31, 78, 121] } },
        { content: String(summary.totalLines), styles: { fontStyle: 'bold', fillColor: [235, 243, 250], textColor: [31, 78, 121], halign: 'right' } },
        { content: '', styles: { fillColor: [235, 243, 250] } },
        {
          content: `Rs. ${summary.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          styles: { fontStyle: 'bold', fillColor: [235, 243, 250], textColor: [31, 78, 121], halign: 'right' }
        }
      ]);

      autoTable(doc, {
        startY: finalY + 8,
        margin: { left: 8, right: 8 },
        head: [['Item Code', 'Chemical / Material Summary', 'Type', 'Entries', 'Total Qty (Base Unit)', 'Total Amount']],
        body: chemBody,
        theme: 'grid',
        styles: {
          fontSize: 7.5,
          cellPadding: 2,
          textColor: [30, 41, 59],
          lineColor: [186, 210, 234],
          lineWidth: 0.2
        },
        headStyles: {
          fillColor: [235, 243, 250],
          textColor: [31, 78, 121],
          fontStyle: 'bold',
          fontSize: 7.5
        },
        columnStyles: {
          3: { halign: 'right' },
          4: { halign: 'right' },
          5: { halign: 'right', fontStyle: 'bold' }
        }
      });

      doc.save(`Perla_Process_Entry_Report_${new Date().toISOString().split('T')[0]}.pdf`);
    } catch (err) {
      console.error('PDF export failed:', err);
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Summary KPI Cards */}
      {canView('module-dashboards') && (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Filtered Chemical Entries
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 font-mono">
            {summary.totalLines}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Across {groupedOuterRows.length} process / order groups
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Chemicals Used
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 font-mono">
            {chemicalSummary.length}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Unique chemicals in report
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Total Consumed Worth
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 font-mono">
            {formatCurrency(summary.grandTotal)}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Valuation based on warehouse average cost
          </div>
        </div>
      </div>
      )}

      {/* Filter & Download Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Global Search Bar with Column Selector */}
          <div className="flex items-center flex-1 w-full min-w-0 sm:min-w-[260px] max-w-xl bg-slate-50 border border-slate-200 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-slate-900/10 focus-within:border-slate-400">
            <select
              value={searchColumn}
              onChange={(e) => setSearchColumn(e.target.value)}
              className="h-9 px-2.5 bg-slate-100 border-r border-slate-200 text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Columns</option>
              <option value="entryNumber">Entry No</option>
              <option value="company">Company</option>
              <option value="stylePo">Style / PO</option>
              <option value="colour">Colour</option>
              <option value="itemName">Chemical</option>
              <option value="process">Process</option>
              <option value="machine">Machine</option>
              <option value="operator">Operator</option>
            </select>
            <div className="relative flex-1 flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-400 ml-2.5 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search chemical process report..."
                className="w-full h-9 px-2.5 bg-transparent text-xs text-slate-800 placeholder-slate-400 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="p-1 mr-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Right Controls: Single Filters Button, Column Filters, Reset, PDF & Excel */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFiltersPanel((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                showFiltersPanel || activeFilterCount > 0
                  ? 'bg-[#1F4E79] text-white border-[#1F4E79]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowColumnFilters((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                showColumnFilters
                  ? 'bg-[#1F4E79] text-white border-[#1F4E79]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Column Filters</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}

            <PdfExportButton
              onClick={handleExportPdf}
              loading={exportingPdf}
              disabled={groupedOuterRows.length === 0}
            />
            <ExcelExportButton
              onClick={handleExportExcel}
              loading={exportingExcel}
              disabled={groupedOuterRows.length === 0}
            />
          </div>
        </div>

        {/* Collapsible Filter Panel (Opened via Filters Button) */}
        {showFiltersPanel && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 pt-3 border-t border-slate-100">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Company Name
              </label>
              <SearchableSelect
                value={companyFilter}
                placeholder="All Companies"
                searchPlaceholder="Search company..."
                groups={[
                  {
                    options: [
                      { id: 'ALL', primaryText: 'All Companies' },
                      ...filterOptions.companies.map((c) => ({ id: c, primaryText: c }))
                    ]
                  }
                ]}
                onSelect={(opt) => setCompanyFilter(opt.id)}
                onClear={() => setCompanyFilter('ALL')}
                dropdownWidth="wide"
                triggerClassName="w-full h-8 px-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Process Stage
              </label>
              <select
                value={processFilter}
                onChange={(e) => setProcessFilter(e.target.value)}
                className="w-full h-8 px-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#1F4E79] cursor-pointer"
              >
                <option value="ALL">All Processes</option>
                {filterOptions.processes.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Machine
              </label>
              <select
                value={machineFilter}
                onChange={(e) => setMachineFilter(e.target.value)}
                className="w-full h-8 px-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#1F4E79] cursor-pointer"
              >
                <option value="ALL">All Machines</option>
                {filterOptions.machines.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Colour
              </label>
              <select
                value={colourFilter}
                onChange={(e) => setColourFilter(e.target.value)}
                className="w-full h-8 px-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#1F4E79] cursor-pointer"
              >
                <option value="ALL">All Colours</option>
                {filterOptions.colours.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Operator
              </label>
              <select
                value={operatorFilter}
                onChange={(e) => setOperatorFilter(e.target.value)}
                className="w-full h-8 px-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#1F4E79] cursor-pointer"
              >
                <option value="ALL">All Operators</option>
                {filterOptions.operators.map((op) => (
                  <option key={op} value={op}>{op}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                From Date
              </label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full h-8 px-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#1F4E79]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                To Date
              </label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full h-8 px-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#1F4E79]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Main Report Table with Light Blue Header, Wide Legible Columns & Grid Totals */}
      <TableMaximizeWrapper
        title="Process Entry Detailed Report"
        badge={
          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-blue-100 text-[#1F4E79]">
            {summary.totalLines} entries
          </span>
        }
      >
        {(isMaximized) => (
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden flex-1 flex flex-col min-h-0">
            <div className="overflow-x-auto flex-1">
              <table className="w-full min-w-[1380px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#EBF3FA] text-[#1F4E79] border-b border-blue-200 text-[10px] font-bold uppercase tracking-wider select-none">
                    <th
                      onClick={() => handleSort('date')}
                      className="min-w-[110px] px-3 py-3 border-r border-blue-200/80 whitespace-nowrap cursor-pointer hover:bg-[#DCE9F5] transition"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span>Date</span>
                        {renderSortIcon('date')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('company')}
                      className="min-w-[180px] px-3 py-3 border-r border-blue-200/80 whitespace-nowrap cursor-pointer hover:bg-[#DCE9F5] transition"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span>Company</span>
                        {renderSortIcon('company')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('stylePo')}
                      className="min-w-[140px] px-3 py-3 border-r border-blue-200/80 whitespace-nowrap cursor-pointer hover:bg-[#DCE9F5] transition"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span>Style / PO</span>
                        {renderSortIcon('stylePo')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('colour')}
                      className="min-w-[120px] px-3 py-3 border-r border-blue-200/80 whitespace-nowrap cursor-pointer hover:bg-[#DCE9F5] transition"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span>Colour</span>
                        {renderSortIcon('colour')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('process')}
                      className="min-w-[200px] px-3 py-3 border-r border-blue-200/80 whitespace-nowrap cursor-pointer hover:bg-[#DCE9F5] transition"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span>Process &amp; Machine</span>
                        {renderSortIcon('process')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('timingOperator')}
                      className="min-w-[145px] px-3 py-3 border-r border-blue-200/80 whitespace-nowrap cursor-pointer hover:bg-[#DCE9F5] transition"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span>Timing &amp; Operator</span>
                        {renderSortIcon('timingOperator')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('entryNumber')}
                      className="min-w-[130px] px-3 py-3 border-r border-blue-200/80 whitespace-nowrap cursor-pointer hover:bg-[#DCE9F5] transition"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span>Entry No</span>
                        {renderSortIcon('entryNumber')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('itemName')}
                      className="min-w-[180px] px-3 py-3 border-r border-blue-200/80 whitespace-nowrap cursor-pointer hover:bg-[#DCE9F5] transition"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span>Chemical / Material</span>
                        {renderSortIcon('itemName')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('quantity')}
                      className="min-w-[105px] px-3 py-3 border-r border-blue-200/80 text-right whitespace-nowrap cursor-pointer hover:bg-[#DCE9F5] transition"
                    >
                      <div className="flex items-center justify-end gap-1.5">
                        <span>Qty &amp; Unit</span>
                        {renderSortIcon('quantity')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('rate')}
                      className="min-w-[110px] px-3 py-3 border-r border-blue-200/80 text-right whitespace-nowrap cursor-pointer hover:bg-[#DCE9F5] transition"
                    >
                      <div className="flex items-center justify-end gap-1.5">
                        <span>Rate / Unit</span>
                        {renderSortIcon('rate')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('totalAmount')}
                      className={`min-w-[120px] px-3 py-3 text-right whitespace-nowrap cursor-pointer hover:bg-[#DCE9F5] transition ${!isMaximized ? 'pr-10' : ''}`}
                    >
                      <div className="flex items-center justify-end gap-1.5">
                        <span>Amount</span>
                        {renderSortIcon('totalAmount')}
                      </div>
                    </th>
                  </tr>

                  {showColumnFilters && (
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="p-1.5 border-r border-slate-200">
                        <input
                          type="text"
                          placeholder="Date..."
                          value={columnFilters.date}
                          onChange={(e) => setColumnFilters({ ...columnFilters, date: e.target.value })}
                          className="w-full h-7 px-2 bg-white border border-slate-200 rounded text-[11px] font-normal text-slate-800"
                        />
                      </th>
                      <th className="p-1.5 border-r border-slate-200">
                        <input
                          type="text"
                          placeholder="Company..."
                          value={columnFilters.company}
                          onChange={(e) => setColumnFilters({ ...columnFilters, company: e.target.value })}
                          className="w-full h-7 px-2 bg-white border border-slate-200 rounded text-[11px] font-normal text-slate-800"
                        />
                      </th>
                      <th className="p-1.5 border-r border-slate-200">
                        <input
                          type="text"
                          placeholder="Style / PO..."
                          value={columnFilters.stylePo}
                          onChange={(e) => setColumnFilters({ ...columnFilters, stylePo: e.target.value })}
                          className="w-full h-7 px-2 bg-white border border-slate-200 rounded text-[11px] font-normal text-slate-800"
                        />
                      </th>
                      <th className="p-1.5 border-r border-slate-200">
                        <input
                          type="text"
                          placeholder="Colour..."
                          value={columnFilters.colour}
                          onChange={(e) => setColumnFilters({ ...columnFilters, colour: e.target.value })}
                          className="w-full h-7 px-2 bg-white border border-slate-200 rounded text-[11px] font-normal text-slate-800"
                        />
                      </th>
                      <th className="p-1.5 border-r border-slate-200">
                        <input
                          type="text"
                          placeholder="Process / Machine..."
                          value={columnFilters.processMachine}
                          onChange={(e) => setColumnFilters({ ...columnFilters, processMachine: e.target.value })}
                          className="w-full h-7 px-2 bg-white border border-slate-200 rounded text-[11px] font-normal text-slate-800"
                        />
                      </th>
                      <th className="p-1.5 border-r border-slate-200">
                        <input
                          type="text"
                          placeholder="Operator..."
                          value={columnFilters.timingOperator}
                          onChange={(e) => setColumnFilters({ ...columnFilters, timingOperator: e.target.value })}
                          className="w-full h-7 px-2 bg-white border border-slate-200 rounded text-[11px] font-normal text-slate-800"
                        />
                      </th>
                      <th className="p-1.5 border-r border-slate-200">
                        <input
                          type="text"
                          placeholder="Entry No..."
                          value={columnFilters.entryNumber}
                          onChange={(e) => setColumnFilters({ ...columnFilters, entryNumber: e.target.value })}
                          className="w-full h-7 px-2 bg-white border border-slate-200 rounded text-[11px] font-normal text-slate-800"
                        />
                      </th>
                      <th className="p-1.5 border-r border-slate-200">
                        <input
                          type="text"
                          placeholder="Chemical..."
                          value={columnFilters.itemName}
                          onChange={(e) => setColumnFilters({ ...columnFilters, itemName: e.target.value })}
                          className="w-full h-7 px-2 bg-white border border-slate-200 rounded text-[11px] font-normal text-slate-800"
                        />
                      </th>
                      <th className="p-1.5 border-r border-slate-200">
                        <input
                          type="text"
                          placeholder="Qty..."
                          value={columnFilters.quantity}
                          onChange={(e) => setColumnFilters({ ...columnFilters, quantity: e.target.value })}
                          className="w-full h-7 px-2 bg-white border border-slate-200 rounded text-[11px] font-normal text-slate-800 text-right"
                        />
                      </th>
                      <th className="p-1.5 border-r border-slate-200">
                        <input
                          type="text"
                          placeholder="Rate..."
                          value={columnFilters.rate}
                          onChange={(e) => setColumnFilters({ ...columnFilters, rate: e.target.value })}
                          className="w-full h-7 px-2 bg-white border border-slate-200 rounded text-[11px] font-normal text-slate-800 text-right"
                        />
                      </th>
                      <th className="p-1.5">
                        <input
                          type="text"
                          placeholder="Amount..."
                          value={columnFilters.totalAmount}
                          onChange={(e) => setColumnFilters({ ...columnFilters, totalAmount: e.target.value })}
                          className="w-full h-7 px-2 bg-white border border-slate-200 rounded text-[11px] font-normal text-slate-800 text-right"
                        />
                      </th>
                    </tr>
                  )}
                </thead>

                <tbody className="divide-y divide-slate-200">
                  {groupedOuterRows.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="p-10 text-center text-slate-400">
                        No process consumption entries match your current filters.
                      </td>
                    </tr>
                  ) : (
                    groupedOuterRows.map((outer) => {
                      let isOuterFirst = true;

                      return outer.colourGroups.map((cg) => {
                        const cgSpan = cg.rows.length;

                        return cg.rows.map((r, idx) => {
                          const renderOuterCells = isOuterFirst;
                          if (isOuterFirst) isOuterFirst = false;

                          return (
                            <tr key={r.entry.id} className="hover:bg-blue-50/30 transition-colors">
                              {renderOuterCells && (
                                <>
                                  <td
                                    rowSpan={outer.totalRows}
                                    className="px-3 py-2.5 border-r border-slate-200 align-middle whitespace-nowrap font-medium text-slate-700 bg-white"
                                  >
                                    {formatDate(r.entry.date)}
                                  </td>
                                  <td
                                    rowSpan={outer.totalRows}
                                    className="px-3 py-2.5 border-r border-slate-200 align-middle font-semibold text-slate-800 bg-white"
                                  >
                                    {r.companyName}
                                  </td>
                                  <td
                                    rowSpan={outer.totalRows}
                                    className="px-3 py-2.5 border-r border-slate-200 align-middle bg-white whitespace-nowrap"
                                  >
                                    {r.styleNo ? (
                                      <div className="font-bold text-slate-900">Style: {r.styleNo}</div>
                                    ) : null}
                                    {r.poNumber ? (
                                      <div className="text-[11px] text-slate-500 font-mono">{r.poNumber}</div>
                                    ) : !r.styleNo ? (
                                      <span className="text-slate-400">—</span>
                                    ) : null}
                                  </td>
                                </>
                              )}

                              {idx === 0 && (
                                <>
                                  <td
                                    rowSpan={cgSpan}
                                    className="px-3 py-2.5 border-r border-slate-200 align-middle bg-white whitespace-nowrap"
                                  >
                                    <div className="font-bold text-slate-900">{r.colourName}</div>
                                    {cgSpan >= 2 && (
                                      <span className="inline-block mt-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#1F4E79] border border-blue-200">
                                        {cgSpan} chemicals
                                      </span>
                                    )}
                                  </td>
                                  <td
                                    rowSpan={cgSpan}
                                    className="px-3 py-2.5 border-r border-slate-200 align-middle bg-white"
                                  >
                                    <div className="font-semibold text-slate-800 whitespace-nowrap">{r.processType}</div>
                                    {r.machineNo !== '—' && (
                                      <div className="text-[11px] text-slate-500 mt-0.5">{r.machineNo}</div>
                                    )}
                                  </td>
                                  <td
                                    rowSpan={cgSpan}
                                    className="px-3 py-2.5 border-r border-slate-200 align-middle bg-white whitespace-nowrap"
                                  >
                                    <div className="font-mono text-slate-700">{r.timing}</div>
                                    {r.operatorName !== '—' && (
                                      <div className="text-[11px] text-slate-500 mt-0.5">Op: {r.operatorName}</div>
                                    )}
                                  </td>
                                </>
                              )}

                              <td className="px-3 py-2.5 border-r border-slate-200 align-middle font-mono font-bold text-slate-800 whitespace-nowrap">
                                {r.entry.entryNumber}
                              </td>
                              <td className="px-3 py-2.5 border-r border-slate-200 align-middle whitespace-nowrap">
                                <div className="font-semibold text-slate-900">{r.entry.chemicalName}</div>
                                <div className="text-[10px] font-mono text-slate-400">{r.entry.itemCode}</div>
                              </td>
                              <td className="px-3 py-2.5 border-r border-slate-200 align-middle text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                                {r.quantity.toLocaleString('en-IN', { maximumFractionDigits: 3 })}{' '}
                                <span className="text-[10px] font-normal text-slate-500">{r.unit}</span>
                              </td>
                              <td className="px-3 py-2.5 border-r border-slate-200 align-middle text-right font-mono text-slate-700 whitespace-nowrap">
                                ₹{r.rate.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                                <span className="text-[10px] text-slate-400">/{r.unit}</span>
                              </td>
                              <td className="px-3 py-2.5 align-middle text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                                {formatCurrency(r.totalAmount)}
                              </td>
                            </tr>
                          );
                        });
                      });
                    })
                  )}
                </tbody>

                {groupedOuterRows.length > 0 && (
                  <tfoot>
                    <tr className="bg-[#EBF3FA] border-t-2 border-blue-300 font-bold text-[#1F4E79]">
                      <td colSpan={6} className="px-3 py-3 border-r border-blue-200 text-xs uppercase tracking-wider">
                        Grand Total
                      </td>
                      <td className="px-3 py-3 border-r border-blue-200 font-mono text-xs whitespace-nowrap">
                        {summary.totalLines} entries
                      </td>
                      <td className="px-3 py-3 border-r border-blue-200 text-xs font-semibold whitespace-nowrap">
                        {chemicalSummary.length} materials
                      </td>
                      <td className="px-3 py-3 border-r border-blue-200 text-right font-mono text-xs whitespace-nowrap">
                        {summary.qtySummary}
                      </td>
                      <td className="px-3 py-3 border-r border-blue-200 text-right text-xs">
                        Total:
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-sm font-black text-[#1F4E79] whitespace-nowrap">
                        {formatCurrency(summary.grandTotal)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}
      </TableMaximizeWrapper>

      {/* Chemical / Material-wise Total Breakdown Table */}
      {chemicalSummary.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-white">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Chemical / Material-wise Total</h3>
              <p className="text-[11px] text-slate-500">
                Aggregated consumption quantity &amp; total worth per chemical or raw wood item
              </p>
            </div>
            <span className="px-2.5 py-0.5 rounded text-xs font-semibold bg-blue-100 text-[#1F4E79]">
              {chemicalSummary.length} items
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#EBF3FA] text-[#1F4E79] border-b border-blue-200 text-[10px] font-bold uppercase tracking-wider">
                  <th className="px-3 py-2.5 border-r border-blue-200/80 whitespace-nowrap">Item Code</th>
                  <th className="px-3 py-2.5 border-r border-blue-200/80">Chemical / Material Name</th>
                  <th className="px-3 py-2.5 border-r border-blue-200/80 whitespace-nowrap">Type</th>
                  <th className="px-3 py-2.5 border-r border-blue-200/80 text-right whitespace-nowrap">Entries</th>
                  <th className="px-3 py-2.5 border-r border-blue-200/80 text-right whitespace-nowrap">Total Consumed Qty</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Total Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {chemicalSummary.map((c) => (
                  <tr key={c.itemKey} className="hover:bg-blue-50/30 transition-colors">
                    <td className="px-3 py-2.5 border-r border-slate-200 font-mono font-bold text-slate-700 whitespace-nowrap">
                      {c.itemCode}
                    </td>
                    <td className="px-3 py-2.5 border-r border-slate-200 font-semibold text-slate-900">
                      {c.itemName}
                    </td>
                    <td className="px-3 py-2.5 border-r border-slate-200 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          c.materialType === 'wood'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-blue-50 text-[#1F4E79] border-blue-200'
                        }`}
                      >
                        {c.materialType === 'wood' ? 'Raw Wood' : 'Chemical'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 border-r border-slate-200 text-right font-mono text-slate-700">
                      {c.entryCount}
                    </td>
                    <td className="px-3 py-2.5 border-r border-slate-200 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                      {c.totalBaseQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}{' '}
                      <span className="text-[10px] font-normal text-slate-500">{c.baseUnit}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                      {formatCurrency(c.totalAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[#EBF3FA] border-t-2 border-blue-300 font-bold text-[#1F4E79]">
                  <td colSpan={3} className="px-3 py-2.5 border-r border-blue-200 text-xs uppercase tracking-wider">
                    Grand Total ({chemicalSummary.length} Materials)
                  </td>
                  <td className="px-3 py-2.5 border-r border-blue-200 text-right font-mono text-xs">
                    {summary.totalLines}
                  </td>
                  <td className="px-3 py-2.5 border-r border-blue-200 text-right font-mono text-xs">
                    —
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-sm font-black text-[#1F4E79] whitespace-nowrap">
                    {formatCurrency(summary.grandTotal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
