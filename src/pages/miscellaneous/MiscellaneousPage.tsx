import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  MiscEntryRecord,
  MiscEntryType
} from '../../types/miscellaneous';
import { MiscellaneousService } from '../../services/miscellaneousService';
import { isUserAdmin } from '../../utils/permissions';
import { useTableControls, TableColumnConfig } from '../../hooks/useTableControls';
import { Modal } from '../../components/ui/Modal';
import { LoadingOverlay } from '../../components/ui/LoadingOverlay';
import { ValidationToast } from '../../components/ui/ValidationToast';
import { TableMaximizeWrapper, TableTotalsFooter } from '../../components/ui/TableMaximizeWrapper';
import { PdfExportButton, ExcelExportButton } from '../../components/ui/ExportButtons';
import { formatDate, formatDateTime, formatCurrency } from '../../utils/formatters';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import ExcelJS from 'exceljs';
import {
  Plus,
  Search,
  RefreshCw,
  X,
  SlidersHorizontal,
  RotateCcw,
  ChevronDown,
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';

const MISC_TABLE_COLUMNS: TableColumnConfig<MiscEntryRecord>[] = [
  { key: 'entryNumber', label: 'Entry No', type: 'text' },
  {
    key: 'date',
    label: 'Date',
    type: 'date',
    getValue: (r) => `${r.date || ''} ${formatDate(r.date)}`
  },
  { key: 'description', label: 'Description', type: 'text' },
  {
    key: 'entryType',
    label: 'Expense / Credit',
    type: 'text',
    getValue: (r) => (r.entryType === 'credit' ? 'Credit' : 'Expense')
  },
  {
    key: 'amount',
    label: 'Amount (₹)',
    type: 'number',
    getValue: (r) => r.amount
  },
  {
    key: 'enteredByName',
    label: 'Entered By',
    type: 'text',
    getValue: (r) => `${r.enteredByName || ''} ${r.enteredByEmail || ''}`
  },
  {
    key: 'createdAt',
    label: 'Timestamp',
    type: 'date',
    getValue: (r) => `${r.createdAt || ''} ${formatDateTime(r.createdAt)}`
  }
];

export const MiscellaneousPage: React.FC = () => {
  const { user, isDemoMode, canView, canEdit, canDelete, isModuleEditLocked, isModuleDeleteLocked } = useAuth();
  const isEditLocked = isModuleEditLocked('miscellaneous');
  const isDeleteLocked = isModuleDeleteLocked('miscellaneous');
  const userIsAdmin = isUserAdmin(user);
  const canAdd = userIsAdmin || canEdit('miscellaneous') || isEditLocked;
  const canManage = !isEditLocked && (userIsAdmin || canEdit('miscellaneous'));
  const canRemove = !isDeleteLocked && (userIsAdmin || canDelete('miscellaneous'));

  // Data state
  const [entries, setEntries] = useState<MiscEntryRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Additional Toolbar Filters (Type + Date Range)
  const [typeFilter, setTypeFilter] = useState<'all' | MiscEntryType>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  // Modal & Form State
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [editingEntry, setEditingEntry] = useState<MiscEntryRecord | null>(null);
  const [formDate, setFormDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [formType, setFormType] = useState<MiscEntryType>('expense');
  const [formDescription, setFormDescription] = useState<string>('');
  const [formAmount, setFormAmount] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Delete confirmation modal
  const [entryToDelete, setEntryToDelete] = useState<MiscEntryRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Notifications & Validation Toast
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [showValidationToast, setShowValidationToast] = useState<boolean>(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const loadData = async (isManualRefresh: boolean = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else if (entries.length === 0) {
      setLoading(true);
    }
    try {
      const list = await MiscellaneousService.getEntries(undefined, isDemoMode);
      setEntries(list);
    } catch (err) {
      console.error('Error loading miscellaneous entries:', err);
      showNotice('error', 'Failed to load miscellaneous spending & credit entries.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData(false);
  }, [isDemoMode]);

  // Apply Type and Date Range filter before standard table controls
  const baseFilteredEntries = useMemo(() => {
    return entries.filter((item) => {
      if (typeFilter !== 'all' && item.entryType !== typeFilter) return false;
      if (startDate && item.date < startDate) return false;
      if (endDate && item.date > endDate) return false;
      return true;
    });
  }, [entries, typeFilter, startDate, endDate]);

  // Standard ERP Table Controls (3-state sorting, column search, inline column filters, reset)
  const tableControls = useTableControls<MiscEntryRecord>(baseFilteredEntries, {
    columns: MISC_TABLE_COLUMNS
  });

  const filteredEntries = tableControls.processedData;

  const activeColumnFilterCount = useMemo(
    () => Object.values(tableControls.columnFilters).filter((v) => (v || '').trim() !== '').length,
    [tableControls.columnFilters]
  );

  const hasAnyFilter =
    tableControls.isAnyFilterActive || typeFilter !== 'all' || Boolean(startDate) || Boolean(endDate);

  const handleResetAllFilters = () => {
    setTypeFilter('all');
    setStartDate('');
    setEndDate('');
    tableControls.handleResetFilters();
  };

  // KPI Metrics (reflects active filters)
  const metrics = useMemo(() => {
    let totalExpense = 0;
    let totalCredit = 0;
    let expenseCount = 0;
    let creditCount = 0;

    filteredEntries.forEach((e) => {
      const amt = Number(e.amount) || 0;
      if (e.entryType === 'credit') {
        totalCredit += amt;
        creditCount++;
      } else {
        totalExpense += amt;
        expenseCount++;
      }
    });

    const netAmount = totalCredit - totalExpense;
    return {
      totalExpense,
      totalCredit,
      netAmount,
      expenseCount,
      creditCount,
      totalCount: filteredEntries.length
    };
  }, [filteredEntries]);

  // Type tab counts (after date range filter)
  const typeCounts = useMemo(() => {
    const dateScoped = entries.filter((e) => {
      if (startDate && e.date < startDate) return false;
      if (endDate && e.date > endDate) return false;
      return true;
    });
    return {
      all: dateScoped.length,
      expense: dateScoped.filter((e) => e.entryType === 'expense').length,
      credit: dateScoped.filter((e) => e.entryType === 'credit').length
    };
  }, [entries, startDate, endDate]);

  // Modal Open Handlers
  const handleOpenAddModal = () => {
    setEditingEntry(null);
    setFormDate(new Date().toISOString().split('T')[0]);
    setFormType('expense');
    setFormDescription('');
    setFormAmount('');
    setValidationErrors([]);
    setShowValidationToast(false);
    setIsFormOpen(true);
  };

  const handleOpenEditModal = (entry: MiscEntryRecord) => {
    setEditingEntry(entry);
    setFormDate(entry.date || new Date().toISOString().split('T')[0]);
    setFormType(entry.entryType || 'expense');
    setFormDescription(entry.description || '');
    setFormAmount(String(entry.amount ?? ''));
    setValidationErrors([]);
    setShowValidationToast(false);
    setIsFormOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();

    const errors: string[] = [];
    if (!formDate) errors.push('Date is required.');
    if (!formDescription.trim()) errors.push('Description is required.');
    const parsedAmount = parseFloat(formAmount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      errors.push('Amount must be greater than zero.');
    }

    if (errors.length > 0) {
      setValidationErrors(errors);
      setShowValidationToast(true);
      return;
    }

    setIsSaving(true);
    try {
      const authUser = {
        uid: user?.uid || 'unknown',
        displayName: user?.displayName || user?.email || 'Authorized User',
        email: user?.email || ''
      };

      if (editingEntry) {
        const updated = await MiscellaneousService.updateEntry(
          editingEntry.id,
          {
            date: formDate,
            description: formDescription.trim(),
            entryType: formType,
            amount: parsedAmount
          },
          authUser,
          isDemoMode
        );
        setEntries((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        showNotice('success', `Entry ${updated.entryNumber} updated successfully.`);
      } else {
        const created = await MiscellaneousService.createEntry(
          {
            date: formDate,
            description: formDescription.trim(),
            entryType: formType,
            amount: parsedAmount
          },
          authUser,
          isDemoMode
        );
        setEntries((prev) => [created, ...prev]);
        showNotice('success', `${created.entryType === 'credit' ? 'Credit' : 'Expense'} ${created.entryNumber} added.`);
      }

      setIsFormOpen(false);
      setEditingEntry(null);
    } catch (err: any) {
      setValidationErrors([err?.message || 'Failed to save entry.']);
      setShowValidationToast(true);
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!entryToDelete) return;
    setIsDeleting(true);
    try {
      await MiscellaneousService.deleteEntry(entryToDelete.id, isDemoMode);
      setEntries((prev) => prev.filter((e) => e.id !== entryToDelete.id));
      showNotice('success', `Entry ${entryToDelete.entryNumber} deleted.`);
      setEntryToDelete(null);
    } catch (err: any) {
      showNotice('error', err?.message || 'Failed to delete entry.');
    } finally {
      setIsDeleting(false);
    }
  };

  // Excel Export
  const handleExportExcel = async () => {
    if (filteredEntries.length === 0) return;

    try {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'Perla Textiles Processor ERP';
      workbook.created = new Date();

      const sheet = workbook.addWorksheet('Misc Spending & Credits', {
        views: [{ state: 'frozen', ySplit: 4 }]
      });

      // Title Row
      sheet.mergeCells('A1:G1');
      const titleCell = sheet.getCell('A1');
      titleCell.value = 'PERLA TEXTILES PROCESSOR — MISCELLANEOUS SPENDING & CREDITS';
      titleCell.font = { bold: true, size: 13, color: { argb: 'FF1F4E79' } };
      titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(1).height = 26;

      // Subtitle Row
      sheet.mergeCells('A2:G2');
      const subCell = sheet.getCell('A2');
      subCell.value = `Generated: ${formatDateTime(new Date().toISOString())}  |  Entries: ${metrics.totalCount}  |  Total Expense: Rs. ${metrics.totalExpense.toFixed(2)}  |  Total Credit: Rs. ${metrics.totalCredit.toFixed(2)}  |  Net Balance: Rs. ${metrics.netAmount.toFixed(2)}`;
      subCell.font = { size: 9.5, color: { argb: 'FF475569' } };
      subCell.alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(2).height = 20;

      sheet.getRow(3).height = 8;

      // Header Row
      const headers = [
        'Entry No',
        'Date',
        'Description',
        'Expense / Credit',
        'Amount (₹)',
        'Entered By',
        'Timestamp'
      ];
      const headerRow = sheet.addRow(headers);
      headerRow.height = 24;
      headerRow.eachCell((cell) => {
        cell.font = { bold: true, size: 10, color: { argb: 'FF1F4E79' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF5FB' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF93C5FD' } },
          bottom: { style: 'medium', color: { argb: 'FF1F4E79' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
        };
      });

      sheet.columns = [
        { width: 16 },
        { width: 15 },
        { width: 42 },
        { width: 18 },
        { width: 18 },
        { width: 22 },
        { width: 24 }
      ];

      // Data Rows
      filteredEntries.forEach((entry) => {
        const isCredit = entry.entryType === 'credit';
        const row = sheet.addRow([
          entry.entryNumber,
          formatDate(entry.date),
          entry.description,
          isCredit ? 'Credit' : 'Expense',
          Number(entry.amount) || 0,
          entry.enteredByName || '—',
          formatDateTime(entry.createdAt)
        ]);
        row.height = 21;

        row.eachCell((cell, colNumber) => {
          cell.font = { size: 9.5, color: { argb: 'FF1E293B' } };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
          };

          if (colNumber === 1 || colNumber === 2 || colNumber === 4) {
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
          } else if (colNumber === 5) {
            cell.alignment = { horizontal: 'right', vertical: 'middle' };
            cell.numFmt = '₹#,##0.00';
            cell.font = {
              bold: true,
              size: 9.5,
              color: { argb: isCredit ? 'FF047857' : 'FFBE123C' }
            };
          } else {
            cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
          }

          if (colNumber === 4) {
            cell.font = {
              bold: true,
              size: 9.5,
              color: { argb: isCredit ? 'FF047857' : 'FFBE123C' }
            };
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: isCredit ? 'FFECFDF5' : 'FFFFF1F2' }
            };
          }
        });
      });

      // Totals Rows
      const addSummaryRow = (label: string, val: number, argb: string) => {
        const tRow = sheet.addRow(['', '', '', label, val, '', '']);
        tRow.height = 22;
        tRow.eachCell((cell, col) => {
          cell.font = { bold: true, size: 10, color: { argb } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF5FB' } };
          if (col === 4) cell.alignment = { horizontal: 'right', vertical: 'middle' };
          if (col === 5) {
            cell.alignment = { horizontal: 'right', vertical: 'middle' };
            cell.numFmt = '₹#,##0.00';
          }
          cell.border = {
            top: { style: 'thin', color: { argb: 'FF93C5FD' } },
            bottom: { style: 'thin', color: { argb: 'FF93C5FD' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
          };
        });
      };

      addSummaryRow('TOTAL EXPENSE', metrics.totalExpense, 'FFBE123C');
      addSummaryRow('TOTAL CREDIT', metrics.totalCredit, 'FF047857');
      addSummaryRow('NET BALANCE', metrics.netAmount, 'FF1F4E79');

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const today = new Date().toISOString().split('T')[0];
      a.download = `Perla_Misc_Spending_Credits_${today}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error exporting Miscellaneous Excel:', err);
      showNotice('error', 'Failed to export Excel report.');
    }
  };

  // PDF Export
  const handleExportPdf = () => {
    if (filteredEntries.length === 0) return;

    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(31, 78, 121);
    doc.text('PERLA TEXTILES PROCESSOR', pageWidth / 2, 12, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Miscellaneous Spending & Credits Ledger', pageWidth / 2, 17.5, { align: 'center' });

    doc.setFontSize(8);
    doc.text(
      `Generated: ${formatDateTime(new Date().toISOString())}  |  Entries: ${metrics.totalCount}  |  Expense: Rs. ${metrics.totalExpense.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}  |  Credit: Rs. ${metrics.totalCredit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}  |  Net: Rs. ${metrics.netAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      pageWidth / 2,
      22.5,
      { align: 'center' }
    );

    const bodyRows: any[][] = filteredEntries.map((entry, idx) => {
      const isCredit = entry.entryType === 'credit';
      return [
        String(idx + 1),
        entry.entryNumber,
        formatDate(entry.date),
        entry.description,
        isCredit ? 'Credit' : 'Expense',
        `Rs. ${Number(entry.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        entry.enteredByName || '—',
        formatDateTime(entry.createdAt)
      ];
    });

    bodyRows.push([
      {
        content: 'TOTAL EXPENSE',
        colSpan: 5,
        styles: { fontStyle: 'bold', halign: 'right', fillColor: [255, 241, 242], textColor: [190, 18, 60] }
      },
      {
        content: `Rs. ${metrics.totalExpense.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        styles: { fontStyle: 'bold', halign: 'right', fillColor: [255, 241, 242], textColor: [190, 18, 60] }
      },
      { content: '', colSpan: 2, styles: { fillColor: [255, 241, 242] } }
    ]);

    bodyRows.push([
      {
        content: 'TOTAL CREDIT',
        colSpan: 5,
        styles: { fontStyle: 'bold', halign: 'right', fillColor: [236, 253, 245], textColor: [4, 120, 87] }
      },
      {
        content: `Rs. ${metrics.totalCredit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        styles: { fontStyle: 'bold', halign: 'right', fillColor: [236, 253, 245], textColor: [4, 120, 87] }
      },
      { content: '', colSpan: 2, styles: { fillColor: [236, 253, 245] } }
    ]);

    bodyRows.push([
      {
        content: 'NET BALANCE (CREDIT - EXPENSE)',
        colSpan: 5,
        styles: { fontStyle: 'bold', halign: 'right', fillColor: [235, 243, 250], textColor: [31, 78, 121] }
      },
      {
        content: `Rs. ${metrics.netAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        styles: { fontStyle: 'bold', halign: 'right', fillColor: [235, 243, 250], textColor: [31, 78, 121] }
      },
      { content: '', colSpan: 2, styles: { fillColor: [235, 243, 250] } }
    ]);

    autoTable(doc, {
      startY: 26,
      margin: { left: 8, right: 8 },
      head: [['#', 'Entry No', 'Date', 'Description', 'Type', 'Amount', 'Entered By', 'Timestamp']],
      body: bodyRows,
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2.2, textColor: [30, 41, 59], lineColor: [186, 210, 234], lineWidth: 0.2 },
      headStyles: { fillColor: [235, 243, 250], textColor: [31, 78, 121], fontStyle: 'bold', fontSize: 8 },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        1: { halign: 'center', cellWidth: 28 },
        2: { halign: 'center', cellWidth: 25 },
        4: { halign: 'center', cellWidth: 22 },
        5: { halign: 'right', fontStyle: 'bold', cellWidth: 32 },
        6: { cellWidth: 36 },
        7: { cellWidth: 42 }
      }
    });

    doc.save(`Perla_Misc_Spending_Credits_${new Date().toISOString().split('T')[0]}.pdf`);
  };

  return (
    <div className="space-y-6">
      <ValidationToast
        isOpen={showValidationToast}
        onClose={() => setShowValidationToast(false)}
        errors={validationErrors}
      />

      {notice && (
        <div
          className={`fixed top-5 right-5 z-60 flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg border text-xs font-semibold animate-in slide-in-from-top-3 duration-150 ${
            notice.type === 'success'
              ? 'bg-emerald-600 border-emerald-500 text-white'
              : 'bg-rose-600 border-rose-500 text-white'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Wallet className="w-5 h-5 text-[#1F4E79]" />
            <span>Miscellaneous Spending &amp; Credits</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Track miscellaneous petty expenses and credits with user &amp; timestamp audit logs
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-medium hover:bg-slate-50 transition cursor-pointer shadow-2xs"
            title="Reload data"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Reload</span>
          </button>

          {canAdd && (
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-medium transition cursor-pointer shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Entry</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Cards */}
      {canView('module-dashboards') && (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Total Expense
          </div>
          <div className="text-2xl font-bold text-rose-700 mt-2 font-mono">
            {formatCurrency(metrics.totalExpense)}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {metrics.expenseCount} {metrics.expenseCount === 1 ? 'expense entry' : 'expense entries'}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Total Credit
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-2 font-mono">
            {formatCurrency(metrics.totalCredit)}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {metrics.creditCount} {metrics.creditCount === 1 ? 'credit entry' : 'credit entries'}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Net Balance (Credit − Expense)
          </div>
          <div
            className={`text-2xl font-bold mt-2 font-mono ${
              metrics.netAmount >= 0 ? 'text-[#1F4E79]' : 'text-rose-700'
            }`}
          >
            {metrics.netAmount >= 0 ? '+' : '-'}
            {formatCurrency(Math.abs(metrics.netAmount))}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {hasAnyFilter ? 'Net balance for filtered results' : 'Overall net balance'}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Recorded Entries
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2 font-mono">
            {metrics.totalCount}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {hasAnyFilter ? `Filtered from ${entries.length} total` : 'All miscellaneous records'}
          </div>
        </div>
      </div>
      )}

      {/* Main Grid Table Card with Full Table Controls */}
      <TableMaximizeWrapper
        title="Miscellaneous Spending & Credits Ledger"
        badge={
          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-blue-100 text-[#1F4E79]">
            {filteredEntries.length} Entries
          </span>
        }
      >
        {(isMaximized) => (
          <div className={`bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col ${isMaximized ? 'flex-1 min-h-0' : ''}`}>
            {/* Table Controls Bar */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col xl:flex-row justify-between items-stretch xl:items-center gap-3">
              {/* Left: Type Tabs, Column Search, Column Filters Toggle, Reset */}
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                {/* Type Filter Segmented Pills */}
                <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-300 shadow-2xs gap-1">
                  {([
                    { id: 'all', label: 'All', count: typeCounts.all },
                    { id: 'expense', label: 'Expense', count: typeCounts.expense },
                    { id: 'credit', label: 'Credit', count: typeCounts.credit }
                  ] as const).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTypeFilter(tab.id)}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                        typeFilter === tab.id
                          ? 'bg-black text-white shadow-sm'
                          : 'bg-transparent text-slate-600 hover:text-black hover:bg-slate-200/70'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`px-1.5 py-0.2 text-[10px] rounded-full font-mono font-semibold ${
                          typeFilter === tab.id ? 'bg-slate-800 text-slate-200' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Search Bar with Column Selector */}
                <div className="flex items-center bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs focus-within:ring-1 focus-within:ring-slate-900 focus-within:border-slate-900 w-full sm:w-auto flex-1 min-w-0 sm:min-w-[260px] max-w-lg">
                  <div className="relative bg-slate-50 border-r border-slate-200 shrink-0">
                    <select
                      value={tableControls.searchColumn}
                      onChange={(e) => tableControls.setSearchColumn(e.target.value)}
                      className="h-9 pl-3 pr-7 bg-transparent text-xs font-bold text-slate-800 focus:outline-none cursor-pointer appearance-none"
                      title="Select column to search in"
                    >
                      <option value="ALL">All Columns</option>
                      {MISC_TABLE_COLUMNS.map((col) => (
                        <option key={col.key} value={col.key}>
                          {col.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  <div className="relative flex-1 flex items-center min-w-0">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                    <input
                      type="text"
                      placeholder={
                        tableControls.searchColumn === 'ALL'
                          ? 'Search all columns...'
                          : `Search ${MISC_TABLE_COLUMNS.find((c) => c.key === tableControls.searchColumn)?.label || ''}...`
                      }
                      value={tableControls.searchQuery}
                      onChange={(e) => tableControls.setSearchQuery(e.target.value)}
                      className="w-full pl-8 pr-7 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none"
                    />
                    {tableControls.searchQuery && (
                      <button
                        type="button"
                        onClick={() => tableControls.setSearchQuery('')}
                        className="absolute right-2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                        title="Clear search"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Column Filters Toggle */}
                <button
                  type="button"
                  onClick={() => tableControls.setShowColumnFilters((prev) => !prev)}
                  className={`h-9 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    tableControls.showColumnFilters || activeColumnFilterCount > 0
                      ? 'bg-blue-50 border-blue-300 text-[#1F4E79]'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                  title="Toggle inline column filters"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Column Filters</span>
                  {activeColumnFilterCount > 0 && (
                    <span className="bg-slate-500 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold">
                      {activeColumnFilterCount}
                    </span>
                  )}
                </button>

                {/* Reset All Filters */}
                {hasAnyFilter && (
                  <button
                    type="button"
                    onClick={handleResetAllFilters}
                    className="h-9 px-2.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer flex items-center gap-1 text-xs font-semibold"
                    title="Reset All Filters & Sorting"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              {/* Right: Date Range & Export Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">From:</span>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="bg-transparent text-xs text-slate-700 font-medium focus:outline-none cursor-pointer"
                  />
                </div>

                <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">To:</span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="bg-transparent text-xs text-slate-700 font-medium focus:outline-none cursor-pointer"
                  />
                </div>

                <PdfExportButton
                  onClick={handleExportPdf}
                  disabled={filteredEntries.length === 0}
                />
                <ExcelExportButton
                  onClick={handleExportExcel}
                  disabled={filteredEntries.length === 0}
                  label="Download Excel"
                />
              </div>
            </div>

            {/* Table Scroll Container with Sticky Header & Sticky Totals Footer */}
            <div
              data-table-scroll="true"
              className={`overflow-auto relative border-t border-slate-300 ${
                isMaximized ? 'flex-1 max-h-none' : 'max-h-[600px]'
              }`}
            >
              <table className="w-full min-w-[920px] text-left text-xs border-collapse border border-slate-300">
                <thead className="sticky top-0 z-20 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
                  <tr className="bg-[#EEF5FB] border-b-2 border-slate-300 text-[#1F4E79] font-bold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-3 border-r border-slate-300 text-center w-12 sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79]">
                      S.No
                    </th>
                    <th
                      onClick={() => tableControls.handleSort('entryNumber')}
                      className="py-3 px-3.5 border-r border-slate-300 cursor-pointer select-none hover:bg-[#DCE9F5] transition whitespace-nowrap sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79] min-w-[130px] group"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span>Entry No</span>
                        {tableControls.renderSortIcon('entryNumber')}
                      </div>
                    </th>
                    <th
                      onClick={() => tableControls.handleSort('date')}
                      className="py-3 px-3.5 border-r border-slate-300 cursor-pointer select-none hover:bg-[#DCE9F5] transition whitespace-nowrap sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79] min-w-[125px] group"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span>Date</span>
                        {tableControls.renderSortIcon('date')}
                      </div>
                    </th>
                    <th
                      onClick={() => tableControls.handleSort('description')}
                      className="py-3 px-3.5 border-r border-slate-300 cursor-pointer select-none hover:bg-[#DCE9F5] transition sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79] min-w-[240px] group"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span>Description</span>
                        {tableControls.renderSortIcon('description')}
                      </div>
                    </th>
                    <th
                      onClick={() => tableControls.handleSort('entryType')}
                      className="py-3 px-3.5 border-r border-slate-300 cursor-pointer select-none hover:bg-[#DCE9F5] transition whitespace-nowrap text-center sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79] min-w-[135px] group"
                    >
                      <div className="flex items-center justify-center gap-1">
                        <span>Expense / Credit</span>
                        {tableControls.renderSortIcon('entryType')}
                      </div>
                    </th>
                    <th
                      onClick={() => tableControls.handleSort('amount')}
                      className="py-3 px-3.5 border-r border-slate-300 cursor-pointer select-none hover:bg-[#DCE9F5] transition whitespace-nowrap text-right sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79] min-w-[140px] group"
                    >
                      <div className="flex items-center justify-end gap-1">
                        <span>Amount</span>
                        {tableControls.renderSortIcon('amount')}
                      </div>
                    </th>
                    <th
                      onClick={() => tableControls.handleSort('enteredByName')}
                      className="py-3 px-3.5 border-r border-slate-300 cursor-pointer select-none hover:bg-[#DCE9F5] transition whitespace-nowrap sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79] min-w-[155px] group"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span>Entered By</span>
                        {tableControls.renderSortIcon('enteredByName')}
                      </div>
                    </th>
                    <th
                      onClick={() => tableControls.handleSort('createdAt')}
                      className="py-3 px-3.5 border-r border-slate-300 cursor-pointer select-none hover:bg-[#DCE9F5] transition whitespace-nowrap sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79] min-w-[175px] group"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span>Timestamp</span>
                        {tableControls.renderSortIcon('createdAt')}
                      </div>
                    </th>
                    <th className={`py-3 px-3.5 text-left whitespace-nowrap sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79] min-w-[120px] ${!isMaximized ? 'pr-12' : ''}`}>
                      Actions
                    </th>
                  </tr>

                  {/* Inline Column Filter Row */}
                  {tableControls.showColumnFilters && (
                    <tr className="bg-slate-100 border-b border-slate-300">
                      <th className="p-1.5 border-r border-slate-200 bg-slate-100" />
                      {(['entryNumber', 'date', 'description', 'entryType', 'amount', 'enteredByName', 'createdAt'] as const).map(
                        (colKey) => (
                          <th key={colKey} className="p-1.5 border-r border-slate-200 bg-slate-100">
                            <input
                              type="text"
                              value={tableControls.columnFilters[colKey] || ''}
                              onChange={(e) =>
                                tableControls.setColumnFilters((prev) => ({
                                  ...prev,
                                  [colKey]: e.target.value
                                }))
                              }
                              placeholder="Filter..."
                              className="w-full px-2 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#1F4E79]"
                            />
                          </th>
                        )
                      )}
                      <th className={`p-1.5 bg-slate-100 text-center ${!isMaximized ? 'pr-12' : ''}`}>
                        {activeColumnFilterCount > 0 && (
                          <button
                            type="button"
                            onClick={() => tableControls.setColumnFilters({})}
                            className="text-[10px] font-bold text-rose-600 hover:text-rose-800 cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </th>
                    </tr>
                  )}
                </thead>

                <tbody className="divide-y divide-slate-200 bg-white">
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400 text-xs">
                        Loading miscellaneous entries...
                      </td>
                    </tr>
                  ) : filteredEntries.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400 text-xs">
                        {hasAnyFilter
                          ? 'No miscellaneous entries match the active filters.'
                          : 'No miscellaneous spending or credit entries recorded yet. Click "Add Entry" to create one.'}
                      </td>
                    </tr>
                  ) : (
                    filteredEntries.map((entry, idx) => {
                      const isCredit = entry.entryType === 'credit';
                      return (
                        <tr key={entry.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-3 border-r border-slate-200 text-center text-slate-500 font-mono">
                            {idx + 1}
                          </td>
                          <td className="py-3 px-3.5 border-r border-slate-200 font-mono font-bold text-[#1F4E79] whitespace-nowrap">
                            {entry.entryNumber}
                          </td>
                          <td className="py-3 px-3.5 border-r border-slate-200 whitespace-nowrap font-medium text-slate-800">
                            {formatDate(entry.date)}
                          </td>
                          <td className="py-3 px-3.5 border-r border-slate-200 text-slate-800 font-medium">
                            {entry.description}
                          </td>
                          <td className="py-3 px-3.5 border-r border-slate-200 text-center whitespace-nowrap">
                            {isCredit ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <ArrowDownLeft className="w-3 h-3" />
                                Credit
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                <ArrowUpRight className="w-3 h-3" />
                                Expense
                              </span>
                            )}
                          </td>
                          <td
                            className={`py-3 px-3.5 border-r border-slate-200 text-right font-mono font-bold whitespace-nowrap ${
                              isCredit ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {isCredit ? '+' : '-'}
                            {formatCurrency(entry.amount)}
                          </td>
                          <td className="py-3 px-3.5 border-r border-slate-200 text-slate-700 whitespace-nowrap">
                            <div className="font-semibold text-slate-800">{entry.enteredByName || '—'}</div>
                            {entry.enteredByEmail && (
                              <div className="text-[10px] text-slate-400">{entry.enteredByEmail}</div>
                            )}
                          </td>
                          <td className="py-3 px-3.5 border-r border-slate-200 text-slate-600 font-mono text-[11px] whitespace-nowrap">
                            {formatDateTime(entry.createdAt)}
                          </td>
                          <td className="py-3 px-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              {canAdd && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditModal(entry)}
                                  className="px-2.5 py-1 rounded text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
                                  title="Edit entry"
                                >
                                  Edit
                                </button>
                              )}
                              {canRemove && (
                                <button
                                  type="button"
                                  onClick={() => setEntryToDelete(entry)}
                                  className="px-2.5 py-1 rounded text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 transition cursor-pointer"
                                  title="Delete entry"
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>

                {filteredEntries.length > 0 && (
                  <TableTotalsFooter
                    cells={[
                      { colSpan: 4, label: 'Total (Expense / Credit / Net)' },
                      {
                        align: 'center',
                        content: (
                          <div className="flex flex-col text-[10px] leading-tight">
                            <span className="text-rose-700 font-bold">
                              Exp: {formatCurrency(metrics.totalExpense)}
                            </span>
                            <span className="text-emerald-700 font-bold">
                              Crd: {formatCurrency(metrics.totalCredit)}
                            </span>
                          </div>
                        )
                      },
                      {
                        align: 'right',
                        isTotal: true,
                        content: (
                          <span
                            className={`font-extrabold font-mono ${
                              metrics.netAmount >= 0 ? 'text-[#1F4E79]' : 'text-rose-700'
                            }`}
                          >
                            {metrics.netAmount >= 0 ? '+' : '-'}
                            {formatCurrency(Math.abs(metrics.netAmount))}
                          </span>
                        )
                      },
                      { colSpan: 3 }
                    ]}
                  />
                )}
              </table>
            </div>
          </div>
        )}
      </TableMaximizeWrapper>

      {/* Add / Edit Entry Modal */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => !isSaving && setIsFormOpen(false)}
        title={editingEntry ? `Edit Entry • ${editingEntry.entryNumber}` : 'Add Miscellaneous Entry'}
        maxWidth="md"
      >
        <form onSubmit={handleSubmitForm} className="space-y-4 text-xs">
          {/* Date */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Date <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              value={formDate}
              onChange={(e) => setFormDate(e.target.value)}
              required
              className="w-full h-10 px-3 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 focus:border-slate-900"
            />
          </div>

          {/* Entry Type: Expense or Credit */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Type (Expense or Credit) <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setFormType('expense')}
                className={`h-9 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  formType === 'expense'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                }`}
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Expense</span>
              </button>
              <button
                type="button"
                onClick={() => setFormType('credit')}
                className={`h-9 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  formType === 'credit'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                }`}
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                <span>Credit</span>
              </button>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Description <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={3}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="Enter spending or credit details..."
              required
              className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900 focus:border-slate-900 resize-none"
            />
          </div>

          {/* Amount */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Amount (₹) <span className="text-rose-500">*</span>
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={formAmount}
              onChange={(e) => setFormAmount(e.target.value)}
              placeholder="0.00"
              required
              className="w-full h-10 px-3 bg-white border border-slate-300 rounded-xl text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 focus:border-slate-900"
            />
          </div>

          {/* Audit info preview */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-[11px] text-slate-600 space-y-1">
            <div className="flex justify-between">
              <span className="font-semibold text-slate-500">Entered By:</span>
              <span className="font-bold text-slate-800">
                {editingEntry?.enteredByName || user?.displayName || user?.email || 'Authorized User'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="font-semibold text-slate-500">Timestamp:</span>
              <span className="font-mono text-slate-700">
                {editingEntry
                  ? formatDateTime(editingEntry.createdAt)
                  : 'Recorded automatically on save'}
              </span>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              disabled={isSaving}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Saving...' : editingEntry ? 'Update Entry' : 'Save Entry'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(entryToDelete)}
        onClose={() => !isDeleting && setEntryToDelete(null)}
        title="Delete Entry"
        maxWidth="sm"
      >
        {entryToDelete && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Confirm Permanent Deletion</span>
              </div>
              <p className="text-[11px] text-rose-800">
                Are you sure you want to delete <strong>{entryToDelete.entryNumber}</strong> ({entryToDelete.description}) for{' '}
                <strong>{formatCurrency(entryToDelete.amount)}</strong>?
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEntryToDelete(null)}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <LoadingOverlay
        isOpen={isSaving || isDeleting}
        title={isDeleting ? 'Deleting Entry...' : 'Saving Entry...'}
        message="Updating ledger and audit records..."
      />
    </div>
  );
};
