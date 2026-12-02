import React, { useMemo } from 'react';
import {
  Search,
  SlidersHorizontal,
  RotateCcw,
  X,
  IndianRupee,
  Inbox
} from 'lucide-react';
import { DashboardTransactionRow } from '../../../services/businessDashboardService';
import { useTableControls, TableColumnConfig } from '../../../hooks/useTableControls';
import {
  TableMaximizeWrapper,
  TableTotalsFooter
} from '../../../components/ui/TableMaximizeWrapper';
import { formatCurrency, formatDate } from '../../../utils/formatters';

interface DashboardTransactionTableProps {
  transactions: DashboardTransactionRow[];
  canRecordPayment: boolean;
  onRecordPaymentClick: (tx: DashboardTransactionRow) => void;
  onResetDashboardFilters: () => void;
}

const TRANSACTION_COLUMNS: TableColumnConfig<DashboardTransactionRow>[] = [
  { key: 'date', label: 'Date', type: 'date', getValue: (r) => r.date },
  { key: 'referenceNo', label: 'Ref No', type: 'text', getValue: (r) => r.referenceNo },
  { key: 'category', label: 'Category', type: 'text', getValue: (r) => r.category },
  { key: 'subCategory', label: 'Sub-Type', type: 'text', getValue: (r) => r.subCategory },
  { key: 'partyName', label: 'Party / Unit', type: 'text', getValue: (r) => r.partyName },
  { key: 'description', label: 'Details', type: 'text', getValue: (r) => r.description },
  {
    key: 'paymentStatus',
    label: 'Payment Status',
    type: 'text',
    getValue: (r) => r.paymentStatus
  },
  { key: 'receivedAmount', label: 'Received (₹)', type: 'number', getValue: (r) => r.receivedAmount },
  { key: 'pendingAmount', label: 'Pending (₹)', type: 'number', getValue: (r) => r.pendingAmount },
  { key: 'amount', label: 'Amount (₹)', type: 'number', getValue: (r) => r.amount }
];

export const DashboardTransactionTable: React.FC<DashboardTransactionTableProps> = ({
  transactions,
  canRecordPayment,
  onRecordPaymentClick,
  onResetDashboardFilters
}) => {
  const {
    searchQuery,
    setSearchQuery,
    searchColumn,
    setSearchColumn,
    showColumnFilters,
    setShowColumnFilters,
    columnFilters,
    setColumnFilters,
    sortField,
    handleSort,
    renderSortIcon,
    handleResetFilters,
    isAnyFilterActive,
    processedData,
    totalCount,
    filteredCount
  } = useTableControls(transactions, {
    columns: TRANSACTION_COLUMNS,
    defaultSortField: 'date',
    defaultSortDirection: 'desc'
  });

  const activeColFilterCount = useMemo(
    () => Object.values(columnFilters).filter((v) => String(v || '').trim() !== '').length,
    [columnFilters]
  );

  const totals = useMemo(() => {
    let billedIncome = 0;
    let totalExpenses = 0;
    let totalPo = 0;
    let totalReceived = 0;
    let totalPending = 0;

    for (const row of processedData) {
      if (row.category === 'Income') {
        billedIncome += row.amount;
        totalReceived += row.receivedAmount;
        totalPending += row.pendingAmount;
      } else if (row.category === 'Purchase Order') {
        totalPo += row.amount;
      } else {
        totalExpenses += row.amount;
      }
    }

    return {
      billedIncome,
      totalExpenses,
      totalPo,
      totalReceived,
      totalPending,
      netTotal: processedData.reduce((s, r) => s + r.amount, 0)
    };
  }, [processedData]);

  const categoryBadge = (cat: DashboardTransactionRow['category']) => {
    switch (cat) {
      case 'Income':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'Purchase Order':
        return 'bg-indigo-50 text-indigo-700 border-indigo-200';
      case 'Purchase':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'Vehicle':
        return 'bg-sky-50 text-sky-700 border-sky-200';
      case 'EB':
        return 'bg-yellow-50 text-yellow-800 border-yellow-200';
      case 'Miscellaneous':
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  const paymentBadge = (status: DashboardTransactionRow['paymentStatus']) => {
    if (status === 'Paid') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (status === 'Partial') return 'bg-amber-50 text-amber-700 border-amber-200';
    if (status === 'Unpaid') return 'bg-rose-50 text-rose-700 border-rose-200';
    return 'bg-slate-50 text-slate-400 border-slate-200';
  };

  return (
    <TableMaximizeWrapper
      title="Financial & Operational Transactions Ledger"
      badge={`${filteredCount} records`}
    >
      {/* Toolbar */}
      <div className="p-3 sm:p-4 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap flex-1 min-w-[260px]">
          <div className="flex items-center border border-slate-200 rounded-lg bg-slate-50 overflow-hidden h-9 flex-1 max-w-md">
            <select
              value={searchColumn}
              onChange={(e) => setSearchColumn(e.target.value)}
              className="h-full bg-slate-100 border-r border-slate-200 px-2.5 text-xs font-semibold text-slate-700 focus:outline-none"
            >
              <option value="ALL">ALL</option>
              {TRANSACTION_COLUMNS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
            <div className="relative flex-1 flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-400 ml-2.5 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search transactions..."
                className="w-full h-full px-2 text-xs bg-transparent text-slate-900 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="p-1 mr-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowColumnFilters((prev) => !prev)}
            className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
              showColumnFilters
                ? 'bg-[#EEF5FB] border-[#1F4E79]/40 text-[#1F4E79]'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Column Filters</span>
            <span className="bg-slate-500 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold">
              {activeColFilterCount}
            </span>
          </button>

          {isAnyFilterActive && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Table Filters</span>
            </button>
          )}
        </div>

        <div className="text-[11px] text-slate-500 font-medium">
          Income: <strong className="text-emerald-700">{formatCurrency(totals.billedIncome)}</strong> •{' '}
          Expenses: <strong className="text-rose-700">{formatCurrency(totals.totalExpenses)}</strong>
        </div>
      </div>

      {/* Scrollable Table Container */}
      <div data-table-scroll="true" className="overflow-auto max-h-[520px] relative">
        <table className="w-full text-left border-collapse border border-slate-300 text-xs">
          <thead>
            <tr className="bg-[#EEF5FB] text-[#1F4E79] uppercase tracking-wider font-bold text-[11px] border-b-2 border-slate-300 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
              {TRANSACTION_COLUMNS.map((col) => {
                const isNum = col.type === 'number';
                const isCenter = col.key === 'paymentStatus';
                const isSorted = sortField === col.key;
                return (
                  <th
                    key={col.key}
                    onClick={() => handleSort(col.key)}
                    className={`sticky top-0 z-20 px-3 py-2.5 border-r border-b-2 border-slate-300 select-none cursor-pointer whitespace-nowrap hover:bg-[#DCE9F5] ${
                      isSorted ? 'bg-[#DCE9F5] text-[#1F4E79]' : 'bg-[#EEF5FB] text-[#1F4E79]'
                    } ${isNum ? 'text-right' : isCenter ? 'text-center' : 'text-left'}`}
                  >
                    <div
                      className={`inline-flex items-center gap-1 ${
                        isNum ? 'justify-end w-full' : isCenter ? 'justify-center w-full' : ''
                      }`}
                    >
                      <span>{col.label}</span>
                      {renderSortIcon(col.key)}
                    </div>
                  </th>
                );
              })}
              <th className="sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79] border-b-2 border-slate-300 px-3 py-2.5 min-w-[130px] pr-12 text-center whitespace-nowrap">
                Actions
              </th>
            </tr>

            {showColumnFilters && (
              <tr className="bg-[#F5F9FD] border-b-2 border-slate-300">
                {TRANSACTION_COLUMNS.map((col) => (
                  <th
                    key={`flt_${col.key}`}
                    className="sticky top-[41px] z-20 bg-[#F5F9FD] border-r border-b-2 border-slate-300 p-1.5"
                  >
                    <input
                      type="text"
                      value={columnFilters[col.key] || ''}
                      onChange={(e) =>
                        setColumnFilters((prev) => ({
                          ...prev,
                          [col.key]: e.target.value
                        }))
                      }
                      placeholder={`Filter ${col.label}...`}
                      className={`w-full bg-white border border-slate-200 rounded-md h-7 px-2 text-[11px] font-normal text-slate-900 focus:ring-1 focus:ring-slate-900 focus:outline-none ${
                        col.type === 'number'
                          ? 'text-right'
                          : col.key === 'paymentStatus'
                          ? 'text-center'
                          : 'text-left'
                      }`}
                    />
                  </th>
                ))}
                <th className="sticky top-[41px] z-20 bg-[#F5F9FD] border-b-2 border-slate-300 p-1.5 text-center">
                  {activeColFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setColumnFilters({})}
                      className="text-[11px] font-semibold text-[#1F4E79] hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </th>
              </tr>
            )}
          </thead>

          <tbody className="divide-y divide-slate-200 bg-white">
            {processedData.length === 0 ? (
              <tr>
                <td colSpan={TRANSACTION_COLUMNS.length + 1} className="py-12 px-6 text-center">
                  <div className="flex flex-col items-center justify-center max-w-md mx-auto">
                    <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
                      <Inbox className="w-5 h-5" />
                    </div>
                    <p className="text-sm font-bold text-slate-800">
                      No matching financial or operational records
                    </p>
                    <p className="text-xs text-slate-500 mt-1 mb-4">
                      Try clearing your table search or switching the business dashboard date range / filters.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        handleResetFilters();
                        onResetDashboardFilters();
                      }}
                      className="px-4 py-2 rounded-lg bg-[#1F4E79] hover:bg-[#163A5C] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset All Filters</span>
                    </button>
                  </div>
                </td>
              </tr>
            ) : (
              processedData.map((row) => {
                const showPayBtn =
                  canRecordPayment &&
                  row.category === 'Income' &&
                  row.pendingAmount > 0.01 &&
                  row.rawRecord;

                return (
                  <tr key={row.id} className="hover:bg-slate-50/90 transition-colors">
                    <td className="px-3 py-2 border-r border-b border-slate-200 whitespace-nowrap font-mono text-[11px] text-slate-700">
                      {formatDate(row.date)}
                    </td>
                    <td className="px-3 py-2 border-r border-b border-slate-200 whitespace-nowrap font-bold text-[#1F4E79]">
                      {row.referenceNo}
                    </td>
                    <td className="px-3 py-2 border-r border-b border-slate-200 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${categoryBadge(
                          row.category
                        )}`}
                      >
                        {row.category}
                      </span>
                    </td>
                    <td className="px-3 py-2 border-r border-b border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                      {row.subCategory}
                    </td>
                    <td className="px-3 py-2 border-r border-b border-slate-200 max-w-[200px] truncate text-slate-800 font-medium">
                      {row.partyName}
                    </td>
                    <td
                      className="px-3 py-2 border-r border-b border-slate-200 max-w-[280px] truncate text-slate-600"
                      title={row.description}
                    >
                      {row.description}
                    </td>
                    <td className="px-3 py-2 border-r border-b border-slate-200 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${paymentBadge(
                          row.paymentStatus
                        )}`}
                      >
                        {row.paymentStatus}
                      </span>
                    </td>
                    <td className="px-3 py-2 border-r border-b border-slate-200 text-right font-mono whitespace-nowrap text-emerald-700">
                      {row.category === 'Income' ? formatCurrency(row.receivedAmount) : '—'}
                    </td>
                    <td className="px-3 py-2 border-r border-b border-slate-200 text-right font-mono whitespace-nowrap text-rose-700">
                      {row.category === 'Income' ? formatCurrency(row.pendingAmount) : '—'}
                    </td>
                    <td className="px-3 py-2 border-r border-b border-slate-200 text-right font-mono font-bold whitespace-nowrap text-slate-900">
                      {formatCurrency(row.amount)}
                    </td>
                    <td className="px-3 py-2 border-b border-slate-200 text-center whitespace-nowrap">
                      {showPayBtn ? (
                        <button
                          type="button"
                          onClick={() => onRecordPaymentClick(row)}
                          className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <IndianRupee className="w-3 h-3" />
                          <span>Record Payment</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>

          <TableTotalsFooter
            cells={[
              { colSpan: 7, label: `TOTAL (${filteredCount} records)`, align: 'left' },
              { currency: totals.totalReceived, isTotal: true, align: 'right' },
              { currency: totals.totalPending, isTotal: true, align: 'right' },
              { currency: totals.netTotal, isTotal: true, align: 'right' },
              { align: 'center' }
            ]}
          />
        </table>
      </div>

      {/* Continuous Scroll Footer Info */}
      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>
          Showing all <strong>{filteredCount}</strong> records in one stretch (filtered from{' '}
          <strong>{totalCount}</strong> total)
        </span>
        <span>
          PO Pipeline Total (non-income): <strong>{formatCurrency(totals.totalPo)}</strong>
        </span>
      </div>
    </TableMaximizeWrapper>
  );
};
