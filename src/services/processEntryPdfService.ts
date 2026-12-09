import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDate } from '../utils/formatters';
import { ChemicalEntryRecord } from '../types/chemicalEntry';

export interface ProcessBatchPdfColourBlock {
  colourName: string;
  washProcess: string;
  lotQty: number;
  unit: string;
  recipeNumber?: string;
  waterLines: {
    stage: string;
    quantity: number;
    unit: string;
    litres: number;
  }[];
  chemicalLines: {
    itemName: string;
    itemCode?: string;
    quantity: number;
    unit: string;
    isTaken?: boolean;
  }[];
}

export interface ProcessBatchPdfData {
  title?: string;
  statusLabel?: string;
  date: string;
  processType: string;
  machineNo: string;
  operatorName: string;
  startTime: string;
  endTime?: string;
  runDurationLabel?: string;
  companyName?: string;
  poNumber?: string;
  styleNo?: string;
  remarks?: string;
  colourBlocks: ProcessBatchPdfColourBlock[];
}

function fmtNum(val: number): string {
  const num = Number(val) || 0;
  if (num === 0) return '0';
  return String(Math.round(num * 1000000) / 1000000);
}

export class ProcessEntryPdfService {
  /**
   * Generates a crisp black-and-white A4 PDF containing full details of the Process Entry / Draft.
   */
  static downloadProcessEntryPdf(data: ProcessBatchPdfData): void {
    const jsPdfConstructor: any = (jsPDF as any).default || jsPDF;
    const doc = new jsPdfConstructor({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4'
    });

    const runAutoTable = (autoTable as any).default || autoTable;
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 12;
    const contentWidth = pageWidth - margin * 2;

    doc.setDrawColor(0, 0, 0);
    doc.setTextColor(0, 0, 0);

    // 1. Header Box
    let y = margin;
    doc.setLineWidth(0.5);
    doc.rect(margin, y, contentWidth, 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('PERLA TEXTILES PROCESSOR', pageWidth / 2, y + 6.5, { align: 'center' });

    doc.setFontSize(10.5);
    doc.text(data.title || 'PROCESS ENTRY LOT SHEET', pageWidth / 2, y + 12.5, { align: 'center' });

    y += 19;

    // 2. Metadata Grid
    const metaHeight = 32;
    const colMid = margin + contentWidth * 0.52;
    doc.setLineWidth(0.35);
    doc.rect(margin, y, contentWidth, metaHeight);
    doc.line(colMid, y, colMid, y + metaHeight);

    // Left Column
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Company Name:', margin + 2.5, y + 6);
    doc.text('PO Number:', margin + 2.5, y + 12.5);
    doc.text('Style No:', margin + 2.5, y + 19);
    doc.text('Machine Name:', margin + 2.5, y + 25.5);

    const leftValX = margin + 30;
    const leftMaxW = colMid - leftValX - 2;
    doc.setFontSize(9);
    doc.text(doc.splitTextToSize(data.companyName || '—', leftMaxW)[0] || '—', leftValX, y + 6);
    doc.text(data.poNumber || '—', leftValX, y + 12.5);
    doc.setFont('helvetica', 'normal');
    doc.text(data.styleNo || '—', leftValX, y + 19);
    doc.text(doc.splitTextToSize(data.machineNo || '—', leftMaxW)[0] || '—', leftValX, y + 25.5);

    // Right Column
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Process Date:', colMid + 2.5, y + 6);
    doc.text('Process Type:', colMid + 2.5, y + 12.5);
    doc.text('Operator Name:', colMid + 2.5, y + 19);
    doc.text('Start / Closing:', colMid + 2.5, y + 25.5);

    const rightValX = colMid + 30;
    const rightMaxW = margin + contentWidth - rightValX - 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(data.date ? formatDate(data.date) : '—', rightValX, y + 6);
    doc.setFont('helvetica', 'bold');
    doc.text(data.processType || 'Washing', rightValX, y + 12.5);
    doc.setFont('helvetica', 'normal');
    doc.text(doc.splitTextToSize(data.operatorName || '—', rightMaxW)[0] || '—', rightValX, y + 19);
    const timeStr = `${data.startTime || '--:--'} to ${data.endTime || 'Pending'}${
      data.runDurationLabel ? ` (${data.runDurationLabel})` : ''
    }`;
    doc.setFont('helvetica', 'bold');
    doc.text(doc.splitTextToSize(timeStr, rightMaxW)[0] || timeStr, rightValX, y + 25.5);

    y += metaHeight + 3;

    if (data.statusLabel) {
      doc.setFillColor(245, 245, 245);
      doc.rect(margin, y, contentWidth, 8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text(`Status: ${data.statusLabel}`, margin + 3, y + 5.3);
      y += 11;
    }

    // 3. Colour Blocks
    const ensureSpace = (neededMm: number) => {
      if (y + neededMm > pageHeight - 25) {
        doc.addPage();
        y = margin;
      }
    };

    (data.colourBlocks || []).forEach((block, bIdx) => {
      ensureSpace(32);

      // Colour Header Strip
      doc.setFillColor(240, 240, 240);
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.35);
      doc.rect(margin, y, contentWidth, 9, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(
        `Colour #${bIdx + 1}: ${block.colourName || 'Standard'} (${block.washProcess || data.processType})`,
        margin + 3,
        y + 6
      );
      doc.text(
        `Lot Qty: ${fmtNum(block.lotQty)} ${block.unit}${block.recipeNumber ? `  |  Recipe: ${block.recipeNumber}` : ''}`,
        margin + contentWidth - 3,
        y + 6,
        { align: 'right' }
      );
      y += 11;

      // Water Table
      if (block.waterLines && block.waterLines.length > 0) {
        const totalLitres = block.waterLines.reduce((sum, w) => sum + (Number(w.litres) || 0), 0);
        const waterRows = block.waterLines.map((w, idx) => [
          String(idx + 1),
          w.stage || `Water #${idx + 1}`,
          `${fmtNum(w.quantity)} ${w.unit}`,
          `${fmtNum(w.litres)} L`
        ]);
        waterRows.push(['', 'Total Water', '', `${fmtNum(totalLitres)} L`]);

        runAutoTable(doc, {
          startY: y,
          margin: { left: margin, right: margin },
          head: [['#', 'Water Stage', 'Required Qty', 'Litres Equiv.']],
          body: waterRows,
          theme: 'grid',
          styles: {
            font: 'helvetica',
            fontSize: 8.5,
            textColor: [0, 0, 0],
            lineColor: [0, 0, 0],
            lineWidth: 0.25,
            cellPadding: 2.2
          },
          headStyles: {
            fillColor: [242, 242, 242],
            textColor: [0, 0, 0],
            fontStyle: 'bold'
          },
          columnStyles: {
            0: { halign: 'center', cellWidth: 10 },
            2: { halign: 'right', fontStyle: 'bold', cellWidth: 38 },
            3: { halign: 'right', fontStyle: 'bold', cellWidth: 32 }
          },
          didParseCell: (hookData: any) => {
            if (hookData.row.index === waterRows.length - 1 && hookData.section === 'body') {
              hookData.cell.styles.fontStyle = 'bold';
              hookData.cell.styles.fillColor = [245, 245, 245];
            }
          }
        });
        y = (doc as any).lastAutoTable.finalY + 3.5;
      }

      // Chemicals Table
      if (block.chemicalLines && block.chemicalLines.length > 0) {
        ensureSpace(22);
        const chemRows = block.chemicalLines.map((c, idx) => {
          const nameLabel = c.itemCode ? `${c.itemName} (${c.itemCode})` : c.itemName;
          return [
            String(idx + 1),
            nameLabel,
            `${fmtNum(c.quantity)} ${c.unit}`,
            c.isTaken ? 'Taken' : 'Pending'
          ];
        });

        runAutoTable(doc, {
          startY: y,
          margin: { left: margin, right: margin },
          head: [['#', 'Chemical Name', 'Required Qty', 'Status']],
          body: chemRows,
          theme: 'grid',
          styles: {
            font: 'helvetica',
            fontSize: 8.5,
            textColor: [0, 0, 0],
            lineColor: [0, 0, 0],
            lineWidth: 0.25,
            cellPadding: 2.4
          },
          headStyles: {
            fillColor: [242, 242, 242],
            textColor: [0, 0, 0],
            fontStyle: 'bold'
          },
          columnStyles: {
            0: { halign: 'center', cellWidth: 10 },
            1: { fontStyle: 'bold' },
            2: { halign: 'right', fontStyle: 'bold', cellWidth: 38 },
            3: { halign: 'center', cellWidth: 26, fontStyle: 'bold' }
          }
        });
        y = (doc as any).lastAutoTable.finalY + 5;
      }
    });

    if (data.remarks && data.remarks.trim()) {
      ensureSpace(18);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text('Remarks / Notes:', margin, y + 3);
      doc.setFont('helvetica', 'normal');
      const lines = doc.splitTextToSize(data.remarks.trim(), contentWidth);
      doc.text(lines, margin, y + 7.5);
      y += 7.5 + lines.length * 4 + 4;
    }

    // Footer Signatories
    const footerY = Math.max(y + 10, pageHeight - 22);
    if (footerY > pageHeight - 10) {
      doc.addPage();
    }
    const sigY = pageHeight - 16;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.3);
    doc.line(margin, sigY, margin + 52, sigY);
    doc.line(margin + contentWidth - 52, sigY, margin + contentWidth, sigY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('Operator Signature', margin + 26, sigY + 4.5, { align: 'center' });
    doc.text('Supervisor Signature', margin + contentWidth - 26, sigY + 4.5, { align: 'center' });

    const safePo = (data.poNumber || 'Batch').replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeDate = (data.date || new Date().toISOString().split('T')[0]).replace(/[^a-zA-Z0-9_-]/g, '_');
    doc.save(`Process_Entry_${safePo}_${safeDate}.pdf`);
  }

  /**
   * Convenience wrapper to download a PDF for a single saved ChemicalEntryRecord.
   */
  static downloadSavedEntryPdf(entry: ChemicalEntryRecord): void {
    this.downloadProcessEntryPdf({
      title: 'PROCESS ENTRY RECORD SHEET',
      statusLabel: `${entry.entryNumber} • Completed`,
      date: entry.date,
      processType: entry.processType || 'Washing',
      machineNo: entry.machineNo || entry.boilerNo || '—',
      operatorName: entry.operatorName || '—',
      startTime: entry.startTime || '',
      endTime: entry.endTime || '',
      runDurationLabel: entry.machineRunDuration || undefined,
      poNumber: entry.poNumber || '—',
      styleNo: entry.styleNo || '—',
      remarks: entry.remarks || undefined,
      colourBlocks: [
        {
          colourName: entry.batchNo || 'Standard',
          washProcess: entry.processType || 'Washing',
          lotQty: entry.processedQty || entry.quantity,
          unit: entry.processedUnit || entry.unit || 'piece',
          recipeNumber: entry.recipeNumber || undefined,
          waterLines: (entry.waterBreakdown || []).map((w, idx) => ({
            stage: w.stage || `Water #${idx + 1}`,
            quantity: w.quantity,
            unit: w.unit,
            litres: w.litres
          })),
          chemicalLines: [
            {
              itemName: entry.chemicalName,
              itemCode: entry.itemCode,
              quantity: entry.quantity,
              unit: entry.unit,
              isTaken: true
            }
          ]
        }
      ]
    });
  }
}
