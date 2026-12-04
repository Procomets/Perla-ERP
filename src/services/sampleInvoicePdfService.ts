import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { SampleInvoice } from '../types/sampleInvoice';
import { CompanyInvoiceSettings } from '../types/invoice';
import { DEFAULT_INVOICE_SETTINGS } from './invoiceSettingsService';

function formatSlashDate(dateStr?: string): string {
  if (!dateStr || dateStr === '-') return '—';
  try {
    const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return `${match[3]}/${match[2]}/${match[1]}`;
    }
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      return `${dd}/${mm}/${yyyy}`;
    }
  } catch {}
  return dateStr;
}

function formatNum2(val: number): string {
  return (Number(val) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export class SampleInvoicePdfService {
  static generatePdfDoc(invoice: SampleInvoice, settings?: CompanyInvoiceSettings): jsPDF {
    const jsPdfConstructor: any = (jsPDF as any).default || jsPDF;
    const doc = new jsPdfConstructor({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4'
    });

    const runAutoTable = (autoTable as any).default || autoTable;
    const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
    const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
    const margin = 7;
    const contentWidth = pageWidth - margin * 2; // 196mm

    const itemCount = (invoice.items || []).length;
    const density =
      itemCount <= 8
        ? {
            titleSize: 13,
            titleStep: 6.5,
            headerHeight: 31,
            companySize: 14.5,
            metaHeight: 34,
            metaGap: 2,
            headFont: 7.5,
            bodyFont: 8.2,
            headPadV: 2.3,
            bodyPadV: 2.4,
            footHeight: 8.5,
            footFont: 9.5,
            bottomBoxHeight: 54,
            bankTitleSize: 9.5,
            bankTextSize: 9,
            wordsSize: 9,
            declTitleSize: 9,
            declTextSize: 8.5,
            summaryRowFont: 9,
            totalAmtFont: 10.5,
            signatureHeight: 20,
            sigFont: 9.5,
            sigBottomOffset: 17.5
          }
        : itemCount <= 12
          ? {
              titleSize: 12.5,
              titleStep: 6,
              headerHeight: 29.5,
              companySize: 14,
              metaHeight: 32.5,
              metaGap: 1.8,
              headFont: 7.3,
              bodyFont: 7.7,
              headPadV: 2.0,
              bodyPadV: 1.9,
              footHeight: 8,
              footFont: 9.2,
              bottomBoxHeight: 51,
              bankTitleSize: 9.2,
              bankTextSize: 8.7,
              wordsSize: 8.7,
              declTitleSize: 8.7,
              declTextSize: 8.2,
              summaryRowFont: 8.8,
              totalAmtFont: 10.2,
              signatureHeight: 18,
              sigFont: 9.2,
              sigBottomOffset: 16
            }
          : {
              titleSize: 12,
              titleStep: 5.5,
              headerHeight: 28,
              companySize: 14,
              metaHeight: 31,
              metaGap: 1.5,
              headFont: 7.0,
              bodyFont: 7.2,
              headPadV: 1.8,
              bodyPadV: 1.5,
              footHeight: 7.5,
              footFont: 9,
              bottomBoxHeight: 48,
              bankTitleSize: 9,
              bankTextSize: 8.5,
              wordsSize: 8.5,
              declTitleSize: 8.5,
              declTextSize: 8,
              summaryRowFont: 8.5,
              totalAmtFont: 10,
              signatureHeight: 16,
              sigFont: 9,
              sigBottomOffset: 14.5
            };

    // Core company details fetched from General Settings (Tax & Issuer Settings)
    const cfg = settings || DEFAULT_INVOICE_SETTINGS;
    const companyName = (cfg.companyName || DEFAULT_INVOICE_SETTINGS.companyName).toUpperCase();
    const addressLine = [cfg.addressLine1, cfg.addressLine2].filter(Boolean).join(', ');
    const cityPin = [cfg.city, cfg.pincode].filter(Boolean).join(' - ');
    const statePart = cfg.state ? `State: ${cfg.state}` : '';
    const codePart = cfg.stateCode ? `Code: ${cfg.stateCode}` : '';
    const cityStateLine = [cityPin, statePart, codePart].filter(Boolean).join(', ');
    const phoneText = cfg.dcPhone || cfg.phone || DEFAULT_INVOICE_SETTINGS.dcPhone || '';
    const emailText = cfg.email || DEFAULT_INVOICE_SETTINGS.email;
    const gstin = cfg.gstin || DEFAULT_INVOICE_SETTINGS.gstin;
    const bankName = cfg.bankName || DEFAULT_INVOICE_SETTINGS.bankName;
    const accountNo = cfg.accountNumber || DEFAULT_INVOICE_SETTINGS.accountNumber;
    const ifsc = cfg.ifscCode || DEFAULT_INVOICE_SETTINGS.ifscCode;
    const declarationText =
      cfg.declaration ||
      'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.';
    const signatoryLabel = cfg.signatoryDesignation || cfg.signatoryName || 'Authorised Signatory';

    let y = margin;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.32);

    // --- 1. Centered INVOICE Title & Company Header Box ---
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(density.titleSize);
    doc.setTextColor(0, 0, 0);
    doc.text('INVOICE', pageWidth / 2, y + density.titleStep * 0.68, { align: 'center' });

    y += density.titleStep;
    const headerHeight = density.headerHeight;
    doc.rect(margin, y, contentWidth, headerHeight);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(density.companySize);
    doc.text(companyName, pageWidth / 2, y + headerHeight * 0.20, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(addressLine || 'No.107, SIDCO Industrial Estate, Thirumudivakkam', pageWidth / 2, y + headerHeight * 0.36, {
      align: 'center'
    });
    doc.text(cityStateLine || 'Chennai - 600044, State: Tamil Nadu, Code: 33', pageWidth / 2, y + headerHeight * 0.51, {
      align: 'center'
    });
    doc.text(`Mobile: ${phoneText}`, pageWidth / 2, y + headerHeight * 0.65, { align: 'center' });
    doc.text(`Email: ${emailText}`, pageWidth / 2, y + headerHeight * 0.79, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(`GSTIN No: ${gstin}`, pageWidth / 2, y + headerHeight * 0.94, { align: 'center' });

    y += headerHeight;

    // --- 2. Two-Column Customer & Invoice Metadata Box ---
    const metaHeight = density.metaHeight;
    const leftW = contentWidth * 0.54;
    const rightW = contentWidth - leftW;

    doc.rect(margin, y, leftW, metaHeight);
    doc.rect(margin + leftW, y, rightW, metaHeight);

    // Left: MAIN CUSTOMER
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('MAIN CUSTOMER:', margin + 2.5, y + 4.8);
    doc.setFontSize(10);
    doc.text((invoice.vendorName || '—').toUpperCase(), margin + 2.5, y + 9.6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const addrLines = doc.splitTextToSize(invoice.vendorAddress || '', leftW - 6);
    let addrY = y + 14.2;
    addrLines.slice(0, 2).forEach((line: string) => {
      doc.text(line, margin + 2.5, addrY);
      addrY += 4.2;
    });
    doc.text(`Ph: ${invoice.vendorPhone || ''}`, margin + 2.5, y + metaHeight - 7.2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(`GSTIN. ${invoice.vendorGst || 'N/A'}`, margin + 2.5, y + metaHeight - 2.4);

    // Right: Invoice No, Invoice Date, HSN/SAC
    doc.line(margin + leftW, y + 10.5, margin + contentWidth, y + 10.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(`Invoice No : ${invoice.invoiceNo}`, margin + leftW + 2.5, y + 6.5);
    doc.setFont('helvetica', 'normal');
    doc.text(`Date : ${formatSlashDate(invoice.invoiceDate)}`, margin + contentWidth - 2.5, y + 6.5, {
      align: 'right'
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(`HSN/SAC: ${invoice.hsnSacCode || cfg.defaultHsnSacCode || '998821'}`, margin + leftW + 2.5, y + 17);

    y += metaHeight + density.metaGap;

    // --- 3. Line Items Table (15 columns, row-spanned by Inward Line: Total Qty, Rate & Amount once per inward) ---
    const colWidths = [6, 16, 10, 13.5, 14, 18, 22, 10.5, 8.5, 16, 10, 10, 11.5, 12, 18]; // sum = 196mm

    const inwardGroupMap = new Map<string, typeof invoice.items>();
    (invoice.items || []).forEach((it) => {
      const key = `${it.inwardId || ''}__${
        it.inwardItemId ||
        `${(it.custDcNo || '').trim().toLowerCase()}||${(it.styleNo || '').trim().toLowerCase()}||${(it.colour || '').trim().toLowerCase()}||${(it.itemName || '').trim().toLowerCase()}||${(it.washType || '').trim().toLowerCase()}`
      }`;
      const list = inwardGroupMap.get(key);
      if (list) list.push(it);
      else inwardGroupMap.set(key, [it]);
    });

    const bodyRows: any[] = [];
    let groupSn = 0;
    inwardGroupMap.forEach((grpItems) => {
      groupSn += 1;
      const span = grpItems.length;
      const grpTotalOutQty = grpItems.reduce((s, x) => s + (Number(x.qty) || 0), 0);
      const grpRate = Number(grpItems[0]?.rate || 0);
      const grpAmount = Number((grpTotalOutQty * grpRate).toFixed(2));
      grpItems.forEach((it, lIdx) => {
        if (lIdx === 0) {
          bodyRows.push([
            { content: String(groupSn), rowSpan: span, styles: { valign: 'middle', halign: 'center' } },
            { content: formatSlashDate(it.custDcDate), rowSpan: span, styles: { valign: 'middle' } },
            { content: it.custDcNo || '—', rowSpan: span, styles: { valign: 'middle' } },
            { content: it.styleNo || '—', rowSpan: span, styles: { valign: 'middle' } },
            { content: it.colour || '—', rowSpan: span, styles: { valign: 'middle' } },
            { content: it.itemName || '—', rowSpan: span, styles: { valign: 'middle' } },
            { content: it.washType || '—', rowSpan: span, styles: { valign: 'middle' } },
            { content: formatNum2(it.inwQty), rowSpan: span, styles: { valign: 'middle', halign: 'right' } },
            { content: it.unit || 'PCS', rowSpan: span, styles: { valign: 'middle', halign: 'center' } },
            formatSlashDate(it.outDcDate),
            it.outDcNo || '—',
            formatNum2(it.qty),
            { content: formatNum2(grpTotalOutQty), rowSpan: span, styles: { valign: 'middle', halign: 'right', fontStyle: 'bold' } },
            { content: formatNum2(grpRate), rowSpan: span, styles: { valign: 'middle', halign: 'right' } },
            { content: formatNum2(grpAmount), rowSpan: span, styles: { valign: 'middle', halign: 'right', fontStyle: 'bold' } }
          ]);
        } else {
          bodyRows.push([
            formatSlashDate(it.outDcDate),
            it.outDcNo || '—',
            formatNum2(it.qty)
          ]);
        }
      });
    });

    runAutoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 9 },
      head: [
        [
          'SN',
          'Cust DC Date',
          'DC NO',
          'Style No',
          'Colour',
          'ItemName',
          'Type of Wash',
          'Inw Qty',
          'Unit',
          'Out DC Date',
          'Out DC No',
          'Qty',
          'Total Qty',
          'Rate',
          'Amount'
        ]
      ],
      body: bodyRows,
      theme: 'grid',
      styles: {
        lineColor: [0, 0, 0],
        lineWidth: 0.25,
        textColor: [0, 0, 0]
      },
      headStyles: {
        fillColor: [242, 244, 247],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        fontSize: density.headFont,
        cellPadding: { top: density.headPadV, right: 0.55, bottom: density.headPadV, left: 0.55 },
        halign: 'center',
        valign: 'middle'
      },
      bodyStyles: {
        fontSize: density.bodyFont,
        cellPadding: { top: density.bodyPadV, right: 0.55, bottom: density.bodyPadV, left: 0.55 },
        valign: 'middle'
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: colWidths[0] },
        1: { halign: 'left', cellWidth: colWidths[1] },
        2: { halign: 'left', cellWidth: colWidths[2] },
        3: { halign: 'left', cellWidth: colWidths[3] },
        4: { halign: 'left', cellWidth: colWidths[4] },
        5: { halign: 'left', cellWidth: colWidths[5] },
        6: { halign: 'left', cellWidth: colWidths[6] },
        7: { halign: 'right', cellWidth: colWidths[7] },
        8: { halign: 'center', cellWidth: colWidths[8] },
        9: { halign: 'left', cellWidth: colWidths[9] },
        10: { halign: 'left', cellWidth: colWidths[10] },
        11: { halign: 'right', cellWidth: colWidths[11] },
        12: { halign: 'right', cellWidth: colWidths[12] },
        13: { halign: 'right', cellWidth: colWidths[13] },
        14: { halign: 'right', cellWidth: colWidths[14] }
      }
    });

    const tableEndY = (doc as any).lastAutoTable.finalY || y + 40;

    // --- 4. Stretch Table to Cover Full A4 Page & Anchor Bottom Summary ---
    const bottomBoxHeight = density.bottomBoxHeight;
    const signatureHeight = density.signatureHeight;
    const footHeight = density.footHeight;
    const maxPageBottomY = pageHeight - margin; // 290mm
    const totalFooterNeed = footHeight + bottomBoxHeight + signatureHeight;
    const maxTableEndForSamePage = maxPageBottomY - totalFooterNeed;

    let footTopY = tableEndY;
    if (tableEndY <= maxTableEndForSamePage) {
      // Everything fits on the SAME page — stretch column dividers cleanly down to anchor footer
      const fillerHeight = maxTableEndForSamePage - tableEndY;
      if (fillerHeight > 0.5) {
        doc.setLineWidth(0.25);
        doc.rect(margin, tableEndY, contentWidth, fillerHeight);
        let cx = margin;
        for (let i = 0; i < colWidths.length - 1; i++) {
          cx += colWidths[i];
          doc.line(cx, tableEndY, cx, tableEndY + fillerHeight);
        }
      }
      footTopY = maxTableEndForSamePage;
    } else {
      // Only start a new page when the remaining space cannot fit Total + Bank/Tax + Signature
      doc.addPage();
      footTopY = margin;
    }

    // Draw Total Row
    doc.setLineWidth(0.25);
    doc.rect(margin, footTopY, contentWidth, footHeight);
    // Vertical dividers in Total row matching col 7 (Inw Qty) and col 12 (Total Qty)
    const xCol7Start = margin + colWidths.slice(0, 7).reduce((a, b) => a + b, 0);
    const xCol7End = xCol7Start + colWidths[7];
    const xCol12Start = margin + colWidths.slice(0, 12).reduce((a, b) => a + b, 0);
    const xCol12End = xCol12Start + colWidths[12];
    doc.line(xCol7Start, footTopY, xCol7Start, footTopY + footHeight);
    doc.line(xCol7End, footTopY, xCol7End, footTopY + footHeight);
    doc.line(xCol12Start, footTopY, xCol12Start, footTopY + footHeight);
    doc.line(xCol12End, footTopY, xCol12End, footTopY + footHeight);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(density.footFont);
    const footTextY = footTopY + footHeight * 0.69;
    doc.text('Total:', xCol7Start - 2, footTextY, { align: 'right' });
    doc.text(formatNum2(invoice.totalInwQty), xCol7End - 1.5, footTextY, { align: 'right' });
    doc.text('Total:', xCol12Start - 2, footTextY, { align: 'right' });
    doc.text(formatNum2(invoice.totalOutQty), xCol12End - 1.5, footTextY, { align: 'right' });

    y = footTopY + footHeight;

    // --- 5. Bottom Summary Section (Bank Details + Words + Tax Totals) ---
    const sumLeftW = contentWidth * 0.60;
    const sumRightW = contentWidth - sumLeftW;

    doc.setLineWidth(0.32);
    doc.rect(margin, y, sumLeftW, bottomBoxHeight);
    doc.rect(margin + sumLeftW, y, sumRightW, bottomBoxHeight);

    // Left: Bank Details, Amount in words, Declaration
    const bankDividerOffset = bottomBoxHeight * 0.41;
    const wordsDividerOffset = bottomBoxHeight * 0.68;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(density.bankTitleSize);
    doc.text('Bank Details:', margin + 2.5, y + bankDividerOffset * 0.24);
    doc.text(`Bank Name: ${bankName}`, margin + 2.5, y + bankDividerOffset * 0.46);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(density.bankTextSize);
    doc.text(`Account No: ${accountNo}`, margin + 2.5, y + bankDividerOffset * 0.68);
    doc.text(`IFSC Code: ${ifsc}`, margin + 2.5, y + bankDividerOffset * 0.89);

    doc.line(margin, y + bankDividerOffset, margin + sumLeftW, y + bankDividerOffset);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(density.wordsSize);
    const wordsText = `Amount Chargeable (in words) : ${invoice.amountInWords || ''}`;
    const wrappedWords = doc.splitTextToSize(wordsText, sumLeftW - 5);
    let wy = y + bankDividerOffset + 4.5;
    wrappedWords.slice(0, 2).forEach((line: string) => {
      doc.text(line, margin + 2.5, wy);
      wy += 4.5;
    });

    doc.line(margin, y + wordsDividerOffset, margin + sumLeftW, y + wordsDividerOffset);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(density.declTitleSize);
    doc.text('Declaration:', margin + 2.5, y + wordsDividerOffset + 4.3);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(density.declTextSize);
    const declLines = doc.splitTextToSize(declarationText, sumLeftW - 5);
    let dy = y + wordsDividerOffset + 8.6;
    declLines.slice(0, 2).forEach((line: string) => {
      doc.text(line, margin + 2.5, dy);
      dy += 4.1;
    });

    // Right: Totals Breakdown with full table grid
    const summaryRows: { label: string; value: string; bold?: boolean }[] = [
      { label: 'TOTAL', value: formatNum2(invoice.subtotal), bold: true },
      { label: 'Discount', value: formatNum2(invoice.discount) }
    ];

    if (invoice.gstMode === 'cgst_sgst') {
      summaryRows.push({ label: `CGST ${invoice.cgstRate.toFixed(2)}%`, value: formatNum2(invoice.cgstAmount) });
      summaryRows.push({ label: `SGST ${invoice.sgstRate.toFixed(2)}%`, value: formatNum2(invoice.sgstAmount) });
    } else if (invoice.gstMode === 'igst') {
      summaryRows.push({ label: `IGST ${invoice.igstRate.toFixed(2)}%`, value: formatNum2(invoice.igstAmount) });
    } else {
      summaryRows.push({ label: 'GST (Exempt)', value: '0.00' });
    }

    summaryRows.push({ label: 'Forwarding', value: formatNum2(invoice.forwarding) });
    summaryRows.push({ label: 'Round Off', value: formatNum2(invoice.roundOff) });

    const gridTopHeight = bottomBoxHeight * 0.80;
    const rowH = gridTopHeight / summaryRows.length;
    const rightBoxStartX = margin + sumLeftW;
    const rightBoxEndX = margin + contentWidth;
    const xGridMid = rightBoxStartX + sumRightW * 0.56;
    const rxLabel = rightBoxStartX + 2.5;
    const rxVal = rightBoxEndX - 2.5;

    // Vertical divider inside the right totals box from top to bottom
    doc.setLineWidth(0.25);
    doc.line(xGridMid, y, xGridMid, y + bottomBoxHeight);

    doc.setFontSize(density.summaryRowFont);
    summaryRows.forEach((row, idx) => {
      const rowTop = y + idx * rowH;
      const textY = rowTop + rowH / 2 + 1.1;
      doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
      doc.text(row.label, rxLabel, textY);
      doc.text(row.value, rxVal, textY, { align: 'right' });

      // Horizontal grid line at the bottom of each row
      const rowBottom = y + (idx + 1) * rowH;
      doc.setLineWidth(idx === summaryRows.length - 1 ? 0.32 : 0.25);
      doc.line(rightBoxStartX, rowBottom, rightBoxEndX, rowBottom);
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(density.totalAmtFont);
    const totalAmtY = y + gridTopHeight + (bottomBoxHeight - gridTopHeight) * 0.65;
    doc.text('Total Amt:', rxLabel, totalAmtY);
    doc.text(formatNum2(invoice.totalAmount), rxVal, totalAmtY, { align: 'right' });

    // Signature Block
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(density.sigFont);
    doc.text(`FOR ${companyName}`, margin + contentWidth - 2, y + bottomBoxHeight + 5.5, {
      align: 'right'
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(density.sigFont);
    doc.text(signatoryLabel, margin + contentWidth - 8, y + bottomBoxHeight + density.sigBottomOffset, { align: 'right' });

    return doc;
  }

  static downloadPdf(invoice: SampleInvoice, settings?: CompanyInvoiceSettings): void {
    const doc = this.generatePdfDoc(invoice, settings);
    const safeNo = (invoice.invoiceNo || 'Sample_Invoice').replace(/[/\\]/g, '_');
    doc.save(`Sample_Invoice_${safeNo}.pdf`);
  }
}
