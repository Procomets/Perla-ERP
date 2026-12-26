import React, { useState } from 'react';
import {
  Calendar,
  Filter,
  RotateCcw,
  Check,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import {
  DashboardFilterState,
  DatePreset,
  ExpenseCategoryFilter,
  resolveDateRangeFromPreset
} from '../../../services/businessDashboardService';
import { InvoicePaymentStatus } from '../../../types/invoice';
import { SearchableSelect } from '../../inward/components/SearchableSelect';

interface DashboardFiltersProps {
  draftFilters: DashboardFilterState;
  appliedFilters: DashboardFilterState;
  filterOptions: {
    years: string[];
    suppliers: string[];
    customers: string[];
    poNumbers: string[];
    invoiceNumbers: string[];
    items: string[];
    vehicles: string[];
  };
  onDraftChange: (next: DashboardFilterState) => void;
  onSelectPresetImmediate: (next: DashboardFilterState) => void;
  onApplyFilters: () => void;
  onResetFilters: () => void;
}

const DATE_PRESETS: Array<{ id: DatePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'this_week', label: 'This Week' },
  { id: 'last_week', label: 'Last Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'last_3_months', label: 'Last 3 Months' },
  { id: 'last_6_months', label: 'Last 6 Months' },
  { id: 'this_year', label: 'This Year' },
  { id: 'last_year', label: 'Last Year' },
  { id: 'custom', label: 'Custom Date Range' }
];

const MONTHS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' }
];

export const DashboardFilters: React.FC<DashboardFiltersProps> = ({
  draftFilters,
  appliedFilters,
  filterOptions,
  onDraftChange,
  onSelectPresetImmediate,
  onApplyFilters,
  onResetFilters
}) => {
  const [showAdvanced, setShowAdvanced] = useState(true);

  const hasPendingChanges = JSON.stringify(draftFilters) !== JSON.stringify(appliedFilters);

  const activeAdvancedCount = [
    appliedFilters.expenseCategory !== 'ALL',
    appliedFilters.purchaseType !== 'ALL',
    appliedFilters.supplier !== 'ALL',
    appliedFilters.customer !== 'ALL',
    Boolean(appliedFilters.poNumber.trim()),
    Boolean(appliedFilters.invoiceNumber.trim()),
    appliedFilters.itemChemical !== 'ALL',
    appliedFilters.vehicle !== 'ALL',
    appliedFilters.paymentStatus !== 'ALL',
    Boolean(appliedFilters.month),
    Boolean(appliedFilters.year)
  ].filter(Boolean).length;

  const handlePresetClick = (preset: DatePreset) => {
    if (preset === 'custom') {
      onDraftChange({
        ...draftFilters,
        datePreset: 'custom',
        month: '',
        year: ''
      });
      setShowAdvanced(true);
      return;
    }
    const { startDate, endDate } = resolveDateRangeFromPreset(preset);
    const next: DashboardFilterState = {
      ...draftFilters,
      datePreset: preset,
      startDate,
      endDate,
      month: '',
      year: ''
    };
    onSelectPresetImmediate(next);
  };

  const handleMonthYearChange = (nextMonth: string, nextYear: string) => {
    const resolvedYear = nextYear || String(new Date().getFullYear());
    const { startDate, endDate } = resolveDateRangeFromPreset(
      'custom',
      '',
      '',
      nextMonth,
      nextMonth ? resolvedYear : nextYear
    );
    onDraftChange({
      ...draftFilters,
      datePreset: 'custom',
      month: nextMonth,
      year: nextMonth ? resolvedYear : nextYear,
      startDate,
      endDate
    });
  };

  const selectClass =
    'w-full h-9 px-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#1F4E79] focus:border-[#1F4E79]';

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.04)] p-4 sm:p-5 space-y-4 print:hidden">
      {/* Top Row: Title + Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#EEF5FB] text-[#1F4E79] flex items-center justify-center">
            <Filter className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Business Filters</h2>
            <p className="text-[11px] text-slate-500">
              All summary cards, 7 charts, transaction tables, and exports update together
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="h-8 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span>Detailed Filters</span>
            {activeAdvancedCount > 0 && (
              <span className="w-4 h-4 rounded-full bg-[#1F4E79] text-white text-[10px] font-bold flex items-center justify-center">
                {activeAdvancedCount}
              </span>
            )}
            {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={onResetFilters}
            className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Filters</span>
          </button>

          <button
            type="button"
            onClick={onApplyFilters}
            className={`h-8 px-3.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
              hasPendingChanges
                ? 'bg-[#1F4E79] hover:bg-[#163A5C] text-white shadow-sm'
                : 'bg-slate-900 hover:bg-slate-800 text-white'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
            <span>{hasPendingChanges ? 'Apply Filters*' : 'Apply Filters'}</span>
          </button>
        </div>
      </div>

      {/* Quick Date Preset Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-semibold text-slate-400 mr-1 inline-flex items-center gap-1">
          <Calendar className="w-3.5 h-3.5" /> Period:
        </span>
        {DATE_PRESETS.map((p) => {
          const active = draftFilters.datePreset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => handlePresetClick(p.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                active
                  ? 'bg-[#1F4E79] text-white border-[#1F4E79] shadow-2xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Individual & Multi-Criteria Filter Grid */}
      {showAdvanced && (
        <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Start Date
            </label>
            <input
              type="date"
              value={draftFilters.startDate}
              onChange={(e) =>
                onDraftChange({
                  ...draftFilters,
                  datePreset: 'custom',
                  month: '',
                  year: '',
                  startDate: e.target.value
                })
              }
              className={selectClass}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              End Date
            </label>
            <input
              type="date"
              value={draftFilters.endDate}
              onChange={(e) =>
                onDraftChange({
                  ...draftFilters,
                  datePreset: 'custom',
                  month: '',
                  year: '',
                  endDate: e.target.value
                })
              }
              className={selectClass}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Month
            </label>
            <select
              value={draftFilters.month}
              onChange={(e) => handleMonthYearChange(e.target.value, draftFilters.year)}
              className={selectClass}
            >
              <option value="">All Months</option>
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Year
            </label>
            <select
              value={draftFilters.year}
              onChange={(e) => handleMonthYearChange(draftFilters.month, e.target.value)}
              className={selectClass}
            >
              <option value="">All Years</option>
              {Array.from(new Set([String(new Date().getFullYear()), ...filterOptions.years])).map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Expense Category
            </label>
            <select
              value={draftFilters.expenseCategory}
              onChange={(e) =>
                onDraftChange({
                  ...draftFilters,
                  expenseCategory: e.target.value as ExpenseCategoryFilter
                })
              }
              className={selectClass}
            >
              <option value="ALL">All Categories</option>
              <option value="Purchase">Purchase Spending</option>
              <option value="Vehicle">Vehicle Expenses</option>
              <option value="EB">EB Expenses</option>
              <option value="Miscellaneous">Miscellaneous Expenses</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Purchase Type
            </label>
            <select
              value={draftFilters.purchaseType}
              onChange={(e) =>
                onDraftChange({
                  ...draftFilters,
                  purchaseType: e.target.value
                })
              }
              className={selectClass}
            >
              <option value="ALL">All Purchase Types</option>
              <option value="Raw Material">Raw Material</option>
              <option value="Firewood">Firewood</option>
              <option value="Chemical">Chemical</option>
              <option value="Packaging">Packaging</option>
              <option value="General">General</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Supplier
            </label>
            <SearchableSelect
              value={draftFilters.supplier}
              placeholder="All Suppliers"
              searchPlaceholder="Search supplier..."
              groups={[
                {
                  options: [
                    { id: 'ALL', primaryText: 'All Suppliers' },
                    ...filterOptions.suppliers.map((s) => ({ id: s, primaryText: s }))
                  ]
                }
              ]}
              onSelect={(opt) => onDraftChange({ ...draftFilters, supplier: opt.id })}
              onClear={() => onDraftChange({ ...draftFilters, supplier: 'ALL' })}
              dropdownWidth="wide"
              triggerClassName={selectClass}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Customer / Company
            </label>
            <SearchableSelect
              value={draftFilters.customer}
              placeholder="All Customers"
              searchPlaceholder="Search customer company..."
              groups={[
                {
                  options: [
                    { id: 'ALL', primaryText: 'All Customers' },
                    ...filterOptions.customers.map((c) => ({ id: c, primaryText: c }))
                  ]
                }
              ]}
              onSelect={(opt) => onDraftChange({ ...draftFilters, customer: opt.id })}
              onClear={() => onDraftChange({ ...draftFilters, customer: 'ALL' })}
              dropdownWidth="wide"
              triggerClassName={selectClass}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Purchase Order No
            </label>
            <input
              type="text"
              list="dash-po-list"
              value={draftFilters.poNumber}
              onChange={(e) => onDraftChange({ ...draftFilters, poNumber: e.target.value })}
              placeholder="e.g. PO-2026-..."
              className={selectClass}
            />
            <datalist id="dash-po-list">
              {filterOptions.poNumbers.map((po) => (
                <option key={po} value={po} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Invoice Number
            </label>
            <input
              type="text"
              list="dash-inv-list"
              value={draftFilters.invoiceNumber}
              onChange={(e) => onDraftChange({ ...draftFilters, invoiceNumber: e.target.value })}
              placeholder="e.g. PTP/2026-27/..."
              className={selectClass}
            />
            <datalist id="dash-inv-list">
              {filterOptions.invoiceNumbers.map((inv) => (
                <option key={inv} value={inv} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Item / Chemical
            </label>
            <select
              value={draftFilters.itemChemical}
              onChange={(e) => onDraftChange({ ...draftFilters, itemChemical: e.target.value })}
              className={selectClass}
            >
              <option value="ALL">All Items / Chemicals</option>
              {filterOptions.items.map((it) => (
                <option key={it} value={it}>
                  {it}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Vehicle
            </label>
            <select
              value={draftFilters.vehicle}
              onChange={(e) => onDraftChange({ ...draftFilters, vehicle: e.target.value })}
              className={selectClass}
            >
              <option value="ALL">All Vehicles</option>
              {filterOptions.vehicles.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Payment Status
            </label>
            <select
              value={draftFilters.paymentStatus}
              onChange={(e) =>
                onDraftChange({
                  ...draftFilters,
                  paymentStatus: e.target.value as 'ALL' | InvoicePaymentStatus
                })
              }
              className={selectClass}
            >
              <option value="ALL">All Payment Statuses</option>
              <option value="Paid">Paid</option>
              <option value="Partial">Partial</option>
              <option value="Unpaid">Unpaid</option>
            </select>
          </div>
        </div>
      )}
    </div>
  );
};
