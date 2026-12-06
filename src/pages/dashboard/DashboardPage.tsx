import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  RefreshCw,
  FileDown,
  FileSpreadsheet,
  Printer,
  Plus,
  Zap,
  Truck,
  ShoppingBag,
  Receipt,
  IndianRupee,
  TrendingUp,
  Wallet,
  AlertCircle,
  CheckCircle2,
  Lock,
  ArrowRight
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { hasModulePermission, isUserAdmin } from '../../utils/permissions';
import { formatCurrency } from '../../utils/formatters';
import { PurchaseOrder } from '../../types/po';
import { InventoryItem } from '../../types/stock';
import { Invoice, InvoicePaymentRecord } from '../../types/invoice';
import { Vendor } from '../../types/vendor';
import {
  BusinessDashboardService,
  ChartGranularity,
  DashboardDataset,
  DashboardFilterState,
  DashboardTransactionRow,
  createDefaultDashboardFilters
} from '../../services/businessDashboardService';
import { DashboardExportService } from '../../services/dashboardExportService';
import { EBSettingsService } from '../../services/ebSettingsService';
import { MiscellaneousService } from '../../services/miscellaneousService';
import { VehicleMonitoringService } from '../../services/vehicleMonitoringService';
import { InvoiceService } from '../../services/invoiceService';
import { LoadingOverlay } from '../../components/ui/LoadingOverlay';
import { DashboardSummaryCards } from './components/DashboardSummaryCards';
import { DashboardFilters } from './components/DashboardFilters';
import { DashboardCharts } from './components/DashboardCharts';
import { DashboardTransactionTable } from './components/DashboardTransactionTable';
import {
  AddMiscExpenseModal,
  AddVehicleExpenseModal,
  RecordPaymentModal
} from './components/DashboardQuickModals';

interface DashboardPageProps {
  pos: PurchaseOrder[];
  inventory: InventoryItem[];
  invoices?: Invoice[];
  vendors?: Vendor[];
  onUpdateInvoice?: (inv: Invoice) => void;
  onNavigate: (tabId: string) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  pos,
  invoices: propInvoices,
  vendors: propVendors,
  onUpdateInvoice,
  onNavigate
}) => {
  const { user, isAdmin, isDemoMode, isModuleEditLocked } = useAuth();
  const userIsAdmin = Boolean(isAdmin || isUserAdmin(user));

  // Role-based action permissions
  const canEditMisc =
    !isModuleEditLocked('miscellaneous') &&
    (userIsAdmin || hasModulePermission(user, 'miscellaneous', 'edit'));
  const canEditTransport =
    !isModuleEditLocked('transport') &&
    (userIsAdmin || hasModulePermission(user, 'transport', 'edit'));
  const canEditEbRate =
    !isModuleEditLocked('eb') &&
    (userIsAdmin || hasModulePermission(user, 'eb', 'edit') || hasModulePermission(user, 'settings', 'edit'));
  const canRecordPayment =
    !isModuleEditLocked('invoices') &&
    (userIsAdmin ||
      hasModulePermission(user, 'invoices', 'edit') ||
      hasModulePermission(user, 'dashboard', 'edit'));

  // Dataset & Status State (manual load on demand to prevent unwanted Firestore reads)
  const [dataset, setDataset] = useState<DashboardDataset | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters & Chart Controls
  const [draftFilters, setDraftFilters] = useState<DashboardFilterState>(() =>
    createDefaultDashboardFilters()
  );
  const [appliedFilters, setAppliedFilters] = useState<DashboardFilterState>(() =>
    createDefaultDashboardFilters()
  );
  const [chartGranularity, setChartGranularity] = useState<ChartGranularity>('daily');

  // EB Rate inline configuration
  const [ebRateInput, setEbRateInput] = useState<string>(() =>
    String(EBSettingsService.getCache().unitPrice ?? 9.5)
  );
  const [savingEbRate, setSavingEbRate] = useState<boolean>(false);

  // Quick Entry & Payment Modals
  const [isMiscModalOpen, setIsMiscModalOpen] = useState<boolean>(false);
  const [isVehicleModalOpen, setIsVehicleModalOpen] = useState<boolean>(false);
  const [paymentTargetTx, setPaymentTargetTx] = useState<DashboardTransactionRow | null>(null);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  };

  const loadAllData = useCallback(
    async (isManualRefresh: boolean = false) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);

      try {
        const data = await BusinessDashboardService.loadDashboardDataset(isDemoMode, {
          pos,
          invoices: propInvoices,
          vendors: propVendors
        });

        setDataset(data);
        setEbRateInput(String(data.ebSettings?.unitPrice ?? 9.5));

        // Background Cloud Function canonical reconciliation (non-blocking)
        if (!isDemoMode) {
          BusinessDashboardService.fetchCloudSummary(
            appliedFilters.startDate || undefined,
            appliedFilters.endDate || undefined
          ).then((cloudRes) => {
            if (cloudRes) {
              setDataset((prev) =>
                prev ? { ...prev, cloudBaselineSummary: cloudRes } : prev
              );
            }
          });
        }
      } catch (err: any) {
        console.error('Business Dashboard load failed:', err);
        setErrorMsg(err?.message || 'Unable to load ERP data from Firestore.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isDemoMode, pos, propInvoices, propVendors]
  );

  // Adjust default chart granularity automatically for wider presets
  const handleSelectPresetImmediate = (next: DashboardFilterState) => {
    setDraftFilters(next);
    setAppliedFilters(next);
    if (
      next.datePreset === 'this_year' ||
      next.datePreset === 'last_year' ||
      next.datePreset === 'last_6_months' ||
      next.datePreset === 'last_3_months'
    ) {
      setChartGranularity('monthly');
    } else if (next.datePreset === 'today' || next.datePreset === 'yesterday' || next.datePreset === 'this_week' || next.datePreset === 'last_week') {
      setChartGranularity('daily');
    }
  };

  const handleApplyFilters = () => {
    setAppliedFilters(draftFilters);
  };

  const handleResetFilters = () => {
    const def = createDefaultDashboardFilters();
    setDraftFilters(def);
    setAppliedFilters(def);
    setChartGranularity('daily');
  };

  // Compute canonical filtered analytics across cards, charts, and ledger
  const analytics = useMemo(() => {
    if (!dataset) return null;
    return BusinessDashboardService.computeAnalytics(dataset, appliedFilters);
  }, [dataset, appliedFilters]);

  const incomeExpenseSeries = useMemo(() => {
    if (!analytics) return [];
    return analytics.getIncomeExpenseSeries(chartGranularity);
  }, [analytics, chartGranularity]);

  // Action Handlers
  const handleSaveEbRate = async () => {
    if (!canEditEbRate) return;
    const val = parseFloat(ebRateInput);
    if (isNaN(val) || val < 0) {
      showToast('error', 'Enter a valid electricity rate (>= 0).');
      return;
    }
    setSavingEbRate(true);
    try {
      const updated = await EBSettingsService.updateSettings(val, {
        uid: user?.uid || 'admin',
        displayName: user?.displayName || user?.email || 'Admin',
        email: user?.email
      });
      setDataset((prev) => (prev ? { ...prev, ebSettings: updated } : prev));
      showToast('success', `Configured EB electricity rate updated to ₹${updated.unitPrice}/kWh.`);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update EB rate.');
    } finally {
      setSavingEbRate(false);
    }
  };

  const handleAddMiscExpense = async (payload: {
    date: string;
    description: string;
    category: string;
    amount: number;
  }) => {
    const created = await MiscellaneousService.createEntry(
      {
        date: payload.date,
        description: payload.description,
        category: payload.category,
        entryType: 'expense',
        amount: payload.amount
      },
      {
        uid: user?.uid,
        displayName: user?.displayName || user?.email,
        email: user?.email
      },
      isDemoMode
    );
    setDataset((prev) =>
      prev ? { ...prev, miscEntries: [created, ...prev.miscEntries] } : prev
    );
    showToast('success', `Recorded miscellaneous expense ${created.entryNumber}.`);
  };

  const handleAddVehicleExpense = async (payload: {
    tripDate: string;
    vehicleNumber: string;
    expenseCategory: 'Fuel' | 'Transportation' | 'Vehicle Maintenance' | 'Other';
    driverName: string;
    amountSpent: number;
    remarks: string;
  }) => {
    const created = await VehicleMonitoringService.createEntry(
      {
        tripDate: payload.tripDate,
        vehicleNumber: payload.vehicleNumber,
        expenseCategory: payload.expenseCategory,
        fuelType: 'Diesel',
        mileage: 0,
        startKm: 0,
        startTime: '09:00',
        endKm: 0,
        endTime: '09:30',
        distanceCovered: 0,
        timeTaken: '30m',
        estimatedFuelConsumed: 0,
        fuelRate: 0,
        amountSpent: payload.amountSpent,
        driverName: payload.driverName,
        remarks: payload.remarks
      },
      {
        uid: user?.uid || 'user',
        displayName: user?.displayName || user?.email,
        email: user?.email
      }
    );
    setDataset((prev) =>
      prev ? { ...prev, vehicleEntries: [created, ...prev.vehicleEntries] } : prev
    );
    showToast('success', `Recorded ${payload.expenseCategory} expense ${created.entryNumber}.`);
  };

  const handleRecordInvoicePayment = async (payload: {
    invoiceId: string;
    isSample: boolean;
    date: string;
    amount: number;
    mode: InvoicePaymentRecord['mode'];
    reference: string;
    notes: string;
  }) => {
    const res = await InvoiceService.recordPayment(
      payload,
      {
        uid: user?.uid || 'user',
        displayName: user?.displayName || user?.email,
        email: user?.email
      },
      isDemoMode
    );

    setDataset((prev) => {
      if (!prev) return prev;
      if (payload.isSample) {
        return {
          ...prev,
          sampleInvoices: prev.sampleInvoices.map((sinv) =>
            sinv.id === payload.invoiceId
              ? {
                  ...sinv,
                  paidAmount: res.paidAmount,
                  paymentStatus: res.paymentStatus,
                  payments: res.payments
                }
              : sinv
          )
        };
      }
      return {
        ...prev,
        invoices: prev.invoices.map((inv) => {
          if (inv.id === payload.invoiceId) {
            const updated: Invoice = {
              ...inv,
              paidAmount: res.paidAmount,
              paymentStatus: res.paymentStatus,
              payments: res.payments
            };
            onUpdateInvoice?.(updated);
            return updated;
          }
          return inv;
        })
      };
    });

    showToast('success', `Recorded payment of ${formatCurrency(payload.amount)}.`);
  };

  const handleDownloadPdf = () => {
    if (!analytics) return;
    DashboardExportService.downloadPdfReport(analytics, appliedFilters);
  };

  const handleDownloadExcel = async () => {
    if (!analytics) return;
    setExportingExcel(true);
    try {
      await DashboardExportService.exportExcelReport(analytics, appliedFilters);
    } finally {
      setExportingExcel(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading && !analytics) {
    return (
      <div className="relative min-h-[420px]">
        <LoadingOverlay
          isOpen={true}
          title="Aggregating live Perla ERP financials, expenses & production records..."
        />
      </div>
    );
  }

  if (errorMsg && !analytics) {
    return (
      <div className="bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
        <h2 className="text-base font-bold text-slate-900">Failed to Load Business Dashboard</h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto">{errorMsg}</p>
        <button
          type="button"
          onClick={() => loadAllData(true)}
          className="px-4 py-2 rounded-lg bg-[#1F4E79] text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="min-h-[65vh] flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-8 sm:p-10 max-w-md w-full text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[#EEF5FB] text-[#1F4E79] flex items-center justify-center mx-auto">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900">Business Financial &amp; Operations Dashboard</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Load live income, purchase, vehicle, EB, and miscellaneous data from Firebase on demand to avoid unnecessary database reads.
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadAllData(false)}
            className="px-6 py-3 rounded-xl bg-[#1F4E79] hover:bg-[#163A5C] text-white text-xs font-bold tracking-wide transition shadow-sm cursor-pointer inline-flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Load Dashboard Data</span>
          </button>
        </div>
      </div>
    );
  }

  const { metrics, previousMetrics, effectiveRange, filterOptions } = analytics;

  return (
    <div className="space-y-6 pb-12 relative">
      {/* Inline Notice Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2 print:hidden ${
            toast.type === 'success'
              ? 'bg-emerald-900 text-white border-emerald-700'
              : 'bg-rose-900 text-white border-rose-700'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-300" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-300" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Top Executive Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.04)] p-4 sm:p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Business Financial & Operations Dashboard
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#EEF5FB] text-[#1F4E79] border border-[#1F4E79]/20">
              {effectiveRange.label}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Live Firestore consolidation for {user?.displayName || user?.email || 'Authorized User'}
            {effectiveRange.startDate && effectiveRange.endDate
              ? ` • Window: ${effectiveRange.startDate} to ${effectiveRange.endDate}`
              : ' • Showing complete ledger history'}
          </p>
        </div>

        {/* Reports & Quick Entry Buttons */}
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => loadAllData(true)}
            disabled={refreshing}
            className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Syncing...' : 'Refresh'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="h-9 px-3.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Download PDF</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadExcel}
            disabled={exportingExcel}
            className="h-9 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{exportingExcel ? 'Exporting...' : 'Export Excel'}</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* 1. Dashboard Summary Cards (8 cards) */}
      <DashboardSummaryCards
        metrics={metrics}
        previousMetrics={previousMetrics}
        periodLabel={effectiveRange.label}
      />

      {/* 6. Common Dashboard Filter Section */}
      <DashboardFilters
        draftFilters={draftFilters}
        appliedFilters={appliedFilters}
        filterOptions={filterOptions}
        onDraftChange={setDraftFilters}
        onSelectPresetImmediate={handleSelectPresetImmediate}
        onApplyFilters={handleApplyFilters}
        onResetFilters={handleResetFilters}
      />

      {/* 2 & 4. Income vs Receivables + Profit Performance + Cash-Flow View */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Income & Invoice Breakdown */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.04)] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <IndianRupee className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Income & Receivables</h3>
                <p className="text-[11px] text-slate-500">Finalized invoices only (POs excluded)</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="text-[11px] font-semibold text-[#1F4E79] hover:underline inline-flex items-center gap-0.5 cursor-pointer print:hidden"
            >
              Invoices <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[10px] font-bold uppercase text-slate-400">Total Invoiced</div>
              <div className="text-base font-extrabold text-slate-900 mt-1">
                {formatCurrency(metrics.totalIncome)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-100">
              <div className="text-[10px] font-bold uppercase text-emerald-700">Received Payment</div>
              <div className="text-base font-extrabold text-emerald-800 mt-1">
                {formatCurrency(metrics.totalReceivedPayment)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-rose-50/60 border border-rose-100">
              <div className="text-[10px] font-bold uppercase text-rose-700">Pending Payment</div>
              <div className="text-base font-extrabold text-rose-800 mt-1">
                {formatCurrency(metrics.pendingPayment)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[10px] font-bold uppercase text-slate-400">No. of Invoices</div>
              <div className="text-base font-extrabold text-slate-900 mt-1">
                {metrics.invoiceCount}
              </div>
            </div>
          </div>
        </div>

        {/* Profit Performance (Accrual / Billed Income Basis) */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.04)] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-[#EEF5FB] text-[#1F4E79] flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Profit Performance</h3>
                <p className="text-[11px] text-slate-500">Recognized Income − Total Expenses</p>
              </div>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                metrics.profitPercentage >= 0
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-rose-50 text-rose-700'
              }`}
            >
              {metrics.profitPercentage}%
            </span>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">Recognized Income (Invoiced)</span>
              <span className="font-mono font-bold text-emerald-700">
                {formatCurrency(metrics.totalIncome)}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">Total Recorded Expenses</span>
              <span className="font-mono font-bold text-rose-700">
                {formatCurrency(metrics.totalExpenses)}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="font-bold text-slate-900">Net Profit</span>
              <span
                className={`font-mono font-extrabold text-sm ${
                  metrics.netProfit >= 0 ? 'text-[#1F4E79]' : 'text-rose-700'
                }`}
              >
                {formatCurrency(metrics.netProfit)}
              </span>
            </div>
            <div className="flex justify-between pt-0.5">
              <span className="text-slate-600">Profit Percentage</span>
              <span className="font-mono font-bold text-slate-900">
                {metrics.totalIncome > 0 ? `${metrics.profitPercentage}%` : '0% (No billed income)'}
              </span>
            </div>
          </div>
        </div>

        {/* Cash-Flow View (Cash Collected vs Recorded Expenses) */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.04)] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                <Wallet className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Cash-Flow View</h3>
                <p className="text-[11px] text-slate-500">Actual Received Cash vs Expenses</p>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                metrics.netCashFlow >= 0
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-800'
              }`}
            >
              {metrics.netCashFlow >= 0 ? 'Surplus' : 'Deficit'}
            </span>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">Actual Received Cash</span>
              <span className="font-mono font-bold text-emerald-700">
                {formatCurrency(metrics.totalReceivedPayment)}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">Total Recorded Expenses</span>
              <span className="font-mono font-bold text-rose-700">
                {formatCurrency(metrics.totalExpenses)}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="font-bold text-slate-900">Net Cash Flow</span>
              <span
                className={`font-mono font-extrabold text-sm ${
                  metrics.netCashFlow >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatCurrency(metrics.netCashFlow)}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 pt-0.5">
              Uncollected invoice balance of{' '}
              <strong className="text-slate-600">{formatCurrency(metrics.pendingPayment)}</strong> is
              excluded from cash inflow until recorded as paid.
            </div>
          </div>
        </div>
      </div>

      {/* 3. Expense Module Details (A. Purchase, B. Vehicle, C. EB, D. Miscellaneous) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* A. Purchase Spending */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
              <ShoppingBag className="w-4 h-4 text-amber-600" /> A. Purchase Spending
            </span>
            <button
              type="button"
              onClick={() => onNavigate('purchases')}
              className="text-[11px] font-semibold text-[#1F4E79] hover:underline cursor-pointer print:hidden"
            >
              Open Module
            </button>
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Raw Material Purchase</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatCurrency(metrics.purchaseBreakdown.rawMaterial)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Firewood Purchase</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatCurrency(metrics.purchaseBreakdown.firewood)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Chemical Purchase</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatCurrency(metrics.purchaseBreakdown.chemical)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Other Purchase Expenses</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatCurrency(metrics.purchaseBreakdown.other)}
              </span>
            </div>
          </div>
        </div>

        {/* B. Vehicle Expenses */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
              <Truck className="w-4 h-4 text-sky-600" /> B. Vehicle Expenses
            </span>
            {canEditTransport && (
              <button
                type="button"
                onClick={() => setIsVehicleModalOpen(true)}
                className="px-2 py-1 rounded-md bg-sky-50 hover:bg-sky-100 text-sky-800 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer print:hidden"
              >
                <Plus className="w-3 h-3" /> Add
              </button>
            )}
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Fuel Expenses</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatCurrency(metrics.vehicleBreakdown.fuel)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Transportation Expenses</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatCurrency(metrics.vehicleBreakdown.transportation)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Vehicle Maintenance</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatCurrency(metrics.vehicleBreakdown.maintenance)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Other Vehicle Expenses</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatCurrency(metrics.vehicleBreakdown.other)}
              </span>
            </div>
          </div>
        </div>

        {/* C. EB Expenses */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-amber-500" /> C. EB Expenses
            </span>
            <button
              type="button"
              onClick={() => onNavigate('eb')}
              className="text-[11px] font-semibold text-[#1F4E79] hover:underline cursor-pointer print:hidden"
            >
              Readings
            </button>
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Previous / Current Reading</span>
              <span className="font-mono font-semibold text-slate-900">
                {metrics.ebOpeningReading !== null && metrics.ebClosingReading !== null
                  ? `${metrics.ebOpeningReading} → ${metrics.ebClosingReading}`
                  : '—'}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Units Consumed</span>
              <span className="font-mono font-semibold text-slate-900">
                {metrics.ebUnitsConsumed.toLocaleString('en-IN')} kWh
              </span>
            </div>
            <div className="flex justify-between items-center text-slate-600 gap-2">
              <span>Rate (₹/unit)</span>
              {canEditEbRate ? (
                <div className="inline-flex items-center gap-1 print:hidden">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={ebRateInput}
                    onChange={(e) => setEbRateInput(e.target.value)}
                    className="w-16 h-6 px-1.5 border border-slate-300 rounded text-right font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={handleSaveEbRate}
                    disabled={savingEbRate}
                    className="px-2 h-6 rounded bg-[#1F4E79] hover:bg-[#163A5C] text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    {savingEbRate ? '...' : 'Set'}
                  </button>
                </div>
              ) : (
                <span className="inline-flex items-center gap-1 font-mono text-slate-700">
                  <Lock className="w-3 h-3 text-slate-400" /> ₹{metrics.ebConfiguredRate}
                </span>
              )}
            </div>
            <div className="flex justify-between text-slate-900 font-bold pt-0.5">
              <span>Total Electricity Expense</span>
              <span className="font-mono">{formatCurrency(metrics.totalEbExpenses)}</span>
            </div>
          </div>
        </div>

        {/* D. Miscellaneous Expenses */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-slate-600" /> D. Misc Expenses
            </span>
            {canEditMisc && (
              <button
                type="button"
                onClick={() => setIsMiscModalOpen(true)}
                className="px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer print:hidden"
              >
                <Plus className="w-3 h-3" /> Add Misc
              </button>
            )}
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Total Misc Expenses</span>
              <span className="font-mono font-bold text-slate-900">
                {formatCurrency(metrics.totalMiscExpenses)}
              </span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>Misc Credits (Not in Exp)</span>
              <span className="font-mono">{formatCurrency(metrics.totalMiscCredits)}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('miscellaneous')}
            className="text-[11px] font-semibold text-[#1F4E79] hover:underline text-left cursor-pointer print:hidden"
          >
            View full misc audit log →
          </button>
        </div>
      </div>

      {/* 5. Interactive Graphs & Charts (All 7 Required Charts) */}
      <DashboardCharts
        metrics={metrics}
        granularity={chartGranularity}
        onGranularityChange={setChartGranularity}
        incomeExpenseSeries={incomeExpenseSeries}
        monthlySeries={analytics.monthlySeries}
        ebChartSeries={analytics.ebChartSeries}
        vehicleChartSeries={analytics.vehicleChartSeries}
      />

      {/* Transactions Ledger Table */}
      <DashboardTransactionTable
        transactions={analytics.transactions}
        canRecordPayment={canRecordPayment}
        onRecordPaymentClick={(tx) => setPaymentTargetTx(tx)}
        onResetDashboardFilters={handleResetFilters}
      />

      {/* Quick Entry & Payment Modals */}
      <AddMiscExpenseModal
        isOpen={isMiscModalOpen}
        onClose={() => setIsMiscModalOpen(false)}
        onSubmit={handleAddMiscExpense}
      />

      <AddVehicleExpenseModal
        isOpen={isVehicleModalOpen}
        onClose={() => setIsVehicleModalOpen(false)}
        vehicles={dataset?.vehicles || []}
        onSubmit={handleAddVehicleExpense}
      />

      <RecordPaymentModal
        invoiceTx={paymentTargetTx}
        onClose={() => setPaymentTargetTx(null)}
        onSubmit={handleRecordInvoicePayment}
      />
    </div>
  );
};
