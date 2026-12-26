import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  RotateCcw,
  Filter,
  ArrowUpDown,
  ChevronUp,
  ChevronDown,
  CheckCircle2,
  Clock,
  AlertCircle
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import ExcelJS from 'exceljs';
import { Vendor } from '../../types/vendor';
import { SamplePoInward, SamplePoOutward } from '../../types/samplePo';
import { SampleInvoice } from '../../types/sampleInvoice';
import { SamplePoService } from '../../services/samplePoService';
import { SampleInvoiceService } from '../../services/sampleInvoiceService';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { PdfExportButton, ExcelExportButton } from '../../components/ui/ExportButtons';
import { TableMaximizeWrapper, TableTotalsFooter } from '../../components/ui/TableMaximizeWrapper';
import { formatDate, round2 } from '../../utils/formatters';
import { SearchableSelect } from '../inward/components/SearchableSelect';

const formatNumber = (n: number): string => round2(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });

interface SampleStatementPageProps {
  vendors?: Vendor[];
}

interface OutwardDispatchSlice {
  outwardId: string;
  outwardEntryNo: string;
  outDcNo: string;
  outDcDate: string;
  qty: number;
}

interface SampleStatementLine {
  key: string;
  poId: string;
  poNumber: string;
  vendorId: string;
  vendorName: string;
  custDcNo: string;
  custDcDate: string;
  styleNo: string;
  colour: string;
  itemName: string;
  washType: string;
  unit: string;
  inwardQty: number;
  outwardQty: number;
  invoicedQty: number;
  balanceQty: number;
  status: 'completed' | 'partial' | 'pending';
  outwardDispatches: OutwardDispatchSlice[];
}

type SortField =
  | 'poNumber'
  | 'vendorName'
  | 'custDcDate'
  | 'custDcNo'
  | 'styleNo'
  | 'colour'
  | 'itemName'
  | 'washType'
  | 'inwardQty'
  | 'outwardQty'
  | 'invoicedQty'
  | 'balanceQty'
  | 'status';

export const SampleStatementPage: React.FC<SampleStatementPageProps> = ({ vendors = [] }) => {
  const [samplePos, setSamplePos] = useState<SamplePoInward[]>([]);
  const [sampleOutwards, setSampleOutwards] = useState<SamplePoOutward[]>([]);
  const [sampleInvoices, setSampleInvoices] = useState<SampleInvoice[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Filters
  const [selectedVendor, setSelectedVendor] = useState<string>('all');
  const [selectedStyle, setSelectedStyle] = useState<string>('all');
  const [selectedPoId, setSelectedPoId] = useState<string>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Table view & column filters
  const [activeView, setActiveView] = useState<'reconciliation' | 'breakdown'>('reconciliation');
  const [showColumnFilters, setShowColumnFilters] = useState<boolean>(false);
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});
  const [sortField, setSortField] = useState<SortField | null>('poNumber');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    setLoading(true);
    const unsubPos = SamplePoService.subscribeSamplePos((pos) => {
      setSamplePos(pos || []);
      setLoading(false);
    });
    const unsubOut = SamplePoService.subscribeSampleOutwards((outs) => {
      setSampleOutwards(outs || []);
    });
    const unsubInv = SampleInvoiceService.subscribeSampleInvoices((invs) => {
      setSampleInvoices(invs || []);
    });
    return () => {
      unsubPos();
      unsubOut();
      unsubInv();
    };
  }, []);

  const activePos = useMemo(
    () => samplePos.filter((p) => (p.status || 'active').toLowerCase() !== 'cancelled'),
    [samplePos]
  );

  const activeOutwards = useMemo(
    () => sampleOutwards.filter((o) => (o.status || 'active').toLowerCase() !== 'cancelled'),
    [sampleOutwards]
  );

  const activeInvoices = useMemo(
    () => sampleInvoices.filter((inv) => (inv.status || 'active').toLowerCase() !== 'cancelled'),
    [sampleInvoices]
  );

  // Company dropdown options
  const vendorOptions = useMemo(() => {
    const map = new Map<string, string>();
    activePos.forEach((p) => {
      const name = (p.vendorName || '').trim();
      if (name) {
        const matched = vendors.find((v) => v.id === p.vendorId || v.vendorId === p.vendorId);
        map.set(name, matched?.companyName || name);
      }
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [activePos, vendors]);

  // Style dropdown options (cascaded by company)
  const styleOptions = useMemo(() => {
    const set = new Set<string>();
    activePos.forEach((p) => {
      if (selectedVendor !== 'all' && p.vendorName !== selectedVendor) return;
      (p.items || []).forEach((it) => {
        if (it.styleNo?.trim()) set.add(it.styleNo.trim());
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activePos, selectedVendor]);

  // PO dropdown options (cascaded by company & style)
  const poOptions = useMemo(() => {
    return activePos
      .filter((p) => {
        if (selectedVendor !== 'all' && p.vendorName !== selectedVendor) return false;
        if (selectedStyle !== 'all') {
          const hasStyle = (p.items || []).some((it) => it.styleNo?.trim() === selectedStyle);
          if (!hasStyle) return false;
        }
        return true;
      })
      .sort((a, b) => (b.entryNumber || '').localeCompare(a.entryNumber || ''));
  }, [activePos, selectedVendor, selectedStyle]);

  // Build outward slices & invoiced lookup maps per inward item
  const { outwardSlicesMap, invoicedByInwardItemMap } = useMemo(() => {
    const slicesMap = new Map<string, OutwardDispatchSlice[]>();
    const invMap = new Map<string, number>();

    const pushSlice = (key: string, slice: OutwardDispatchSlice) => {
      const list = slicesMap.get(key) || [];
      list.push(slice);
      slicesMap.set(key, list);
    };

    activeOutwards.forEach((out) => {
      (out.items || []).forEach((it) => {
        const slice: OutwardDispatchSlice = {
          outwardId: out.id,
          outwardEntryNo: out.entryNumber || '—',
          outDcNo: it.outwardDcNumber || '—',
          outDcDate: it.outwardDcDate || '',
          qty: Number(it.quantity) || 0
        };
        if (it.inwardItemId) {
          pushSlice(`${out.inwardId}:::${it.inwardItemId}`, slice);
        }
        const fallbackKey = `${out.inwardId}:::${(it.customerDcNumber || '').trim().toLowerCase()}|||${(it.styleNo || '').trim().toLowerCase()}|||${(it.colour || '').trim().toLowerCase()}|||${(it.itemName || '').trim().toLowerCase()}|||${(it.washType || '').trim().toLowerCase()}`;
        pushSlice(fallbackKey, slice);
      });
    });

    activeInvoices.forEach((inv) => {
      (inv.items || []).forEach((it) => {
        const qty = Number(it.qty) || 0;
        if (it.inwardId && it.inwardItemId) {
          const k = `${it.inwardId}:::${it.inwardItemId}`;
          invMap.set(k, (invMap.get(k) || 0) + qty);
        }
      });
    });

    return { outwardSlicesMap: slicesMap, invoicedByInwardItemMap: invMap };
  }, [activeOutwards, activeInvoices]);

  // Build Sample Line-Wise Reconciliation & Row-Spanned Breakdown Data
  const allReconciliationLines = useMemo<SampleStatementLine[]>(() => {
    const rows: SampleStatementLine[] = [];

    activePos.forEach((po) => {
      if (selectedVendor !== 'all' && po.vendorName !== selectedVendor) return;
      if (selectedPoId !== 'all' && po.id !== selectedPoId) return;

      (po.items || []).forEach((it, idx) => {
        const dcDate = it.customerDcDate || po.customerDcDate || '';
        const dcNo = it.customerDcNumber || po.customerDcNumber || '';

        if (selectedStyle !== 'all' && (it.styleNo || '').trim() !== selectedStyle) return;
        if (startDate && dcDate && dcDate < startDate) return;
        if (endDate && dcDate && dcDate > endDate) return;

        const idKey = `${po.id}:::${it.id}`;
        const fallbackKey = `${po.id}:::${dcNo.trim().toLowerCase()}|||${(it.styleNo || '').trim().toLowerCase()}|||${(it.colour || '').trim().toLowerCase()}|||${(it.itemName || '').trim().toLowerCase()}|||${(it.washType || '').trim().toLowerCase()}`;

        const slices = outwardSlicesMap.get(idKey) || outwardSlicesMap.get(fallbackKey) || [];
        const sortedSlices = [...slices].sort(
          (a, b) => (a.outDcDate || '').localeCompare(b.outDcDate || '') || a.outDcNo.localeCompare(b.outDcNo)
        );

        const inwardQty = round2(Number(it.quantity) || 0);
        const outwardQty = round2(
          sortedSlices.length > 0
            ? sortedSlices.reduce((s, x) => s + x.qty, 0)
            : Number(it.dispatchedQuantity) || 0
        );
        const invoicedQty = round2(invoicedByInwardItemMap.get(idKey) ?? 0);
        const balanceQty = round2(Math.max(0, inwardQty - outwardQty));

        const status: SampleStatementLine['status'] =
          outwardQty >= inwardQty && inwardQty > 0
            ? 'completed'
            : outwardQty > 0
              ? 'partial'
              : 'pending';

        rows.push({
          key: `${po.id}_${it.id || idx}`,
          poId: po.id,
          poNumber: po.entryNumber,
          vendorId: po.vendorId,
          vendorName: po.vendorName,
          custDcNo: dcNo,
          custDcDate: dcDate,
          styleNo: it.styleNo || '',
          colour: it.colour || '',
          itemName: it.itemName || '',
          washType: it.washType || '',
          unit: (it.unit || 'PCS').toUpperCase(),
          inwardQty,
          outwardQty,
          invoicedQty,
          balanceQty,
          status,
          outwardDispatches: sortedSlices
        });
      });
    });

    return rows;
  }, [
    activePos,
    selectedVendor,
    selectedStyle,
    selectedPoId,
    startDate,
    endDate,
    outwardSlicesMap,
    invoicedByInwardItemMap
  ]);

  // Apply search, column filters, and sorting
  const filteredLines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = allReconciliationLines.filter((row) => {
      if (q) {
        const outText = row.outwardDispatches.map((d) => `${d.outwardEntryNo} ${d.outDcNo}`).join(' ');
        const hay = `${row.poNumber} ${row.vendorName} ${row.custDcNo} ${row.styleNo} ${row.colour} ${row.itemName} ${row.washType} ${row.status} ${outText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      for (const [col, val] of Object.entries(columnFilters)) {
        const f = (val || '').trim().toLowerCase();
        if (!f) continue;
        const cellVal = String((row as any)[col] ?? '').toLowerCase();
        if (!cellVal.includes(f)) return false;
      }
      return true;
    });

    if (sortField) {
      const mult = sortDirection === 'asc' ? 1 : -1;
      list = [...list].sort((a, b) => {
        const va = a[sortField];
        const vb = b[sortField];
        if (typeof va === 'number' && typeof vb === 'number') {
          return (va - vb) * mult;
        }
        return String(va || '').localeCompare(String(vb || '')) * mult;
      });
    }

    return list;
  }, [allReconciliationLines, searchQuery, columnFilters, sortField, sortDirection]);

  // Summary Totals
  const totals = useMemo(() => {
    const poSet = new Set<string>();
    let totalInward = 0;
    let totalOutward = 0;
    let totalInvoiced = 0;
    let totalBalance = 0;

    filteredLines.forEach((r) => {
      poSet.add(r.poId);
      totalInward += r.inwardQty;
      totalOutward += r.outwardQty;
      totalInvoiced += r.invoicedQty;
      totalBalance += r.balanceQty;
    });

    return {
      poCount: poSet.size,
      lineCount: filteredLines.length,
      totalInward,
      totalOutward,
      totalInvoiced,
      totalBalance
    };
  }, [filteredLines]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="w-3 h-3 text-slate-400 inline ml-1" />;
    return sortDirection === 'asc' ? (
      <ChevronUp className="w-3.5 h-3.5 text-[#1F4E79] inline ml-1" />
    ) : (
      <ChevronDown className="w-3.5 h-3.5 text-[#1F4E79] inline ml-1" />
    );
  };

  const handleResetFilters = () => {
    setSelectedVendor('all');
    setSelectedStyle('all');
    setSelectedPoId('all');
    setStartDate('');
    setEndDate('');
    setSearchQuery('');
    setColumnFilters({});
  };

  // PDF Export for active section (Reconciliation Statement OR Row-Spanned Breakdown)
  const handleDownloadPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const companyLabel = selectedVendor === 'all' ? 'All Companies' : selectedVendor;
    const isBreakdown = activeView === 'breakdown';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(
      isBreakdown
        ? 'PERLA TEXTILES PROCESSOR — SAMPLE COLOUR / ITEM BREAKDOWN STATEMENT'
        : 'PERLA TEXTILES PROCESSOR — SAMPLE PO / INWARD & OUTWARD RECONCILIATION STATEMENT',
      14,
      14
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(
      `Company: ${companyLabel}   |   Style: ${selectedStyle === 'all' ? 'All' : selectedStyle}   |   Generated: ${formatDate(new Date().toISOString())}`,
      14,
      20
    );

    if (!isBreakdown) {
      autoTable(doc, {
        startY: 25,
        head: [[
          'S.No',
          'Sample PO No',
          'Company',
          'Cust DC Date',
          'Cust DC No',
          'Style No',
          'Colour',
          'Item Name',
          'Wash / Process',
          'Inward Qty',
          'Outward Qty',
          'Invoiced Qty',
          'Balance',
          'Unit',
          'Status'
        ]],
        body: filteredLines.map((r, i) => [
          i + 1,
          r.poNumber,
          r.vendorName,
          r.custDcDate ? formatDate(r.custDcDate) : '—',
          r.custDcNo || '—',
          r.styleNo || '—',
          r.colour || '—',
          r.itemName,
          r.washType || '—',
          r.inwardQty,
          r.outwardQty,
          r.invoicedQty,
          r.balanceQty,
          r.unit,
          r.status.toUpperCase()
        ]),
        foot: [[
          '',
          `TOTAL (${totals.poCount} POs)`,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          totals.totalInward,
          totals.totalOutward,
          totals.totalInvoiced,
          totals.totalBalance,
          '',
          ''
        ]],
        styles: { fontSize: 7.5, cellPadding: 2 },
        headStyles: { fillColor: [31, 78, 121], textColor: 255, fontStyle: 'bold' },
        footStyles: { fillColor: [238, 245, 251], textColor: [31, 78, 121], fontStyle: 'bold' }
      });
    } else {
      const bodyRows: any[] = [];
      filteredLines.forEach((r, idx) => {
        const dispatches = r.outwardDispatches.length > 0 ? r.outwardDispatches : [null];
        const span = dispatches.length;
        dispatches.forEach((d, dIdx) => {
          if (dIdx === 0) {
            bodyRows.push([
              { content: String(idx + 1), rowSpan: span, styles: { valign: 'middle', halign: 'center' } },
              { content: r.poNumber, rowSpan: span, styles: { valign: 'middle', fontStyle: 'bold' } },
              { content: r.vendorName, rowSpan: span, styles: { valign: 'middle' } },
              { content: r.custDcDate ? formatDate(r.custDcDate) : '—', rowSpan: span, styles: { valign: 'middle' } },
              { content: r.custDcNo || '—', rowSpan: span, styles: { valign: 'middle' } },
              { content: r.styleNo || '—', rowSpan: span, styles: { valign: 'middle' } },
              { content: r.colour || '—', rowSpan: span, styles: { valign: 'middle' } },
              { content: r.itemName, rowSpan: span, styles: { valign: 'middle' } },
              { content: r.washType || '—', rowSpan: span, styles: { valign: 'middle' } },
              { content: r.inwardQty, rowSpan: span, styles: { valign: 'middle', halign: 'right', fontStyle: 'bold' } },
              d ? d.outwardEntryNo : '—',
              d && d.outDcDate ? formatDate(d.outDcDate) : '—',
              d ? d.outDcNo : '—',
              d ? d.qty : 0,
              { content: r.outwardQty, rowSpan: span, styles: { valign: 'middle', halign: 'right', fontStyle: 'bold' } },
              { content: r.invoicedQty, rowSpan: span, styles: { valign: 'middle', halign: 'right' } },
              { content: r.balanceQty, rowSpan: span, styles: { valign: 'middle', halign: 'right', fontStyle: 'bold' } },
              { content: r.unit, rowSpan: span, styles: { valign: 'middle', halign: 'center' } },
              { content: r.status.toUpperCase(), rowSpan: span, styles: { valign: 'middle', halign: 'center' } }
            ]);
          } else {
            bodyRows.push([
              d ? d.outwardEntryNo : '—',
              d && d.outDcDate ? formatDate(d.outDcDate) : '—',
              d ? d.outDcNo : '—',
              d ? d.qty : 0
            ]);
          }
        });
      });

      autoTable(doc, {
        startY: 25,
        theme: 'grid',
        head: [[
          'S.No',
          'Sample PO',
          'Company',
          'Cust DC Date',
          'Cust DC No',
          'Style No',
          'Colour',
          'Item Name',
          'Wash / Process',
          'Inw Qty',
          'Outward No',
          'Out DC Date',
          'Out DC No',
          'Out Qty',
          'Total Out',
          'Invoiced',
          'Balance',
          'Unit',
          'Status'
        ]],
        body: bodyRows,
        foot: [[
          '',
          `TOTAL (${totals.poCount} POs)`,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          totals.totalInward,
          '',
          '',
          '',
          totals.totalOutward,
          totals.totalOutward,
          totals.totalInvoiced,
          totals.totalBalance,
          '',
          ''
        ]],
        styles: { fontSize: 6.8, cellPadding: 1.5 },
        headStyles: { fillColor: [31, 78, 121], textColor: 255, fontStyle: 'bold' },
        footStyles: { fillColor: [238, 245, 251], textColor: [31, 78, 121], fontStyle: 'bold' }
      });
    }

    const suffix = isBreakdown ? 'Colourwise_Breakdown' : 'Reconciliation_Statement';
    doc.save(`Sample_${suffix}_${new Date().toISOString().split('T')[0]}.pdf`);
  };

  // Excel Export for active section (Reconciliation Statement OR Row-Spanned Breakdown)
  const handleDownloadExcel = async () => {
    const wb = new ExcelJS.Workbook();
    const isBreakdown = activeView === 'breakdown';
    const ws = wb.addWorksheet(isBreakdown ? 'Colourwise Breakdown' : 'Reconciliation Statement');

    const titleText = isBreakdown
      ? 'PERLA TEXTILES PROCESSOR — SAMPLE COLOUR / ITEM BREAKDOWN STATEMENT'
      : 'PERLA TEXTILES PROCESSOR — SAMPLE PO / INWARD & OUTWARD RECONCILIATION STATEMENT';

    ws.addRow([titleText]);
    ws.getRow(1).font = { bold: true, size: 13, color: { argb: 'FF1F4E79' } };
    ws.addRow([
      `Company: ${selectedVendor === 'all' ? 'All Companies' : selectedVendor} | Style: ${selectedStyle === 'all' ? 'All' : selectedStyle} | Generated: ${formatDate(new Date().toISOString())}`
    ]);
    ws.addRow([]);

    if (!isBreakdown) {
      const headers = [
        'S.No',
        'Sample PO No',
        'Company',
        'Cust DC Date',
        'Cust DC No',
        'Style No',
        'Colour',
        'Item Name',
        'Wash / Process',
        'Inward Qty',
        'Outward Qty',
        'Invoiced Qty',
        'Balance',
        'Unit',
        'Status'
      ];
      const headerRow = ws.addRow(headers);
      headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      headerRow.eachCell((c) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
        c.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
      });

      filteredLines.forEach((r, idx) => {
        const row = ws.addRow([
          idx + 1,
          r.poNumber,
          r.vendorName,
          r.custDcDate ? formatDate(r.custDcDate) : '—',
          r.custDcNo || '—',
          r.styleNo || '—',
          r.colour || '—',
          r.itemName,
          r.washType || '—',
          r.inwardQty,
          r.outwardQty,
          r.invoicedQty,
          r.balanceQty,
          r.unit,
          r.status.toUpperCase()
        ]);
        row.eachCell((c) => {
          c.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
        });
      });

      const totalRow = ws.addRow([
        '',
        `TOTAL (${totals.poCount} POs)`,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        totals.totalInward,
        totals.totalOutward,
        totals.totalInvoiced,
        totals.totalBalance,
        '',
        ''
      ]);
      totalRow.font = { bold: true };
      totalRow.eachCell((c) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF5FB' } };
        c.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
      });
    } else {
      const headers = [
        'S.No',
        'Sample PO No',
        'Company',
        'Cust DC Date',
        'Cust DC No',
        'Style No',
        'Colour',
        'Item Name',
        'Wash / Process',
        'Inward Qty',
        'Outward No',
        'Out DC Date',
        'Out DC No',
        'Out Qty',
        'Total Out Qty',
        'Invoiced Qty',
        'Balance',
        'Unit',
        'Status'
      ];
      const headerRow = ws.addRow(headers);
      headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      headerRow.eachCell((c) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
        c.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
      });

      const spannedColIndices = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 16, 17, 18, 19];

      filteredLines.forEach((r, idx) => {
        const dispatches = r.outwardDispatches.length > 0 ? r.outwardDispatches : [null];
        const startRowNum = ws.rowCount + 1;

        dispatches.forEach((d, dIdx) => {
          const row = ws.addRow([
            dIdx === 0 ? idx + 1 : '',
            dIdx === 0 ? r.poNumber : '',
            dIdx === 0 ? r.vendorName : '',
            dIdx === 0 ? (r.custDcDate ? formatDate(r.custDcDate) : '—') : '',
            dIdx === 0 ? (r.custDcNo || '—') : '',
            dIdx === 0 ? (r.styleNo || '—') : '',
            dIdx === 0 ? (r.colour || '—') : '',
            dIdx === 0 ? r.itemName : '',
            dIdx === 0 ? (r.washType || '—') : '',
            dIdx === 0 ? r.inwardQty : '',
            d ? d.outwardEntryNo : '—',
            d && d.outDcDate ? formatDate(d.outDcDate) : '—',
            d ? d.outDcNo : '—',
            d ? d.qty : 0,
            dIdx === 0 ? r.outwardQty : '',
            dIdx === 0 ? r.invoicedQty : '',
            dIdx === 0 ? r.balanceQty : '',
            dIdx === 0 ? r.unit : '',
            dIdx === 0 ? r.status.toUpperCase() : ''
          ]);
          row.eachCell((c) => {
            c.alignment = { vertical: 'middle' };
            c.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
          });
        });

        const endRowNum = ws.rowCount;
        if (endRowNum > startRowNum) {
          spannedColIndices.forEach((colIdx) => {
            ws.mergeCells(startRowNum, colIdx, endRowNum, colIdx);
          });
        }
      });

      const totalRow = ws.addRow([
        '',
        `TOTAL (${totals.poCount} POs)`,
        '',
        '',
        '',
        '',
        '',
        '',
        totals.totalInward,
        '',
        '',
        '',
        totals.totalOutward,
        totals.totalOutward,
        totals.totalInvoiced,
        totals.totalBalance,
        '',
        ''
      ]);
      totalRow.font = { bold: true };
      totalRow.eachCell((c) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF5FB' } };
        c.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
      });
    }

    ws.columns.forEach((col) => {
      col.width = 16;
    });

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const suffix = isBreakdown ? 'Colourwise_Breakdown' : 'Reconciliation_Statement';
    a.download = `Sample_${suffix}_${new Date().toISOString().split('T')[0]}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeColFilterCount = Object.values(columnFilters).filter((v) => (v || '').trim() !== '').length;

  return (
    <div className="space-y-4">
      {/* Header Row with Segmented Pill Switcher on Right */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Sample Statement</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Reconcile sample PO / inward receipts against outward dispatches &amp; generate exports
          </p>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold self-start sm:self-auto border border-slate-200/80 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveView('reconciliation')}
            className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
              activeView === 'reconciliation'
                ? 'bg-white text-slate-900 shadow-2xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Reconciliation Statement
          </button>
          <button
            type="button"
            onClick={() => setActiveView('breakdown')}
            className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
              activeView === 'breakdown'
                ? 'bg-white text-[#1F4E79] shadow-2xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Colour / Item Breakdown
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <Card className="border border-slate-200">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Company / Customer
            </label>
            <SearchableSelect
              value={selectedVendor}
              placeholder="All Companies"
              searchPlaceholder="Search company..."
              groups={[
                {
                  options: [
                    { id: 'all', primaryText: 'All Companies' },
                    ...vendorOptions.map((v) => ({
                      id: v.value,
                      primaryText: v.label
                    }))
                  ]
                }
              ]}
              onSelect={(opt) => {
                setSelectedVendor(opt.id);
                setSelectedStyle('all');
                setSelectedPoId('all');
              }}
              onClear={() => {
                setSelectedVendor('all');
                setSelectedStyle('all');
                setSelectedPoId('all');
              }}
              dropdownWidth="wide"
              triggerClassName="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Style No
            </label>
            <select
              value={selectedStyle}
              onChange={(e) => setSelectedStyle(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-black"
            >
              <option value="all">All Styles</option>
              {styleOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Sample PO No
            </label>
            <select
              value={selectedPoId}
              onChange={(e) => setSelectedPoId(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-black"
            >
              <option value="all">All Sample POs</option>
              {poOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.entryNumber} ({p.vendorName})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              From Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-black"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              To Date
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-black"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Search
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="PO, DC, Style, Item..."
                className="w-full h-9 pl-8 pr-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-black"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 mt-3 border-t border-slate-100">
          <div className="text-[11px] font-medium text-slate-500">
            {activeView === 'reconciliation'
              ? `Showing ${filteredLines.length} reconciliation line(s)`
              : `Showing ${filteredLines.length} row-spanned colour / item group(s)`}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowColumnFilters(!showColumnFilters)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold border transition cursor-pointer flex items-center gap-1.5 ${
                showColumnFilters || activeColFilterCount > 0
                  ? 'bg-blue-50 text-[#1F4E79] border-blue-300'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Column Filters</span>
              {activeColFilterCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#1F4E79] text-white rounded-full">
                  {activeColFilterCount}
                </span>
              )}
            </button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleResetFilters}
              icon={<RotateCcw className="w-3.5 h-3.5" />}
            >
              Reset
            </Button>
            <PdfExportButton
              size="sm"
              onClick={handleDownloadPdf}
              disabled={filteredLines.length === 0}
              label="Download PDF"
            />
            <ExcelExportButton
              size="sm"
              onClick={handleDownloadExcel}
              disabled={filteredLines.length === 0}
              label="Export Excel"
            />
          </div>
        </div>
      </Card>

      {/* Main Statement Table */}
      <TableMaximizeWrapper
        title={
          activeView === 'reconciliation'
            ? 'Sample PO / Inward vs Outward Reconciliation Statement'
            : 'Sample Colour / Item Breakdown (Row-Spanned by Inward Line)'
        }
        badge={
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#1F4E79] border border-blue-200">
            {filteredLines.length} lines
          </span>
        }
        extraHeaderActions={
          <div className="flex items-center gap-2">
            <PdfExportButton
              size="sm"
              onClick={handleDownloadPdf}
              disabled={filteredLines.length === 0}
              label="Download PDF"
            />
            <ExcelExportButton
              size="sm"
              onClick={handleDownloadExcel}
              disabled={filteredLines.length === 0}
              label="Export Excel"
            />
            <button
              type="button"
              onClick={() => setShowColumnFilters(!showColumnFilters)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer flex items-center gap-1.5 ${
                showColumnFilters || activeColFilterCount > 0
                  ? 'bg-blue-50 text-[#1F4E79] border-blue-300'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Column Filters</span>
              {activeColFilterCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#1F4E79] text-white rounded-full">
                  {activeColFilterCount}
                </span>
              )}
            </button>
          </div>
        }
      >
        {(isMaximized) => (
          <Card className={`overflow-hidden border border-slate-200 shadow-xs flex-1 flex flex-col min-h-0 ${isMaximized ? 'rounded-xl' : ''}`}>
            <div
              data-table-scroll="true"
              className={`overflow-x-auto overflow-y-auto text-xs ${isMaximized ? 'flex-1 max-h-none' : 'max-h-[600px]'}`}
            >
              {loading ? (
                <div className="p-12 text-center text-slate-500">Loading sample statement data...</div>
              ) : activeView === 'reconciliation' ? (
                <table className="w-full text-left border-collapse border border-slate-300">
                  <thead className="sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79] font-bold text-[11px] uppercase tracking-wider border-b-2 border-slate-300">
                    <tr>
                      <th className="p-2.5 border border-slate-300 text-center w-12">S.No</th>
                      <th className="p-2.5 border border-slate-300 cursor-pointer whitespace-nowrap" onClick={() => handleSort('poNumber')}>
                        Sample PO No {renderSortIcon('poNumber')}
                      </th>
                      <th className="p-2.5 border border-slate-300 cursor-pointer whitespace-nowrap" onClick={() => handleSort('vendorName')}>
                        Company {renderSortIcon('vendorName')}
                      </th>
                      <th className="p-2.5 border border-slate-300 cursor-pointer whitespace-nowrap" onClick={() => handleSort('custDcDate')}>
                        Cust DC Date {renderSortIcon('custDcDate')}
                      </th>
                      <th className="p-2.5 border border-slate-300 cursor-pointer whitespace-nowrap" onClick={() => handleSort('custDcNo')}>
                        Cust DC No {renderSortIcon('custDcNo')}
                      </th>
                      <th className="p-2.5 border border-slate-300 cursor-pointer whitespace-nowrap" onClick={() => handleSort('styleNo')}>
                        Style No {renderSortIcon('styleNo')}
                      </th>
                      <th className="p-2.5 border border-slate-300 cursor-pointer whitespace-nowrap" onClick={() => handleSort('colour')}>
                        Colour {renderSortIcon('colour')}
                      </th>
                      <th className="p-2.5 border border-slate-300 cursor-pointer whitespace-nowrap" onClick={() => handleSort('itemName')}>
                        Item Name {renderSortIcon('itemName')}
                      </th>
                      <th className="p-2.5 border border-slate-300 cursor-pointer whitespace-nowrap" onClick={() => handleSort('washType')}>
                        Wash / Process {renderSortIcon('washType')}
                      </th>
                      <th className="p-2.5 border border-slate-300 text-right cursor-pointer whitespace-nowrap" onClick={() => handleSort('inwardQty')}>
                        Inward Qty {renderSortIcon('inwardQty')}
                      </th>
                      <th className="p-2.5 border border-slate-300 text-right cursor-pointer whitespace-nowrap" onClick={() => handleSort('outwardQty')}>
                        Outward Qty {renderSortIcon('outwardQty')}
                      </th>
                      <th className="p-2.5 border border-slate-300 text-right cursor-pointer whitespace-nowrap" onClick={() => handleSort('invoicedQty')}>
                        Invoiced Qty {renderSortIcon('invoicedQty')}
                      </th>
                      <th className="p-2.5 border border-slate-300 text-right cursor-pointer whitespace-nowrap" onClick={() => handleSort('balanceQty')}>
                        Balance {renderSortIcon('balanceQty')}
                      </th>
                      <th className="p-2.5 border border-slate-300 text-center whitespace-nowrap">Unit</th>
                      <th className="p-2.5 border border-slate-300 text-center cursor-pointer whitespace-nowrap pr-10" onClick={() => handleSort('status')}>
                        Status {renderSortIcon('status')}
                      </th>
                    </tr>
                    {showColumnFilters && (
                      <tr className="bg-slate-50 border-b border-slate-300">
                        <th className="p-1.5 border border-slate-200" />
                        <th className="p-1.5 border border-slate-200">
                          <input
                            type="text"
                            value={columnFilters.poNumber || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, poNumber: e.target.value })}
                            placeholder="Filter PO..."
                            className="w-full px-1.5 py-1 text-[11px] font-normal border border-slate-300 rounded bg-white"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-200">
                          <input
                            type="text"
                            value={columnFilters.vendorName || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, vendorName: e.target.value })}
                            placeholder="Filter company..."
                            className="w-full px-1.5 py-1 text-[11px] font-normal border border-slate-300 rounded bg-white"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-200">
                          <input
                            type="text"
                            value={columnFilters.custDcDate || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, custDcDate: e.target.value })}
                            placeholder="YYYY-MM-DD"
                            className="w-full px-1.5 py-1 text-[11px] font-normal border border-slate-300 rounded bg-white"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-200">
                          <input
                            type="text"
                            value={columnFilters.custDcNo || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, custDcNo: e.target.value })}
                            placeholder="Filter DC..."
                            className="w-full px-1.5 py-1 text-[11px] font-normal border border-slate-300 rounded bg-white"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-200">
                          <input
                            type="text"
                            value={columnFilters.styleNo || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, styleNo: e.target.value })}
                            placeholder="Filter style..."
                            className="w-full px-1.5 py-1 text-[11px] font-normal border border-slate-300 rounded bg-white"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-200">
                          <input
                            type="text"
                            value={columnFilters.colour || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, colour: e.target.value })}
                            placeholder="Filter colour..."
                            className="w-full px-1.5 py-1 text-[11px] font-normal border border-slate-300 rounded bg-white"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-200">
                          <input
                            type="text"
                            value={columnFilters.itemName || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, itemName: e.target.value })}
                            placeholder="Filter item..."
                            className="w-full px-1.5 py-1 text-[11px] font-normal border border-slate-300 rounded bg-white"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-200">
                          <input
                            type="text"
                            value={columnFilters.washType || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, washType: e.target.value })}
                            placeholder="Filter wash..."
                            className="w-full px-1.5 py-1 text-[11px] font-normal border border-slate-300 rounded bg-white"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-200" colSpan={5} />
                        <th className="p-1.5 border border-slate-200">
                          <input
                            type="text"
                            value={columnFilters.status || ''}
                            onChange={(e) => setColumnFilters({ ...columnFilters, status: e.target.value })}
                            placeholder="Status..."
                            className="w-full px-1.5 py-1 text-[11px] font-normal border border-slate-300 rounded bg-white"
                          />
                        </th>
                      </tr>
                    )}
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredLines.length === 0 ? (
                      <tr>
                        <td colSpan={15} className="p-10 text-center text-slate-500">
                          No sample statement rows match your current filters.
                        </td>
                      </tr>
                    ) : (
                      filteredLines.map((row, idx) => (
                        <tr key={row.key} className="hover:bg-slate-50 transition-colors">
                          <td className="p-2.5 border border-slate-200 text-center font-mono text-slate-500">{idx + 1}</td>
                          <td className="p-2.5 border border-slate-200 font-mono font-bold text-[#1F4E79] whitespace-nowrap">{row.poNumber}</td>
                          <td className="p-2.5 border border-slate-200 font-semibold text-slate-900">{row.vendorName}</td>
                          <td className="p-2.5 border border-slate-200 whitespace-nowrap text-slate-700">
                            {row.custDcDate ? formatDate(row.custDcDate) : '—'}
                          </td>
                          <td className="p-2.5 border border-slate-200 font-mono font-semibold text-slate-800 whitespace-nowrap">
                            {row.custDcNo || '—'}
                          </td>
                          <td className="p-2.5 border border-slate-200 font-mono text-slate-800 whitespace-nowrap">{row.styleNo || '—'}</td>
                          <td className="p-2.5 border border-slate-200 font-medium text-slate-700 whitespace-nowrap">{row.colour || '—'}</td>
                          <td className="p-2.5 border border-slate-200 font-medium text-slate-900">{row.itemName}</td>
                          <td className="p-2.5 border border-slate-200 text-slate-700">{row.washType || '—'}</td>
                          <td className="p-2.5 border border-slate-200 text-right font-bold text-slate-900 whitespace-nowrap">
                            {formatNumber(row.inwardQty)}
                          </td>
                          <td className="p-2.5 border border-slate-200 text-right font-bold text-blue-700 whitespace-nowrap">
                            {formatNumber(row.outwardQty)}
                          </td>
                          <td className="p-2.5 border border-slate-200 text-right font-bold text-emerald-700 whitespace-nowrap">
                            {formatNumber(row.invoicedQty)}
                          </td>
                          <td className={`p-2.5 border border-slate-200 text-right font-bold whitespace-nowrap ${row.balanceQty > 0 ? 'text-amber-600' : 'text-emerald-700'}`}>
                            {formatNumber(row.balanceQty)}
                          </td>
                          <td className="p-2.5 border border-slate-200 text-center font-bold text-[10px] uppercase text-slate-600">
                            {row.unit}
                          </td>
                          <td className="p-2.5 border border-slate-200 text-center whitespace-nowrap">
                            {row.status === 'completed' ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> Balanced
                              </span>
                            ) : row.status === 'partial' ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" /> Partial
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 inline-flex items-center gap-1">
                                <AlertCircle className="w-3 h-3" /> Pending Outward
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {filteredLines.length > 0 && (
                    <TableTotalsFooter
                      cells={[
                        { colSpan: 9, label: `TOTAL (${totals.poCount} Sample POs • ${totals.lineCount} Lines)`, isTotal: true },
                        { value: formatNumber(totals.totalInward), align: 'right', isTotal: true },
                        { value: formatNumber(totals.totalOutward), align: 'right', isTotal: true },
                        { value: formatNumber(totals.totalInvoiced), align: 'right', isTotal: true },
                        { value: formatNumber(totals.totalBalance), align: 'right', isTotal: true },
                        { colSpan: 2, label: '', isTotal: true }
                      ]}
                    />
                  )}
                </table>
              ) : (
                /* Colour / Item Breakdown with rowSpan per Inward Line */
                <table className="w-full text-left border-collapse border border-slate-300">
                  <thead className="sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79] font-bold text-[11px] uppercase tracking-wider border-b-2 border-slate-300">
                    <tr>
                      <th className="p-2.5 border border-slate-300 text-center w-12">S.No</th>
                      <th className="p-2.5 border border-slate-300 whitespace-nowrap">Sample PO No</th>
                      <th className="p-2.5 border border-slate-300 whitespace-nowrap">Company</th>
                      <th className="p-2.5 border border-slate-300 whitespace-nowrap">Cust DC Date</th>
                      <th className="p-2.5 border border-slate-300 whitespace-nowrap">Cust DC No</th>
                      <th className="p-2.5 border border-slate-300 whitespace-nowrap">Style No</th>
                      <th className="p-2.5 border border-slate-300 whitespace-nowrap">Colour</th>
                      <th className="p-2.5 border border-slate-300 whitespace-nowrap">Item Name</th>
                      <th className="p-2.5 border border-slate-300 whitespace-nowrap">Wash / Process</th>
                      <th className="p-2.5 border border-slate-300 text-right whitespace-nowrap">Inw Qty</th>
                      <th className="p-2.5 border border-slate-300 whitespace-nowrap bg-blue-50/70">Outward No</th>
                      <th className="p-2.5 border border-slate-300 whitespace-nowrap bg-blue-50/70">Out DC Date</th>
                      <th className="p-2.5 border border-slate-300 whitespace-nowrap bg-blue-50/70">Out DC No</th>
                      <th className="p-2.5 border border-slate-300 text-right whitespace-nowrap bg-blue-50/70">Out Qty</th>
                      <th className="p-2.5 border border-slate-300 text-right whitespace-nowrap">Total Out</th>
                      <th className="p-2.5 border border-slate-300 text-right whitespace-nowrap">Invoiced</th>
                      <th className="p-2.5 border border-slate-300 text-right whitespace-nowrap">Balance</th>
                      <th className="p-2.5 border border-slate-300 text-center whitespace-nowrap">Unit</th>
                      <th className="p-2.5 border border-slate-300 text-center whitespace-nowrap pr-10">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredLines.length === 0 ? (
                      <tr>
                        <td colSpan={19} className="p-10 text-center text-slate-500">
                          No sample breakdown rows match your current filters.
                        </td>
                      </tr>
                    ) : (
                      filteredLines.map((row, idx) => {
                        const dispatches = row.outwardDispatches.length > 0 ? row.outwardDispatches : [null];
                        const span = dispatches.length;
                        return dispatches.map((d, dIdx) => (
                          <tr key={`${row.key}_brk_${dIdx}`} className="hover:bg-slate-50 transition-colors">
                            {dIdx === 0 && (
                              <>
                                <td rowSpan={span} className="p-2.5 border border-slate-200 text-center font-mono text-slate-500 align-middle bg-white">
                                  {idx + 1}
                                </td>
                                <td rowSpan={span} className="p-2.5 border border-slate-200 font-mono font-bold text-[#1F4E79] whitespace-nowrap align-middle bg-white">
                                  {row.poNumber}
                                </td>
                                <td rowSpan={span} className="p-2.5 border border-slate-200 font-semibold text-slate-900 align-middle bg-white">
                                  {row.vendorName}
                                </td>
                                <td rowSpan={span} className="p-2.5 border border-slate-200 whitespace-nowrap text-slate-700 align-middle bg-white">
                                  {row.custDcDate ? formatDate(row.custDcDate) : '—'}
                                </td>
                                <td rowSpan={span} className="p-2.5 border border-slate-200 font-mono font-semibold text-slate-800 whitespace-nowrap align-middle bg-white">
                                  {row.custDcNo || '—'}
                                </td>
                                <td rowSpan={span} className="p-2.5 border border-slate-200 font-mono text-slate-800 whitespace-nowrap align-middle bg-white">
                                  {row.styleNo || '—'}
                                </td>
                                <td rowSpan={span} className="p-2.5 border border-slate-200 font-medium text-slate-700 whitespace-nowrap align-middle bg-white">
                                  {row.colour || '—'}
                                </td>
                                <td rowSpan={span} className="p-2.5 border border-slate-200 font-medium text-slate-900 align-middle bg-white">
                                  {row.itemName}
                                </td>
                                <td rowSpan={span} className="p-2.5 border border-slate-200 text-slate-700 align-middle bg-white">
                                  {row.washType || '—'}
                                </td>
                                <td rowSpan={span} className="p-2.5 border border-slate-200 text-right font-bold text-slate-900 whitespace-nowrap align-middle bg-white">
                                  {formatNumber(row.inwardQty)}
                                </td>
                              </>
                            )}
                            <td className="p-2.5 border border-slate-200 font-mono text-xs text-slate-700 whitespace-nowrap bg-blue-50/20">
                              {d ? d.outwardEntryNo : '—'}
                            </td>
                            <td className="p-2.5 border border-slate-200 whitespace-nowrap text-slate-700 bg-blue-50/20">
                              {d && d.outDcDate ? formatDate(d.outDcDate) : '—'}
                            </td>
                            <td className="p-2.5 border border-slate-200 font-mono font-semibold text-slate-800 whitespace-nowrap bg-blue-50/20">
                              {d ? d.outDcNo : '—'}
                            </td>
                            <td className="p-2.5 border border-slate-200 text-right font-bold text-blue-700 whitespace-nowrap bg-blue-50/20">
                              {d ? formatNumber(d.qty) : '0'}
                            </td>
                            {dIdx === 0 && (
                              <>
                                <td rowSpan={span} className="p-2.5 border border-slate-200 text-right font-bold text-blue-800 whitespace-nowrap align-middle bg-white">
                                  {formatNumber(row.outwardQty)}
                                </td>
                                <td rowSpan={span} className="p-2.5 border border-slate-200 text-right font-bold text-emerald-700 whitespace-nowrap align-middle bg-white">
                                  {formatNumber(row.invoicedQty)}
                                </td>
                                <td rowSpan={span} className={`p-2.5 border border-slate-200 text-right font-bold whitespace-nowrap align-middle bg-white ${row.balanceQty > 0 ? 'text-amber-600' : 'text-emerald-700'}`}>
                                  {formatNumber(row.balanceQty)}
                                </td>
                                <td rowSpan={span} className="p-2.5 border border-slate-200 text-center font-bold text-[10px] uppercase text-slate-600 align-middle bg-white">
                                  {row.unit}
                                </td>
                                <td rowSpan={span} className="p-2.5 border border-slate-200 text-center whitespace-nowrap align-middle bg-white">
                                  {row.status === 'completed' ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1">
                                      <CheckCircle2 className="w-3 h-3" /> Balanced
                                    </span>
                                  ) : row.status === 'partial' ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1">
                                      <Clock className="w-3 h-3" /> Partial
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 inline-flex items-center gap-1">
                                      <AlertCircle className="w-3 h-3" /> Pending Outward
                                    </span>
                                  )}
                                </td>
                              </>
                            )}
                          </tr>
                        ));
                      })
                    )}
                  </tbody>
                  {filteredLines.length > 0 && (
                    <TableTotalsFooter
                      cells={[
                        { colSpan: 9, label: `TOTAL (${totals.poCount} Sample POs • ${totals.lineCount} Lines)`, isTotal: true },
                        { value: formatNumber(totals.totalInward), align: 'right', isTotal: true },
                        { colSpan: 3, label: '', isTotal: true },
                        { value: formatNumber(totals.totalOutward), align: 'right', isTotal: true },
                        { value: formatNumber(totals.totalOutward), align: 'right', isTotal: true },
                        { value: formatNumber(totals.totalInvoiced), align: 'right', isTotal: true },
                        { value: formatNumber(totals.totalBalance), align: 'right', isTotal: true },
                        { colSpan: 2, label: '', isTotal: true }
                      ]}
                    />
                  )}
                </table>
              )}
            </div>
          </Card>
        )}
      </TableMaximizeWrapper>
    </div>
  );
};
