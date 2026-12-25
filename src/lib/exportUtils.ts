import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface ExportColumn {
  header: string;
  key: string;
}

export function exportToExcel(filename: string, sheetName: string, columns: ExportColumn[], rows: Record<string, unknown>[]) {
  const data = rows.map((row) => {
    const out: Record<string, unknown> = {};
    columns.forEach((col) => {
      out[col.header] = row[col.key] ?? '';
    });
    return out;
  });
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

export function exportToPDF(title: string, subtitle: string, filename: string, columns: ExportColumn[], rows: Record<string, unknown>[]) {
  const doc = new jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait' });
  doc.setFontSize(15);
  doc.setTextColor(6, 95, 70);
  doc.text('Sri Lakshmi Agro Rice Mill ERP', 14, 15);
  doc.setFontSize(12);
  doc.setTextColor(30, 41, 59);
  doc.text(title, 14, 23);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle || `Generated on ${new Date().toLocaleString('en-IN')}`, 14, 29);

  autoTable(doc, {
    startY: 34,
    head: [columns.map((c) => c.header)],
    body: rows.map((r) => columns.map((c) => String(r[c.key] ?? '-'))),
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [6, 95, 70], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  doc.save(`${filename}.pdf`);
}

export function printElementById(title?: string) {
  const prevTitle = document.title;
  if (title) document.title = title;
  window.print();
  if (title) document.title = prevTitle;
}
