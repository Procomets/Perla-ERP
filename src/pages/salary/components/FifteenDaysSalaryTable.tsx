import React, { useState, useEffect, useImperativeHandle } from 'react';
import { Save } from 'lucide-react';
import type { EmployeeMaster } from '../../../types/employee';
import type { AttendanceRecord } from '../../../types/attendance';
import type { SalaryRecord } from '../types/salarySheet';
import { useAuth } from '../../../context/AuthContext';
import { TableMaximizeWrapper } from '../../../components/ui/TableMaximizeWrapper';
import { exportFifteenDaysSalaryToExcel } from '../utils/salarySheetExport';
import { exportFifteenDaysSalaryToPdf } from '../utils/salarySheetPdfExport';
import {
  getDaysInMonth,
  formatDateDDMMYY,
  formatDateDDMMYYYY
} from '../utils/salaryDateUtils';
import { calculateLabourMonthSummary } from '../utils/labourWageUtils';

export interface SalaryTableRef {
  exportExcel: () => void;
  exportPdf: () => void;
}

interface FifteenDaysSalaryTableProps {
  employees: EmployeeMaster[];
  attendanceRecords: AttendanceRecord[];
  salaryRecords: SalaryRecord[];
  currentYear: number;
  currentMonth: number; // 0-indexed
  monthYearStr: string;
  onSaveRecord: (record: Omit<SalaryRecord, 'id' | 'updatedAt'>) => Promise<void>;
  onSaveAllRecords: (records: Omit<SalaryRecord, 'id' | 'updatedAt'>[]) => Promise<void>;
}

export const FifteenDaysSalaryTable = React.forwardRef<SalaryTableRef, FifteenDaysSalaryTableProps>(({
  employees,
  attendanceRecords,
  salaryRecords,
  currentYear,
  currentMonth,
  monthYearStr,
  onSaveRecord,
  onSaveAllRecords
}, ref) => {
  const { isModuleEditLocked } = useAuth();
  const isEditLocked = isModuleEditLocked('salary');
  const [editableRows, setEditableRows] = useState<Record<string, { previousHolding: number; holdingAmount: number }>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState<boolean>(false);

  useEffect(() => {
    const stateMap: Record<string, { previousHolding: number; holdingAmount: number }> = {};

    employees.forEach((emp) => {
      const record = salaryRecords.find(
        (r) => r.employeeId === emp.employeeId && (r.period === 'monthly' || !r.period)
      ) || salaryRecords.find((r) => r.employeeId === emp.employeeId);

      stateMap[emp.employeeId] = {
        previousHolding: record?.previousHolding || 0,
        holdingAmount: record?.holdingAmount || 0
      };
    });

    setEditableRows(stateMap);
  }, [employees, salaryRecords]);

  useImperativeHandle(ref, () => ({
    exportExcel: () => {
      exportFifteenDaysSalaryToExcel(employees, attendanceRecords, currentYear, currentMonth, 'monthly', editableRows, 0);
    },
    exportPdf: () => {
      exportFifteenDaysSalaryToPdf(employees, attendanceRecords, currentYear, currentMonth, 'monthly', editableRows, 0);
    }
  }), [employees, attendanceRecords, currentYear, currentMonth, editableRows]);

  const daysInMonth = getDaysInMonth(currentYear, currentMonth);
  const startDay = 1;
  const endDay = daysInMonth;

  const dates: number[] = [];
  for (let d = startDay; d <= endDay; d++) {
    dates.push(d);
  }

  const startDateStr = formatDateDDMMYYYY(currentYear, currentMonth, startDay);
  const endDateStr = formatDateDDMMYYYY(currentYear, currentMonth, endDay);

  const handleInputChange = (employeeId: string, field: 'previousHolding' | 'holdingAmount', value: string) => {
    setEditableRows((prev) => ({
      ...prev,
      [employeeId]: {
        ...prev[employeeId],
        [field]: parseFloat(value) || 0
      }
    }));
  };

  const handleSave = async (employeeId: string) => {
    if (isEditLocked) return;
    const data = editableRows[employeeId] || { previousHolding: 0, holdingAmount: 0 };

    setSavingId(employeeId);
    try {
      await onSaveRecord({
        employeeId,
        monthYear: monthYearStr,
        period: 'monthly',
        asOnDateSalary: 0,
        hike: 0,
        pf: 0,
        esi: 0,
        salaryAdvance: 0,
        lop: 0,
        remark: '',
        previousHolding: data.previousHolding || 0,
        holdingAmount: data.holdingAmount || 0,
        commissionRate: 0,
        commissionAmount: 0,
        updatedBy: ''
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveAll = async () => {
    if (isEditLocked) return;
    setSavingAll(true);
    try {
      const recordsToSave = employees.map((emp) => {
        const data = editableRows[emp.employeeId] || { previousHolding: 0, holdingAmount: 0 };

        return {
          employeeId: emp.employeeId,
          monthYear: monthYearStr,
          period: 'monthly' as const,
          asOnDateSalary: 0,
          hike: 0,
          pf: 0,
          esi: 0,
          salaryAdvance: 0,
          lop: 0,
          remark: '',
          previousHolding: data.previousHolding || 0,
          holdingAmount: data.holdingAmount || 0,
          commissionRate: 0,
          commissionAmount: 0,
          updatedBy: ''
        };
      });

      await onSaveAllRecords(recordsToSave);
    } finally {
      setSavingAll(false);
    }
  };

  let totalNetAmount = 0;
  let totalPayableAmount = 0;
  let totalOverallPresent = 0;
  let totalOverallHours = 0;
  let totalOverallRegularOt = 0;
  let totalOverallSundayOt = 0;
  let totalOverallOt = 0;
  let totalOverallSundayPay = 0;
  const dailyPresentCount = new Array(dates.length).fill(0);

  const summaryColsCount = 12; // S.NO + NAME + WAGES + DAYS + TOTAL HRS + REG OT + SUN OT + TOT OT + SUN PAY + NET + HOLDING + PAYABLE + ACTION (13 total, minus 1)

  return (
    <div className="space-y-3">
      {/* Top Controls Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
        <div className="text-xs text-slate-600 font-medium px-1">
          Full Month Labour Wages ({startDateStr} to {endDateStr}) • Standard: 12 hrs/day · Regular OT: 1× · Sunday OT: 1.5×
        </div>

        <div className="flex items-center justify-end gap-3">
          {!isEditLocked && (
            <button
              type="button"
              disabled={savingAll || employees.length === 0}
              onClick={handleSaveAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50 shadow-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingAll ? 'Saving All...' : 'Save All'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Table Container */}
      <TableMaximizeWrapper
        title={`Labour Wages - ${startDateStr} to ${endDateStr}`}
        badge={
          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-blue-100 text-[#1F4E79]">
            {employees.length} Workers
          </span>
        }
      >
        <div data-table-scroll="true" className="overflow-x-auto border border-slate-300 rounded-xl bg-white shadow-xs max-h-[75vh]">
          <table className="w-full text-xs text-left border-collapse select-none border border-slate-300">
            <thead className="sticky top-0 z-20">
              {/* Header Banner */}
              <tr>
                <th
                  colSpan={dates.length + summaryColsCount + 1}
                  className="py-2.5 px-4 text-center font-bold text-sm text-[#1F4E79] tracking-wider bg-[#EEF5FB] border-b-2 border-slate-300"
                >
                  LABOUR WAGES {startDateStr} To {endDateStr}
                </th>
              </tr>
              {/* Column Headers */}
              <tr className="bg-[#EEF5FB] text-[#1F4E79] text-[11px] font-bold tracking-tight border-b-2 border-slate-300">
                <th className="py-2.5 px-2 text-center border-r border-slate-300 min-w-[45px] bg-[#EEF5FB] text-[#1F4E79]">S.NO.</th>
                <th className="py-2.5 px-3 text-left border-r border-slate-300 min-w-[170px] bg-[#EEF5FB] text-[#1F4E79]">NAME</th>
                {dates.map((day) => (
                  <th
                    key={day}
                    className="py-2.5 px-1 text-center border-r border-slate-300 min-w-[50px] bg-[#EEF5FB] text-[#1F4E79]"
                  >
                    {formatDateDDMMYY(currentYear, currentMonth, day)}
                  </th>
                ))}
                <th className="py-2.5 px-2 text-right border-r border-slate-300 min-w-[70px] bg-[#EEF5FB] text-[#1F4E79]">WAGES<br />PER</th>
                <th className="py-2.5 px-1 text-center border-r border-slate-300 min-w-[65px] bg-[#EEF5FB] text-[#1F4E79]">WORKING<br />DAYS</th>
                <th className="py-2.5 px-2 text-right border-r border-slate-300 min-w-[75px] bg-[#EEF5FB] text-[#1F4E79]">TOTAL<br />HRS</th>
                <th className="py-2.5 px-2 text-right border-r border-slate-300 min-w-[75px] bg-[#EEF5FB] text-[#1F4E79]">REGULAR<br />OT (HRS)</th>
                <th className="py-2.5 px-2 text-right border-r border-slate-300 min-w-[75px] bg-[#EEF5FB] text-[#1F4E79]">SUNDAY<br />OT (HRS)</th>
                <th className="py-2.5 px-2 text-right border-r border-slate-300 min-w-[75px] bg-[#EEF5FB] text-[#1F4E79]">TOTAL<br />OT (HRS)</th>
                <th className="py-2.5 px-2 text-right border-r border-slate-300 min-w-[85px] bg-[#EEF5FB] text-[#1F4E79]">SUNDAY<br />PAY (1.5×)</th>
                <th className="py-2.5 px-2 text-right border-r border-slate-300 min-w-[85px] bg-[#EEF5FB] text-[#1F4E79]">NET<br />AMOUNT</th>
                <th className="py-2.5 px-2 text-right border-r border-slate-300 min-w-[75px] bg-[#EEF5FB] text-[#1F4E79]">HOLDING<br />AMOUNT</th>
                <th className="py-2.5 px-2 text-right border-r border-slate-300 min-w-[90px] bg-[#EEF5FB] text-[#1F4E79]">PAYABLE<br />AMOUNT</th>
                <th className="py-2.5 px-2 pr-12 text-left min-w-[100px] bg-[#EEF5FB] text-[#1F4E79]">ACTION</th>
              </tr>
            </thead>
          <tbody className="divide-y divide-slate-100">
            {employees.length === 0 ? (
              <tr>
                <td colSpan={dates.length + summaryColsCount + 1} className="py-12 text-center text-slate-400 text-sm">
                  No active labour employees found.
                </td>
              </tr>
            ) : (
              employees.map((emp, index) => {
                const rowState = editableRows[emp.employeeId] || { previousHolding: 0, holdingAmount: 0 };
                const summary = calculateLabourMonthSummary(emp, attendanceRecords, currentYear, currentMonth);

                const dateCells = summary.days.map((dInfo, dIndex) => {
                  const { day, isSun, attRecord, presentUnits, dayHours } = dInfo;
                  let cellValue = '';
                  let cellStyle: React.CSSProperties = {};

                  if (attRecord?.status === 'Present') {
                    cellValue = isSun ? `Sun (${dayHours}h)` : 'P';
                    dailyPresentCount[dIndex] += presentUnits;
                    cellStyle = isSun
                      ? { backgroundColor: '#fef3c7', color: '#92400e', fontWeight: 'bold', fontSize: '10px' }
                      : { color: '#166534', fontWeight: 'bold' };
                  } else if (attRecord?.status === 'N') {
                    cellValue = isSun ? `Sun (${dayHours}h)` : 'N';
                    dailyPresentCount[dIndex] += presentUnits;
                    cellStyle = isSun
                      ? { backgroundColor: '#fef3c7', color: '#92400e', fontWeight: 'bold', fontSize: '10px' }
                      : { backgroundColor: '#ede7f6', color: '#4527a0', fontWeight: 'bold' };
                  } else if (attRecord?.status === 'P/N') {
                    cellValue = isSun ? `Sun (${dayHours}h)` : 'P/N';
                    dailyPresentCount[dIndex] += presentUnits;
                    cellStyle = isSun
                      ? { backgroundColor: '#fef3c7', color: '#92400e', fontWeight: 'bold', fontSize: '10px' }
                      : { backgroundColor: '#e3f2fd', color: '#1565c0', fontWeight: 'bold' };
                  } else if (isSun) {
                    cellValue = 'Sunday';
                    cellStyle = { backgroundColor: '#fef2f2', color: '#dc2626', fontWeight: 'bold', fontSize: '10px' };
                  } else if (attRecord?.status === 'Absent') {
                    cellValue = 'A';
                    cellStyle = { color: '#dc2626', fontWeight: 'bold' };
                  }

                  return (
                    <td
                      key={day}
                      style={cellStyle}
                      title={dayHours > 0 ? `${dayHours} hrs` : undefined}
                      className="py-1 px-1 text-center font-mono border-r border-slate-200 whitespace-nowrap"
                    >
                      {cellValue}
                    </td>
                  );
                });

                const payableAmount = summary.netAmount + (rowState.previousHolding || 0) - (rowState.holdingAmount || 0);

                totalNetAmount += summary.netAmount;
                totalPayableAmount += payableAmount;
                totalOverallPresent += summary.presentCount;
                totalOverallHours += summary.totalWorkingHours;
                totalOverallRegularOt += summary.regularOtHours;
                totalOverallSundayOt += summary.sundayOtHours;
                totalOverallOt += summary.totalOtHours;
                totalOverallSundayPay += summary.sundayPay;

                return (
                  <tr key={emp.employeeId} className="hover:bg-slate-50/60 transition-colors">
                    {/* S.NO. */}
                    <td className="py-1.5 px-2 text-center font-mono text-slate-500 border-r border-slate-200">
                      {index + 1}
                    </td>
                    {/* NAME */}
                    <td className="py-1.5 px-3 font-semibold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                      {emp.fullName}
                    </td>
                    {/* Day Cells */}
                    {dateCells}
                    {/* WAGES PER */}
                    <td className="py-1.5 px-2 text-right font-mono text-slate-800 border-r border-slate-200">
                      {summary.wagesPer.toFixed(2)}
                    </td>
                    {/* WORKING DAYS */}
                    <td className="py-1.5 px-1 text-center font-bold text-slate-900 border-r border-slate-200">
                      {summary.presentCount}
                    </td>
                    {/* TOTAL WORKING HRS */}
                    <td className="py-1.5 px-2 text-right font-mono font-semibold text-slate-800 border-r border-slate-200">
                      {summary.totalWorkingHours.toFixed(1)}h
                    </td>
                    {/* REGULAR OT */}
                    <td className="py-1.5 px-2 text-right font-mono text-slate-700 border-r border-slate-200">
                      {summary.regularOtHours.toFixed(1)}h
                    </td>
                    {/* SUNDAY OT */}
                    <td className="py-1.5 px-2 text-right font-mono font-semibold text-amber-700 bg-amber-50/30 border-r border-slate-200">
                      {summary.sundayOtHours.toFixed(1)}h
                    </td>
                    {/* TOTAL OT */}
                    <td className="py-1.5 px-2 text-right font-mono font-bold text-indigo-700 bg-indigo-50/30 border-r border-slate-200">
                      {summary.totalOtHours.toFixed(1)}h
                    </td>
                    {/* SUNDAY PAY (1.5x) */}
                    <td className="py-1.5 px-2 text-right font-mono font-semibold text-amber-800 bg-amber-50/30 border-r border-slate-200">
                      {summary.sundayPay.toFixed(2)}
                    </td>
                    {/* NET AMOUNT */}
                    <td className="py-1.5 px-2 text-right font-bold text-emerald-800 bg-emerald-50/30 border-r border-slate-200 font-mono">
                      {summary.netAmount.toFixed(2)}
                    </td>
                    {/* HOLDING AMOUNT */}
                    <td className="py-1.5 px-1 text-right border-r border-slate-200">
                      <input
                        type="number"
                        disabled={isEditLocked}
                        value={rowState.holdingAmount === 0 || rowState.holdingAmount === undefined ? '' : rowState.holdingAmount}
                        placeholder="0"
                        onChange={(e) => handleInputChange(emp.employeeId, 'holdingAmount', e.target.value)}
                        className="w-16 px-1.5 py-0.5 text-right border border-slate-200 rounded text-xs focus:outline-none focus:border-blue-600 bg-white disabled:bg-slate-100 disabled:cursor-not-allowed"
                      />
                    </td>
                    {/* PAYABLE AMOUNT */}
                    <td className="py-1.5 px-2 text-right font-bold text-blue-900 bg-blue-50/40 border-r border-slate-200 font-mono">
                      {payableAmount.toFixed(2)}
                    </td>
                    {/* ACTION */}
                    <td className="py-1.5 px-2 text-left">
                      {!isEditLocked ? (
                        <button
                          type="button"
                          disabled={savingId === emp.employeeId}
                          onClick={() => handleSave(emp.employeeId)}
                          title="Save Labour Wage Record"
                          className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-bold transition cursor-pointer disabled:opacity-50"
                        >
                          {savingId === emp.employeeId ? 'Saving...' : 'Save'}
                        </button>
                      ) : (
                        <span className="text-[11px] font-semibold text-slate-400">Locked</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}

            {/* Footer Row: Totals */}
            {employees.length > 0 && (
              <tr className="bg-[#EEF5FB] text-[#1F4E79] font-bold text-xs sticky bottom-0 z-20 border-t-2 border-slate-300 shadow-xs">
                <td
                  colSpan={2}
                  className="py-2.5 px-3 text-center text-[#1F4E79] border-r border-slate-300 font-bold"
                >
                  NO.OF.P
                </td>
                {dailyPresentCount.map((count, i) => (
                  <td
                    key={i}
                    className="py-2.5 px-1 text-center text-[#1F4E79] border-r border-slate-300 font-mono font-bold"
                  >
                    {count > 0 ? count : ''}
                  </td>
                ))}
                <td className="py-2.5 px-2 border-r border-slate-300"></td>
                <td className="py-2.5 px-1 text-center text-[#1F4E79] border-r border-slate-300 font-mono text-sm font-extrabold bg-blue-100/60">
                  {totalOverallPresent}
                </td>
                <td className="py-2.5 px-2 text-right text-[#1F4E79] border-r border-slate-300 font-mono">
                  {totalOverallHours.toFixed(1)}h
                </td>
                <td className="py-2.5 px-2 text-right text-[#1F4E79] border-r border-slate-300 font-mono">
                  {totalOverallRegularOt.toFixed(1)}h
                </td>
                <td className="py-2.5 px-2 text-right text-amber-800 border-r border-slate-300 font-mono">
                  {totalOverallSundayOt.toFixed(1)}h
                </td>
                <td className="py-2.5 px-2 text-right text-indigo-800 border-r border-slate-300 font-mono">
                  {totalOverallOt.toFixed(1)}h
                </td>
                <td className="py-2.5 px-2 text-right text-amber-800 border-r border-slate-300 font-mono">
                  {totalOverallSundayPay.toFixed(2)}
                </td>
                <td className="py-2.5 px-2 text-right font-bold text-emerald-800 bg-emerald-50/40 border-r border-slate-300 font-mono text-sm">
                  {totalNetAmount.toFixed(2)}
                </td>
                <td className="py-2.5 px-2 text-center text-[#1F4E79] border-r border-slate-300 font-bold">
                  TOTAL
                </td>
                <td className="py-2.5 px-2 text-right text-blue-900 bg-blue-50/40 font-mono text-sm font-bold border-r border-slate-300">
                  {totalPayableAmount.toFixed(2)}
                </td>
                <td className="bg-[#EEF5FB] pr-12 min-w-[100px]"></td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      </TableMaximizeWrapper>
    </div>
  );
});
