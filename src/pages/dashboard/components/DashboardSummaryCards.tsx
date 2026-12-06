import React from 'react';
import {
  IndianRupee,
  TrendingUp,
  TrendingDown,
  Wallet,
  ClipboardList,
  ShoppingBag,
  Truck,
  Zap,
  Receipt
} from 'lucide-react';
import { DashboardPeriodMetrics } from '../../../services/businessDashboardService';
import { formatCurrency } from '../../../utils/formatters';

interface DashboardSummaryCardsProps {
  metrics: DashboardPeriodMetrics;
  previousMetrics: DashboardPeriodMetrics | null;
  periodLabel: string;
}

interface CardSpec {
  id: string;
  label: string;
  value: number;
  prevValue: number | null;
  subtitle: string;
  icon: React.ReactNode;
  accentBg: string;
  accentText: string;
  positiveWhenUp: boolean;
}

function getComparisonDelta(current: number, prev: number | null) {
  if (prev === null || prev === undefined) return null;
  if (prev === 0 && current === 0) return { pct: 0, dir: 'flat' as const, label: '0.0% vs prev' };
  if (prev === 0) return { pct: 100, dir: 'up' as const, label: 'New vs ₹0 prev' };
  const pct = Math.round(((current - prev) / Math.abs(prev)) * 1000) / 10;
  const dir = pct > 0.05 ? ('up' as const) : pct < -0.05 ? ('down' as const) : ('flat' as const);
  const sign = pct > 0 ? '+' : '';
  return { pct, dir, label: `${sign}${pct}% vs prev` };
}

export const DashboardSummaryCards: React.FC<DashboardSummaryCardsProps> = ({
  metrics,
  previousMetrics,
  periodLabel
}) => {
  const cards: CardSpec[] = [
    {
      id: 'income',
      label: 'Total Income',
      value: metrics.totalIncome,
      prevValue: previousMetrics ? previousMetrics.totalIncome : null,
      subtitle: `${metrics.invoiceCount} finalized invoice(s) • Cash recd: ${formatCurrency(metrics.totalReceivedPayment)}`,
      icon: <IndianRupee className="w-4 h-4" />,
      accentBg: 'bg-emerald-50 border-emerald-200/80',
      accentText: 'text-emerald-700',
      positiveWhenUp: true
    },
    {
      id: 'expenses',
      label: 'Total Expenses',
      value: metrics.totalExpenses,
      prevValue: previousMetrics ? previousMetrics.totalExpenses : null,
      subtitle: 'Purchases + Vehicle + EB + Misc',
      icon: <Wallet className="w-4 h-4" />,
      accentBg: 'bg-rose-50 border-rose-200/80',
      accentText: 'text-rose-700',
      positiveWhenUp: false
    },
    {
      id: 'profit',
      label: 'Net Profit',
      value: metrics.netProfit,
      prevValue: previousMetrics ? previousMetrics.netProfit : null,
      subtitle: `Margin: ${metrics.profitPercentage}% of billed income`,
      icon: <TrendingUp className="w-4 h-4" />,
      accentBg:
        metrics.netProfit >= 0
          ? 'bg-blue-50 border-blue-200/80'
          : 'bg-rose-50 border-rose-200/80',
      accentText: metrics.netProfit >= 0 ? 'text-[#1F4E79]' : 'text-rose-700',
      positiveWhenUp: true
    },
    {
      id: 'po',
      label: 'Total Purchase Order Amount',
      value: metrics.totalPoAmount,
      prevValue: previousMetrics ? previousMetrics.totalPoAmount : null,
      subtitle: `${metrics.poCount} active PO(s) • Pipeline only (excl. from income)`,
      icon: <ClipboardList className="w-4 h-4" />,
      accentBg: 'bg-indigo-50 border-indigo-200/80',
      accentText: 'text-indigo-700',
      positiveWhenUp: true
    },
    {
      id: 'purchases',
      label: 'Total Purchase Spending',
      value: metrics.totalPurchaseSpending,
      prevValue: previousMetrics ? previousMetrics.totalPurchaseSpending : null,
      subtitle: `Raw ${formatCurrency(metrics.purchaseBreakdown.rawMaterial)} • Wood ${formatCurrency(metrics.purchaseBreakdown.firewood)}`,
      icon: <ShoppingBag className="w-4 h-4" />,
      accentBg: 'bg-amber-50 border-amber-200/80',
      accentText: 'text-amber-700',
      positiveWhenUp: false
    },
    {
      id: 'vehicle',
      label: 'Vehicle Expenses',
      value: metrics.totalVehicleExpenses,
      prevValue: previousMetrics ? previousMetrics.totalVehicleExpenses : null,
      subtitle: `Fuel ${formatCurrency(metrics.vehicleBreakdown.fuel)} • Maint ${formatCurrency(metrics.vehicleBreakdown.maintenance)}`,
      icon: <Truck className="w-4 h-4" />,
      accentBg: 'bg-sky-50 border-sky-200/80',
      accentText: 'text-sky-700',
      positiveWhenUp: false
    },
    {
      id: 'eb',
      label: 'EB Expenses',
      value: metrics.totalEbExpenses,
      prevValue: previousMetrics ? previousMetrics.totalEbExpenses : null,
      subtitle: `${metrics.ebUnitsConsumed.toLocaleString('en-IN')} kWh @ ₹${metrics.ebConfiguredRate}/unit`,
      icon: <Zap className="w-4 h-4" />,
      accentBg: 'bg-yellow-50 border-yellow-200/80',
      accentText: 'text-yellow-700',
      positiveWhenUp: false
    },
    {
      id: 'misc',
      label: 'Miscellaneous Expenses',
      value: metrics.totalMiscExpenses,
      prevValue: previousMetrics ? previousMetrics.totalMiscExpenses : null,
      subtitle:
        metrics.totalMiscCredits > 0
          ? `Excludes ${formatCurrency(metrics.totalMiscCredits)} misc credits`
          : 'Other operational expenses',
      icon: <Receipt className="w-4 h-4" />,
      accentBg: 'bg-slate-100 border-slate-200',
      accentText: 'text-slate-700',
      positiveWhenUp: false
    }
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((card) => {
        const comp = getComparisonDelta(card.value, card.prevValue);
        const isGood =
          comp &&
          (comp.dir === 'flat'
            ? null
            : card.positiveWhenUp
            ? comp.dir === 'up'
            : comp.dir === 'down');

        return (
          <div
            key={card.id}
            className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.04)] p-4 flex flex-col justify-between transition hover:border-slate-300"
          >
            <div>
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
                    {card.label}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5 truncate">{periodLabel}</div>
                </div>
                <div
                  className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${card.accentBg} ${card.accentText}`}
                >
                  {card.icon}
                </div>
              </div>

              <div className="flex items-baseline justify-between gap-2 flex-wrap">
                <span
                  className={`text-xl sm:text-2xl font-extrabold tracking-tight ${
                    card.id === 'profit' && card.value < 0 ? 'text-rose-600' : 'text-slate-900'
                  }`}
                >
                  {formatCurrency(card.value)}
                </span>

                {comp ? (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      isGood === null
                        ? 'bg-slate-50 text-slate-600 border-slate-200'
                        : isGood
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}
                  >
                    {comp.dir === 'up' && <TrendingUp className="w-3 h-3" />}
                    {comp.dir === 'down' && <TrendingDown className="w-3 h-3" />}
                    <span>{comp.label}</span>
                  </span>
                ) : (
                  <span className="text-[10px] font-medium text-slate-400">No prev window</span>
                )}
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
              <span className="truncate" title={card.subtitle}>
                {card.subtitle}
              </span>
              {card.prevValue !== null && (
                <span className="text-[10px] font-mono text-slate-400 shrink-0">
                  Prev: {formatCurrency(card.prevValue)}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
