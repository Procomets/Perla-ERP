import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDate, formatQty2, round2 } from '../utils/formatters';

export interface StatementReportPdfItem {
  companyName: string;
  subcontractorName?: string;
  poNumber: string;
  styleNo: string;
  itemName: string;
  lines: {
    colourName: string;
    process: string;
    unit: string;
    orderQty: number;
    receivedQty: number;
    dispatchQty: number;
    invoicedQty: number;
    dispatchBalance: number;
    receiveBalance: number;
    isAllThreeEqual: boolean;
  }[];
  totalOrderQty: number;
  totalReceivedQty: number;
  totalDispatchQty: number;
  totalInvoicedQty: number;
  totalDispatchBalance: number;
  totalReceiveBalance: number;
  isAllThreeEqual: boolean;
}

export interface StatementReportPdfParams {
  items: StatementReportPdfItem[];
  customerName?: string;
  styleNo?: string;
  poNumber?: string;
  statusFilter?: string;
  startDate?: string;
  endDate?: string;
}

export class StatementReportPdfService {
  static downloadStatementReportPdf(params: StatementReportPdfParams): void {
    const jsPdfConstructor: any = (jsPDF as any).default || jsPDF;
    const doc = new jsPdfConstructor({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4'
    });

    const runAutoTable = (autoTable as any).default || autoTable;
    const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
    const margin = 10;
    let currentY = margin;

    // 1. Company Letterhead Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(31, 78, 121); // #1F4E79
    doc.text('PERLA TEXTILES PROCESSOR', pageWidth / 2, currentY + 3, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(80, 80, 80);
    doc.text(
      'Factory: No. 48/2, SIDCO Industrial Estate, Thirumudivakkam, Chennai - 600044, Tamil Nadu.',
      pageWidth / 2,
      currentY + 8,
      { align: 'center' }
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(0, 0, 0);
    doc.text('STATEMENT RECONCILIATION & ORDER AUDIT REPORT (WITH COLOURS)', pageWidth / 2, currentY + 14, { align: 'center' });

    currentY += 18;

    // 2. Filter Information Box
    doc.setFontSize(8);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, currentY, pageWidth - margin * 2, 12, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(50, 50, 50);
    doc.text('Customer:', margin + 4, currentY + 4.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(params.customerName || 'All Customers', margin + 22, currentY + 4.5);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(50, 50, 50);
    doc.text('Filter Scope:', margin + 95, currentY + 4.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    const scopeParts: string[] = [];
    if (params.styleNo && params.styleNo !== 'all') scopeParts.push(`Style: ${params.styleNo}`);
    if (params.poNumber && params.poNumber !== 'all') scopeParts.push(`PO: ${params.poNumber}`);
    if (params.statusFilter && params.statusFilter !== 'all') scopeParts.push(`Status: ${params.statusFilter}`);
    doc.text(scopeParts.length > 0 ? scopeParts.join(' | ') : 'All Styles & Purchase Orders', margin + 116, currentY + 4.5);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(50, 50, 50);
    doc.text('Generated On:', pageWidth - margin - 48, currentY + 4.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(formatDate(new Date().toISOString()), pageWidth - margin - 24, currentY + 4.5);

    // Filter box second line: Date range & counts
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(50, 50, 50);
    doc.text('Date Range:', margin + 4, currentY + 9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    const dateRangeStr =
      params.startDate || params.endDate
        ? `${params.startDate ? formatDate(params.startDate) : 'Start'} to ${
            params.endDate ? formatDate(params.endDate) : 'Present'
          }`
        : 'All Available Dates';
    doc.text(dateRangeStr, margin + 24, currentY + 9);

    const totalOrders = params.items.length;
    const totalLines = params.items.reduce((sum, it) => sum + it.lines.length, 0);
    const grandOrderQty = round2(params.items.reduce((sum, it) => sum + (Number(it.totalOrderQty) || 0), 0));
    const grandInwardQty = round2(params.items.reduce((sum, it) => sum + (Number(it.totalReceivedQty) || 0), 0));
    const grandDispatchQty = round2(params.items.reduce((sum, it) => sum + (Number(it.totalDispatchQty) || 0), 0));
    const grandInvoicedQty = round2(params.items.reduce((sum, it) => sum + (Number(it.totalInvoicedQty) || 0), 0));

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(50, 50, 50);
    doc.text('Summary:', margin + 95, currentY + 9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Orders: ${totalOrders} | Lines: ${totalLines} | Ordered: ${formatQty2(grandOrderQty)} | Inward: ${formatQty2(grandInwardQty)} | Dispatched: ${formatQty2(grandDispatchQty)} | Invoiced: ${formatQty2(grandInvoicedQty)}`,
      margin + 112,
      currentY + 9
    );

    currentY += 15;

    // 3. Prepare Table Rows (Hierarchical PO with Subrows for Colours)
    const tableBody: any[] = [];

    params.items.forEach((item, itemIdx) => {
      const poOrd = round2(item.totalOrderQty);
      const poRec = round2(item.totalReceivedQty);
      const poDisp = round2(item.totalDispatchQty);
      const poInv = round2(item.totalInvoicedQty);
      const poDispBal = round2(item.totalDispatchBalance);
      const poRecBal = round2(item.totalReceiveBalance);

      // Parent PO Summary Row
      const poEqualNote = item.isAllThreeEqual
        ? ` (Reconciled: ${formatQty2(poOrd)} / ${formatQty2(poRec)} / ${formatQty2(poDisp)})`
        : '';

      tableBody.push([
        {
          content: `${itemIdx + 1}. ${item.companyName}`,
          styles: { fontStyle: 'bold', fillColor: [241, 245, 249], textColor: [15, 23, 42] }
        },
        {
          content: item.subcontractorName || '—',
          styles: { fontStyle: 'bold', fillColor: [241, 245, 249], textColor: [51, 65, 85] }
        },
        {
          content: `PO: ${item.poNumber}\nStyle: ${item.styleNo}`,
          styles: { fontStyle: 'bold', fillColor: [241, 245, 249], textColor: [15, 23, 42] }
        },
        {
          content: `${item.lines.length} Colours${poEqualNote}`,
          styles: { fontStyle: 'bold', fillColor: [241, 245, 249], textColor: [31, 78, 121] }
        },
        {
          content: formatQty2(poOrd),
          styles: { fontStyle: 'bold', fillColor: [241, 245, 249], halign: 'right', textColor: [15, 23, 42] }
        },
        {
          content: formatQty2(poRec),
          styles: { fontStyle: 'bold', fillColor: [241, 245, 249], halign: 'right', textColor: [15, 23, 42] }
        },
        {
          content: formatQty2(poDisp),
          styles: { fontStyle: 'bold', fillColor: [241, 245, 249], halign: 'right', textColor: [15, 23, 42] }
        },
        {
          content: formatQty2(poDispBal),
          styles: {
            fontStyle: 'bold',
            fillColor: [241, 245, 249],
            halign: 'right',
            textColor: poDispBal === 0 ? [22, 101, 52] : [180, 83, 9]
          }
        },
        {
          content: formatQty2(poRecBal),
          styles: {
            fontStyle: 'bold',
            fillColor: [241, 245, 249],
            halign: 'right',
            textColor: poRecBal === 0 ? [22, 101, 52] : [194, 65, 12]
          }
        },
        {
          content: formatQty2(poInv),
          styles: { fontStyle: 'bold', fillColor: [241, 245, 249], halign: 'right', textColor: [31, 78, 121] }
        },
        {
          content: item.isAllThreeEqual ? 'Reconciled' : 'In Progress',
          styles: {
            fontStyle: 'bold',
            fillColor: [241, 245, 249],
            halign: 'center',
            textColor: item.isAllThreeEqual ? [22, 101, 52] : [71, 85, 105]
          }
        }
      ]);

      // Subrows: Each Colour Line under this PO
      item.lines.forEach((line) => {
        const lineOrd = round2(line.orderQty);
        const lineRec = round2(line.receivedQty);
        const lineDisp = round2(line.dispatchQty);
        const lineInv = round2(line.invoicedQty);
        const lineDispBal = round2(line.dispatchBalance);
        const lineRecBal = round2(line.receiveBalance);
        const lineEqual = line.isAllThreeEqual || (lineOrd === lineRec && lineRec === lineDisp && lineOrd > 0);

        const lineEqualNote = lineEqual
          ? `Equal (${formatQty2(lineOrd)} / ${formatQty2(lineRec)} / ${formatQty2(lineDisp)})`
          : lineDispBal === 0 && lineRecBal === 0
          ? 'Completed'
          : lineDispBal > 0
          ? `Pending Dispatch (${formatQty2(lineDispBal)})`
          : 'Pending Inward';

        tableBody.push([
          { content: '', styles: { fillColor: [255, 255, 255] } }, // Indented Company
          { content: '', styles: { fillColor: [255, 255, 255] } }, // Subcontractor
          { content: `— ${line.process}`, styles: { textColor: [100, 116, 139], fontSize: 7.5 } },
          { content: `• ${line.colourName} (${line.unit})`, styles: { fontStyle: 'bold', textColor: [30, 41, 59] } },
          { content: formatQty2(lineOrd), styles: { halign: 'right' } },
          { content: formatQty2(lineRec), styles: { halign: 'right', textColor: [31, 78, 121], fontStyle: 'bold' } },
          { content: formatQty2(lineDisp), styles: { halign: 'right', textColor: [5, 150, 105], fontStyle: 'bold' } },
          {
            content: formatQty2(lineDispBal),
            styles: {
              halign: 'right',
              fontStyle: 'bold',
              textColor: lineDispBal === 0 ? [22, 101, 52] : [180, 83, 9]
            }
          },
          {
            content: formatQty2(lineRecBal),
            styles: {
              halign: 'right',
              fontStyle: 'bold',
              textColor: lineRecBal === 0 ? [22, 101, 52] : [194, 65, 12]
            }
          },
          { content: formatQty2(lineInv), styles: { halign: 'right', textColor: [31, 78, 121], fontStyle: 'bold' } },
          {
            content: lineEqualNote,
            styles: {
              halign: 'center',
              fontSize: 7.5,
              textColor: lineEqual ? [22, 101, 52] : [100, 116, 139]
            }
          }
        ]);
      });
    });

    // Grand Totals Summary Row
    const grandDispatchBal = round2(grandInwardQty - grandDispatchQty);
    const grandReceiveBal = round2(grandOrderQty - grandInwardQty);

    tableBody.push([
      { content: 'GRAND TOTALS', colSpan: 4, styles: { fontStyle: 'bold', fillColor: [31, 78, 121], textColor: [255, 255, 255], halign: 'center' } },
      { content: formatQty2(grandOrderQty), styles: { fontStyle: 'bold', fillColor: [31, 78, 121], textColor: [255, 255, 255], halign: 'right' } },
      { content: formatQty2(grandInwardQty), styles: { fontStyle: 'bold', fillColor: [31, 78, 121], textColor: [255, 255, 255], halign: 'right' } },
      { content: formatQty2(grandDispatchQty), styles: { fontStyle: 'bold', fillColor: [31, 78, 121], textColor: [255, 255, 255], halign: 'right' } },
      { content: formatQty2(grandDispatchBal), styles: { fontStyle: 'bold', fillColor: [31, 78, 121], textColor: [255, 255, 255], halign: 'right' } },
      { content: formatQty2(grandReceiveBal), styles: { fontStyle: 'bold', fillColor: [31, 78, 121], textColor: [255, 255, 255], halign: 'right' } },
      { content: formatQty2(grandInvoicedQty), styles: { fontStyle: 'bold', fillColor: [31, 78, 121], textColor: [255, 255, 255], halign: 'right' } },
      { content: grandDispatchBal === 0 && grandReceiveBal === 0 ? 'Fully Reconciled' : 'Open Balance', styles: { fontStyle: 'bold', fillColor: [31, 78, 121], textColor: [255, 255, 255], halign: 'center' } }
    ]);

    runAutoTable(doc, {
      startY: currentY,
      head: [
        [
          'Company Name',
          'Subcontractor',
          'Style No / PO No',
          'Colours (Lines)',
          'Order Qty',
          'Received Qty (Inward)',
          'Dispatch Qty',
          'Received Balance',
          'Order Balance',
          'Invoiced Qty',
          'Status'
        ]
      ],
      body: tableBody,
      theme: 'grid',
      styles: {
        fontSize: 8,
        cellPadding: 1.8,
        lineColor: [226, 232, 240],
        lineWidth: 0.15
      },
      headStyles: {
        fillColor: [31, 78, 121],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center'
      },
      columnStyles: {
        0: { cellWidth: 33 },
        1: { cellWidth: 29 },
        2: { cellWidth: 31 },
        3: { cellWidth: 36 },
        4: { cellWidth: 18, halign: 'right' },
        5: { cellWidth: 20, halign: 'right' },
        6: { cellWidth: 19, halign: 'right' },
        7: { cellWidth: 21, halign: 'right' },
        8: { cellWidth: 21, halign: 'right' },
        9: { cellWidth: 19, halign: 'right' },
        10: { cellWidth: 30, halign: 'center' }
      },
      margin: { left: margin, right: margin, bottom: margin },
      didDrawPage: (data: any) => {
        // Footer: Page Number & Audit notice
        const str = `Page ${doc.getNumberOfPages()}  •  Perla ERP Statement Audit  •  Confidential`;
        doc.setFontSize(7.5);
        doc.setTextColor(150, 150, 150);
        doc.text(str, pageWidth / 2, doc.internal.pageSize.getHeight() - 5, { align: 'center' });
      }
    });

    const safeName = (params.customerName || 'Statement_Report').replace(/[^a-zA-Z0-9]/g, '_');
    const dateStr = new Date().toISOString().split('T')[0];
    doc.save(`Perla_Statement_Report_${safeName}_${dateStr}.pdf`);
  }
}
