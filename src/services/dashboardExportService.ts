import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import ExcelJS from 'exceljs';
import {
  DashboardAnalyticsResult,
  DashboardFilterState
} from './businessDashboardService';
import { formatDate } from '../utils/formatters';

function formatPdfCurrency(val: number): string {
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Math.abs(val));
  return `${val < 0 ? '-' : ''}Rs. ${formatted}`;
}

function buildFilterSummaryText(filters: DashboardFilterState, rangeLabel: string): string {
  const parts: string[] = [`Period: ${rangeLabel}`];
  if (filters.expenseCategory !== 'ALL') parts.push(`Category: ${filters.expenseCategory}`);
  if (filters.purchaseType !== 'ALL') parts.push(`Purchase: ${filters.purchaseType}`);
  if (filters.supplier !== 'ALL') parts.push(`Supplier: ${filters.supplier}`);
  if (filters.customer !== 'ALL') parts.push(`Customer: ${filters.customer}`);
  if (filters.poNumber.trim()) parts.push(`PO: ${filters.poNumber.trim()}`);
  if (filters.invoiceNumber.trim()) parts.push(`Invoice: ${filters.invoiceNumber.trim()}`);
  if (filters.itemChemical !== 'ALL') parts.push(`Item: ${filters.itemChemical}`);
  if (filters.vehicle !== 'ALL') parts.push(`Vehicle: ${filters.vehicle}`);
  if (filters.paymentStatus !== 'ALL') parts.push(`Payment: ${filters.paymentStatus}`);
  return parts.join(' | ');
}

export class DashboardExportService {
  /**
   * Downloads a filtered financial summary + transaction ledger PDF report
   */
  static downloadPdfReport(
    analytics: DashboardAnalyticsResult,
    filters: DashboardFilterState
  ): void {
    const JsPdfCtor: any = (jsPDF as any).default || jsPDF;
    const doc = new JsPdfCtor({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const m = analytics.metrics;

    // Header
    doc.setFontSize(16);
    doc.setTextColor(31, 78, 121);
    doc.text('PERLA TEXTILES PROCESSOR — BUSINESS FINANCIAL REPORT', 14, 15);

    doc.setFontSize(9);
    doc.setTextColor(80, 90, 105);
    doc.text(buildFilterSummaryText(filters, analytics.effectiveRange.label), 14, 21);
    doc.text(
      `Generated: ${new Date().toLocaleString('en-IN')} | Records: ${analytics.transactions.length}`,
      14,
      26
    );

    // Executive KPI Summary Table
    autoTable(doc, {
      startY: 31,
      head: [['Financial Metric', 'Amount / Value', 'Notes / Breakdown']],
      body: [
        [
          'Total Recognized Income',
          formatPdfCurrency(m.totalIncome),
          `${m.invoiceCount} finalized/active invoices (POs excluded)`
        ],
        [
          'Total Received Payments',
          formatPdfCurrency(m.totalReceivedPayment),
          `Pending Receivables: ${formatPdfCurrency(m.pendingPayment)}`
        ],
        [
          'Total Expenses',
          formatPdfCurrency(m.totalExpenses),
          'Purchase Spending + Vehicle + EB + Miscellaneous'
        ],
        [
          'Net Profit (Billed Basis)',
          formatPdfCurrency(m.netProfit),
          `Profit Margin: ${m.profitPercentage}%`
        ],
        [
          'Net Cash Flow (Received Basis)',
          formatPdfCurrency(m.netCashFlow),
          'Actual Received Payments - Total Recorded Expenses'
        ],
        [
          'Total Purchase Order Amount',
          formatPdfCurrency(m.totalPoAmount),
          `${m.poCount} non-cancelled POs (Pipeline only)`
        ],
        [
          'Purchase Spending Breakdown',
          formatPdfCurrency(m.totalPurchaseSpending),
          `Raw: ${formatPdfCurrency(m.purchaseBreakdown.rawMaterial)} | Wood: ${formatPdfCurrency(
            m.purchaseBreakdown.firewood
          )} | Chem: ${formatPdfCurrency(m.purchaseBreakdown.chemical)} | Other: ${formatPdfCurrency(
            m.purchaseBreakdown.other
          )}`
        ],
        [
          'Vehicle Expenses Breakdown',
          formatPdfCurrency(m.totalVehicleExpenses),
          `Fuel: ${formatPdfCurrency(m.vehicleBreakdown.fuel)} | Trans: ${formatPdfCurrency(
            m.vehicleBreakdown.transportation
          )} | Maint: ${formatPdfCurrency(m.vehicleBreakdown.maintenance)} | Other: ${formatPdfCurrency(
            m.vehicleBreakdown.other
          )}`
        ],
        [
          'EB Electricity Expenses',
          formatPdfCurrency(m.totalEbExpenses),
          `${m.ebUnitsConsumed.toLocaleString('en-IN')} kWh consumed @ Rs. ${m.ebConfiguredRate}/kWh`
        ],
        [
          'Miscellaneous Expenses',
          formatPdfCurrency(m.totalMiscExpenses),
          m.totalMiscCredits > 0
            ? `Separate Misc Credits: ${formatPdfCurrency(m.totalMiscCredits)}`
            : 'Direct company miscellaneous spending'
        ]
      ],
      theme: 'grid',
      headStyles: { fillColor: [31, 78, 121], textColor: 255, fontSize: 9 },
      bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
      columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }
    });

    const summaryEndY = (doc as any).lastAutoTable?.finalY || 120;

    // Transactions Ledger Table
    autoTable(doc, {
      startY: summaryEndY + 8,
      head: [[
        'Date',
        'Ref No',
        'Category',
        'Sub-Type',
        'Party / Unit',
        'Description',
        'Payment',
        'Received',
        'Pending',
        'Amount'
      ]],
      body: analytics.transactions.map((row) => [
        formatDate(row.date),
        row.referenceNo,
        row.category,
        row.subCategory,
        row.partyName,
        row.description,
        row.paymentStatus,
        row.category === 'Income' ? formatPdfCurrency(row.receivedAmount) : '-',
        row.category === 'Income' ? formatPdfCurrency(row.pendingAmount) : '-',
        formatPdfCurrency(row.amount)
      ]),
      theme: 'grid',
      headStyles: { fillColor: [31, 78, 121], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 7.5, textColor: [30, 41, 59] },
      columnStyles: {
        7: { halign: 'right' },
        8: { halign: 'right' },
        9: { halign: 'right', fontStyle: 'bold' }
      }
    });

    const fileDate = new Date().toISOString().slice(0, 10);
    doc.save(`Perla_Business_Report_${fileDate}.pdf`);
  }

  /**
   * Exports filtered financial summary, categorized breakdowns, and transaction rows to styled Excel (.xlsx)
   */
  static async exportExcelReport(
    analytics: DashboardAnalyticsResult,
    filters: DashboardFilterState
  ): Promise<void> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Perla Textiles Processor ERP';
    workbook.created = new Date();
    const m = analytics.metrics;

    // Sheet 1: Financial Summary
    const summarySheet = workbook.addWorksheet('Executive Summary');
    summarySheet.columns = [
      { header: 'Metric / Category', key: 'metric', width: 34 },
      { header: 'Amount (INR)', key: 'amount', width: 20 },
      { header: 'Notes / Details', key: 'notes', width: 56 }
    ];

    summarySheet.addRows([
      { metric: 'Report Filter Scope', amount: '', notes: buildFilterSummaryText(filters, analytics.effectiveRange.label) },
      { metric: 'Total Invoiced Income (Finalized)', amount: m.totalIncome, notes: `${m.invoiceCount} invoices (POs excluded)` },
      { metric: 'Total Received Payments', amount: m.totalReceivedPayment, notes: 'Cash collected against invoices' },
      { metric: 'Pending Payments (Receivables)', amount: m.pendingPayment, notes: 'Invoiced - Received' },
      { metric: 'Total Expenses', amount: m.totalExpenses, notes: 'Purchase + Vehicle + EB + Misc' },
      { metric: 'Net Profit (Billed Basis)', amount: m.netProfit, notes: `Margin: ${m.profitPercentage}%` },
      { metric: 'Net Cash Flow (Cash Basis)', amount: m.netCashFlow, notes: 'Received Cash - Total Expenses' },
      { metric: 'Total Purchase Order Amount', amount: m.totalPoAmount, notes: `${m.poCount} active POs (not counted as income)` },
      { metric: 'Purchase Spending - Total', amount: m.totalPurchaseSpending, notes: '' },
      { metric: '  Raw Material Purchase', amount: m.purchaseBreakdown.rawMaterial, notes: '' },
      { metric: '  Firewood Purchase', amount: m.purchaseBreakdown.firewood, notes: '' },
      { metric: '  Chemical Purchase', amount: m.purchaseBreakdown.chemical, notes: '' },
      { metric: '  Other Purchases', amount: m.purchaseBreakdown.other, notes: '' },
      { metric: 'Vehicle Expenses - Total', amount: m.totalVehicleExpenses, notes: '' },
      { metric: '  Fuel Expenses', amount: m.vehicleBreakdown.fuel, notes: '' },
      { metric: '  Transportation Expenses', amount: m.vehicleBreakdown.transportation, notes: '' },
      { metric: '  Vehicle Maintenance', amount: m.vehicleBreakdown.maintenance, notes: '' },
      { metric: '  Other Vehicle Expenses', amount: m.vehicleBreakdown.other, notes: '' },
      { metric: 'EB Electricity Expenses', amount: m.totalEbExpenses, notes: `${m.ebUnitsConsumed} kWh @ Rs. ${m.ebConfiguredRate}/unit` },
      { metric: 'Miscellaneous Expenses', amount: m.totalMiscExpenses, notes: `Separate Credits: Rs. ${m.totalMiscCredits}` }
    ]);

    summarySheet.getRow(1).eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    });

    // Sheet 2: Filtered Transactions Ledger
    const txSheet = workbook.addWorksheet('Filtered Transactions');
    txSheet.columns = [
      { header: 'Date', key: 'date', width: 14 },
      { header: 'Reference No', key: 'referenceNo', width: 20 },
      { header: 'Source Module', key: 'sourceType', width: 18 },
      { header: 'Category', key: 'category', width: 16 },
      { header: 'Sub-Category', key: 'subCategory', width: 22 },
      { header: 'Party / Unit', key: 'partyName', width: 26 },
      { header: 'Description', key: 'description', width: 42 },
      { header: 'Payment Status', key: 'paymentStatus', width: 15 },
      { header: 'Received (INR)', key: 'receivedAmount', width: 16 },
      { header: 'Pending (INR)', key: 'pendingAmount', width: 16 },
      { header: 'Amount (INR)', key: 'amount', width: 18 }
    ];

    analytics.transactions.forEach((row) => {
      txSheet.addRow({
        date: row.date,
        referenceNo: row.referenceNo,
        sourceType: row.sourceType,
        category: row.category,
        subCategory: row.subCategory,
        partyName: row.partyName,
        description: row.description,
        paymentStatus: row.paymentStatus,
        receivedAmount: row.category === 'Income' ? row.receivedAmount : 0,
        pendingAmount: row.category === 'Income' ? row.pendingAmount : 0,
        amount: row.amount
      });
    });

    txSheet.getRow(1).eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    });

    // Sheet 3: Monthly Summary
    const monthSheet = workbook.addWorksheet('Monthly Trend');
    monthSheet.columns = [
      { header: 'Month', key: 'label', width: 16 },
      { header: 'Billed Income (INR)', key: 'income', width: 20 },
      { header: 'Cash Received (INR)', key: 'receivedCash', width: 20 },
      { header: 'Expenses (INR)', key: 'expenses', width: 20 },
      { header: 'Net Profit (INR)', key: 'profit', width: 20 }
    ];
    analytics.monthlySeries.forEach((pt) => monthSheet.addRow(pt));
    monthSheet.getRow(1).eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Perla_Business_Report_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}
