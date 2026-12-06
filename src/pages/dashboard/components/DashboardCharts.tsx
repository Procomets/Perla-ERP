import React, { useState } from 'react';
import {
  ChartGranularity,
  DashboardPeriodMetrics,
  EbChartPoint,
  TimeSeriesPoint,
  VehicleChartPoint
} from '../../../services/businessDashboardService';
import { formatCurrency } from '../../../utils/formatters';

interface DashboardChartsProps {
  metrics: DashboardPeriodMetrics;
  granularity: ChartGranularity;
  onGranularityChange: (g: ChartGranularity) => void;
  incomeExpenseSeries: TimeSeriesPoint[];
  monthlySeries: TimeSeriesPoint[];
  ebChartSeries: EbChartPoint[];
  vehicleChartSeries: VehicleChartPoint[];
}

function formatCompactInr(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

const EmptyChartState: React.FC<{ label: string }> = ({ label }) => (
  <div className="h-[230px] flex flex-col items-center justify-center text-center bg-slate-50/70 rounded-xl border border-dashed border-slate-200 px-4">
    <p className="text-xs font-semibold text-slate-500">No data recorded for {label}</p>
    <p className="text-[11px] text-slate-400 mt-1">
      Adjust the date range or filters to inspect historical periods.
    </p>
  </div>
);

function buildLinePath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  return points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
}

export const DashboardCharts: React.FC<DashboardChartsProps> = ({
  metrics,
  granularity,
  onGranularityChange,
  incomeExpenseSeries,
  monthlySeries,
  ebChartSeries,
  vehicleChartSeries
}) => {
  const [hoveredLineIdx, setHoveredLineIdx] = useState<number | null>(null);
  const [hoveredProfitIdx, setHoveredProfitIdx] = useState<number | null>(null);
  const [hoveredPieKey, setHoveredPieKey] = useState<string | null>(null);
  const [hoveredMonthlyIdx, setHoveredMonthlyIdx] = useState<number | null>(null);
  const [hoveredEbIdx, setHoveredEbIdx] = useState<number | null>(null);
  const [hoveredVehIdx, setHoveredVehIdx] = useState<number | null>(null);

  // Dimensions shared across cartesian SVG charts
  const W = 620;
  const H = 230;
  const padL = 58;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  // 1. Income vs Expense Line Chart data preparation
  const ieMax = Math.max(
    100,
    ...incomeExpenseSeries.map((d) => Math.max(d.income, d.expenses))
  );
  const iePointsIncome = incomeExpenseSeries.map((d, i) => {
    const x =
      incomeExpenseSeries.length === 1
        ? padL + plotW / 2
        : padL + (i / (incomeExpenseSeries.length - 1)) * plotW;
    const y = padT + plotH - (d.income / ieMax) * plotH;
    return { x, y, item: d };
  });
  const iePointsExpense = incomeExpenseSeries.map((d, i) => {
    const x =
      incomeExpenseSeries.length === 1
        ? padL + plotW / 2
        : padL + (i / (incomeExpenseSeries.length - 1)) * plotW;
    const y = padT + plotH - (d.expenses / ieMax) * plotH;
    return { x, y, item: d };
  });

  // 2. Profit Trend Chart preparation
  const profits = incomeExpenseSeries.map((d) => d.profit);
  const pMaxRaw = profits.length ? Math.max(...profits, 0) : 100;
  const pMinRaw = profits.length ? Math.min(...profits, 0) : 0;
  const pSpan = Math.max(100, pMaxRaw - pMinRaw);
  const profitZeroY = padT + ((pMaxRaw - 0) / pSpan) * plotH;
  const profitPoints = incomeExpenseSeries.map((d, i) => {
    const x =
      incomeExpenseSeries.length === 1
        ? padL + plotW / 2
        : padL + (i / (incomeExpenseSeries.length - 1)) * plotW;
    const y = padT + ((pMaxRaw - d.profit) / pSpan) * plotH;
    return { x, y, item: d };
  });
  const profitAreaPath =
    profitPoints.length > 0
      ? `${buildLinePath(profitPoints)} L ${profitPoints[profitPoints.length - 1].x.toFixed(1)} ${profitZeroY.toFixed(1)} L ${profitPoints[0].x.toFixed(1)} ${profitZeroY.toFixed(1)} Z`
      : '';

  // 3. Expense Breakdown Donut Chart preparation
  const expenseSlices = [
    {
      key: 'purchase',
      label: 'Purchase Spending',
      value: metrics.totalPurchaseSpending,
      color: '#D97706'
    },
    {
      key: 'vehicle',
      label: 'Vehicle Expenses',
      value: metrics.totalVehicleExpenses,
      color: '#0284C7'
    },
    {
      key: 'eb',
      label: 'EB Expenses',
      value: metrics.totalEbExpenses,
      color: '#EAB308'
    },
    {
      key: 'misc',
      label: 'Miscellaneous',
      value: metrics.totalMiscExpenses,
      color: '#64748B'
    }
  ];
  const totalExpSum = expenseSlices.reduce((s, sl) => s + sl.value, 0);

  // 4. Purchase Spending Bar Chart
  const purchaseBars = [
    { label: 'Raw Material', value: metrics.purchaseBreakdown.rawMaterial, color: '#1F4E79' },
    { label: 'Firewood', value: metrics.purchaseBreakdown.firewood, color: '#B45309' },
    { label: 'Chemical', value: metrics.purchaseBreakdown.chemical, color: '#0F766E' },
    { label: 'Other', value: metrics.purchaseBreakdown.other, color: '#64748B' }
  ];
  const purchaseBarMax = Math.max(100, ...purchaseBars.map((b) => b.value));

  // 5. Monthly Income & Expense Bar Chart
  const monthlyMax = Math.max(
    100,
    ...monthlySeries.map((m) => Math.max(m.income, m.expenses))
  );

  // 6. EB Consumption Chart
  const ebUnitMax = Math.max(10, ...ebChartSeries.map((e) => e.unitsConsumed));
  const ebCostMax = Math.max(100, ...ebChartSeries.map((e) => e.cost));

  // 7. Vehicle Expense Chart
  const vehMax = Math.max(100, ...vehicleChartSeries.map((v) => v.total));

  return (
    <div className="space-y-6">
      {/* Row 1: Chart 1 (Income vs Expense Line) & Chart 2 (Profit Trend) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* 1. Income vs Expense Line Chart */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.04)] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Income vs Expense Trend</h3>
              <p className="text-[11px] text-slate-500">Billed invoice income vs recorded expenses</p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 print:hidden">
              {(['daily', 'weekly', 'monthly', 'yearly'] as ChartGranularity[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => onGranularityChange(g)}
                  className={`px-2 py-1 text-[10px] font-bold uppercase rounded-md cursor-pointer transition ${
                    granularity === g
                      ? 'bg-[#1F4E79] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          {incomeExpenseSeries.length === 0 ? (
            <EmptyChartState label="Income vs Expense trend" />
          ) : (
            <div className="relative">
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[230px] overflow-visible">
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = padT + plotH * (1 - t);
                  const tickVal = ieMax * t;
                  return (
                    <g key={t}>
                      <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                      <text x={padL - 8} y={y + 3} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
                        {formatCompactInr(tickVal)}
                      </text>
                    </g>
                  );
                })}

                <path
                  d={buildLinePath(iePointsIncome)}
                  fill="none"
                  stroke="#059669"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d={buildLinePath(iePointsExpense)}
                  fill="none"
                  stroke="#E11D48"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {iePointsIncome.map((pt, idx) => {
                  const ePt = iePointsExpense[idx];
                  const showLabel =
                    incomeExpenseSeries.length <= 8 ||
                    idx % Math.ceil(incomeExpenseSeries.length / 7) === 0 ||
                    idx === incomeExpenseSeries.length - 1;
                  return (
                    <g
                      key={pt.item.key}
                      onMouseEnter={() => setHoveredLineIdx(idx)}
                      onMouseLeave={() => setHoveredLineIdx(null)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={pt.x - 14}
                        y={padT}
                        width={28}
                        height={plotH}
                        fill="transparent"
                      />
                      <circle cx={pt.x} cy={pt.y} r={hoveredLineIdx === idx ? 5 : 3.2} fill="#059669" stroke="#fff" strokeWidth="1.5" />
                      <circle cx={ePt.x} cy={ePt.y} r={hoveredLineIdx === idx ? 5 : 3.2} fill="#E11D48" stroke="#fff" strokeWidth="1.5" />
                      {showLabel && (
                        <text x={pt.x} y={H - 10} textAnchor="middle" className="fill-slate-500 text-[9px]">
                          {pt.item.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>

              {hoveredLineIdx !== null && incomeExpenseSeries[hoveredLineIdx] && (
                <div className="mt-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] flex flex-wrap items-center justify-between gap-3">
                  <span className="font-bold">{incomeExpenseSeries[hoveredLineIdx].label}</span>
                  <span className="text-emerald-300">
                    Income: {formatCurrency(incomeExpenseSeries[hoveredLineIdx].income)}
                  </span>
                  <span className="text-rose-300">
                    Expenses: {formatCurrency(incomeExpenseSeries[hoveredLineIdx].expenses)}
                  </span>
                  <span className="text-sky-300">
                    Cash Recd: {formatCurrency(incomeExpenseSeries[hoveredLineIdx].receivedCash)}
                  </span>
                </div>
              )}

              <div className="flex items-center gap-4 mt-2 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" /> Billed Income
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-600" /> Total Expenses
                </span>
              </div>
            </div>
          )}
        </div>

        {/* 2. Profit Trend Chart */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.04)] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Profit Trend ({granularity})</h3>
              <p className="text-[11px] text-slate-500">Recognized income minus total expenses over time</p>
            </div>
            <span
              className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                metrics.netProfit >= 0
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-rose-50 text-rose-700'
              }`}
            >
              Margin {metrics.profitPercentage}%
            </span>
          </div>

          {profitPoints.length === 0 ? (
            <EmptyChartState label="Profit trend" />
          ) : (
            <div>
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[230px] overflow-visible">
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = padT + plotH * (1 - t);
                  const val = pMinRaw + pSpan * t;
                  return (
                    <g key={t}>
                      <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                      <text x={padL - 8} y={y + 3} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
                        {formatCompactInr(val)}
                      </text>
                    </g>
                  );
                })}
                {/* Zero baseline */}
                <line
                  x1={padL}
                  y1={profitZeroY}
                  x2={W - padR}
                  y2={profitZeroY}
                  stroke="#94A3B8"
                  strokeWidth="1.2"
                />

                {profitAreaPath && (
                  <path d={profitAreaPath} fill="rgba(31, 78, 121, 0.12)" />
                )}
                <path
                  d={buildLinePath(profitPoints)}
                  fill="none"
                  stroke="#1F4E79"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {profitPoints.map((pt, idx) => {
                  const showLabel =
                    profitPoints.length <= 8 ||
                    idx % Math.ceil(profitPoints.length / 7) === 0 ||
                    idx === profitPoints.length - 1;
                  return (
                    <g
                      key={pt.item.key}
                      onMouseEnter={() => setHoveredProfitIdx(idx)}
                      onMouseLeave={() => setHoveredProfitIdx(null)}
                      className="cursor-pointer"
                    >
                      <rect x={pt.x - 14} y={padT} width={28} height={plotH} fill="transparent" />
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={hoveredProfitIdx === idx ? 5 : 3.5}
                        fill={pt.item.profit >= 0 ? '#1F4E79' : '#E11D48'}
                        stroke="#fff"
                        strokeWidth="1.5"
                      />
                      {showLabel && (
                        <text x={pt.x} y={H - 10} textAnchor="middle" className="fill-slate-500 text-[9px]">
                          {pt.item.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>

              {hoveredProfitIdx !== null && incomeExpenseSeries[hoveredProfitIdx] && (
                <div className="mt-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] flex items-center justify-between gap-3">
                  <span className="font-bold">{incomeExpenseSeries[hoveredProfitIdx].label}</span>
                  <span>
                    Net Profit:{' '}
                    <strong className={incomeExpenseSeries[hoveredProfitIdx].profit >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                      {formatCurrency(incomeExpenseSeries[hoveredProfitIdx].profit)}
                    </strong>
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Chart 3 (Expense Breakdown Pie), Chart 4 (Purchase Spending Bar), Chart 5 (Monthly Income & Expense Bar) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 3. Expense Breakdown Pie Chart */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.04)] p-4 sm:p-5">
          <h3 className="text-sm font-bold text-slate-900">Expense Breakdown</h3>
          <p className="text-[11px] text-slate-500 mb-3">Share across Purchase, Vehicle, EB & Misc</p>

          {totalExpSum <= 0 ? (
            <EmptyChartState label="Expense Breakdown" />
          ) : (
            <div className="flex flex-col items-center gap-4">
              <svg viewBox="0 0 200 200" className="w-44 h-44">
                {(() => {
                  const r = 70;
                  const c = 2 * Math.PI * r;
                  let offset = 0;
                  return expenseSlices.map((sl) => {
                    const frac = sl.value / totalExpSum;
                    const len = frac * c;
                    const curOffset = offset;
                    offset += len;
                    if (sl.value <= 0) return null;
                    const isHovered = hoveredPieKey === sl.key;
                    return (
                      <circle
                        key={sl.key}
                        cx="100"
                        cy="100"
                        r={r}
                        fill="transparent"
                        stroke={sl.color}
                        strokeWidth={isHovered ? 34 : 28}
                        strokeDasharray={`${len} ${c - len}`}
                        strokeDashoffset={-curOffset}
                        transform="rotate(-90 100 100)"
                        className="transition-all duration-150 cursor-pointer"
                        onMouseEnter={() => setHoveredPieKey(sl.key)}
                        onMouseLeave={() => setHoveredPieKey(null)}
                      />
                    );
                  });
                })()}
                <text x="100" y="95" textAnchor="middle" className="fill-slate-400 text-[10px] font-bold uppercase">
                  Total Spend
                </text>
                <text x="100" y="114" textAnchor="middle" className="fill-slate-900 text-[13px] font-extrabold">
                  {formatCompactInr(totalExpSum)}
                </text>
              </svg>

              <div className="w-full space-y-2 text-xs">
                {expenseSlices.map((sl) => {
                  const pct = totalExpSum > 0 ? ((sl.value / totalExpSum) * 100).toFixed(1) : '0.0';
                  return (
                    <div
                      key={sl.key}
                      onMouseEnter={() => setHoveredPieKey(sl.key)}
                      onMouseLeave={() => setHoveredPieKey(null)}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border transition ${
                        hoveredPieKey === sl.key
                          ? 'bg-slate-50 border-slate-300'
                          : 'border-slate-100'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: sl.color }} />
                        {sl.label}
                      </span>
                      <span className="font-mono font-bold text-slate-900">
                        {formatCurrency(sl.value)}{' '}
                        <span className="text-[10px] text-slate-400 font-normal">({pct}%)</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* 4. Purchase Spending Bar Chart */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.04)] p-4 sm:p-5">
          <h3 className="text-sm font-bold text-slate-900">Purchase Spending Mix</h3>
          <p className="text-[11px] text-slate-500 mb-3">Raw Materials vs Firewood vs Chemicals</p>

          {metrics.totalPurchaseSpending <= 0 ? (
            <EmptyChartState label="Purchase Spending" />
          ) : (
            <div className="space-y-4 pt-2">
              {purchaseBars.map((bar) => {
                const widthPct = Math.max(4, Math.round((bar.value / purchaseBarMax) * 100));
                const sharePct =
                  metrics.totalPurchaseSpending > 0
                    ? ((bar.value / metrics.totalPurchaseSpending) * 100).toFixed(1)
                    : '0.0';
                return (
                  <div key={bar.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">{bar.label}</span>
                      <span className="font-mono font-bold text-slate-900">
                        {formatCurrency(bar.value)}{' '}
                        <span className="text-[10px] text-slate-400 font-normal">({sharePct}%)</span>
                      </span>
                    </div>
                    <div className="h-3.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${bar.value > 0 ? widthPct : 0}%`,
                          backgroundColor: bar.color
                        }}
                      />
                    </div>
                  </div>
                );
              })}

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-500">Total Purchase Spending</span>
                <span className="font-mono font-extrabold text-slate-900">
                  {formatCurrency(metrics.totalPurchaseSpending)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* 5. Monthly Income & Expense Bar Chart */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.04)] p-4 sm:p-5">
          <h3 className="text-sm font-bold text-slate-900">Monthly Income vs Expense</h3>
          <p className="text-[11px] text-slate-500 mb-3">Side-by-side monthly performance</p>

          {monthlySeries.length === 0 ? (
            <EmptyChartState label="Monthly Performance" />
          ) : (
            <div>
              <svg viewBox="0 0 360 220" className="w-full h-[220px] overflow-visible">
                {[0, 0.5, 1].map((t) => {
                  const y = 16 + 165 * (1 - t);
                  return (
                    <g key={t}>
                      <line x1="48" y1={y} x2="350" y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                      <text x="42" y={y + 3} textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
                        {formatCompactInr(monthlyMax * t)}
                      </text>
                    </g>
                  );
                })}

                {monthlySeries.slice(-6).map((m, idx, arr) => {
                  const bandW = 296 / Math.max(1, arr.length);
                  const cx = 52 + idx * bandW + bandW / 2;
                  const barW = Math.min(18, (bandW - 10) / 2);
                  const incH = (m.income / monthlyMax) * 165;
                  const expH = (m.expenses / monthlyMax) * 165;
                  return (
                    <g
                      key={m.key}
                      onMouseEnter={() => setHoveredMonthlyIdx(idx)}
                      onMouseLeave={() => setHoveredMonthlyIdx(null)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={cx - barW - 1}
                        y={16 + 165 - incH}
                        width={barW}
                        height={incH}
                        rx="3"
                        fill="#059669"
                      />
                      <rect
                        x={cx + 1}
                        y={16 + 165 - expH}
                        width={barW}
                        height={expH}
                        rx="3"
                        fill="#E11D48"
                      />
                      <text x={cx} y={200} textAnchor="middle" className="fill-slate-500 text-[9px]">
                        {m.label}
                      </text>
                    </g>
                  );
                })}
              </svg>

              {hoveredMonthlyIdx !== null && monthlySeries.slice(-6)[hoveredMonthlyIdx] && (
                <div className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] flex justify-between">
                  <span>{monthlySeries.slice(-6)[hoveredMonthlyIdx].label}</span>
                  <span>Inc: {formatCurrency(monthlySeries.slice(-6)[hoveredMonthlyIdx].income)}</span>
                  <span>Exp: {formatCurrency(monthlySeries.slice(-6)[hoveredMonthlyIdx].expenses)}</span>
                </div>
              )}

              <div className="flex items-center gap-4 mt-1 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" /> Income
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-rose-600" /> Expense
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Chart 6 (EB Consumption Chart) & Chart 7 (Vehicle Expense Chart) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* 6. EB Consumption & Expense Chart */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.04)] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">EB Consumption & Power Cost</h3>
              <p className="text-[11px] text-slate-500">
                Units consumed (kWh bars) & electricity expense (₹ line)
              </p>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
              {metrics.ebUnitsConsumed.toLocaleString('en-IN')} kWh
            </span>
          </div>

          {ebChartSeries.length === 0 ? (
            <EmptyChartState label="EB Consumption" />
          ) : (
            <div>
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[230px] overflow-visible">
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = padT + plotH * (1 - t);
                  return (
                    <g key={t}>
                      <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                      <text x={padL - 8} y={y + 3} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
                        {Math.round(ebUnitMax * t)} kWh
                      </text>
                    </g>
                  );
                })}

                {ebChartSeries.map((pt, idx) => {
                  const bandW = plotW / ebChartSeries.length;
                  const barW = Math.min(28, Math.max(8, bandW * 0.52));
                  const cx = padL + idx * bandW + bandW / 2;
                  const barH = (pt.unitsConsumed / ebUnitMax) * plotH;
                  const showLabel =
                    ebChartSeries.length <= 8 ||
                    idx % Math.ceil(ebChartSeries.length / 7) === 0 ||
                    idx === ebChartSeries.length - 1;
                  return (
                    <g
                      key={pt.date}
                      onMouseEnter={() => setHoveredEbIdx(idx)}
                      onMouseLeave={() => setHoveredEbIdx(null)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={cx - barW / 2}
                        y={padT + plotH - barH}
                        width={barW}
                        height={barH}
                        rx="4"
                        fill="#FACC15"
                        opacity={hoveredEbIdx === idx ? 1 : 0.85}
                      />
                      {showLabel && (
                        <text x={cx} y={H - 10} textAnchor="middle" className="fill-slate-500 text-[9px]">
                          {pt.label}
                        </text>
                      )}
                    </g>
                  );
                })}

                <path
                  d={buildLinePath(
                    ebChartSeries.map((pt, idx) => {
                      const bandW = plotW / ebChartSeries.length;
                      return {
                        x: padL + idx * bandW + bandW / 2,
                        y: padT + plotH - (pt.cost / ebCostMax) * plotH
                      };
                    })
                  )}
                  fill="none"
                  stroke="#B45309"
                  strokeWidth="2.2"
                />
              </svg>

              {hoveredEbIdx !== null && ebChartSeries[hoveredEbIdx] && (
                <div className="mt-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] flex justify-between">
                  <span>{ebChartSeries[hoveredEbIdx].label}</span>
                  <span>Units: {ebChartSeries[hoveredEbIdx].unitsConsumed.toLocaleString('en-IN')} kWh</span>
                  <span>Cost: {formatCurrency(ebChartSeries[hoveredEbIdx].cost)}</span>
                </div>
              )}

              <div className="flex items-center gap-4 mt-2 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-yellow-400" /> Units Consumed (kWh)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-700" /> EB Expense (₹)
                </span>
              </div>
            </div>
          )}
        </div>

        {/* 7. Vehicle Expense Chart */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.04)] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Vehicle Expense Trend</h3>
              <p className="text-[11px] text-slate-500">
                Fuel, transportation, maintenance & vehicle spend over time
              </p>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
              {formatCurrency(metrics.totalVehicleExpenses)}
            </span>
          </div>

          {vehicleChartSeries.length === 0 ? (
            <EmptyChartState label="Vehicle Expenses" />
          ) : (
            <div>
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[230px] overflow-visible">
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = padT + plotH * (1 - t);
                  return (
                    <g key={t}>
                      <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                      <text x={padL - 8} y={y + 3} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
                        {formatCompactInr(vehMax * t)}
                      </text>
                    </g>
                  );
                })}

                {vehicleChartSeries.map((pt, idx) => {
                  const bandW = plotW / vehicleChartSeries.length;
                  const barW = Math.min(28, Math.max(8, bandW * 0.52));
                  const cx = padL + idx * bandW + bandW / 2;

                  const hFuel = (pt.fuel / vehMax) * plotH;
                  const hMaint = (pt.maintenance / vehMax) * plotH;
                  const hTrans = (pt.transportation / vehMax) * plotH;
                  const hOther = (pt.other / vehMax) * plotH;

                  const yFuel = padT + plotH - hFuel;
                  const yMaint = yFuel - hMaint;
                  const yTrans = yMaint - hTrans;
                  const yOther = yTrans - hOther;

                  const showLabel =
                    vehicleChartSeries.length <= 8 ||
                    idx % Math.ceil(vehicleChartSeries.length / 7) === 0 ||
                    idx === vehicleChartSeries.length - 1;

                  return (
                    <g
                      key={pt.date}
                      onMouseEnter={() => setHoveredVehIdx(idx)}
                      onMouseLeave={() => setHoveredVehIdx(null)}
                      className="cursor-pointer"
                    >
                      {hFuel > 0 && <rect x={cx - barW / 2} y={yFuel} width={barW} height={hFuel} fill="#0284C7" rx="2" />}
                      {hMaint > 0 && <rect x={cx - barW / 2} y={yMaint} width={barW} height={hMaint} fill="#F97316" rx="2" />}
                      {hTrans > 0 && <rect x={cx - barW / 2} y={yTrans} width={barW} height={hTrans} fill="#6366F1" rx="2" />}
                      {hOther > 0 && <rect x={cx - barW / 2} y={yOther} width={barW} height={hOther} fill="#64748B" rx="2" />}
                      {showLabel && (
                        <text x={cx} y={H - 10} textAnchor="middle" className="fill-slate-500 text-[9px]">
                          {pt.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>

              {hoveredVehIdx !== null && vehicleChartSeries[hoveredVehIdx] && (
                <div className="mt-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] flex flex-wrap justify-between gap-2">
                  <span>{vehicleChartSeries[hoveredVehIdx].label}</span>
                  <span>Fuel: {formatCurrency(vehicleChartSeries[hoveredVehIdx].fuel)}</span>
                  <span>Maint: {formatCurrency(vehicleChartSeries[hoveredVehIdx].maintenance)}</span>
                  <span>Trans: {formatCurrency(vehicleChartSeries[hoveredVehIdx].transportation)}</span>
                  <span>Total: {formatCurrency(vehicleChartSeries[hoveredVehIdx].total)}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4 mt-2 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-600" /> Fuel
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-orange-500" /> Maintenance
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500" /> Transportation
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-slate-500" /> Other
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
