import jsPDF from 'jspdf';
import type { EmployeeMaster } from '../../../types/employee';
import type { AttendanceRecord } from '../../../types/attendance';
import type { SalaryRecord } from '../types/salarySheet';
import { getDaysInMonth, isSunday, formatDateYYYYMMDD, getMonthName } from './salaryDateUtils';
import authorizedSignatureUrl from '../../../assets/authorized-signature.png';

export interface SalarySlipData {
  employee: EmployeeMaster;
  monthLabel: string; // e.g. "October-26"
  paymentDateLabel: string; // e.g. "04/11/2026"
  daysInMonth: number;
  regularDaysPresent: number;
  sundaysWorked: number;
  sundayPaidDays: number;
  absentDays: number;
  paidDays: number;
  lopDays: number;
  fixedBasic: number;
  fixedHra: number;
  fixedSpecialAllowance: number;
  fixedTotal: number;
  earnedBasic: number;
  earnedHra: number;
  earnedSpecialAllowance: number;
  earnedTotal: number;
  pf: number;
  esi: number;
  salaryAdvance: number;
  holdingAmount: number;
  lopDeduction: number;
  totalDeductions: number;
  netSalary: number;
  netSalaryInWords: string;
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen'
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return `${TENS[ten]}${one ? ` ${ONES[one]}` : ''}`;
}

function threeDigitsToWords(n: number): string {
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  if (hundred > 0 && rest > 0) return `${ONES[hundred]} Hundred ${twoDigitsToWords(rest)}`;
  if (hundred > 0) return `${ONES[hundred]} Hundred`;
  return twoDigitsToWords(rest);
}

export function numberToIndianWords(amount: number): string {
  const num = Math.max(0, Math.round(amount));
  if (num === 0) return 'Zero only';

  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const remainder = num % 1000;

  const parts: string[] = [];
  if (crore > 0) parts.push(`${twoDigitsToWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (remainder > 0) parts.push(threeDigitsToWords(remainder));

  return `${parts.join(' ')} only`;
}

function formatDisplayDate(dateStr?: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

function formatMoney2(val: number): string {
  return val.toFixed(2);
}

function formatMoneyComma2(val: number): string {
  return val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Calculate Payslip Cum Form 25-B figures for an employee:
 * - Regular day Present = 1 day
 * - Sunday Present = 2 days
 * - Absent / Missing = 0 days
 * - Earned = Fixed * (Paid Days / Days in Month)
 */
export function calculateSalarySlipData(
  emp: EmployeeMaster,
  attendanceRecords: AttendanceRecord[],
  salaryRecords: SalaryRecord[],
  currentYear: number,
  currentMonth: number,
  paymentDateStr: string
): SalarySlipData {
  const daysInMonth = getDaysInMonth(currentYear, currentMonth);
  let regularDaysPresent = 0;
  let sundaysWorked = 0;
  let sundayPaidDays = 0;
  let absentDays = 0;
  let paidDays = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = formatDateYYYYMMDD(currentYear, currentMonth, day);
    const isSun = isSunday(currentYear, currentMonth, day);
    const att = attendanceRecords.find((r) => r.employeeId === emp.employeeId && r.date === dateStr);
    const isPresent = Boolean(att && att.status !== 'Absent');

    if (isPresent && att) {
      if (isSun) {
        sundaysWorked += 1;
        const sunDays = att.status === 'P/N' ? 2 : 1;
        sundayPaidDays += sunDays;
        paidDays += sunDays;
      } else {
        regularDaysPresent += 1;
        paidDays += 1;
      }
    } else {
      absentDays += 1;
    }
  }

  const lopDays = Math.max(0, daysInMonth - paidDays);

  const salaryRecord =
    salaryRecords.find((r) => r.employeeId === emp.employeeId && (r.period === 'monthly' || !r.period)) ||
    salaryRecords.find((r) => r.employeeId === emp.employeeId);

  let fixedTotal = 0;
  if (emp.employeeType === 'Monthly Salary') {
    fixedTotal = Math.round((parseFloat(String(emp.monthlyIncome || 0)) || 0) + (salaryRecord?.hike || 0));
  } else {
    const dailyWage = parseFloat(String(emp.dailyWages || 0)) || 0;
    fixedTotal = Math.round(dailyWage * daysInMonth);
  }

  const hasCustomHra = emp.houseRentAllowance !== undefined && String(emp.houseRentAllowance).trim() !== '';
  const hasCustomSpecial = emp.specialAllowance !== undefined && String(emp.specialAllowance).trim() !== '';

  let fixedBasic = 0;
  let fixedHra = 0;
  let fixedSpecialAllowance = 0;

  if (hasCustomHra || hasCustomSpecial) {
    fixedHra = Math.max(0, Math.round(parseFloat(String(emp.houseRentAllowance || 0)) || 0));
    fixedSpecialAllowance = Math.max(0, Math.round(parseFloat(String(emp.specialAllowance || 0)) || 0));
    if (fixedTotal >= fixedHra + fixedSpecialAllowance) {
      fixedBasic = fixedTotal - fixedHra - fixedSpecialAllowance;
    } else {
      fixedBasic = fixedTotal;
      fixedTotal = fixedBasic + fixedHra + fixedSpecialAllowance;
    }
  } else {
    fixedBasic = Math.round(fixedTotal * 0.5);
    fixedHra = Math.round(fixedTotal * 0.2);
    fixedSpecialAllowance = Math.max(0, fixedTotal - fixedBasic - fixedHra);
  }

  const ratio = daysInMonth > 0 ? paidDays / daysInMonth : 0;
  const earnedTotal = Math.round(fixedTotal * ratio);
  const earnedBasic = Math.round(fixedBasic * ratio);
  const earnedHra = Math.round(fixedHra * ratio);
  const earnedSpecialAllowance = Math.max(0, earnedTotal - earnedBasic - earnedHra);

  const pf = Math.round(Number(salaryRecord?.pf || 0));
  const esi = Math.round(Number(salaryRecord?.esi || 0));
  const masterAdvance = Math.round(parseFloat(String(emp.salaryAdvance || 0)) || 0);
  const salaryAdvance = Math.round(
    Number(salaryRecord?.salaryAdvance && salaryRecord.salaryAdvance > 0 ? salaryRecord.salaryAdvance : masterAdvance)
  );
  const holdingAmount = Math.round(Number(salaryRecord?.holdingAmount || 0));
  const lopDeduction = Math.round(Number(salaryRecord?.lop || 0));

  const totalDeductions = pf + esi + salaryAdvance + holdingAmount + lopDeduction;
  const netSalary = Math.max(0, earnedTotal - totalDeductions);
  const netSalaryInWords = numberToIndianWords(netSalary);

  const monthName = getMonthName(currentMonth);
  const shortYear = String(currentYear).slice(-2);

  return {
    employee: emp,
    monthLabel: `${monthName}-${shortYear}`,
    paymentDateLabel: formatDisplayDate(paymentDateStr),
    daysInMonth,
    regularDaysPresent,
    sundaysWorked,
    sundayPaidDays,
    absentDays,
    paidDays,
    lopDays,
    fixedBasic,
    fixedHra,
    fixedSpecialAllowance,
    fixedTotal,
    earnedBasic,
    earnedHra,
    earnedSpecialAllowance,
    earnedTotal,
    pf,
    esi,
    salaryAdvance,
    holdingAmount,
    lopDeduction,
    totalDeductions,
    netSalary,
    netSalaryInWords
  };
}

const SLIP_FONT_FAMILY =
  "'Noto Sans Tamil', 'Noto Sans Devanagari', 'Nirmala UI', 'Mangal', 'Latha', 'Arial', sans-serif";

/**
 * Render one complete trilingual (English / Tamil / Hindi) Payslip Cum Form 25-B
 * to a high-DPI HTMLCanvasElement using measured runs so zero text overlaps or overflows.
 */
function renderSalarySlipToDataUrl(
  slip: SalarySlipData,
  signatureImg?: HTMLImageElement | null
): string {
  const PAGE_W = 842; // A4 landscape pt
  const PAGE_H = 595;
  const SCALE = 2.5;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(PAGE_W * SCALE);
  canvas.height = Math.round(PAGE_H * SCALE);
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);

  ctx.strokeStyle = '#000000';
  ctx.fillStyle = '#000000';
  ctx.lineWidth = 0.85;
  ctx.textBaseline = 'alphabetic';

  const setFont = (size: number, bold = false) => {
    ctx.font = `${bold ? '700' : '400'} ${size}px ${SLIP_FONT_FAMILY}`;
  };

  /**
   * Draw text scaled proportionally (preserving aspect ratio, no horizontal squishing)
   * so it always fits inside maxWidth cleanly.
   */
  const drawFittedText = (
    text: string,
    x: number,
    baselineY: number,
    maxWidth: number,
    baseSize: number,
    bold = false,
    align: CanvasTextAlign = 'left'
  ) => {
    let size = baseSize;
    setFont(size, bold);
    if (maxWidth > 0) {
      const w = ctx.measureText(text).width;
      if (w > maxWidth) {
        size = Math.max(5.5, baseSize * (maxWidth / w));
        setFont(size, bold);
      }
    }
    ctx.textAlign = align;
    ctx.fillText(text, x, baselineY);
    ctx.textAlign = 'left';
  };

  /**
   * Draw sequential text runs left-to-right using actual measured widths,
   * automatically scaling down if total width exceeds maxWidth so runs never overlap.
   */
  const drawMeasuredRuns = (
    startX: number,
    baselineY: number,
    maxWidth: number,
    runs: { text: string; size: number; bold?: boolean; color?: string }[]
  ): number => {
    let totalW = 0;
    const widths = runs.map((r) => {
      setFont(r.size, Boolean(r.bold));
      const w = ctx.measureText(r.text).width;
      totalW += w;
      return w;
    });

    const scaleFactor = totalW > maxWidth && maxWidth > 0 ? maxWidth / totalW : 1;
    let curX = startX;
    ctx.textAlign = 'left';

    runs.forEach((r, idx) => {
      const scaledSize = Math.max(5.5, r.size * scaleFactor);
      setFont(scaledSize, Boolean(r.bold));
      ctx.fillStyle = r.color || '#000000';
      const w = ctx.measureText(r.text).width;
      ctx.fillText(r.text, curX, baselineY);
      curX += scaleFactor < 1 ? w : widths[idx];
    });

    ctx.fillStyle = '#000000';
    return curX;
  };

  const marginX = 24;
  const contentW = PAGE_W - marginX * 2; // 794
  const { employee } = slip;

  // 1. Company Header (English / Tamil / Hindi)
  let y = 24;
  ctx.textAlign = 'center';
  setFont(12.5, true);
  ctx.fillText('PERLA TEXTILES PROCESSOR', PAGE_W / 2, y);

  y += 14;
  setFont(10, true);
  ctx.fillText('பெர்லா டெக்ஸ்டைல்ஸ் ப்ராசஸர்', PAGE_W / 2, y);

  y += 14;
  setFont(10, true);
  ctx.fillText('पेर्ला टेक्सटाइल्स प्रोसेसर', PAGE_W / 2, y);

  y += 15;
  setFont(8.8, false);
  ctx.fillText('No.107, SIDCO Industrial Estate, Thirumudivakkam, Chennai - 600 132.', PAGE_W / 2, y);

  y += 12.5;
  setFont(8.2, false);
  ctx.fillText('எண். 107, சிட்கோ தொழிற்பேட்டை, திருமுடிவாக்கம், சென்னை - 600 132.', PAGE_W / 2, y);

  y += 12.5;
  setFont(8.2, false);
  ctx.fillText('सं. 107, सिडको इंडस्ट्रियल एस्टेट, तिरुमुदिवक्कम, चेन्नई - 600 132.', PAGE_W / 2, y);
  ctx.textAlign = 'left';

  const rightBoxX = marginX + contentW * 0.64; // 532.16
  const rightBoxW = marginX + contentW - rightBoxX; // ~285.8

  // 2. Company Registration Number & Form Title Strip (aligned with Employee Box divider)
  y += 19;
  drawMeasuredRuns(marginX, y, rightBoxX - marginX - 16, [
    { text: 'Company Registration Number / ', size: 8.8, bold: true },
    { text: 'நிறுவனப் பதிவு எண் / ', size: 8, bold: false },
    { text: 'कंपनी पंजीकरण संख्या', size: 8, bold: false }
  ]);
  setFont(9.5, true);
  ctx.fillText('KPM13225', rightBoxX, y);

  y += 15;
  drawMeasuredRuns(marginX, y, rightBoxX - marginX - 16, [
    { text: 'PAYSLIP CUM FORM 25-B / ', size: 8.8, bold: true },
    { text: 'சம்பளச் சீட்டு மற்றும் படிவம் 25-B / ', size: 8, bold: false },
    { text: 'वेतन पर्ची सह फॉर्म 25-B', size: 8, bold: false }
  ]);

  drawMeasuredRuns(rightBoxX, y, rightBoxW - 76, [
    { text: 'Salary Month / ', size: 8.8, bold: true },
    { text: 'சம்பள மாதம் / ', size: 8, bold: false },
    { text: 'वेतन माह', size: 8, bold: false }
  ]);

  setFont(9.5, true);
  ctx.textAlign = 'right';
  ctx.fillText(slip.monthLabel, marginX + contentW - 6, y);
  ctx.textAlign = 'left';

  // 3. Employee Details & Attendance Box
  const boxY = y + 8;
  const boxH = 166;
  const midSepY = boxY + 80;

  ctx.strokeRect(marginX, boxY, contentW, boxH);
  ctx.beginPath();
  // Vertical split between Left Info and Right Attendance/Payment
  ctx.moveTo(rightBoxX, boxY);
  ctx.lineTo(rightBoxX, boxY + boxH);
  // Horizontal split between Upper 5 rows and Lower 5 rows
  ctx.moveTo(marginX, midSepY);
  ctx.lineTo(marginX + contentW, midSepY);
  // Right Attendance sub-boxes
  const attTitleY = boxY + 20;
  ctx.moveTo(rightBoxX, attTitleY);
  ctx.lineTo(marginX + contentW, attTitleY);
  const attMidX = rightBoxX + rightBoxW / 2;
  ctx.moveTo(attMidX, attTitleY);
  ctx.lineTo(attMidX, midSepY);
  ctx.stroke();

  // Left Upper & Lower Rows: strict sub-column boundaries so labels & values never collide
  const colEnX = marginX + 6;
  const colTaX = marginX + 94;
  const colHiX = marginX + 236;
  const colValX = marginX + 344;
  const leftValMaxW = rightBoxX - colValX - 6;

  const upperRows: [string, string, string, string][] = [
    ['Employee ID No /', 'பணியாளர் அடையாள எண் /', 'कर्मचारी आईडी सं.', employee.employeeId || '-'],
    ['Employee Name /', 'பணியாளர் பெயர் /', 'कर्मचारी का नाम', (employee.fullName || '-').toUpperCase()],
    ['Designation /', 'பதவி /', 'पदनाम', (employee.designation || '-').toUpperCase()],
    ['Department /', 'துறை /', 'विभाग', (employee.department || '-').toUpperCase()],
    ['Father Name /', 'அப்பா பெயர் /', 'पिता का नाम', (employee.fatherName || '-').toUpperCase()]
  ];

  upperRows.forEach(([en, ta, hi, val], i) => {
    const ry = boxY + 13.5 + i * 15.5;
    drawFittedText(en, colEnX, ry, colTaX - colEnX - 6, 8.3, true);
    drawFittedText(ta, colTaX, ry, colHiX - colTaX - 6, 7.6, false);
    drawFittedText(hi, colHiX, ry, colValX - colHiX - 8, 7.6, false);
    drawFittedText(val, colValX, ry, leftValMaxW, 8.5, i === 0);
  });

  const lowerRows: [string, string, string, string][] = [
    ['Date of Joining /', 'சேர்ந்த தேதி /', 'शामिल होने की तिथि', formatDisplayDate(employee.dateOfJoining)],
    ['Date of Birth /', 'பிறந்த தேதி /', 'जन्म तिथि', formatDisplayDate(employee.dateOfBirth)],
    ['UAN No /', 'உலகளாவிய கணக்கு எண் /', 'यूएएन संख्या', employee.uanNumber || '-'],
    ['ESI No /', 'பணியாளர் காப்பீட்டு எண் /', 'ईएसआई संख्या', employee.esiNumber || '-'],
    ['Bank A/c No /', 'வங்கி கணக்கு எண் /', 'बैंक खाता संख्या', employee.accountNumber || '-']
  ];

  lowerRows.forEach(([en, ta, hi, val], i) => {
    const ry = midSepY + 14 + i * 16;
    drawFittedText(en, colEnX, ry, colTaX - colEnX - 6, 8.3, true);
    drawFittedText(ta, colTaX, ry, colHiX - colTaX - 6, 7.6, false);
    drawFittedText(hi, colHiX, ry, colValX - colHiX - 8, 7.6, false);
    drawFittedText(val, colValX, ry, leftValMaxW, 8.5, false);
  });

  // Right-Upper: Attendance Details
  setFont(8.8, true);
  ctx.fillText('Attendance Details', rightBoxX + 6, boxY + 13.5);
  drawFittedText('வருகை விவரம் / उपस्थिति विवरण', marginX + contentW - 6, boxY + 13.5, rightBoxW - 104, 7.5, false, 'right');

  // Paid Days sub-cell: numeric value on top-right so Tamil/Hindi lines below NEVER collide with it
  setFont(8.8, true);
  ctx.fillText('Paid Days', rightBoxX + 6, attTitleY + 14);
  setFont(10.5, true);
  ctx.textAlign = 'right';
  ctx.fillText(formatMoney2(slip.paidDays), attMidX - 7, attTitleY + 15);
  ctx.textAlign = 'left';
  drawFittedText('செலுத்த வேண்டிய நாட்கள்', rightBoxX + 6, attTitleY + 28, rightBoxW / 2 - 12, 7.2, false);
  drawFittedText('भुगतान किए गए दिन', rightBoxX + 6, attTitleY + 40, rightBoxW / 2 - 12, 7.2, false);

  // LOP Days sub-cell: numeric value on top-right
  setFont(8.8, true);
  ctx.fillText('LOP Days', attMidX + 6, attTitleY + 14);
  setFont(10.5, true);
  ctx.textAlign = 'right';
  ctx.fillText(formatMoney2(slip.lopDays), marginX + contentW - 7, attTitleY + 15);
  ctx.textAlign = 'left';
  drawFittedText('ஊதிய நாட்கள் இழப்பு', attMidX + 6, attTitleY + 28, rightBoxW / 2 - 12, 7.2, false);
  drawFittedText('बिना वेतन दिन', attMidX + 6, attTitleY + 40, rightBoxW / 2 - 12, 7.2, false);

  // Breakdown micro-caption cleanly at bottom of Attendance cell
  ctx.fillStyle = '#444444';
  drawFittedText(
    `Reg: ${slip.regularDaysPresent}d | Sun: ${slip.sundaysWorked}d (${slip.sundayPaidDays} paid) | Abs: ${slip.absentDays}d`,
    rightBoxX + 6,
    midSepY - 5,
    rightBoxW - 12,
    7,
    false
  );
  ctx.fillStyle = '#000000';

  // Right-Lower: Payment Date
  setFont(8.8, true);
  ctx.fillText('Payment Date:', rightBoxX + 6, midSepY + 16);
  drawFittedText('வழங்கிய தேதி / भुगतान तिथि', rightBoxX + 6, midSepY + 29, rightBoxW - 12, 7.5, false);
  setFont(10.5, true);
  ctx.textAlign = 'center';
  ctx.fillText(slip.paymentDateLabel, rightBoxX + rightBoxW / 2, midSepY + 58);
  ctx.textAlign = 'left';

  // 4. Earnings & Deductions 5-Column Table
  const tableY = boxY + boxH + 10;
  const colW = [
    contentW * 0.345, // Earnings Components (~274)
    contentW * 0.12,  // Fixed Amount (~95)
    contentW * 0.12,  // Earned Amount (~95)
    contentW * 0.295, // Deductions Components (~234)
    contentW * 0.12   // Amount (~95)
  ];
  const colX = [
    marginX,
    marginX + colW[0],
    marginX + colW[0] + colW[1],
    marginX + colW[0] + colW[1] + colW[2],
    marginX + colW[0] + colW[1] + colW[2] + colW[3]
  ];

  const tHeaderH = 42;
  const tRowH = 19;
  const hasOtherDeduction = slip.holdingAmount + slip.lopDeduction > 0;
  const numRows = hasOtherDeduction ? 4 : 3;
  const tTotalsH = 22;
  const tableH = tHeaderH + numRows * tRowH + tTotalsH;

  // Subtle horizontal row dividers for easy visual tracking
  ctx.strokeStyle = '#d1d5db';
  ctx.beginPath();
  for (let r = 1; r < numRows; r++) {
    const lineY = tableY + tHeaderH + r * tRowH;
    ctx.moveTo(marginX, lineY);
    ctx.lineTo(marginX + contentW, lineY);
  }
  ctx.stroke();
  ctx.strokeStyle = '#000000';

  ctx.strokeRect(marginX, tableY, contentW, tableH);
  ctx.beginPath();
  for (let i = 1; i < colX.length; i++) {
    ctx.moveTo(colX[i], tableY);
    ctx.lineTo(colX[i], tableY + tableH);
  }
  ctx.moveTo(marginX, tableY + tHeaderH);
  ctx.lineTo(marginX + contentW, tableY + tHeaderH);
  const totalsY = tableY + tHeaderH + numRows * tRowH;
  ctx.moveTo(marginX, totalsY);
  ctx.lineTo(marginX + contentW, totalsY);
  ctx.stroke();

  // Table Headers (proportionally scaled so no text is squished or touches borders)
  const drawHeaderCell = (cIdx: number, en: string, ta: string, hi: string) => {
    const cx = colX[cIdx] + colW[cIdx] / 2;
    const maxW = colW[cIdx] - 10;
    drawFittedText(en, cx, tableY + 13, maxW, 8.2, true, 'center');
    drawFittedText(ta, cx, tableY + 25, maxW, 7.2, false, 'center');
    drawFittedText(hi, cx, tableY + 37, maxW, 7.2, false, 'center');
  };

  drawHeaderCell(0, 'Earnings Components', 'ஊதிய விளக்கம்', 'आय घटक');
  drawHeaderCell(1, 'Fixed Amount', 'நிலையான வருவாய்', 'निश्चित राशि');
  drawHeaderCell(2, 'Earned Amount', 'ஈட்டிய வருவாய்', 'अर्जित राशि');
  drawHeaderCell(3, 'Deductions Components', 'கழிக்கப்பட்ட விவரம்', 'कटौती घटक');
  drawHeaderCell(4, 'Amount', 'கழிக்கப்பட்ட தொகை', 'राशि');
  ctx.textAlign = 'left';

  const eRows = [
    {
      en: 'BASIC WITH DA',
      ta: 'அடிப்படை ஊதியம்',
      hi: 'मूल वेतन एवं डीए',
      fixed: formatMoney2(slip.fixedBasic),
      earned: formatMoney2(slip.earnedBasic)
    },
    {
      en: 'HOUSE RENT ALLOWANCE',
      ta: 'வீட்டு வாடகைப்படி',
      hi: 'मकान किराया भत्ता',
      fixed: formatMoney2(slip.fixedHra),
      earned: formatMoney2(slip.earnedHra)
    },
    {
      en: 'SPECIAL ALLOWANCE',
      ta: 'சிறப்பு படி',
      hi: 'विशेष भत्ता',
      fixed: formatMoney2(slip.fixedSpecialAllowance),
      earned: formatMoney2(slip.earnedSpecialAllowance)
    }
  ];

  const dRows = [
    {
      en: 'PF',
      ta: 'வருங்கால வைப்பு நிதி',
      hi: 'भविष्य निधि',
      amount: slip.pf > 0 ? formatMoney2(slip.pf) : '0.00'
    },
    {
      en: 'ESI',
      ta: 'தொழிலாளர் காப்பீடு',
      hi: 'ईएसआई',
      amount: slip.esi > 0 ? formatMoney2(slip.esi) : '0.00'
    },
    {
      en: 'SALARY ADVANCE',
      ta: 'சம்பள முன்பணம்',
      hi: 'वेतन अग्रिम',
      amount: slip.salaryAdvance > 0 ? formatMoney2(slip.salaryAdvance) : '0.00'
    }
  ];

  if (hasOtherDeduction) {
    eRows.push({ en: '', ta: '', hi: '', fixed: '', earned: '' });
    dRows.push({
      en: 'OTHER DEDUCTION',
      ta: 'பிற கழிவுகள்',
      hi: 'अन्य कटौती',
      amount: formatMoney2(slip.holdingAmount + slip.lopDeduction)
    });
  }

  for (let i = 0; i < numRows; i++) {
    const ry = tableY + tHeaderH + 13 + i * tRowH;
    const er = eRows[i];
    const dr = dRows[i];

    if (er && er.en) {
      // Proportional sub-columns inside Earnings Components (never colliding)
      const e1 = colX[0] + 6;
      const e2 = colX[0] + 114;
      const e3 = colX[0] + 196;
      drawFittedText(er.en, e1, ry, e2 - e1 - 6, 7.8, true);
      drawFittedText(er.ta, e2, ry, e3 - e2 - 6, 7.3, false);
      drawFittedText(er.hi, e3, ry, colX[1] - e3 - 6, 7.3, false);

      setFont(8.5, false);
      ctx.textAlign = 'right';
      ctx.fillText(er.fixed, colX[1] + colW[1] - 6, ry);
      ctx.fillText(er.earned, colX[2] + colW[2] - 6, ry);
      ctx.textAlign = 'left';
    }

    if (dr && dr.en) {
      // Proportional sub-columns inside Deductions Components (never colliding)
      const d1 = colX[3] + 6;
      const d2 = colX[3] + 84;
      const d3 = colX[3] + 170;
      drawFittedText(dr.en, d1, ry, d2 - d1 - 6, 7.8, true);
      drawFittedText(dr.ta, d2, ry, d3 - d2 - 6, 7.3, false);
      drawFittedText(dr.hi, d3, ry, colX[4] - d3 - 6, 7.3, false);

      setFont(8.5, false);
      ctx.textAlign = 'right';
      ctx.fillText(dr.amount, colX[4] + colW[4] - 6, ry);
      ctx.textAlign = 'left';
    }
  }

  // Table Totals Row (measured runs so labels never collide)
  const totTextY = totalsY + 15;
  drawMeasuredRuns(colX[0] + 5, totTextY, colW[0] - 10, [
    { text: 'Total Earnings / ', size: 8.2, bold: true },
    { text: 'மொத்த ஊதியத் தொகை / ', size: 7.5, bold: false },
    { text: 'कुल आय', size: 7.5, bold: false }
  ]);

  setFont(9, true);
  ctx.textAlign = 'right';
  ctx.fillText(formatMoney2(slip.fixedTotal), colX[1] + colW[1] - 6, totTextY);
  ctx.fillText(formatMoney2(slip.earnedTotal), colX[2] + colW[2] - 6, totTextY);
  ctx.textAlign = 'left';

  drawMeasuredRuns(colX[3] + 5, totTextY, colW[3] - 10, [
    { text: 'Total Deductions / ', size: 8.2, bold: true },
    { text: 'மொத்த கழிவு / ', size: 7.5, bold: false },
    { text: 'कुल कटौती', size: 7.5, bold: false }
  ]);

  setFont(9, true);
  ctx.textAlign = 'right';
  ctx.fillText(formatMoney2(slip.totalDeductions), colX[4] + colW[4] - 6, totTextY);
  ctx.textAlign = 'left';

  // 5. Net Salary & Words Row (using measured runs so Tamil & Hindi never overlap)
  const netY = tableY + tableH + 22;
  drawMeasuredRuns(marginX, netY, colX[2] - marginX - 16, [
    { text: 'Net Salary / ', size: 9, bold: true },
    { text: 'வீட்டிற்கு எடுத்துச் செல்லும் தொகை / ', size: 8.2, bold: true },
    { text: 'शुद्ध वेतन', size: 8.2, bold: false }
  ]);

  setFont(10.5, true);
  ctx.textAlign = 'right';
  ctx.fillText(formatMoneyComma2(slip.netSalary), colX[2] + colW[2] - 6, netY);
  ctx.textAlign = 'left';

  drawFittedText(slip.netSalaryInWords, colX[3] + 6, netY, colW[3] + colW[4] - 12, 9.5, false);

  // 6. Authorized Signature Block (Bottom Right)
  const sigCenterX = marginX + contentW - 85;
  const sigLineY = Math.min(PAGE_H - 52, netY + 60);

  if (signatureImg && signatureImg.width > 0 && signatureImg.height > 0) {
    const drawW = 128;
    const drawH = Math.min(44, drawW * (signatureImg.height / signatureImg.width));
    ctx.drawImage(
      signatureImg,
      sigCenterX - drawW / 2,
      sigLineY - drawH - 3,
      drawW,
      drawH
    );
  }

  ctx.beginPath();
  ctx.moveTo(sigCenterX - 68, sigLineY);
  ctx.lineTo(sigCenterX + 68, sigLineY);
  ctx.stroke();

  ctx.textAlign = 'center';
  setFont(9.2, true);
  ctx.fillText('Authorized Signature', sigCenterX, sigLineY + 14);
  setFont(7.8, false);
  ctx.fillText('அங்கீகரிக்கப்பட்ட கையொப்பம்', sigCenterX, sigLineY + 26);
  ctx.fillText('अधिकृत हस्ताक्षर', sigCenterX, sigLineY + 38);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

async function loadSignatureImage(): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = authorizedSignatureUrl;
  });
}

async function ensureFontsLoaded(): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore if font loading rejects
    }
  }
}

export async function downloadSingleSalarySlipPdf(
  slip: SalarySlipData,
  monthName: string,
  year: number
): Promise<void> {
  const [, signatureImg] = await Promise.all([ensureFontsLoaded(), loadSignatureImage()]);
  const doc = new jsPDF('l', 'pt', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const imgData = renderSalarySlipToDataUrl(slip, signatureImg);
  if (imgData) {
    doc.addImage(imgData, 'PNG', 0, 0, pageWidth, pageHeight);
  }
  const cleanName = (slip.employee.fullName || slip.employee.employeeId).replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`Salary_Slip_${slip.employee.employeeId}_${cleanName}_${monthName}_${year}.pdf`);
}

export async function downloadCombinedSalarySlipsPdf(
  slips: SalarySlipData[],
  monthName: string,
  year: number
): Promise<void> {
  if (slips.length === 0) return;
  const [, signatureImg] = await Promise.all([ensureFontsLoaded(), loadSignatureImage()]);
  const doc = new jsPDF('l', 'pt', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  slips.forEach((slip, idx) => {
    if (idx > 0) doc.addPage();
    const imgData = renderSalarySlipToDataUrl(slip, signatureImg);
    if (imgData) {
      doc.addImage(imgData, 'PNG', 0, 0, pageWidth, pageHeight);
    }
  });

  doc.save(`Salary_Slips_Combined_${monthName}_${year}_${slips.length}_Staff.pdf`);
}
