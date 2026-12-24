import React, { useMemo, useState } from 'react';
import { Download, FileText, CheckSquare, Square, Calendar, Users } from 'lucide-react';
import type { EmployeeMaster } from '../../../types/employee';
import type { AttendanceRecord } from '../../../types/attendance';
import type { SalaryRecord } from '../types/salarySheet';
import { TableMaximizeWrapper } from '../../../components/ui/TableMaximizeWrapper';
import { formatCurrency } from '../../../utils/formatters';
import { getMonthName } from '../utils/salaryDateUtils';
import {
  calculateSalarySlipData,
  downloadSingleSalarySlipPdf,
  downloadCombinedSalarySlipsPdf,
  SalarySlipData
} from '../utils/salarySlipPdfExport';
import { useAuth } from '../../../context/AuthContext';

interface GenerateSalarySlipViewProps {
  employees: EmployeeMaster[];
  attendanceRecords: AttendanceRecord[];
  salaryRecords: SalaryRecord[];
  currentYear: number;
  currentMonth: number; // 0-indexed
  onNotify?: (type: 'error' | 'success' | 'info', text: string) => void;
}

function getDefaultPaymentDate(year: number, month0: number): string {
  const nextMonth0 = month0 === 11 ? 0 : month0 + 1;
  const nextYear = month0 === 11 ? year + 1 : year;
  return `${nextYear}-${String(nextMonth0 + 1).padStart(2, '0')}-05`;
}

export const GenerateSalarySlipView: React.FC<GenerateSalarySlipViewProps> = ({
  employees,
  attendanceRecords,
  salaryRecords,
  currentYear,
  currentMonth,
  onNotify
}) => {
  const { canView } = useAuth();
  const [staffFilter, setStaffFilter] = useState<'ALL' | 'Monthly Salary' | 'Labour'>('ALL');
  const [paymentDate, setPaymentDate] = useState<string>(() =>
    getDefaultPaymentDate(currentYear, currentMonth)
  );
  const [selectedEmpIds, setSelectedEmpIds] = useState<Set<string>>(new Set());

  const monthName = getMonthName(currentMonth);

  const slipRows = useMemo<SalarySlipData[]>(() => {
    const filtered =
      staffFilter === 'ALL'
        ? employees
        : employees.filter((e) => e.employeeType === staffFilter);

    return filtered.map((emp) =>
      calculateSalarySlipData(
        emp,
        attendanceRecords,
        salaryRecords,
        currentYear,
        currentMonth,
        paymentDate
      )
    );
  }, [employees, staffFilter, attendanceRecords, salaryRecords, currentYear, currentMonth, paymentDate]);

  const allVisibleIds = useMemo(
    () => slipRows.map((s) => s.employee.employeeId),
    [slipRows]
  );

  const selectedVisibleRows = useMemo(
    () => slipRows.filter((s) => selectedEmpIds.has(s.employee.employeeId)),
    [slipRows, selectedEmpIds]
  );

  const isAllSelected =
    allVisibleIds.length > 0 && allVisibleIds.every((id) => selectedEmpIds.has(id));

  const toggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedEmpIds((prev) => {
        const next = new Set(prev);
        allVisibleIds.forEach((id) => next.delete(id));
        return next;
      });
    } else {
      setSelectedEmpIds((prev) => {
        const next = new Set(prev);
        allVisibleIds.forEach((id) => next.add(id));
        return next;
      });
    }
  };

  const toggleEmployee = (empId: string) => {
    setSelectedEmpIds((prev) => {
      const next = new Set(prev);
      if (next.has(empId)) {
        next.delete(empId);
      } else {
        next.add(empId);
      }
      return next;
    });
  };

  const handleDownloadSingle = async (slip: SalarySlipData) => {
    await downloadSingleSalarySlipPdf(slip, monthName, currentYear);
    onNotify?.('info', `Downloaded Form 25-B salary slip for ${slip.employee.fullName}.`);
  };

  const handleDownloadCombined = async () => {
    const targetRows = selectedVisibleRows.length > 0 ? selectedVisibleRows : slipRows;
    if (targetRows.length === 0) {
      onNotify?.('error', 'No employees available to generate salary slips.');
      return;
    }
    await downloadCombinedSalarySlipsPdf(targetRows, monthName, currentYear);
    onNotify?.(
      'success',
      `Generated combined PDF (${targetRows.length} page${targetRows.length > 1 ? 's' : ''}) for ${monthName} ${currentYear}.`
    );
  };

  const totals = useMemo(() => {
    return slipRows.reduce(
      (acc, r) => ({
        paidDays: acc.paidDays + r.paidDays,
        lopDays: acc.lopDays + r.lopDays,
        fixedTotal: acc.fixedTotal + r.fixedTotal,
        earnedTotal: acc.earnedTotal + r.earnedTotal,
        totalDeductions: acc.totalDeductions + r.totalDeductions,
        netSalary: acc.netSalary + r.netSalary
      }),
      { paidDays: 0, lopDays: 0, fixedTotal: 0, earnedTotal: 0, totalDeductions: 0, netSalary: 0 }
    );
  }, [slipRows]);

  return (
    <div className="space-y-4">
      {/* Top Report Controls Bar */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Staff Filter Pills */}
          <div className="inline-flex rounded-lg bg-slate-200/80 p-0.5">
            {(['ALL', 'Monthly Salary', 'Labour'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setStaffFilter(cat)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                  staffFilter === cat
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat === 'ALL' ? 'All Staff' : cat === 'Monthly Salary' ? 'Monthly Staff' : 'Labour'}
              </button>
            ))}
          </div>

          {/* Payment Date Input */}
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-[11px] font-semibold text-slate-500">Payment Date:</span>
            <input
              type="date"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="text-xs font-mono font-bold text-slate-800 focus:outline-none bg-transparent"
            />
          </div>
        </div>

        {/* Multi-Select & Joint PDF Action */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleSelectAll}
            disabled={slipRows.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
          >
            {isAllSelected ? (
              <CheckSquare className="w-3.5 h-3.5 text-slate-900" />
            ) : (
              <Square className="w-3.5 h-3.5 text-slate-400" />
            )}
            <span>{isAllSelected ? 'Deselect All' : 'Select All'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadCombined}
            disabled={slipRows.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-black hover:bg-neutral-800 text-white text-xs font-bold transition cursor-pointer shadow-xs disabled:opacity-50"
            title="Generate one multi-page PDF with all selected salary slips (or all listed employees if none checked)"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>
              {selectedVisibleRows.length > 0
                ? `Download Joint PDF (${selectedVisibleRows.length} Selected)`
                : `Download All Slips PDF (${slipRows.length})`}
            </span>
          </button>
        </div>
      </div>

      {/* Summary Chips */}
      {canView('module-dashboards') && (
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Users className="w-3 h-3" />
            <span>Employees Listed</span>
          </div>
          <div className="text-lg font-bold text-slate-900 font-mono mt-1">{slipRows.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Selected for Joint PDF
          </div>
          <div className="text-lg font-bold text-blue-700 font-mono mt-1">
            {selectedVisibleRows.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Total Earned Gross
          </div>
          <div className="text-lg font-bold text-emerald-700 font-mono mt-1">
            {formatCurrency(totals.earnedTotal)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Total Net Payable
          </div>
          <div className="text-lg font-bold text-slate-900 font-mono mt-1">
            {formatCurrency(totals.netSalary)}
          </div>
        </div>
      </div>
      )}

      {/* Report Table */}
      <TableMaximizeWrapper
        title={`Generate Salary Slip (Form 25-B) - ${monthName} ${currentYear}`}
        badge={
          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-blue-100 text-[#1F4E79]">
            {slipRows.length} Staff
          </span>
        }
      >
        <div
          data-table-scroll="true"
          className="overflow-x-auto border border-slate-300 rounded-xl bg-white shadow-xs max-h-[70vh]"
        >
          <table className="w-full text-xs text-left border-collapse select-none border border-slate-300">
            <thead className="sticky top-0 z-20 bg-[#EEF5FB] text-[#1F4E79] text-[11px] font-bold border-b-2 border-slate-300">
              <tr>
                <th className="py-2.5 px-2.5 text-center border-r border-slate-300 w-10">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={toggleSelectAll}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-slate-900 cursor-pointer"
                    title="Select all visible employees"
                  />
                </th>
                <th className="py-2.5 px-2 text-center border-r border-slate-300 w-12">S.NO</th>
                <th className="py-2.5 px-3 text-left border-r border-slate-300 min-w-[180px]">
                  EMPLOYEE
                </th>
                <th className="py-2.5 px-2 text-left border-r border-slate-300 min-w-[115px]">
                  DESIGNATION / DEPT
                </th>
                <th className="py-2.5 px-2 text-center border-r border-slate-300">
                  REG (×1)
                </th>
                <th className="py-2.5 px-2 text-center border-r border-slate-300">
                  SUN (P/N=2)
                </th>
                <th className="py-2.5 px-2 text-center border-r border-slate-300">
                  PAID DAYS
                </th>
                <th className="py-2.5 px-2 text-center border-r border-slate-300">
                  LOP DAYS
                </th>
                <th className="py-2.5 px-2 text-right border-r border-slate-300">
                  FIXED
                </th>
                <th className="py-2.5 px-2 text-right border-r border-slate-300">
                  EARNED
                </th>
                <th className="py-2.5 px-2 text-right border-r border-slate-300">
                  DEDUCTIONS
                </th>
                <th className="py-2.5 px-2 text-right border-r border-slate-300">
                  NET SALARY
                </th>
                <th className="py-2.5 px-3 pr-12 text-center min-w-[130px]">
                  SALARY SLIP
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {slipRows.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-12 text-center text-slate-400 text-sm">
                    No employees match the selected filter.
                  </td>
                </tr>
              ) : (
                slipRows.map((slip, idx) => {
                  const emp = slip.employee;
                  const isChecked = selectedEmpIds.has(emp.employeeId);
                  return (
                    <tr
                      key={emp.employeeId}
                      className={`hover:bg-slate-50/70 transition-colors ${
                        isChecked ? 'bg-blue-50/40' : ''
                      }`}
                    >
                      <td className="py-2 px-2.5 text-center border-r border-slate-200">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleEmployee(emp.employeeId)}
                          className="w-3.5 h-3.5 rounded border-slate-300 text-slate-900 cursor-pointer"
                        />
                      </td>
                      <td className="py-2 px-2 text-center font-mono text-slate-500 border-r border-slate-200">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 border-r border-slate-200">
                        <div className="font-semibold text-slate-900">{emp.fullName}</div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {emp.employeeId} · {emp.employeeType}
                        </div>
                        {emp.fatherName && (
                          <div className="text-[10px] text-slate-400">S/o {emp.fatherName}</div>
                        )}
                      </td>
                      <td className="py-2 px-2 border-r border-slate-200 text-slate-700">
                        <div className="font-medium">{emp.designation || '—'}</div>
                        <div className="text-[10px] text-slate-400">{emp.department || '—'}</div>
                      </td>
                      <td className="py-2 px-2 text-center font-mono text-slate-700 border-r border-slate-200">
                        {slip.regularDaysPresent}
                      </td>
                      <td className="py-2 px-2 text-center font-mono font-semibold text-amber-700 bg-amber-50/30 border-r border-slate-200">
                        {slip.sundayPaidDays}
                      </td>
                      <td className="py-2 px-2 text-center font-mono font-bold text-emerald-700 border-r border-slate-200">
                        {slip.paidDays.toFixed(2)}
                      </td>
                      <td className="py-2 px-2 text-center font-mono font-semibold text-rose-600 border-r border-slate-200">
                        {slip.lopDays.toFixed(2)}
                      </td>
                      <td className="py-2 px-2 text-right font-mono text-slate-700 border-r border-slate-200">
                        {slip.fixedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-semibold text-emerald-800 bg-emerald-50/30 border-r border-slate-200">
                        {slip.earnedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 px-2 text-right font-mono text-rose-700 border-r border-slate-200">
                        {slip.totalDeductions.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-bold text-blue-900 bg-blue-50/40 border-r border-slate-200">
                        {slip.netSalary.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleDownloadSingle(slip)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black hover:bg-neutral-800 text-white text-[11px] font-bold transition cursor-pointer"
                          title={`Download Payslip Form 25-B PDF for ${emp.fullName}`}
                        >
                          <Download className="w-3 h-3" />
                          <span>PDF</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {slipRows.length > 0 && (
              <tfoot>
                <tr className="bg-[#EEF5FB] text-[#1F4E79] font-bold text-xs border-t-2 border-slate-300 sticky bottom-0 z-20">
                  <td colSpan={6} className="py-2.5 px-3 text-right border-r border-slate-300">
                    TOTAL ({slipRows.length} STAFF)
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono border-r border-slate-300">
                    {totals.paidDays.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono text-rose-700 border-r border-slate-300">
                    {totals.lopDays.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono border-r border-slate-300">
                    {totals.fixedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-emerald-800 bg-emerald-50/40 border-r border-slate-300">
                    {totals.earnedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-rose-700 border-r border-slate-300">
                    {totals.totalDeductions.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-blue-900 bg-blue-50/40 border-r border-slate-300">
                    {totals.netSalary.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-2.5 px-3 bg-[#EEF5FB]" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </TableMaximizeWrapper>
    </div>
  );
};
