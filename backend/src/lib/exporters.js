// Helper untuk export laporan ke XLSX dan PDF.
// Dipanggil oleh route /api/reports/export/*.

import * as XLSX from 'xlsx';
import PDFDocument from 'pdfkit';

// -------- XLSX --------

/**
 * Build xlsx buffer dari beberapa sheet.
 * sheets: [{ name, rows, header?, colWidths? }]
 *   rows bisa array of object (key jadi header kalau header tidak diset)
 *   atau array of array (raw rows, 1st row = header).
 */
export function buildXlsx(sheets) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    let sheet;
    if (Array.isArray(s.rows) && s.rows.length > 0 && Array.isArray(s.rows[0])) {
      sheet = XLSX.utils.aoa_to_sheet(s.rows);
    } else {
      sheet = XLSX.utils.json_to_sheet(s.rows, s.header ? { header: s.header } : undefined);
    }
    if (s.colWidths) sheet['!cols'] = s.colWidths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, sheet, s.name.slice(0, 31)); // excel sheet name max 31 char
  }
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

export function sendXlsx(res, filename, buffer) {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
}

// -------- PDF --------

const IDR = (n) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(n || 0));

/**
 * Stream PDF langsung ke response.
 * builder: (doc) => { ... } — function yang nulis isi PDF.
 */
export function streamPdf(res, filename, builder) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  doc.pipe(res);
  builder(doc);
  doc.end();
}

/**
 * Tulis header dokumen (nama toko, judul laporan, periode, alamat).
 */
export function pdfHeader(doc, { tenant, title, subtitle }) {
  doc.font('Helvetica-Bold').fontSize(16).text(tenant?.name || 'Toko', { align: 'center' });
  if (tenant?.receiptAddress) {
    doc.font('Helvetica').fontSize(9).fillColor('#666')
      .text(tenant.receiptAddress, { align: 'center' });
  }
  if (tenant?.receiptPhone) {
    doc.fontSize(9).fillColor('#666').text(`Telp: ${tenant.receiptPhone}`, { align: 'center' });
  }
  doc.moveDown(0.3);
  doc.font('Helvetica-Bold').fontSize(13).fillColor('#000').text(title, { align: 'center' });
  if (subtitle) {
    doc.font('Helvetica').fontSize(9).fillColor('#666').text(subtitle, { align: 'center' });
  }
  doc.moveDown(0.6);

  // Horizontal rule
  doc.strokeColor('#000').lineWidth(1)
    .moveTo(doc.page.margins.left, doc.y)
    .lineTo(doc.page.width - doc.page.margins.right, doc.y)
    .stroke();
  doc.moveDown(0.6);
  doc.fillColor('#000');
}

/**
 * Simple table writer. columns: [{ label, key, width, align?, format? }]
 */
export function pdfTable(doc, { columns, rows, totalsRow }) {
  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const availableWidth = right - left;

  // Normalisasi lebar kolom (kalau tidak di-set, bagi rata)
  const totalFixed = columns.reduce((s, c) => s + (c.width || 0), 0);
  const flexCount = columns.filter((c) => !c.width).length;
  const flexWidth = flexCount > 0 ? Math.max(60, (availableWidth - totalFixed) / flexCount) : 0;

  const colWidths = columns.map((c) => c.width || flexWidth);

  const drawRow = (values, opts = {}) => {
    const { bold = false, bg = null } = opts;
    const rowHeight = 18;

    if (bg) {
      doc.rect(left, doc.y - 2, availableWidth, rowHeight).fill(bg);
      doc.fillColor('#000');
    }

    let x = left;
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);
    for (let i = 0; i < columns.length; i++) {
      const col = columns[i];
      const val = values[i] ?? '';
      const align = col.align || 'left';
      doc.text(String(val), x + 4, doc.y, { width: colWidths[i] - 8, align, lineBreak: false });
      x += colWidths[i];
    }
    doc.moveDown(1.2);
  };

  // Header
  drawRow(columns.map((c) => c.label), { bold: true, bg: '#e5e7eb' });

  // Data rows
  for (const row of rows) {
    // Page break jika mepet
    if (doc.y > doc.page.height - doc.page.margins.bottom - 60) {
      doc.addPage();
      drawRow(columns.map((c) => c.label), { bold: true, bg: '#e5e7eb' });
    }
    const vals = columns.map((c) => {
      const raw = row[c.key];
      return c.format ? c.format(raw, row) : raw ?? '';
    });
    drawRow(vals);
  }

  // Totals row
  if (totalsRow) {
    doc.moveDown(0.2);
    doc.strokeColor('#000').lineWidth(0.5)
      .moveTo(left, doc.y).lineTo(right, doc.y).stroke();
    doc.moveDown(0.3);
    drawRow(totalsRow, { bold: true });
  }
}

export const formatIDR = IDR;
