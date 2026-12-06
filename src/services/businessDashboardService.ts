import { collection, getDocs, query, orderBy } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../config/firebase';
import { PurchaseOrder } from '../types/po';
import { Invoice, InvoicePaymentStatus } from '../types/invoice';
import { SampleInvoice } from '../types/sampleInvoice';
import { RawMaterialPurchase } from '../types/purchase';
import { ChemicalEntryRecord } from '../types/chemicalEntry';
import { VehicleDailyEntry, VehicleRecord } from '../types/vehicle';
import { EBReadingRecord, EBSettings } from '../types/ebMonitoring';
import { MiscEntryRecord } from '../types/miscellaneous';
import { Vendor } from '../types/vendor';
import { InvoiceService } from './invoiceService';
import { SampleInvoiceService } from './sampleInvoiceService';
import { POService } from './poService';
import { RawMaterialPurchaseService } from './rawMaterialPurchaseService';
import { ChemicalEntryService } from './chemicalEntryService';
import { VehicleMonitoringService } from './vehicleMonitoringService';
import { VehicleService } from './vehicleService';
import { EBMonitoringService } from './ebMonitoringService';
import { EBSettingsService } from './ebSettingsService';
import { MiscellaneousService } from './miscellaneousService';
import { VendorService } from './vendorService';
import {
  INITIAL_POS,
  INITIAL_EB_ENTRIES,
  INITIAL_INVENTORY,
  INITIAL_CHEMICAL_ENTRIES,
  INITIAL_VENDORS
} from './mockData';

export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'last_3_months'
  | 'last_6_months'
  | 'this_year'
  | 'last_year'
  | 'custom'
  | 'all_time';

export type ChartGranularity = 'daily' | 'weekly' | 'monthly' | 'yearly';

export type ExpenseCategoryFilter = 'ALL' | 'Purchase' | 'Vehicle' | 'EB' | 'Miscellaneous';

export interface DashboardFilterState {
  datePreset: DatePreset;
  startDate: string;
  endDate: string;
  month: string; // '' | '01'..'12'
  year: string; // '' | 'YYYY'
  expenseCategory: ExpenseCategoryFilter;
  purchaseType: string; // 'ALL' | 'Raw Material' | 'Firewood' | 'Chemical' | 'Packaging' | 'General'
  supplier: string;
  customer: string;
  poNumber: string;
  invoiceNumber: string;
  itemChemical: string;
  vehicle: string;
  paymentStatus: 'ALL' | InvoicePaymentStatus;
}

export interface DashboardPeriodMetrics {
  totalIncome: number; // Finalized invoiced income (Tax + Sample, excluding Cancelled/Draft/POs)
  totalReceivedPayment: number;
  pendingPayment: number;
  invoiceCount: number;
  totalPoAmount: number; // Separate PO pipeline total (never added to income)
  poCount: number;
  totalPurchaseSpending: number;
  purchaseBreakdown: {
    rawMaterial: number;
    firewood: number;
    chemical: number;
    other: number;
  };
  totalVehicleExpenses: number;
  vehicleBreakdown: {
    fuel: number;
    transportation: number;
    maintenance: number;
    other: number;
  };
  totalEbExpenses: number;
  ebUnitsConsumed: number;
  ebOpeningReading: number | null;
  ebClosingReading: number | null;
  ebConfiguredRate: number;
  ebReadingsCount: number;
  totalMiscExpenses: number;
  totalMiscCredits: number;
  totalExpenses: number; // Purchase + Vehicle + EB + Misc
  netProfit: number; // Recognized Income - Total Expenses
  profitPercentage: number; // (Net Profit / Recognized Income) * 100 (0 when income <= 0)
  netCashFlow: number; // Received Payments - Total Expenses
}

export interface TimeSeriesPoint {
  key: string;
  label: string;
  income: number;
  expenses: number;
  profit: number;
  receivedCash: number;
}

export interface EbChartPoint {
  date: string;
  label: string;
  unitsConsumed: number;
  cost: number;
}

export interface VehicleChartPoint {
  date: string;
  label: string;
  fuel: number;
  maintenance: number;
  transportation: number;
  other: number;
  total: number;
}

export interface DashboardTransactionRow {
  id: string;
  sourceType:
    | 'Invoice'
    | 'Sample Invoice'
    | 'Purchase Order'
    | 'Purchase'
    | 'Chemical Purchase'
    | 'Vehicle'
    | 'EB'
    | 'Miscellaneous';
  referenceNo: string;
  date: string;
  category: 'Income' | 'Purchase Order' | 'Purchase' | 'Vehicle' | 'EB' | 'Miscellaneous';
  subCategory: string;
  partyName: string;
  description: string;
  poNumber?: string;
  invoiceNumber?: string;
  itemNames: string[];
  vehicleNo?: string;
  paymentStatus: InvoicePaymentStatus | 'N/A';
  receivedAmount: number;
  pendingAmount: number;
  amount: number;
  ebOpeningReading?: number;
  ebClosingReading?: number;
  ebUnitsConsumed?: number;
  ebRate?: number;
  isSampleInvoice?: boolean;
  rawRecord?: any;
}

export interface DashboardDataset {
  invoices: Invoice[];
  sampleInvoices: SampleInvoice[];
  purchaseOrders: PurchaseOrder[];
  purchases: RawMaterialPurchase[];
  chemicalEntries: ChemicalEntryRecord[];
  vehicleEntries: VehicleDailyEntry[];
  ebReadings: EBReadingRecord[];
  ebSettings: EBSettings;
  miscEntries: MiscEntryRecord[];
  vendors: Vendor[];
  vehicles: VehicleRecord[];
  cloudBaselineSummary?: {
    current: DashboardPeriodMetrics;
    previous: DashboardPeriodMetrics | null;
    computedAt: string;
  } | null;
}

export interface DashboardAnalyticsResult {
  metrics: DashboardPeriodMetrics;
  previousMetrics: DashboardPeriodMetrics | null;
  effectiveRange: {
    startDate: string;
    endDate: string;
    prevStartDate: string;
    prevEndDate: string;
    label: string;
  };
  transactions: DashboardTransactionRow[];
  ebChartSeries: EbChartPoint[];
  vehicleChartSeries: VehicleChartPoint[];
  monthlySeries: TimeSeriesPoint[];
  getIncomeExpenseSeries: (granularity: ChartGranularity) => TimeSeriesPoint[];
  filterOptions: {
    years: string[];
    suppliers: string[];
    customers: string[];
    poNumbers: string[];
    invoiceNumbers: string[];
    items: string[];
    vehicles: string[];
  };
}

function round2(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function normalizeDateString(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
    const parsed = new Date(trimmed);
    return isNaN(parsed.getTime()) ? '' : toIsoDate(parsed);
  }
  if (typeof val === 'object' && val !== null) {
    const anyVal = val as { toDate?: () => Date; seconds?: number; _seconds?: number };
    if (typeof anyVal.toDate === 'function') {
      return toIsoDate(anyVal.toDate());
    }
    const sec = anyVal.seconds ?? anyVal._seconds;
    if (typeof sec === 'number') {
      return toIsoDate(new Date(sec * 1000));
    }
  }
  return '';
}

export function resolveDateRangeFromPreset(
  preset: DatePreset,
  customStart?: string,
  customEnd?: string,
  month?: string,
  year?: string
): { startDate: string; endDate: string; label: string } {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // Explicit Month / Year overrides when chosen directly
  if (year && month) {
    const y = Number(year);
    const m = Number(month) - 1;
    const start = new Date(y, m, 1);
    const end = new Date(y, m + 1, 0);
    const monthLabel = start.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
    return { startDate: toIsoDate(start), endDate: toIsoDate(end), label: monthLabel };
  }
  if (year && !month && preset === 'custom') {
    const y = Number(year);
    return { startDate: `${y}-01-01`, endDate: `${y}-12-31`, label: `Year ${y}` };
  }

  switch (preset) {
    case 'today': {
      const iso = toIsoDate(today);
      return { startDate: iso, endDate: iso, label: 'Today' };
    }
    case 'yesterday': {
      const yest = new Date(today);
      yest.setDate(today.getDate() - 1);
      const iso = toIsoDate(yest);
      return { startDate: iso, endDate: iso, label: 'Yesterday' };
    }
    case 'this_week': {
      const dayOfWeek = today.getDay() === 0 ? 7 : today.getDay(); // Mon=1..Sun=7
      const start = new Date(today);
      start.setDate(today.getDate() - (dayOfWeek - 1));
      return { startDate: toIsoDate(start), endDate: toIsoDate(today), label: 'This Week' };
    }
    case 'last_week': {
      const dayOfWeek = today.getDay() === 0 ? 7 : today.getDay();
      const thisMon = new Date(today);
      thisMon.setDate(today.getDate() - (dayOfWeek - 1));
      const lastMon = new Date(thisMon);
      lastMon.setDate(thisMon.getDate() - 7);
      const lastSun = new Date(thisMon);
      lastSun.setDate(thisMon.getDate() - 1);
      return { startDate: toIsoDate(lastMon), endDate: toIsoDate(lastSun), label: 'Last Week' };
    }
    case 'this_month': {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      return { startDate: toIsoDate(start), endDate: toIsoDate(end), label: 'This Month' };
    }
    case 'last_month': {
      const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth(), 0);
      return { startDate: toIsoDate(start), endDate: toIsoDate(end), label: 'Last Month' };
    }
    case 'last_3_months': {
      const start = new Date(today.getFullYear(), today.getMonth() - 2, 1);
      const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      return { startDate: toIsoDate(start), endDate: toIsoDate(end), label: 'Last 3 Months' };
    }
    case 'last_6_months': {
      const start = new Date(today.getFullYear(), today.getMonth() - 5, 1);
      const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      return { startDate: toIsoDate(start), endDate: toIsoDate(end), label: 'Last 6 Months' };
    }
    case 'this_year': {
      return {
        startDate: `${today.getFullYear()}-01-01`,
        endDate: `${today.getFullYear()}-12-31`,
        label: `This Year (${today.getFullYear()})`
      };
    }
    case 'last_year': {
      const ly = today.getFullYear() - 1;
      return {
        startDate: `${ly}-01-01`,
        endDate: `${ly}-12-31`,
        label: `Last Year (${ly})`
      };
    }
    case 'all_time': {
      return { startDate: '', endDate: '', label: 'All Time' };
    }
    case 'custom':
    default: {
      const s = customStart || '';
      const e = customEnd || '';
      const label = s && e ? `${s} to ${e}` : s ? `From ${s}` : e ? `Up to ${e}` : 'Custom Range';
      return { startDate: s, endDate: e, label };
    }
  }
}

export function getPreviousPeriodRange(startDate: string, endDate: string): { prevStart: string; prevEnd: string } {
  if (!startDate || !endDate) return { prevStart: '', prevEnd: '' };
  const s = new Date(`${startDate}T00:00:00Z`);
  const e = new Date(`${endDate}T00:00:00Z`);
  if (isNaN(s.getTime()) || isNaN(e.getTime()) || e < s) return { prevStart: '', prevEnd: '' };
  const spanDays = Math.round((e.getTime() - s.getTime()) / 86400000) + 1;
  const prevEndDate = new Date(s.getTime() - 86400000);
  const prevStartDate = new Date(prevEndDate.getTime() - (spanDays - 1) * 86400000);
  return {
    prevStart: prevStartDate.toISOString().slice(0, 10),
    prevEnd: prevEndDate.toISOString().slice(0, 10)
  };
}

export function createDefaultDashboardFilters(): DashboardFilterState {
  const { startDate, endDate } = resolveDateRangeFromPreset('this_month');
  return {
    datePreset: 'this_month',
    startDate,
    endDate,
    month: '',
    year: '',
    expenseCategory: 'ALL',
    purchaseType: 'ALL',
    supplier: 'ALL',
    customer: 'ALL',
    poNumber: '',
    invoiceNumber: '',
    itemChemical: 'ALL',
    vehicle: 'ALL',
    paymentStatus: 'ALL'
  };
}

function computeInvoicePaymentBreakdown(
  inv: { payments?: Array<{ paymentId?: string; amount?: number }>; paidAmount?: number },
  total: number
): { receivedAmount: number; pendingAmount: number; paymentStatus: InvoicePaymentStatus } {
  let received = 0;
  if (Array.isArray(inv.payments) && inv.payments.length > 0) {
    const seen = new Set<string>();
    for (const p of inv.payments) {
      const pid = p?.paymentId ? String(p.paymentId) : '';
      if (pid && seen.has(pid)) continue;
      if (pid) seen.add(pid);
      received += Number(p?.amount || 0);
    }
  } else {
    received = Number(inv.paidAmount || 0);
  }
  const safeReceived = Math.min(total, Math.max(0, round2(received)));
  const safePending = Math.max(0, round2(total - safeReceived));
  const status: InvoicePaymentStatus =
    safeReceived >= total - 0.01 && total > 0 ? 'Paid' : safeReceived > 0 ? 'Partial' : 'Unpaid';
  return { receivedAmount: safeReceived, pendingAmount: safePending, paymentStatus: status };
}

function getBucketKeyAndLabel(dateStr: string, granularity: ChartGranularity): { key: string; label: string } {
  if (!dateStr || dateStr.length < 10) {
    return { key: 'unknown', label: 'Unknown' };
  }
  if (granularity === 'daily') {
    const d = new Date(`${dateStr}T00:00:00`);
    const label = isNaN(d.getTime())
      ? dateStr
      : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
    return { key: dateStr, label };
  }
  if (granularity === 'weekly') {
    const d = new Date(`${dateStr}T00:00:00`);
    const day = d.getDay() === 0 ? 7 : d.getDay();
    const mon = new Date(d);
    mon.setDate(d.getDate() - (day - 1));
    const key = toIsoDate(mon);
    const label = `Wk ${mon.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`;
    return { key, label };
  }
  if (granularity === 'yearly') {
    const y = dateStr.slice(0, 4);
    return { key: y, label: y };
  }
  // monthly
  const ym = dateStr.slice(0, 7);
  const d = new Date(`${ym}-01T00:00:00`);
  const label = isNaN(d.getTime())
    ? ym
    : d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
  return { key: ym, label };
}

export class BusinessDashboardService {
  /**
   * Fetches all required ERP datasets concurrently from existing Firestore collections/services
   * without creating duplicate records or mutating existing modules.
   */
  static async loadDashboardDataset(
    isDemo: boolean = false,
    seedData?: { pos?: PurchaseOrder[]; invoices?: Invoice[]; vendors?: Vendor[] }
  ): Promise<DashboardDataset> {
    if (isDemo) {
      const demoVehicles: VehicleRecord[] = VehicleService.getCache();
      const demoEbSettings = EBSettingsService.getCache();
      const mappedEb: EBReadingRecord[] = (INITIAL_EB_ENTRIES || []).map((e, idx) => {
        const opening = idx === 0 ? 42000 : (INITIAL_EB_ENTRIES[idx - 1]?.meterReadingKwh || 42000);
        const closing = Number(e.meterReadingKwh || opening);
        const units = Math.max(0, closing - opening);
        const rate = demoEbSettings.unitPrice || 9.5;
        const isoDate = `2026-${String(idx + 1).padStart(2, '0')}-28`;
        return {
          id: e.id || `demo_eb_${idx}`,
          readingNumber: `EB-2026-000${idx + 1}`,
          date: isoDate,
          unitType: 'PTP',
          openingReading: opening,
          openingTime: '06:00',
          closingReading: closing,
          closingTime: '22:00',
          totalUnits: units,
          spendingAmountPerUnit: rate,
          totalCost: Number(e.totalCost || units * rate),
          readingTakenBy: 'Operator',
          remarks: e.month || '',
          createdAt: isoDate
        };
      });
      const chemNormalized: ChemicalEntryRecord[] = (INITIAL_CHEMICAL_ENTRIES || []).map((c: any, idx: number) => ({
        id: c.id || `demo_chm_${idx}`,
        entryNumber: c.entryId || `CHM-2026-000${idx + 1}`,
        entryType: 'Purchase',
        materialType: 'chemical',
        date: c.date,
        itemId: INITIAL_INVENTORY[idx]?.id || 'item-1',
        itemCode: 'CHM-01',
        chemicalName: c.consumptions?.[0]?.chemicalName || 'Textile Auxiliary',
        unit: 'kg',
        quantity: c.consumptions?.[0]?.quantity || 10,
        rate: 120,
        totalAmount: (c.consumptions?.[0]?.quantity || 10) * 120,
        stockUpdated: true,
        createdBy: c.operatorName || 'Supervisor',
        createdAt: c.date
      }));
      const demoMisc = await MiscellaneousService.getEntries(undefined, true);
      return {
        invoices: Array.isArray(seedData?.invoices) ? seedData.invoices : [],
        sampleInvoices: SampleInvoiceService.getCache(),
        purchaseOrders: Array.isArray(seedData?.pos) ? seedData.pos : INITIAL_POS,
        purchases: [],
        chemicalEntries: chemNormalized,
        vehicleEntries: VehicleMonitoringService.getCache(),
        ebReadings: mappedEb,
        ebSettings: demoEbSettings,
        miscEntries: Array.isArray(demoMisc) ? demoMisc : [],
        vendors: Array.isArray(seedData?.vendors) ? seedData.vendors : INITIAL_VENDORS,
        vehicles: Array.isArray(demoVehicles) ? demoVehicles : [],
        cloudBaselineSummary: null
      };
    }

    const safeGetDocs = async (colName: string, orderField?: string) => {
      try {
        const snap = orderField
          ? await getDocs(query(collection(db, colName), orderBy(orderField, 'desc')))
          : await getDocs(collection(db, colName));
        return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } catch {
        const snap = await getDocs(collection(db, colName));
        return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }
    };

    const [
      invRes,
      sampleInvRes,
      poRes,
      purchasesRes,
      chemRes,
      vehicleEntriesRes,
      ebRes,
      ebSettingsRes,
      miscRes,
      vendorRes,
      vehiclesRes
    ] = await Promise.allSettled([
      InvoiceService.getInvoices({}, { page: 1, pageSize: 2000 }, false),
      SampleInvoiceService.getSampleInvoices(false),
      POService.getPurchaseOrders({}, { page: 1, pageSize: 2000 }, false),
      RawMaterialPurchaseService.getAllPurchases(),
      ChemicalEntryService.getChemicalEntries(undefined, false),
      VehicleMonitoringService.getEntries(),
      EBMonitoringService.getReadings(undefined),
      EBSettingsService.getSettings(false),
      MiscellaneousService.getEntries(undefined, false),
      VendorService.getVendors({}, { page: 1, pageSize: 1000 }, false),
      VehicleService.getVehicles(undefined)
    ]);

    // Also inspect fallback raw vehicle collection if needed without duplicating ids
    let vehicleEntries: VehicleDailyEntry[] =
      vehicleEntriesRes.status === 'fulfilled' ? vehicleEntriesRes.value : [];
    try {
      const altDocs = await safeGetDocs('daily_expense_vehicle_monitor');
      if (altDocs.length > 0) {
        const seen = new Set(vehicleEntries.map((v) => v.id));
        const normalizedAlt = altDocs
          .filter((d) => !seen.has(d.id))
          .map((d) => VehicleMonitoringService.normalizeEntry(d.id, d));
        vehicleEntries = [...vehicleEntries, ...normalizedAlt];
      }
    } catch {
      // Optional secondary collection check
    }

    const toArr = <T,>(val: unknown): T[] => (Array.isArray(val) ? val : []);

    const invoices =
      invRes.status === 'fulfilled' ? toArr<Invoice>(invRes.value?.invoices) : toArr<Invoice>(seedData?.invoices);
    const sampleInvoices =
      sampleInvRes.status === 'fulfilled' ? toArr<SampleInvoice>(sampleInvRes.value) : [];
    const purchaseOrders =
      poRes.status === 'fulfilled' ? toArr<PurchaseOrder>(poRes.value?.pos) : toArr<PurchaseOrder>(seedData?.pos);
    const purchases = purchasesRes.status === 'fulfilled' ? toArr<RawMaterialPurchase>(purchasesRes.value) : [];
    const chemicalEntries = chemRes.status === 'fulfilled' ? toArr<ChemicalEntryRecord>(chemRes.value) : [];
    const ebReadings = ebRes.status === 'fulfilled' ? toArr<EBReadingRecord>(ebRes.value) : [];
    const ebSettings =
      ebSettingsRes.status === 'fulfilled'
        ? ebSettingsRes.value
        : EBSettingsService.getCache();
    const miscEntries = miscRes.status === 'fulfilled' ? toArr<MiscEntryRecord>(miscRes.value) : [];
    const vendors =
      vendorRes.status === 'fulfilled' ? toArr<Vendor>(vendorRes.value?.vendors) : toArr<Vendor>(seedData?.vendors);
    const vehicles = vehiclesRes.status === 'fulfilled' ? toArr<VehicleRecord>(vehiclesRes.value) : [];

    return {
      invoices,
      sampleInvoices,
      purchaseOrders,
      purchases,
      chemicalEntries,
      vehicleEntries,
      ebReadings,
      ebSettings,
      miscEntries,
      vendors,
      vehicles,
      cloudBaselineSummary: null
    };
  }

  /**
   * Optional server-side verification call to `getBusinessDashboardSummary` Cloud Function
   * for canonical aggregation verification of date-bounded financials.
   */
  static async fetchCloudSummary(
    startDate?: string,
    endDate?: string
  ): Promise<{ current: DashboardPeriodMetrics; previous: DashboardPeriodMetrics | null; computedAt: string } | null> {
    try {
      if (!functions) return null;
      const fn = httpsCallable(functions, 'getBusinessDashboardSummary');
      const res: any = await fn({ startDate: startDate || undefined, endDate: endDate || undefined });
      if (res.data?.success && res.data?.current) {
        const cur = res.data.current;
        const prev = res.data.previous || null;
        const mapCloudToPeriod = (c: any): DashboardPeriodMetrics => ({
          totalIncome: Number(c.recognizedIncome || 0),
          totalReceivedPayment: Number(c.receivedPayment || 0),
          pendingPayment: Number(c.pendingPayment || 0),
          invoiceCount: Number(c.invoiceCount || 0),
          totalPoAmount: Number(c.totalPoAmount || 0),
          poCount: Number(c.poCount || 0),
          totalPurchaseSpending: Number(c.totalPurchaseSpending || 0),
          purchaseBreakdown: {
            rawMaterial: Number(c.purchaseBreakdown?.rawMaterial || 0),
            firewood: Number(c.purchaseBreakdown?.firewood || 0),
            chemical: Number(c.purchaseBreakdown?.chemical || 0),
            other: Number(c.purchaseBreakdown?.other || 0)
          },
          totalVehicleExpenses: Number(c.totalVehicleExpenses || 0),
          vehicleBreakdown: {
            fuel: Number(c.vehicleBreakdown?.fuel || 0),
            transportation: Number(c.vehicleBreakdown?.transportation || 0),
            maintenance: Number(c.vehicleBreakdown?.maintenance || 0),
            other: Number(c.vehicleBreakdown?.other || 0)
          },
          totalEbExpenses: Number(c.totalEbExpenses || 0),
          ebUnitsConsumed: Number(c.ebUnitsConsumed || 0),
          ebOpeningReading: c.ebOpeningReading ?? null,
          ebClosingReading: c.ebClosingReading ?? null,
          ebConfiguredRate: Number(c.ebConfiguredRate || 9.5),
          ebReadingsCount: 0,
          totalMiscExpenses: Number(c.totalMiscExpenses || 0),
          totalMiscCredits: Number(c.totalMiscCredits || 0),
          totalExpenses: Number(c.totalExpenses || 0),
          netProfit: Number(c.netProfit || 0),
          profitPercentage: Number(c.profitPercentage || 0),
          netCashFlow: Number(c.netCashFlow || 0)
        });
        return {
          current: mapCloudToPeriod(cur),
          previous: prev ? mapCloudToPeriod(prev) : null,
          computedAt: String(res.data.computedAt || new Date().toISOString())
        };
      }
    } catch (err) {
      console.warn('Cloud dashboard summary unavailable, using live Firestore aggregation:', err);
    }
    return null;
  }

  /**
   * Computes deduplicated financial metrics, charts, filter dropdown metadata, and
   * unified ledger transactions for any combination of filters.
   */
  static computeAnalytics(
    dataset: DashboardDataset,
    filters: DashboardFilterState
  ): DashboardAnalyticsResult {
    const resolved = resolveDateRangeFromPreset(
      filters.datePreset,
      filters.startDate,
      filters.endDate,
      filters.month,
      filters.year
    );
    const { prevStart, prevEnd } = getPreviousPeriodRange(resolved.startDate, resolved.endDate);

    const safeArr = <T,>(arr: T[] | null | undefined): T[] => (Array.isArray(arr) ? arr : []);

    // Collect inwardTransactionIds owned by raw_material_purchases to guard against overlapping chemical_entries
    const purchaseTxnIds = new Set<string>();
    const validPurchases: RawMaterialPurchase[] = [];
    const seenPurchaseIds = new Set<string>();

    for (const p of safeArr(dataset.purchases)) {
      if (!p?.id || seenPurchaseIds.has(p.id)) continue;
      seenPurchaseIds.add(p.id);
      if (p.status === 'Cancelled' || p.status === 'Draft') continue;
      if (Array.isArray(p.inwardTransactionIds)) {
        p.inwardTransactionIds.forEach((tid) => purchaseTxnIds.add(tid));
      }
      validPurchases.push(p);
    }

    // Deduplicate main invoices & sample invoices
    const validInvoices: Invoice[] = [];
    const seenInvKeys = new Set<string>();
    for (const inv of safeArr(dataset.invoices)) {
      const key = inv.id || inv.invoiceId || inv.invoiceNo;
      if (!key || seenInvKeys.has(key)) continue;
      if (String(inv.status || '').toLowerCase() !== 'finalized') continue;
      seenInvKeys.add(key);
      validInvoices.push(inv);
    }

    const validSampleInvoices: SampleInvoice[] = [];
    const seenSampleInvKeys = new Set<string>();
    for (const sinv of safeArr(dataset.sampleInvoices)) {
      const key = sinv.id || sinv.invoiceNo;
      if (!key || seenSampleInvKeys.has(key)) continue;
      if (String(sinv.status || 'active').toLowerCase() === 'cancelled') continue;
      seenSampleInvKeys.add(key);
      validSampleInvoices.push(sinv);
    }

    const validPOs: PurchaseOrder[] = [];
    const seenPoKeys = new Set<string>();
    for (const po of safeArr(dataset.purchaseOrders)) {
      const key = po.id || po.poId || po.poNumber;
      if (!key || seenPoKeys.has(key)) continue;
      if (String(po.status || '').toLowerCase() === 'cancelled') continue;
      seenPoKeys.add(key);
      validPOs.push(po);
    }

    const validChemPurchases: ChemicalEntryRecord[] = [];
    const seenChemIds = new Set<string>();
    for (const entry of safeArr(dataset.chemicalEntries)) {
      if (!entry?.id || seenChemIds.has(entry.id)) continue;
      if (entry.entryType !== 'Purchase') continue; // Strictly ignore Consumption to prevent double counting
      if (entry.stockTransactionId && purchaseTxnIds.has(entry.stockTransactionId)) continue;
      seenChemIds.add(entry.id);
      validChemPurchases.push(entry);
    }

    const validVehicleEntries: VehicleDailyEntry[] = [];
    const seenVehIds = new Set<string>();
    for (const v of safeArr(dataset.vehicleEntries)) {
      if (!v?.id || seenVehIds.has(v.id)) continue;
      seenVehIds.add(v.id);
      validVehicleEntries.push(v);
    }

    const validEbReadings: EBReadingRecord[] = [];
    const seenEbIds = new Set<string>();
    for (const r of safeArr(dataset.ebReadings)) {
      if (!r?.id || seenEbIds.has(r.id)) continue;
      seenEbIds.add(r.id);
      validEbReadings.push(r);
    }

    const validMiscEntries: MiscEntryRecord[] = [];
    const seenMiscIds = new Set<string>();
    for (const m of safeArr(dataset.miscEntries)) {
      if (!m?.id || seenMiscIds.has(m.id)) continue;
      seenMiscIds.add(m.id);
      validMiscEntries.push(m);
    }

    // Build dynamic filter dropdown option sets from all real records
    const yearsSet = new Set<string>();
    const suppliersSet = new Set<string>();
    const customersSet = new Set<string>();
    const poNumbersSet = new Set<string>();
    const invoiceNumbersSet = new Set<string>();
    const itemsSet = new Set<string>();
    const vehiclesSet = new Set<string>();

    const recordYear = (dateStr: string) => {
      if (dateStr && dateStr.length >= 4) yearsSet.add(dateStr.slice(0, 4));
    };

    validInvoices.forEach((inv) => {
      recordYear(normalizeDateString(inv.invoiceDate || inv.createdAt));
      if (inv.customerSnapshot?.companyName) customersSet.add(inv.customerSnapshot.companyName);
      if (inv.invoiceNo) invoiceNumbersSet.add(inv.invoiceNo);
      if (inv.poNumber) poNumbersSet.add(inv.poNumber);
      inv.poNumbers?.forEach((pn) => poNumbersSet.add(pn));
      inv.lines?.forEach((l) => {
        if (l.itemNameSnapshot) itemsSet.add(l.itemNameSnapshot);
      });
    });

    validSampleInvoices.forEach((sinv) => {
      recordYear(normalizeDateString(sinv.invoiceDate || sinv.createdAt));
      if (sinv.vendorName) customersSet.add(sinv.vendorName);
      if (sinv.invoiceNo) invoiceNumbersSet.add(sinv.invoiceNo);
      sinv.items?.forEach((it) => {
        if (it.itemName) itemsSet.add(it.itemName);
      });
    });

    validPOs.forEach((po) => {
      recordYear(normalizeDateString(po.orderDate || po.createdAt));
      if (po.customerName) customersSet.add(po.customerName);
      if (po.poNumber) poNumbersSet.add(po.poNumber);
      if (po.itemName) itemsSet.add(po.itemName);
    });

    validPurchases.forEach((p) => {
      recordYear(normalizeDateString(p.purchaseDate || p.createdAt));
      if (p.vendorName) suppliersSet.add(p.vendorName);
      if (p.vehicleNo) vehiclesSet.add(p.vehicleNo.toUpperCase());
      p.lines?.forEach((l) => {
        if (l.itemName) itemsSet.add(l.itemName);
      });
    });

    validChemPurchases.forEach((c) => {
      recordYear(normalizeDateString(c.date || c.createdAt));
      if (c.supplierName) suppliersSet.add(c.supplierName);
      if (c.chemicalName) itemsSet.add(c.chemicalName);
      if (c.poNumber) poNumbersSet.add(c.poNumber);
    });

    validVehicleEntries.forEach((v) => {
      recordYear(normalizeDateString(v.tripDate || v.date || v.createdAt));
      if (v.vehicleNumber || v.vehicleNo) {
        vehiclesSet.add((v.vehicleNumber || v.vehicleNo || '').toUpperCase());
      }
    });

    dataset.vehicles.forEach((v) => {
      if (v.vehicleNo) vehiclesSet.add(v.vehicleNo.toUpperCase());
    });

    validEbReadings.forEach((e) => recordYear(normalizeDateString(e.date || e.createdAt)));
    validMiscEntries.forEach((m) => recordYear(normalizeDateString(m.date || m.createdAt)));

    // Shared attribute filter matcher (applied consistently to BOTH current period, previous period, charts & table!)
    const matchesDimensionFilters = (row: {
      date: string;
      category: DashboardTransactionRow['category'];
      purchaseType?: string;
      supplier?: string;
      customer?: string;
      poNumbers?: string[];
      invoiceNo?: string;
      itemNames?: string[];
      vehicleNo?: string;
      paymentStatus?: InvoicePaymentStatus | 'N/A';
    }, winStart: string, winEnd: string): boolean => {
      if (winStart && (!row.date || row.date < winStart)) return false;
      if (winEnd && (!row.date || row.date > winEnd)) return false;

      // Month / Year partial filter when no datePreset bounded them
      if (filters.year && !resolved.startDate && row.date.slice(0, 4) !== filters.year) {
        return false;
      }
      if (filters.month && !resolved.startDate && row.date.slice(5, 7) !== filters.month) {
        return false;
      }

      // Expense category filter applies cleanly to expense buckets; income & POs stay hidden when filtering specifically by an expense category unless ALL
      if (filters.expenseCategory !== 'ALL') {
        if (row.category !== filters.expenseCategory) return false;
      }

      if (filters.purchaseType !== 'ALL') {
        if (row.category !== 'Purchase') return false;
        const targetType = filters.purchaseType.toLowerCase();
        if ((row.purchaseType || '').toLowerCase() !== targetType) return false;
      }

      if (filters.supplier !== 'ALL') {
        const sLower = filters.supplier.toLowerCase();
        if (!(row.supplier || '').toLowerCase().includes(sLower)) return false;
      }

      if (filters.customer !== 'ALL') {
        const cLower = filters.customer.toLowerCase();
        if (!(row.customer || '').toLowerCase().includes(cLower)) return false;
      }

      if (filters.poNumber.trim()) {
        const qPo = filters.poNumber.trim().toLowerCase();
        const hasPo = (row.poNumbers || []).some((pn) => pn.toLowerCase().includes(qPo));
        if (!hasPo) return false;
      }

      if (filters.invoiceNumber.trim()) {
        const qInv = filters.invoiceNumber.trim().toLowerCase();
        if (!(row.invoiceNo || '').toLowerCase().includes(qInv)) return false;
      }

      if (filters.itemChemical !== 'ALL') {
        const iLower = filters.itemChemical.toLowerCase();
        const hasItem = (row.itemNames || []).some((it) => it.toLowerCase().includes(iLower));
        if (!hasItem) return false;
      }

      if (filters.vehicle !== 'ALL') {
        const vLower = filters.vehicle.toLowerCase();
        if ((row.vehicleNo || '').toLowerCase() !== vLower) return false;
      }

      if (filters.paymentStatus !== 'ALL') {
        if (row.category !== 'Income') return false;
        if (row.paymentStatus !== filters.paymentStatus) return false;
      }

      return true;
    };

    const runWindow = (winStart: string, winEnd: string) => {
      const transactions: DashboardTransactionRow[] = [];
      const ebMatched: EBReadingRecord[] = [];
      const vehicleMatched: VehicleDailyEntry[] = [];

      let totalIncome = 0;
      let totalReceivedPayment = 0;
      let invoiceCount = 0;
      let totalPoAmount = 0;
      let poCount = 0;

      let rawMaterialPurchase = 0;
      let firewoodPurchase = 0;
      let chemicalPurchase = 0;
      let otherPurchase = 0;

      let fuelVehicle = 0;
      let transportVehicle = 0;
      let maintenanceVehicle = 0;
      let otherVehicle = 0;

      let totalEbExpenses = 0;
      let totalEbUnits = 0;
      let ebReadingsCount = 0;

      let totalMiscExpenses = 0;
      let totalMiscCredits = 0;

      // 1. Main Finalized Invoices (Income)
      for (const inv of validInvoices) {
        const dStr = normalizeDateString(inv.invoiceDate || inv.createdAt);
        const total = Number(inv.finalTotal ?? inv.grandTotal ?? 0) || 0;
        const pay = computeInvoicePaymentBreakdown(inv, total);
        const poList = [
          ...(inv.poNumber ? [inv.poNumber] : []),
          ...(inv.poNumbers || [])
        ];
        const itemsList = (inv.lines || []).map((l) => l.itemNameSnapshot || l.description).filter(Boolean);
        const custName = inv.customerSnapshot?.companyName || 'Customer';

        if (
          !matchesDimensionFilters(
            {
              date: dStr,
              category: 'Income',
              customer: custName,
              poNumbers: poList,
              invoiceNo: inv.invoiceNo,
              itemNames: itemsList,
              paymentStatus: pay.paymentStatus
            },
            winStart,
            winEnd
          )
        ) {
          continue;
        }

        totalIncome += total;
        totalReceivedPayment += pay.receivedAmount;
        invoiceCount += 1;

        transactions.push({
          id: `inv_${inv.id}`,
          sourceType: 'Invoice',
          referenceNo: inv.invoiceNo,
          date: dStr,
          category: 'Income',
          subCategory: inv.isWithoutGst ? 'Tax Invoice (No GST)' : 'GST Tax Invoice',
          partyName: custName,
          description: `Billed ${inv.lines?.length || 0} line item(s) • Style ${inv.styleNo || 'N/A'}`,
          poNumber: poList[0] || '',
          invoiceNumber: inv.invoiceNo,
          itemNames: itemsList,
          paymentStatus: pay.paymentStatus,
          receivedAmount: pay.receivedAmount,
          pendingAmount: pay.pendingAmount,
          amount: round2(total),
          isSampleInvoice: false,
          rawRecord: inv
        });
      }

      // 2. Active Sample Invoices (Income)
      for (const sinv of validSampleInvoices) {
        const dStr = normalizeDateString(sinv.invoiceDate || sinv.createdAt);
        const total = Number(sinv.totalAmount ?? 0) || 0;
        const pay = computeInvoicePaymentBreakdown(sinv, total);
        const itemsList = (sinv.items || []).map((it) => it.itemName).filter(Boolean);

        if (
          !matchesDimensionFilters(
            {
              date: dStr,
              category: 'Income',
              customer: sinv.vendorName,
              invoiceNo: sinv.invoiceNo,
              itemNames: itemsList,
              paymentStatus: pay.paymentStatus
            },
            winStart,
            winEnd
          )
        ) {
          continue;
        }

        totalIncome += total;
        totalReceivedPayment += pay.receivedAmount;
        invoiceCount += 1;

        transactions.push({
          id: `sinv_${sinv.id}`,
          sourceType: 'Sample Invoice',
          referenceNo: sinv.invoiceNo,
          date: dStr,
          category: 'Income',
          subCategory: 'Sample Invoice',
          partyName: sinv.vendorName || 'Customer',
          description: `Sample billing • ${sinv.items?.length || 0} line(s)`,
          invoiceNumber: sinv.invoiceNo,
          itemNames: itemsList,
          paymentStatus: pay.paymentStatus,
          receivedAmount: pay.receivedAmount,
          pendingAmount: pay.pendingAmount,
          amount: round2(total),
          isSampleInvoice: true,
          rawRecord: sinv
        });
      }

      // 3. Purchase Orders (Operational pipeline, NOT counted as income)
      for (const po of validPOs) {
        const dStr = normalizeDateString(po.orderDate || po.createdAt);
        const itemsList = [po.itemName].filter(Boolean);
        if (
          !matchesDimensionFilters(
            {
              date: dStr,
              category: 'Purchase Order',
              customer: po.customerName,
              poNumbers: [po.poNumber],
              itemNames: itemsList
            },
            winStart,
            winEnd
          )
        ) {
          continue;
        }
        const total = Number(po.totalAmount || 0) || 0;
        totalPoAmount += total;
        poCount += 1;

        transactions.push({
          id: `po_${po.id}`,
          sourceType: 'Purchase Order',
          referenceNo: po.poNumber,
          date: dStr,
          category: 'Purchase Order',
          subCategory: `${po.processCategory || 'Processing'} (${po.status})`,
          partyName: po.customerName || 'Customer',
          description: `Style ${po.styleNo} • ${po.totalQuantity} ${po.lines?.[0]?.unit || 'pcs'}`,
          poNumber: po.poNumber,
          itemNames: itemsList,
          paymentStatus: 'N/A',
          receivedAmount: 0,
          pendingAmount: 0,
          amount: round2(total)
        });
      }

      // 4A. Purchase Spending — Raw Material Purchases
      for (const p of validPurchases) {
        const dStr = normalizeDateString(p.purchaseDate || p.createdAt);
        const itemsList = (p.lines || []).map((l) => l.itemName).filter(Boolean);
        const vehNo = (p.vehicleNo || '').toUpperCase();
        const pType = p.purchaseType || 'Raw Material';

        if (
          !matchesDimensionFilters(
            {
              date: dStr,
              category: 'Purchase',
              purchaseType: pType,
              supplier: p.vendorName,
              itemNames: itemsList,
              vehicleNo: vehNo
            },
            winStart,
            winEnd
          )
        ) {
          continue;
        }

        const amt = Number(p.grandTotal || 0) || 0;
        if (pType === 'Firewood') firewoodPurchase += amt;
        else if (pType === 'Chemical') chemicalPurchase += amt;
        else if (pType === 'Raw Material') rawMaterialPurchase += amt;
        else otherPurchase += amt;

        transactions.push({
          id: `pur_${p.id}`,
          sourceType: 'Purchase',
          referenceNo: p.purchaseNumber,
          date: dStr,
          category: 'Purchase',
          subCategory: pType,
          partyName: p.vendorName || 'Supplier',
          description: `Bill ${p.supplierInvoiceNo || '-'} • ${itemsList.join(', ') || pType}`,
          itemNames: itemsList,
          vehicleNo: vehNo,
          paymentStatus: 'N/A',
          receivedAmount: 0,
          pendingAmount: 0,
          amount: round2(amt)
        });
      }

      // 4A-2. Direct Chemical / Wood Purchases in chemical_entries (deduplicated against stockTransactionId)
      for (const c of validChemPurchases) {
        const dStr = normalizeDateString(c.date || c.createdAt);
        const pType = c.materialType === 'wood' ? 'Firewood' : 'Chemical';
        const itemsList = [c.chemicalName].filter(Boolean);

        if (
          !matchesDimensionFilters(
            {
              date: dStr,
              category: 'Purchase',
              purchaseType: pType,
              supplier: c.supplierName || '',
              poNumbers: c.poNumber ? [c.poNumber] : [],
              itemNames: itemsList
            },
            winStart,
            winEnd
          )
        ) {
          continue;
        }

        const amt = Number(c.totalAmount || 0) || 0;
        if (pType === 'Firewood') firewoodPurchase += amt;
        else chemicalPurchase += amt;

        transactions.push({
          id: `chm_${c.id}`,
          sourceType: 'Chemical Purchase',
          referenceNo: c.entryNumber,
          date: dStr,
          category: 'Purchase',
          subCategory: pType,
          partyName: c.supplierName || 'Direct Supplier',
          description: `${c.chemicalName} (${c.quantity} ${c.unit})${c.supplierInvoiceNo ? ` • Inv ${c.supplierInvoiceNo}` : ''}`,
          poNumber: c.poNumber || '',
          itemNames: itemsList,
          paymentStatus: 'N/A',
          receivedAmount: 0,
          pendingAmount: 0,
          amount: round2(amt)
        });
      }

      // 4B. Vehicle Expenses
      for (const v of validVehicleEntries) {
        const dStr = normalizeDateString(v.tripDate || v.date || v.createdAt);
        const vehNo = (v.vehicleNumber || v.vehicleNo || '').toUpperCase();
        const cat = v.expenseCategory || 'Fuel';

        if (
          !matchesDimensionFilters(
            {
              date: dStr,
              category: 'Vehicle',
              vehicleNo: vehNo
            },
            winStart,
            winEnd
          )
        ) {
          continue;
        }

        const amt = Number(v.amountSpent || 0) || 0;
        if (cat === 'Fuel') fuelVehicle += amt;
        else if (cat === 'Transportation') transportVehicle += amt;
        else if (cat === 'Vehicle Maintenance') maintenanceVehicle += amt;
        else otherVehicle += amt;

        vehicleMatched.push(v);

        transactions.push({
          id: `veh_${v.id}`,
          sourceType: 'Vehicle',
          referenceNo: v.entryNumber || v.entryId || v.id.slice(0, 8),
          date: dStr,
          category: 'Vehicle',
          subCategory: cat,
          partyName: `${vehNo}${v.driverName ? ` (${v.driverName})` : ''}`,
          description:
            v.distanceCovered > 0
              ? `${v.distanceCovered} km • ${v.estimatedFuelConsumed} ${v.fuelType === 'Electric' ? 'kWh' : 'L'}`
              : v.remarks || `${cat} entry`,
          itemNames: [],
          vehicleNo: vehNo,
          paymentStatus: 'N/A',
          receivedAmount: 0,
          pendingAmount: 0,
          amount: round2(amt)
        });
      }

      // 4C. EB Electricity Expenses
      const configuredRate = dataset.ebSettings?.unitPrice ?? 9.5;
      for (const e of validEbReadings) {
        const dStr = normalizeDateString(e.date || e.createdAt);
        if (
          !matchesDimensionFilters(
            {
              date: dStr,
              category: 'EB'
            },
            winStart,
            winEnd
          )
        ) {
          continue;
        }

        const openR = Number(e.openingReading || 0) || 0;
        const closeR = Number(e.closingReading || 0) || 0;
        const units = Math.max(0, round2(e.totalUnits ?? (closeR - openR) * 3));
        const rate = Number(e.spendingAmountPerUnit || configuredRate) || configuredRate;
        const cost = round2(e.totalCost ?? units * rate);

        totalEbUnits += units;
        totalEbExpenses += cost;
        ebReadingsCount += 1;
        ebMatched.push(e);

        transactions.push({
          id: `eb_${e.id}`,
          sourceType: 'EB',
          referenceNo: e.readingNumber,
          date: dStr,
          category: 'EB',
          subCategory: `${e.unitType || 'PTP'} Meter`,
          partyName: `${e.unitType || 'PTP'} Plant (${e.readingTakenBy})`,
          description: `Prev ${openR} -> Curr ${closeR} (${units.toLocaleString('en-IN')} kWh @ Rs.${rate})`,
          itemNames: [],
          paymentStatus: 'N/A',
          receivedAmount: 0,
          pendingAmount: 0,
          amount: cost,
          ebOpeningReading: openR,
          ebClosingReading: closeR,
          ebUnitsConsumed: units,
          ebRate: rate
        });
      }

      // 4D. Miscellaneous Expenses (credits excluded from total expenses)
      for (const m of validMiscEntries) {
        const dStr = normalizeDateString(m.date || m.createdAt);
        if (
          !matchesDimensionFilters(
            {
              date: dStr,
              category: 'Miscellaneous'
            },
            winStart,
            winEnd
          )
        ) {
          continue;
        }

        const amt = Number(m.amount || 0) || 0;
        if (m.entryType === 'credit') {
          totalMiscCredits += amt;
          continue; // Do not include credits inside expense ledger totals
        }

        totalMiscExpenses += amt;
        transactions.push({
          id: `msc_${m.id}`,
          sourceType: 'Miscellaneous',
          referenceNo: m.entryNumber,
          date: dStr,
          category: 'Miscellaneous',
          subCategory: m.category || 'General',
          partyName: m.enteredByName || 'Authorized User',
          description: m.description,
          itemNames: [],
          paymentStatus: 'N/A',
          receivedAmount: 0,
          pendingAmount: 0,
          amount: round2(amt)
        });
      }

      ebMatched.sort((a, b) => a.date.localeCompare(b.date));
      const ebOpeningReading = ebMatched.length > 0 ? ebMatched[0].openingReading : null;
      const ebClosingReading =
        ebMatched.length > 0 ? ebMatched[ebMatched.length - 1].closingReading : null;

      const safeIncome = round2(totalIncome);
      const safeReceived = round2(totalReceivedPayment);
      const safePending = round2(Math.max(0, safeIncome - safeReceived));
      const safePurchase = round2(
        rawMaterialPurchase + firewoodPurchase + chemicalPurchase + otherPurchase
      );
      const safeVehicle = round2(
        fuelVehicle + transportVehicle + maintenanceVehicle + otherVehicle
      );
      const safeEb = round2(totalEbExpenses);
      const safeMisc = round2(totalMiscExpenses);
      const safeTotalExpenses = round2(safePurchase + safeVehicle + safeEb + safeMisc);
      const safeNetProfit = round2(safeIncome - safeTotalExpenses);
      const safeProfitPct =
        safeIncome > 0 ? round2((safeNetProfit / safeIncome) * 100) : 0;
      const safeNetCashFlow = round2(safeReceived - safeTotalExpenses);

      const periodMetrics: DashboardPeriodMetrics = {
        totalIncome: safeIncome,
        totalReceivedPayment: safeReceived,
        pendingPayment: safePending,
        invoiceCount,
        totalPoAmount: round2(totalPoAmount),
        poCount,
        totalPurchaseSpending: safePurchase,
        purchaseBreakdown: {
          rawMaterial: round2(rawMaterialPurchase),
          firewood: round2(firewoodPurchase),
          chemical: round2(chemicalPurchase),
          other: round2(otherPurchase)
        },
        totalVehicleExpenses: safeVehicle,
        vehicleBreakdown: {
          fuel: round2(fuelVehicle),
          transportation: round2(transportVehicle),
          maintenance: round2(maintenanceVehicle),
          other: round2(otherVehicle)
        },
        totalEbExpenses: safeEb,
        ebUnitsConsumed: round2(totalEbUnits),
        ebOpeningReading,
        ebClosingReading,
        ebConfiguredRate: configuredRate,
        ebReadingsCount,
        totalMiscExpenses: safeMisc,
        totalMiscCredits: round2(totalMiscCredits),
        totalExpenses: safeTotalExpenses,
        netProfit: safeNetProfit,
        profitPercentage: safeProfitPct,
        netCashFlow: safeNetCashFlow
      };

      return { periodMetrics, transactions, ebMatched, vehicleMatched };
    };

    const currentRun = runWindow(resolved.startDate, resolved.endDate);
    const previousRun =
      prevStart && prevEnd ? runWindow(prevStart, prevEnd) : null;

    // Sort transactions newest first
    const sortedTransactions = [...currentRun.transactions].sort((a, b) =>
      b.date.localeCompare(a.date)
    );

    // EB consumption time-series
    const ebMap = new Map<string, EbChartPoint>();
    for (const r of currentRun.ebMatched) {
      const dStr = normalizeDateString(r.date || r.createdAt);
      if (!dStr) continue;
      const existing = ebMap.get(dStr) || {
        date: dStr,
        label: new Date(`${dStr}T00:00:00`).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short'
        }),
        unitsConsumed: 0,
        cost: 0
      };
      existing.unitsConsumed = round2(existing.unitsConsumed + (r.totalUnits || 0));
      existing.cost = round2(existing.cost + (r.totalCost || 0));
      ebMap.set(dStr, existing);
    }
    const ebChartSeries = Array.from(ebMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    // Vehicle expense time-series
    const vehMap = new Map<string, VehicleChartPoint>();
    for (const v of currentRun.vehicleMatched) {
      const dStr = normalizeDateString(v.tripDate || v.date || v.createdAt);
      if (!dStr) continue;
      const existing = vehMap.get(dStr) || {
        date: dStr,
        label: new Date(`${dStr}T00:00:00`).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short'
        }),
        fuel: 0,
        maintenance: 0,
        transportation: 0,
        other: 0,
        total: 0
      };
      const amt = Number(v.amountSpent || 0) || 0;
      const cat = v.expenseCategory || 'Fuel';
      if (cat === 'Fuel') existing.fuel = round2(existing.fuel + amt);
      else if (cat === 'Vehicle Maintenance') existing.maintenance = round2(existing.maintenance + amt);
      else if (cat === 'Transportation') existing.transportation = round2(existing.transportation + amt);
      else existing.other = round2(existing.other + amt);
      existing.total = round2(existing.total + amt);
      vehMap.set(dStr, existing);
    }
    const vehicleChartSeries = Array.from(vehMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    // Time-series builder across all granularities using filtered transactions
    const buildSeries = (granularity: ChartGranularity): TimeSeriesPoint[] => {
      const bucketMap = new Map<string, TimeSeriesPoint>();
      for (const tx of currentRun.transactions) {
        if (tx.category === 'Purchase Order') continue; // Do not plot POs on Income vs Expense chart
        const { key, label } = getBucketKeyAndLabel(tx.date, granularity);
        const point = bucketMap.get(key) || {
          key,
          label,
          income: 0,
          expenses: 0,
          profit: 0,
          receivedCash: 0
        };
        if (tx.category === 'Income') {
          point.income = round2(point.income + tx.amount);
          point.receivedCash = round2(point.receivedCash + tx.receivedAmount);
        } else {
          point.expenses = round2(point.expenses + tx.amount);
        }
        point.profit = round2(point.income - point.expenses);
        bucketMap.set(key, point);
      }
      return Array.from(bucketMap.values()).sort((a, b) => a.key.localeCompare(b.key));
    };

    const monthlySeries = buildSeries('monthly');

    return {
      metrics: currentRun.periodMetrics,
      previousMetrics: previousRun ? previousRun.periodMetrics : null,
      effectiveRange: {
        startDate: resolved.startDate,
        endDate: resolved.endDate,
        prevStartDate: prevStart,
        prevEndDate: prevEnd,
        label: resolved.label
      },
      transactions: sortedTransactions,
      ebChartSeries,
      vehicleChartSeries,
      monthlySeries,
      getIncomeExpenseSeries: buildSeries,
      filterOptions: {
        years: Array.from(yearsSet).sort().reverse(),
        suppliers: Array.from(suppliersSet).sort(),
        customers: Array.from(customersSet).sort(),
        poNumbers: Array.from(poNumbersSet).sort(),
        invoiceNumbers: Array.from(invoiceNumbersSet).sort(),
        items: Array.from(itemsSet).sort(),
        vehicles: Array.from(vehiclesSet).sort()
      }
    };
  }
}
