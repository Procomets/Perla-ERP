import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Invoice, CompanyInvoiceSettings } from '../types/invoice';
import { formatDate, round2 } from '../utils/formatters';
import { InvoiceSettingsService } from './invoiceSettingsService';
import { POService } from './poService';
import { convertNumberToIndianWords } from '../utils/taxCalculations';

export class InvoicePdfService {
  /**
   * Generates a jsPDF document instance representing the exact official Tax Invoice
   * following the Perla Textiles Processor reference format, using live tax & issuer settings from Firebase.
   */
  static generateInvoicePdfDoc(invoice: Invoice, settings?: CompanyInvoiceSettings): jsPDF {
    const jsPdfConstructor: any = (jsPDF as any).default || jsPDF;
    const doc = new jsPdfConstructor({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4'
    });

    const runAutoTable = (autoTable as any).default || autoTable;

    const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
    const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
    const margin = 9;
    const contentWidth = pageWidth - margin * 2; // 192mm

    const lineCount = (invoice.lines || []).length;
    const density =
      lineCount <= 8
        ? {
            titleBarHeight: 6.5,
            titleFont: 11.5,
            headerBlockHeight: 36,
            companyFont: 10.2,
            buyerBlockHeight: 30,
            headFont: 8.2,
            headPadV: 1.8,
            headPadH: 1.2,
            bodyFont: 8.8,
            bodyPadV: 1.6,
            bodyPadH: 1.2,
            totalRowHeight: 7.2,
            totalRowFont: 9.2,
            tableSpacer: 14,
            bottomBlockHeight: 62,
            taxHeadFont: 7.4,
            taxBodyFont: 7.8,
            taxTotalFont: 9.2,
            taxPad: 0.85
          }
        : lineCount <= 12
          ? {
              titleBarHeight: 6.5,
              titleFont: 11,
              headerBlockHeight: 35,
              companyFont: 10,
              buyerBlockHeight: 29,
              headFont: 8.0,
              headPadV: 1.6,
              headPadH: 1.1,
              bodyFont: 8.4,
              bodyPadV: 1.4,
              bodyPadH: 1.1,
              totalRowHeight: 6.8,
              totalRowFont: 9.0,
              tableSpacer: 10,
              bottomBlockHeight: 60,
              taxHeadFont: 7.2,
              taxBodyFont: 7.6,
              taxTotalFont: 9.0,
              taxPad: 0.8
            }
          : {
              titleBarHeight: 6,
              titleFont: 10.5,
              headerBlockHeight: 34,
              companyFont: 9.8,
              buyerBlockHeight: 28,
              headFont: 7.8,
              headPadV: 1.4,
              headPadH: 1.0,
              bodyFont: 8.0,
              bodyPadV: 1.2,
              bodyPadH: 1.0,
              totalRowHeight: 6.5,
              totalRowFont: 8.8,
              tableSpacer: 6,
              bottomBlockHeight: 58,
              taxHeadFont: 7.0,
              taxBodyFont: 7.4,
              taxTotalFont: 8.8,
              taxPad: 0.75
            };

    // Check GST status
    const isWithoutGst = Boolean(
      invoice.isWithoutGst ||
      invoice.gstType === 'without_gst' ||
      (Number(invoice.totalCgst) === 0 && Number(invoice.totalSgst) === 0 && Number(invoice.totalIgst) === 0 && Number(invoice.cgstRate) === 0)
    );

    // Outer enclosing rectangle
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.35);

    // --- 1. Top Title Bar ---
    const startY = margin;
    const titleBarHeight = density.titleBarHeight;
    doc.rect(margin, startY, contentWidth, titleBarHeight);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(density.titleFont);
    doc.setTextColor(0, 0, 0);
    doc.text(
      'INVOICE',
      pageWidth / 2,
      startY + titleBarHeight * 0.7,
      { align: 'center' }
    );

    // --- 2. Issuer Details (Left) & Invoice Metadata (Right) ---
    const headerBlockY = startY + titleBarHeight;
    const headerBlockHeight = density.headerBlockHeight;
    const leftColWidth = contentWidth * 0.58;
    const rightColWidth = contentWidth - leftColWidth;

    // Left Issuer Box
    doc.rect(margin, headerBlockY, leftColWidth, headerBlockHeight);

    const companyName = settings?.companyName || invoice.issuerSnapshot?.companyName || 'PERLA TEXTILES PROCESSOR';
    const addressLine1 = settings?.addressLine1 || invoice.issuerSnapshot?.addressLine1 || 'NO.107, INDUSTRIAL ESTATE';
    const addressLine2 = settings?.addressLine2 ?? invoice.issuerSnapshot?.addressLine2 ?? 'THIRUMUDIVAKKAM, SIDCO';
    const city = settings?.city || invoice.issuerSnapshot?.city || 'CHENNAI';
    const pincode = settings?.pincode || invoice.issuerSnapshot?.pincode || '600044';
    const tin = settings?.tin || invoice.issuerSnapshot?.tin || '33916280923';
    const cst = settings?.cst || invoice.issuerSnapshot?.cst || '1299271/02-01-2015';
    const gstin = settings?.gstin || invoice.issuerSnapshot?.gstin || '33AMMPK2032Q1ZU';
    const state = settings?.state || invoice.issuerSnapshot?.state || 'Tamil Nadu';
    const stateCode = settings?.stateCode || invoice.issuerSnapshot?.stateCode || '33';
    const pan = settings?.pan || invoice.issuerSnapshot?.pan || 'AMMPK2032Q';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(density.companyFont);
    doc.setTextColor(0, 0, 0);
    doc.text(companyName, margin + 2.5, headerBlockY + 4.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    let issuerY = headerBlockY + 8.4;
    doc.text(addressLine1, margin + 2.5, issuerY);
    issuerY += 3.4;
    if (addressLine2) {
      doc.text(addressLine2, margin + 2.5, issuerY);
      issuerY += 3.4;
    }
    doc.text(`${city}-${pincode}`, margin + 2.5, issuerY);
    issuerY += 4.0;

    doc.setFont('helvetica', 'bold');
    doc.text(`TIN: ${tin}`, margin + 2.5, issuerY);
    issuerY += 3.8;
    doc.text(`CST: ${cst}`, margin + 2.5, issuerY);
    issuerY += 3.8;
    doc.text(`GST ID : ${gstin}`, margin + 2.5, issuerY);
    issuerY += 4.0;

    doc.setFont('helvetica', 'normal');
    doc.text(`STATE- ${state}.  Code No-${stateCode}`, margin + 2.5, issuerY);

    // Right Metadata Grid (2 rows x 2 cols)
    const rightBoxX = margin + leftColWidth;
    doc.rect(rightBoxX, headerBlockY, rightColWidth, headerBlockHeight);

    const midRowY = headerBlockY + headerBlockHeight / 2;
    const midColX = rightBoxX + rightColWidth / 2;

    // Horizontal split in right box
    doc.line(rightBoxX, midRowY, rightBoxX + rightColWidth, midRowY);
    // Vertical split in right box
    doc.line(midColX, headerBlockY, midColX, headerBlockY + headerBlockHeight);

    const invCellMaxW = rightColWidth / 2 - 5;

    // Row 1, Col 1: Invoice No
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('Invoice No.', rightBoxX + 2.5, headerBlockY + 4.4);
    doc.setFont('helvetica', 'bold');
    const invNoText = invoice.invoiceNo || invoice.invoiceNumber || 'PTP/2026-27/0001';
    let invFontSize = 9.0;
    doc.setFontSize(invFontSize);
    while (doc.getTextWidth(invNoText) > invCellMaxW && invFontSize > 6.5) {
      invFontSize -= 0.4;
      doc.setFontSize(invFontSize);
    }
    doc.text(invNoText, rightBoxX + 2.5, headerBlockY + 10.2, { maxWidth: invCellMaxW });

    // Row 1, Col 2: Dated
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('Dated', midColX + 2.5, headerBlockY + 4.4);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.0);
    doc.text(formatDate(invoice.invoiceDate), midColX + 2.5, headerBlockY + 10.2, { maxWidth: invCellMaxW });

    // Row 2, Col 1: W.O Number
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('W.O Number', rightBoxX + 2.5, midRowY + 4.4);
    doc.setFont('helvetica', 'bold');
    const woNum = (invoice.customerPoNumber || invoice.woNumber || '').trim() || '—';
    let woFontSize = 9.0;
    doc.setFontSize(woFontSize);
    while (doc.getTextWidth(woNum) > invCellMaxW && woFontSize > 6.5) {
      woFontSize -= 0.4;
      doc.setFontSize(woFontSize);
    }
    doc.text(woNum, rightBoxX + 2.5, midRowY + 10.2, { maxWidth: invCellMaxW });

    // Row 2, Col 2: Style (divided in half vertically if customStyleFieldEnabled is checked on generated invoice)
    const displayStyle = invoice.styleNo ? (invoice.styleNo.startsWith('#') ? invoice.styleNo : `#${invoice.styleNo}`) : '#082375221';
    const hasCustomStyleField =
      Boolean(invoice.customStyleFieldEnabled) && invoice.status !== 'draft';

    if (hasCustomStyleField) {
      const styleCellWidth = rightColWidth / 2;
      const row2Height = headerBlockHeight / 2;
      const styleMidY = midRowY + row2Height / 2;

      // Divide only the Style cell into top half & bottom half
      doc.line(midColX, styleMidY, rightBoxX + rightColWidth, styleMidY);

      // Top half: Style
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.0);
      doc.text('Style', midColX + 2.5, midRowY + 3.2);
      doc.setFontSize(8.4);
      const styleText = doc.splitTextToSize(displayStyle, styleCellWidth - 5)[0] || displayStyle;
      doc.text(styleText, midColX + 2.5, midRowY + 7.1);

      // Bottom half: Custom Field Title + Field Data
      const customTitle = (invoice.customStyleFieldTitle || '').trim();
      const customValue = (invoice.customStyleFieldValue || '').trim();
      doc.setFontSize(7.0);
      if (customTitle) {
        const titleLine = doc.splitTextToSize(customTitle, styleCellWidth - 5)[0] || customTitle;
        doc.text(titleLine, midColX + 2.5, styleMidY + 3.2);
      }
      doc.setFontSize(8.4);
      if (customValue) {
        const valLine = doc.splitTextToSize(customValue, styleCellWidth - 5)[0] || customValue;
        doc.text(valLine, midColX + 2.5, styleMidY + 7.1);
      }
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text('Style', midColX + 2.5, midRowY + 4.4);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.0);
      doc.text(displayStyle, midColX + 2.5, midRowY + 10.2);
    }

    // --- 3. Buyer Block & Mode/Terms of Payment ---
    const buyerBlockY = headerBlockY + headerBlockHeight;
    const buyerBlockHeight = density.buyerBlockHeight;

    // Left Buyer Box
    doc.rect(margin, buyerBlockY, leftColWidth, buyerBlockHeight);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.0);
    doc.text('BUYER', margin + 2.5, buyerBlockY + 4.0);

    doc.setFontSize(9.0);
    doc.text(
      (invoice.customerSnapshot?.companyName || 'CUSTOMER COMPANY').toUpperCase(),
      margin + 2.5,
      buyerBlockY + 8.0,
      { maxWidth: leftColWidth - 5 }
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    const custAddr = (invoice.customerSnapshot?.address || 'CUSTOMER ADDRESS').toUpperCase();
    const splitCustAddr = doc.splitTextToSize(custAddr, leftColWidth - 6).slice(0, 2);
    doc.text(splitCustAddr, margin + 2.5, buyerBlockY + 11.8);

    const addrLinesCount = splitCustAddr.length;
    const cityY = buyerBlockY + 11.8 + addrLinesCount * 3.3;
    doc.text(
      `${(invoice.customerSnapshot?.city || 'CHENNAI').toUpperCase()} - 600 077`,
      margin + 2.5,
      cityY
    );

    if (invoice.customerSnapshot?.phone && addrLinesCount <= 1) {
      doc.text(`PH: ${invoice.customerSnapshot.phone}`, margin + 2.5, cityY + 3.3);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.0);
    doc.text(
      `GST ID : ${invoice.customerSnapshot?.gstin || '33AACFS4987J1ZS'}`,
      margin + 2.5,
      buyerBlockY + buyerBlockHeight - 4.8
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.text(
      `STATE- ${invoice.customerSnapshot?.state || 'Tamil Nadu'}.  Code No-${invoice.customerSnapshot?.stateCode || '33'}`,
      margin + 2.5,
      buyerBlockY + buyerBlockHeight - 1.6
    );

    // Right Terms of Payment Box
    doc.rect(rightBoxX, buyerBlockY, rightColWidth, buyerBlockHeight);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.0);
    doc.text('Mode/Terms of Payment', rightBoxX + 2.5, buyerBlockY + 4.0);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.6);
    const modeOfPayment = invoice.modeOfPayment || invoice.paymentTerms || 'Against Delivery / 30 Days';
    doc.text(modeOfPayment, rightBoxX + 2.5, buyerBlockY + 9.8, { maxWidth: rightColWidth - 5 });

    doc.setFontSize(7.6);
    doc.setTextColor(80, 80, 80);
    doc.text(`Place of Supply: ${invoice.customerSnapshot?.state || 'Tamil Nadu'}`, rightBoxX + 2.5, buyerBlockY + buyerBlockHeight - 2.0);
    doc.setTextColor(0, 0, 0);

    // --- 4. Line Items Grid (Larger font, bold headers) ---
    const tableStartY = buyerBlockY + buyerBlockHeight;

    let totalQuantity = 0;
    const tableRows = (invoice.lines || []).map((line, index) => {
      const qtyVal = round2(Number(line.qty) || 0);
      totalQuantity = round2(totalQuantity + qtyVal);
      const desc = (line.itemNameSnapshot || invoice.styleNo || 'MENS SHIRT').toUpperCase();
      const col = (line.colour || '').toUpperCase();
      const proc = (line.process || 'SOFTNER WASH').toUpperCase();
      const qtyStr = qtyVal.toFixed(2);
      const ttlWgt = line.billableWeightKg ? round2(Number(line.billableWeightKg)).toFixed(2) : '-';
      const rateStr = round2(Number(line.rate) || 0).toFixed(2);
      const amtStr = round2(Number(line.amount) || 0).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });

      return [
        (index + 1).toString(),
        desc,
        line.hsnSac || (line as any).hsnNo || '998821',
        col,
        proc,
        qtyStr,
        ttlWgt,
        rateStr,
        amtStr
      ];
    });

    // Keep items table separate so column grid stretches neatly down to anchored TOTAL + Bottom Summary
    const totalQtyStr = round2(totalQuantity).toFixed(2);
    const totalAmountStr = round2(Number(invoice.subtotal) || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

    const colWidths = [11, 29.5, 19, 26.5, 28, 18, 18, 18, 24]; // sum = 192mm

    const colAlignments: Record<number, 'left' | 'center' | 'right'> = {
      0: 'center',
      1: 'left',
      2: 'center',
      3: 'left',
      4: 'center',
      5: 'right',
      6: 'right',
      7: 'right',
      8: 'right'
    };

    runAutoTable(doc, {
      startY: tableStartY,
      head: [
        [
          'S.No',
          'DESCRIPTION',
          'HSN/SAC',
          'COLOUR',
          'PROCESS',
          'QTY',
          'TTL WGT',
          'RATE',
          'AMOUNT'
        ]
      ],
      body: tableRows,
      margin: { left: margin, right: margin, bottom: 9 },
      tableWidth: contentWidth,
      theme: 'grid',
      headStyles: {
        fillColor: [250, 250, 250],
        textColor: [0, 0, 0],
        fontSize: density.headFont,
        fontStyle: 'bold',
        valign: 'middle',
        lineColor: [0, 0, 0],
        lineWidth: 0.35,
        cellPadding: {
          top: density.headPadV,
          right: density.headPadH,
          bottom: density.headPadV,
          left: density.headPadH
        }
      },
      styles: {
        fontSize: density.bodyFont,
        valign: 'middle',
        cellPadding: {
          top: density.bodyPadV,
          right: density.bodyPadH,
          bottom: density.bodyPadV,
          left: density.bodyPadH
        },
        textColor: [0, 0, 0],
        lineColor: [0, 0, 0],
        lineWidth: 0.35
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: colWidths[0] },
        1: { halign: 'left', cellWidth: colWidths[1] },
        2: { halign: 'center', cellWidth: colWidths[2] },
        3: { halign: 'left', cellWidth: colWidths[3] },
        4: { halign: 'center', cellWidth: colWidths[4] },
        5: { halign: 'right', cellWidth: colWidths[5] },
        6: { halign: 'right', cellWidth: colWidths[6] },
        7: { halign: 'right', cellWidth: colWidths[7] },
        8: { halign: 'right', cellWidth: colWidths[8] }
      },
      didParseCell: (data: any) => {
        if (data.section === 'head' && colAlignments[data.column.index]) {
          data.cell.styles.halign = colAlignments[data.column.index];
        }
      }
    });

    // --- 5. Add Clean Breathing Space Before TOTAL Row + Attach Bottom Summary Together ---
    const tableEndY = (doc as any).lastAutoTable?.finalY || tableStartY + 50;
    const totalRowHeight = density.totalRowHeight;
    const bottomBlockHeight = density.bottomBlockHeight;
    const maxPageBottomY = pageHeight - margin; // 288mm
    const maxTableEndForSamePage = maxPageBottomY - bottomBlockHeight - totalRowHeight;

    let totalRowTopY = tableEndY;
    if (tableEndY <= maxTableEndForSamePage) {
      const spacerHeight = Math.min(density.tableSpacer, maxTableEndForSamePage - tableEndY);
      if (spacerHeight > 0.5) {
        doc.setLineWidth(0.35);
        doc.rect(margin, tableEndY, contentWidth, spacerHeight);
        let sx = margin;
        for (let i = 0; i < colWidths.length - 1; i++) {
          sx += colWidths[i];
          doc.line(sx, tableEndY, sx, tableEndY + spacerHeight);
        }
        totalRowTopY = tableEndY + spacerHeight;
      }
    } else {
      doc.addPage();
      totalRowTopY = margin;
    }

    // Draw TOTAL Row aligned with item columns
    doc.setLineWidth(0.35);
    doc.rect(margin, totalRowTopY, contentWidth, totalRowHeight);
    let tx = margin;
    for (let i = 0; i < colWidths.length - 1; i++) {
      tx += colWidths[i];
      doc.line(tx, totalRowTopY, tx, totalRowTopY + totalRowHeight);
    }

    const colStartX = (idx: number) => margin + colWidths.slice(0, idx).reduce((a, b) => a + b, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(density.totalRowFont);
    const totalTextY = totalRowTopY + totalRowHeight * 0.68;
    const padH = density.bodyPadH;
    doc.text('TOTAL', colStartX(1) + colWidths[1] - padH, totalTextY, { align: 'right' });
    doc.text(totalQtyStr, colStartX(5) + colWidths[5] - padH, totalTextY, { align: 'right' });
    doc.text(totalAmountStr, colStartX(8) + colWidths[8] - padH, totalTextY, { align: 'right' });

    const finalTableY = totalRowTopY + totalRowHeight;

    // Left Bottom Box (Words & Bank Details & Declaration)
    doc.setLineWidth(0.35);
    doc.rect(margin, finalTableY, leftColWidth, bottomBlockHeight);

    // Chargeable Amount in Words
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.text('Total Amount Chargeable (in Words)', margin + 2.5, finalTableY + 4.0);

    doc.setFontSize(8.0);
    const finalTotalAmount = isWithoutGst
      ? Number(invoice.subtotal) || 0
      : Number(invoice.finalTotal) || 0;

    let wordsText = '';
    if (isWithoutGst) {
      wordsText = convertNumberToIndianWords(finalTotalAmount);
    } else {
      wordsText = invoice.amountInWords || convertNumberToIndianWords(finalTotalAmount);
    }
    wordsText = wordsText.replace(/^Rupees\s*/i, '').replace(/\s*Only$/i, '');
    const fullWordsStr = `INR - ${wordsText.toUpperCase()} RUPEES ONLY.`;
    const splitWords = doc.splitTextToSize(fullWordsStr, leftColWidth - 5).slice(0, 2);
    doc.text(splitWords, margin + 2.5, finalTableY + 7.8);

    // Dividing line above bank details
    doc.line(margin, finalTableY + 15.0, margin + leftColWidth, finalTableY + 15.0);

    // Bank Details from Firebase settings or invoice snapshot
    const bankName = (settings?.bankName || invoice.bankDetailsSnapshot?.bankName || 'STATE BANK OF INDIA').toUpperCase();
    const accountNumber = settings?.accountNumber || invoice.bankDetailsSnapshot?.accountNumber || '30407742234';
    const ifscCode = settings?.ifscCode || invoice.bankDetailsSnapshot?.ifscCode || 'SBIN0012931';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.text(`BANK DETAILS: (${bankName})`, margin + 2.5, finalTableY + 19.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.text('Bank Account Number', margin + 2.5, finalTableY + 23.2);
    doc.text(`: ${accountNumber}`, margin + 35, finalTableY + 23.2);

    doc.text('IFS Code', margin + 2.5, finalTableY + 27.2);
    doc.text(`: ${ifscCode}`, margin + 35, finalTableY + 27.2);

    doc.text("COMPANY'S PAN", margin + 2.5, finalTableY + 31.2);
    doc.text(`: ${pan}`, margin + 35, finalTableY + 31.2);

    // Dividing line above declaration
    doc.line(margin, finalTableY + 34.5, margin + leftColWidth, finalTableY + 34.5);

    // Declaration from Firebase settings or invoice snapshot
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.text('Declaration', margin + 2.5, finalTableY + 38.5);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.2);
    const declText =
      settings?.declaration ||
      invoice.declarationSnapshot ||
      'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.';
    const splitDecl = doc.splitTextToSize(declText, leftColWidth - 5).slice(0, 3);
    doc.text(splitDecl, margin + 2.5, finalTableY + 42.5);

    // Right Bottom Box (Tax Summary Table & Signatory)
    doc.rect(rightBoxX, finalTableY, rightColWidth, bottomBlockHeight);

    const isIntraState =
      (invoice.customerSnapshot?.stateCode === '33' ||
        (invoice.customerSnapshot?.state || '').toLowerCase().includes('tamil nadu')) &&
      (invoice.totalIgst === 0 || !invoice.totalIgst);

    const taxSummaryRows: any[] = [
      ['Total Amount without Tax', round2(Number(invoice.subtotal) || 0).toFixed(2)]
    ];

    if (isWithoutGst) {
      taxSummaryRows.push(['Add : CGST 0.00%', '0.00']);
      taxSummaryRows.push(['Add : SGST 0.00%', '0.00']);
      taxSummaryRows.push(['Total Tax Amount : GST', '0.00']);
      taxSummaryRows.push(['Round Off', '0.00']);
      taxSummaryRows.push(['Total Amount', round2(Number(invoice.subtotal) || 0).toFixed(2)]);
      taxSummaryRows.push(['GST Payable On Reverse Charge', 'N.A.']);
    } else {
      if (isIntraState) {
        taxSummaryRows.push([`Add : CGST ${round2(invoice.cgstRate || 2.5).toFixed(2)}%`, round2(Number(invoice.totalCgst) || 0).toFixed(2)]);
        taxSummaryRows.push([`Add : SGST ${round2(invoice.sgstRate || 2.5).toFixed(2)}%`, round2(Number(invoice.totalSgst) || 0).toFixed(2)]);
      } else {
        taxSummaryRows.push([`Add : IGST ${round2(invoice.igstRate || 5.0).toFixed(2)}%`, round2(Number(invoice.totalIgst) || 0).toFixed(2)]);
      }

      const totalGst = round2(
        (Number(invoice.totalCgst) || 0) + (Number(invoice.totalSgst) || 0) + (Number(invoice.totalIgst) || 0)
      );
      taxSummaryRows.push(['Total Tax Amount : GST', totalGst.toFixed(2)]);
      taxSummaryRows.push(['Round Off', round2(Number(invoice.roundOff) || 0).toFixed(2)]);
      taxSummaryRows.push(['Total Amount with Tax', round2(Number(invoice.finalTotal) || 0).toFixed(2)]);
      taxSummaryRows.push(['GST Payable On Reverse Charge', 'N.A.']);
    }

    runAutoTable(doc, {
      startY: finalTableY,
      margin: { left: rightBoxX, right: margin, bottom: 4 },
      tableWidth: rightColWidth,
      pageBreak: 'avoid',
      head: [['E. & O.E', '']],
      body: taxSummaryRows,
      theme: 'grid',
      headStyles: {
        fillColor: [255, 255, 255],
        textColor: [0, 0, 0],
        fontSize: density.taxHeadFont,
        fontStyle: 'bold',
        halign: 'right',
        lineColor: [0, 0, 0],
        lineWidth: 0.35,
        cellPadding: density.taxPad
      },
      styles: {
        fontSize: density.taxBodyFont,
        cellPadding: density.taxPad,
        textColor: [0, 0, 0],
        lineColor: [0, 0, 0],
        lineWidth: 0.35
      },
      columnStyles: {
        0: { halign: 'left', fontStyle: 'normal', cellWidth: rightColWidth * 0.68 },
        1: { halign: 'right', fontStyle: 'normal', cellWidth: rightColWidth * 0.32 }
      },
      didParseCell: (data: any) => {
        // Highlight Total Amount row
        if (data.row.index === taxSummaryRows.length - 2) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fontSize = density.taxTotalFont;
        }
      }
    });

    // Signatory box below tax summary in right column
    const taxTableFinalY = (doc as any).lastAutoTable?.finalY || finalTableY + 34;
    const signBoxY = taxTableFinalY + 1.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(
      `FOR ${companyName.toUpperCase()}`,
      rightBoxX + rightColWidth / 2,
      signBoxY + 3.5,
      { align: 'center' }
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(settings?.signatoryName || 'Authorised Signatory', rightBoxX + rightColWidth / 2, finalTableY + bottomBlockHeight - 2.5, {
      align: 'center'
    });

    return doc;
  }

  private static async resolveInvoiceWithPo(invoice: Invoice): Promise<Invoice> {
    if (invoice.customerPoNumber || invoice.woNumber) {
      return invoice;
    }
    try {
      const poId = invoice.purchaseOrderIds && invoice.purchaseOrderIds[0];
      const poNum = invoice.poNumber || (invoice.poNumbers && invoice.poNumbers[0]);
      let custPo = '';
      if (poId) {
        const res = await POService.getPurchaseOrderById(poId);
        if (res?.po?.customerPoNumber) {
          custPo = res.po.customerPoNumber;
        }
      }
      if (!custPo && poNum) {
        const res = await POService.getPurchaseOrders({ searchQuery: poNum }, { page: 1, pageSize: 5 });
        const matched = res.pos.find((p) => p.poNumber === poNum || p.id === poNum || p.poId === poNum);
        if (matched?.customerPoNumber) {
          custPo = matched.customerPoNumber;
        }
      }
      if (custPo) {
        return {
          ...invoice,
          customerPoNumber: custPo,
          woNumber: custPo
        };
      }
    } catch (err) {
      console.warn('Could not resolve customer PO number for PDF:', err);
    }
    return invoice;
  }

  /**
   * Generates and triggers download of the official Tax Invoice PDF file.
   */
  static async downloadInvoicePdf(invoice: Invoice): Promise<void> {
    const settings = await InvoiceSettingsService.getSettings();
    const resolvedInvoice = await this.resolveInvoiceWithPo(invoice);
    const doc = this.generateInvoicePdfDoc(resolvedInvoice, settings);

    const safeInvoiceNo = (invoice.invoiceNo || invoice.invoiceNumber || 'INV').replace(/[\/\\]/g, '-');
    const fileName = `Invoice_${safeInvoiceNo}.pdf`;
    doc.save(fileName);
  }

  /**
   * Opens the printable Tax Invoice PDF in a new window/tab for immediate browser print.
   */
  static async printInvoicePdf(invoice: Invoice): Promise<void> {
    const settings = await InvoiceSettingsService.getSettings();
    const resolvedInvoice = await this.resolveInvoiceWithPo(invoice);
    const doc = this.generateInvoicePdfDoc(resolvedInvoice, settings);

    const blobUrl = doc.output('bloburl');
    const printWindow = window.open(blobUrl, '_blank');
    if (printWindow) {
      printWindow.onload = () => {
        printWindow.focus();
        printWindow.print();
      };
    }
  }
}
