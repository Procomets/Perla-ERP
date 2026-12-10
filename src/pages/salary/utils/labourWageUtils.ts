import type { AttendanceRecord } from '../../../types/attendance';
import type { EmployeeMaster } from '../../../types/employee';
import { calculateWorkingHours } from '../../../services/attendanceService';
import { getDaysInMonth, isSunday, formatDateYYYYMMDD } from './salaryDateUtils';

export const STANDARD_SHIFT_HOURS = 12;

export interface LabourDayBreakdown {
  day: number;
  dateStr: string;
  isSun: boolean;
  attRecord?: AttendanceRecord;
  dayHours: number;
  presentUnits: number;
}

export interface LabourMonthSummary {
  wagesPer: number;
  presentCount: number;
  totalWorkingHours: number;
  regularOtHours: number;
  sundayOtHours: number;
  totalOtHours: number;
  regularPay: number;
  regularOtPay: number;
  sundayPay: number;
  netAmount: number;
  days: LabourDayBreakdown[];
}

export function getAttendanceDayHours(attRecord?: AttendanceRecord): number {
  if (!attRecord || attRecord.status === 'Absent') return 0;
  if (attRecord.workingHours !== undefined && attRecord.workingHours !== null && attRecord.workingHours > 0) {
    return Number(attRecord.workingHours) || 0;
  }
  if (attRecord.timeIn && attRecord.timeOut) {
    const computed = calculateWorkingHours(attRecord.timeIn, attRecord.timeOut);
    if (computed > 0) return computed;
  }
  if (attRecord.status === 'P/N') return 24;
  if (attRecord.status === 'Present' || attRecord.status === 'N') return STANDARD_SHIFT_HOURS;
  return 0;
}

export function calculateLabourMonthSummary(
  emp: EmployeeMaster,
  attendanceRecords: AttendanceRecord[],
  currentYear: number,
  currentMonth: number
): LabourMonthSummary {
  const daysInMonth = getDaysInMonth(currentYear, currentMonth);
  const wagesPer = parseFloat(String(emp.dailyWages || 0)) || 0;

  let presentCount = 0;
  let totalWorkingHours = 0;
  let regularOtHours = 0;
  let sundayOtHours = 0;
  let regularPay = 0;
  let regularOtPay = 0;
  let sundayPay = 0;
  const days: LabourDayBreakdown[] = [];

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = formatDateYYYYMMDD(currentYear, currentMonth, day);
    const isSun = isSunday(currentYear, currentMonth, day);
    const attRecord = attendanceRecords.find((r) => r.employeeId === emp.employeeId && r.date === dateStr);

    let presentUnits = 0;
    if (attRecord?.status === 'Present' || attRecord?.status === 'N') {
      presentUnits = 1;
    } else if (attRecord?.status === 'P/N') {
      presentUnits = 2;
    }

    const dayHours = getAttendanceDayHours(attRecord);
    if (dayHours > 0) {
      totalWorkingHours += dayHours;
      if (presentUnits === 0) {
        presentUnits = dayHours >= 13.5 ? 2 : 1;
      }
      if (isSun) {
        sundayOtHours += dayHours;
        sundayPay += (dayHours / STANDARD_SHIFT_HOURS) * wagesPer * 1.5;
      } else {
        const baseHrs = Math.min(STANDARD_SHIFT_HOURS, dayHours);
        const otHrs = Math.max(0, dayHours - STANDARD_SHIFT_HOURS);
        regularOtHours += otHrs;
        regularPay += (baseHrs / STANDARD_SHIFT_HOURS) * wagesPer;
        regularOtPay += (otHrs / STANDARD_SHIFT_HOURS) * wagesPer;
      }
    }

    presentCount += presentUnits;
    days.push({
      day,
      dateStr,
      isSun,
      attRecord,
      dayHours,
      presentUnits
    });
  }

  const round2 = (n: number) => Math.round(n * 100) / 100;

  return {
    wagesPer,
    presentCount,
    totalWorkingHours: round2(totalWorkingHours),
    regularOtHours: round2(regularOtHours),
    sundayOtHours: round2(sundayOtHours),
    totalOtHours: round2(regularOtHours + sundayOtHours),
    regularPay: round2(regularPay),
    regularOtPay: round2(regularOtPay),
    sundayPay: round2(sundayPay),
    netAmount: round2(regularPay + regularOtPay + sundayPay),
    days
  };
}
