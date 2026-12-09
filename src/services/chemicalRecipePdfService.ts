import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ChemicalRecipe } from '../types/chemicalRecipe';
import { formatDate, formatQty2 } from '../utils/formatters';
import { normalizeUnit } from '../utils/unitConversion';

function formatDose(val: number): string {
  const num = Number(val) || 0;
  if (num === 0) return '0';
  const rounded = Math.round(num * 1000000) / 1000000;
  return String(rounded);
}

function formatSubUnitHint(qty: number, unit: string): string | null {
  const norm = normalizeUnit(unit);
  if (norm === 'kg' && qty > 0 && qty < 1) {
    return `${formatDose(qty * 1000)} g`;
  }
  if (norm === 'l' && qty > 0 && qty < 1) {
    return `${formatDose(qty * 1000)} ml`;
  }
  return null;
}

export class ChemicalRecipePdfService {
  /**
   * Generates a clean, high-contrast black & white A4 PDF for a Chemical Recipe.
   */
  static generateRecipePdfDoc(recipe: ChemicalRecipe): jsPDF {
    const jsPdfConstructor: any = (jsPDF as any).default || jsPDF;
    const doc = new jsPdfConstructor({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4'
    });

    const runAutoTable = (autoTable as any).default || autoTable;
    const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
    const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
    const margin = 12;
    const contentWidth = pageWidth - margin * 2; // 186mm

    doc.setDrawColor(0, 0, 0);
    doc.setTextColor(0, 0, 0);

    // 1. Header Title Bar (Black & White)
    let y = margin;
    doc.setLineWidth(0.5);
    doc.rect(margin, y, contentWidth, 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('PERLA TEXTILES PROCESSOR', pageWidth / 2, y + 6.5, { align: 'center' });

    doc.setFontSize(10.5);
    doc.text('CHEMICAL RECIPE SHEET', pageWidth / 2, y + 12.5, { align: 'center' });

    y += 19;

    // 2. PO & Colour Metadata Grid (strictly B&W bordered grid)
    const metaHeight = 28;
    const colMid = margin + contentWidth * 0.55;
    doc.setLineWidth(0.35);
    doc.rect(margin, y, contentWidth, metaHeight);
    doc.line(colMid, y, colMid, y + metaHeight);

    // Left Box: Company, PO, Style, Item
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Company Name:', margin + 2.5, y + 6);
    doc.text('PO Number:', margin + 2.5, y + 12.5);
    doc.text('Style No:', margin + 2.5, y + 19);
    doc.text('Item:', margin + 2.5, y + 25);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const leftValX = margin + 30;
    const leftMaxW = colMid - leftValX - 2;
    doc.setFont('helvetica', 'bold');
    doc.text(doc.splitTextToSize(recipe.companyName || '—', leftMaxW)[0] || '—', leftValX, y + 6);
    doc.text(recipe.poNumber || '—', leftValX, y + 12.5);
    doc.setFont('helvetica', 'normal');
    doc.text(recipe.styleNo || '—', leftValX, y + 19);
    doc.text(doc.splitTextToSize(recipe.itemName || '—', leftMaxW)[0] || '—', leftValX, y + 25);

    // Right Box: Recipe No, Date, Colour, Wash
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Recipe No:', colMid + 2.5, y + 6);
    doc.text('Date:', colMid + 2.5, y + 12.5);
    doc.text('Colour:', colMid + 2.5, y + 19);
    doc.text('Process / Wash:', colMid + 2.5, y + 25);

    const rightValX = colMid + 30;
    const rightMaxW = margin + contentWidth - rightValX - 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(recipe.recipeNumber || '—', rightValX, y + 6);
    doc.setFont('helvetica', 'normal');
    doc.text(formatDate(recipe.updatedAt || recipe.createdAt), rightValX, y + 12.5);
    doc.setFont('helvetica', 'bold');
    doc.text(doc.splitTextToSize(recipe.colourName || '—', rightMaxW)[0] || '—', rightValX, y + 19);
    doc.setFont('helvetica', 'normal');
    doc.text(doc.splitTextToSize(recipe.processType || '—', rightMaxW)[0] || '—', rightValX, y + 25);

    y += metaHeight + 3;

    // 3. Batch & Inward Quantity Summary Bar
    const summaryH = 9.5;
    const cellW = contentWidth / 3;
    doc.setFillColor(245, 245, 245);
    doc.rect(margin, y, contentWidth, summaryH, 'FD');
    doc.line(margin + cellW, y, margin + cellW, y + summaryH);
    doc.line(margin + cellW * 2, y, margin + cellW * 2, y + summaryH);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    const poUnit = recipe.poUnit || 'piece';
    doc.text(
      `Known Batch Qty: ${formatQty2(recipe.knownQuantity, true)} ${poUnit}`,
      margin + 3,
      y + 6.2
    );
    doc.text(
      `PO Inward Qty: ${formatQty2(recipe.inwardQty, true)} ${poUnit}`,
      margin + cellW + 3,
      y + 6.2
    );
    doc.text(
      `PO Ordered Qty: ${formatQty2(recipe.orderedQty, true)} ${poUnit}`,
      margin + cellW * 2 + 3,
      y + 6.2
    );

    y += summaryH + 5;

    // 4. Water Requirements Table (if present)
    const waterEntries = recipe.waterEntries || [];
    if (waterEntries.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text('WATER REQUIREMENTS', margin, y);
      y += 2;

      const waterRows = waterEntries.map((w, idx) => {
        const totalForInward = (w.perOneQty || 0) * (recipe.inwardQty || 0);
        const hint = formatSubUnitHint(w.perOneQty, w.unit);
        return [
          String(idx + 1),
          w.stage || 'Process Water',
          `${formatDose(w.requiredQty)} ${w.unit}`,
          hint ? `${formatDose(w.perOneQty)} ${w.unit} (= ${hint})` : `${formatDose(w.perOneQty)} ${w.unit}`,
          `${formatDose(totalForInward)} ${w.unit}`
        ];
      });

      runAutoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        tableWidth: contentWidth,
        theme: 'grid',
        head: [[
          'S.No',
          'Water Stage',
          `For ${formatQty2(recipe.knownQuantity, true)} ${poUnit}`,
          `For 1 ${poUnit}`,
          `For Inward (${formatQty2(recipe.inwardQty, true)} ${poUnit})`
        ]],
        body: waterRows,
        headStyles: {
          fillColor: [240, 240, 240],
          textColor: [0, 0, 0],
          fontStyle: 'bold',
          fontSize: 8.5,
          lineColor: [0, 0, 0],
          lineWidth: 0.35,
          cellPadding: 2.2
        },
        styles: {
          textColor: [0, 0, 0],
          fontSize: 8.8,
          lineColor: [0, 0, 0],
          lineWidth: 0.3,
          cellPadding: 2.4
        },
        columnStyles: {
          0: { halign: 'center', cellWidth: 12 },
          1: { halign: 'left', fontStyle: 'bold', cellWidth: 62 },
          2: { halign: 'right', cellWidth: 36 },
          3: { halign: 'right', fontStyle: 'bold', cellWidth: 38 },
          4: { halign: 'right', fontStyle: 'bold', cellWidth: 38 }
        }
      });

      y = ((doc as any).lastAutoTable?.finalY || y + 20) + 6;
    }

    // 5. Textile Processing Chemicals Table
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('TEXTILE PROCESSING CHEMICALS', margin, y);
    y += 2;

    const chemRows = (recipe.chemicals || []).map((c, idx) => {
      const totalForInward = (c.perOneQty || 0) * (recipe.inwardQty || 0);
      const hint = formatSubUnitHint(c.perOneQty, c.unit);
      const nameWithCode = c.itemCode ? `${c.itemName}\n(${c.itemCode})` : c.itemName;
      return [
        String(idx + 1),
        nameWithCode,
        c.companyName || '—',
        `${formatDose(c.requiredQty)} ${c.unit}`,
        hint ? `${formatDose(c.perOneQty)} ${c.unit}\n(= ${hint})` : `${formatDose(c.perOneQty)} ${c.unit}`,
        `${formatDose(totalForInward)} ${c.unit}`
      ];
    });

    runAutoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 25 },
      tableWidth: contentWidth,
      theme: 'grid',
      head: [[
        'S.No',
        'Chemical Name & Code',
        'Company',
        `For ${formatQty2(recipe.knownQuantity, true)} ${poUnit}`,
        `For 1 ${poUnit}`,
        `For Inward (${formatQty2(recipe.inwardQty, true)} ${poUnit})`
      ]],
      body: chemRows,
      headStyles: {
        fillColor: [240, 240, 240],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        fontSize: 8.5,
        lineColor: [0, 0, 0],
        lineWidth: 0.35,
        cellPadding: 2.2
      },
      styles: {
        textColor: [0, 0, 0],
        fontSize: 8.8,
        lineColor: [0, 0, 0],
        lineWidth: 0.3,
        cellPadding: 2.5,
        valign: 'middle'
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 11 },
        1: { halign: 'left', fontStyle: 'bold', cellWidth: 55 },
        2: { halign: 'left', cellWidth: 28 },
        3: { halign: 'right', cellWidth: 30 },
        4: { halign: 'right', fontStyle: 'bold', cellWidth: 31 },
        5: { halign: 'right', fontStyle: 'bold', cellWidth: 31 }
      }
    });

    y = ((doc as any).lastAutoTable?.finalY || y + 30) + 5;

    // 6. Notes (if any)
    if (recipe.notes && recipe.notes.trim()) {
      if (y > pageHeight - 36) {
        doc.addPage();
        y = margin;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text('Recipe Notes / Instructions:', margin, y);
      y += 4;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      const noteLines = doc.splitTextToSize(recipe.notes.trim(), contentWidth - 4);
      const noteBoxH = Math.max(10, noteLines.length * 4.2 + 4);
      doc.rect(margin, y - 2, contentWidth, noteBoxH);
      doc.text(noteLines, margin + 2, y + 2.5);
      y += noteBoxH + 4;
    }

    // 7. Signature Footer
    const footerY = Math.max(y + 10, pageHeight - 22);
    if (footerY > pageHeight - 10) {
      doc.addPage();
    }
    const sigY = Math.min(footerY, pageHeight - 16);
    doc.setLineWidth(0.25);
    doc.line(margin, sigY - 5, margin + 55, sigY - 5);
    doc.line(margin + contentWidth - 55, sigY - 5, margin + contentWidth, sigY - 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`Prepared By: ${recipe.createdByName || 'Authorized User'}`, margin, sigY);
    doc.text('Authorised Signatory', margin + contentWidth, sigY, { align: 'right' });

    return doc;
  }

  static downloadRecipePdf(recipe: ChemicalRecipe): void {
    const doc = this.generateRecipePdfDoc(recipe);
    const safeRecipeNo = (recipe.recipeNumber || 'Recipe').replace(/[/\\]/g, '-');
    const safeColour = (recipe.colourName || 'Colour').replace(/[^a-zA-Z0-9_-]/g, '_');
    doc.save(`Chemical_Recipe_${safeRecipeNo}_${safeColour}.pdf`);
  }
}
