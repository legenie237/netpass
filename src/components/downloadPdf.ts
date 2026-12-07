// Classement en PDF (sans bibliothèque) : tableau simple, police Helvetica, pages A4, prêt à partager sur WhatsApp
import type { CsvCell } from './downloadCsv';
import { csvDate } from './downloadCsv';

const W: Record<string, number> = { ' ': 278, '0': 556, '1': 556, '2': 556, '3': 556, '4': 556, '5': 556, '6': 556, '7': 556, '8': 556, '9': 556, ',': 278, '.': 278, '/': 278, ':': 278, '-': 333, F: 611 };
const textWidth = (s: string, size: number, bold = false) => {
  let w = 0;
  for (const ch of s) w += W[ch] ?? (/[A-Z]/.test(ch) ? 680 : /[mw]/.test(ch) ? 800 : /[ijlt.,'|]/.test(ch) ? 280 : 556);
  return (w * size * (bold ? 1.06 : 1)) / 1000;
};
const clean = (v: CsvCell) =>
  (v === null || v === undefined ? '' : String(v))
    .replace(/[  ]/g, ' ')
    .replace(/[’‘]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[^\x20-\xFF]/g, '?');
const pdfStr = (s: string) => '(' + s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)') + ')';
const isNum = (v: CsvCell) => typeof v === 'number';
const nf = (n: number) => new Intl.NumberFormat('fr-FR').format(n).replace(/[  ]/g, ' ');

function fit(s: string, max: number, size: number, bold = false) {
  if (textWidth(s, size, bold) <= max) return s;
  while (s.length > 1 && textWidth(s + '...', size, bold) > max) s = s.slice(0, -1);
  return s + '...';
}

export function downloadPdf(fileBase: string, title: string, header: string[], rows: CsvCell[][]) {
  const landscape = header.length > 7;
  const PW = landscape ? 842 : 595;
  const PH = landscape ? 595 : 842;
  const M = 36;
  const size = 9.5;
  const rowH = 20;
  const tableW = PW - 2 * M;
  // largeur des colonnes selon le contenu
  const need = header.map((h, c) => Math.max(textWidth(clean(h), size, true), ...rows.map((r) => textWidth(isNum(r[c]) ? nf(r[c] as number) : clean(r[c]), size))) + 14);
  need[0] = Math.min(need[0], 40);
  // colonnes de chiffres et dates : largeur juste ; le nom et l'identifiant se partagent le reste
  const flex = header.map((_, c) => c === 1 || c === 2);
  const fixed = need.reduce((a, n, c) => a + (flex[c] ? 0 : n), 0);
  const flexNeed = need.reduce((a, n, c) => a + (flex[c] ? n : 0), 0);
  const room = Math.max(60, tableW - fixed);
  const widths = need.map((n, c) => (flex[c] ? (c === 1 && flexNeed <= room ? n + room - flexNeed : flexNeed <= room ? n : (n / flexNeed) * room) : n));
  const xs = widths.reduce<number[]>((a, w, i) => (a.push(i ? a[i - 1] + widths[i - 1] : M), a), []);
  const numCol = header.map((_, c) => rows.length > 0 && rows.every((r) => r[c] === '' || r[c] === null || r[c] === undefined || isNum(r[c])) && rows.some((r) => isNum(r[c])));

  const teal = '0.075 0.486 0.486';
  const pages: string[] = [];
  let ops: string[] = [];
  let y = 0;
  const text = (x: number, yy: number, s: string, bold = false, sz = size, color = '0.1 0.1 0.1') =>
    ops.push(`BT /${bold ? 'F2' : 'F1'} ${sz} Tf ${color} rg ${x.toFixed(1)} ${yy.toFixed(1)} Td ${pdfStr(s)} Tj ET`);
  const cell = (c: number, yy: number, v: CsvCell, bold = false, color?: string) => {
    const s = fit(isNum(v) ? nf(v as number) : clean(v), widths[c] - 12, size, bold);
    const x = numCol[c] ? xs[c] + widths[c] - 6 - textWidth(s, size, bold) : xs[c] + 6;
    text(x, yy, s, bold, size, color);
  };
  const newPage = (first: boolean) => {
    if (ops.length) pages.push(ops.join('\n'));
    ops = [];
    y = PH - M;
    if (first) {
      ops.push(`${teal} rg ${M} ${y - 30} ${tableW} 30 re f`);
      text(M + 10, y - 20, 'Netpass', true, 14, '1 1 1');
      text(M + 80, y - 20, clean(title), false, 11, '1 1 1');
      y -= 48;
      text(M, y, `Téléchargé le ${csvDate(Math.floor(Date.now() / 1000))}`, false, 8.5, '0.4 0.4 0.4');
      y -= 16;
    }
    ops.push(`0.89 0.96 0.96 rg ${M} ${y - rowH + 6} ${tableW} ${rowH} re f`);
    header.forEach((h, c) => cell(c, y - 8, h, true, teal));
    y -= rowH;
  };
  newPage(true);
  rows.forEach((r, i) => {
    if (y - rowH < M + 20) newPage(false);
    if (i % 2 === 1) ops.push(`0.97 0.97 0.97 rg ${M} ${y - rowH + 6} ${tableW} ${rowH} re f`);
    r.forEach((v, c) => cell(c, y - 8, v, c === 1));
    y -= rowH;
  });
  if (!rows.length) text(M + 6, y - 8, 'Aucune vente sur cette période.');
  pages.push(ops.join('\n'));
  const total = pages.length;
  const withFooter = pages.map((p, i) => p + `\nBT /F1 8 Tf 0.5 0.5 0.5 rg ${M} ${M - 14} Td ${pdfStr(`netpass01.com - page ${i + 1}/${total}`)} Tj ET`);

  // assemblage du fichier PDF
  const objs: string[] = [];
  const add = (s: string) => (objs.push(s), objs.length);
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('PAGES');
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids: number[] = [];
  for (const content of withFooter) {
    const c = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`));
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;

  const blob = new Blob([bytes], { type: 'application/pdf' });
  const today = new Date().toLocaleDateString('fr-CA', { timeZone: 'Africa/Douala' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileBase}-${today}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
