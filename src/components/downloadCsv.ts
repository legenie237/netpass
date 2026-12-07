// Téléchargement d'un tableau en fichier CSV lisible par Excel / Google Sheets (téléphone ou PC)
export type CsvCell = string | number | null | undefined;

export function csvDate(ts: number) {
  if (!ts) return '';
  return new Date(ts * 1000).toLocaleString('fr-FR', { timeZone: 'Africa/Douala', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function periodText(days: number) {
  const fmt = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'Africa/Douala', day: '2-digit', month: '2-digit', year: 'numeric' });
  const end = new Date();
  const start = new Date(end.getTime() - (days - 1) * 86400000);
  return `${days} derniers jours (du ${fmt(start)} au ${fmt(end)})`;
}

export function downloadCsv(fileBase: string, title: string, header: string[], rows: CsvCell[][]) {
  const esc = (v: CsvCell) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [[title], [`Téléchargé le ${csvDate(Math.floor(Date.now() / 1000))}`], [], header, ...rows];
  const text = '﻿' + lines.map((l) => l.map(esc).join(';')).join('\r\n') + '\r\n';
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const today = new Date().toLocaleDateString('fr-CA', { timeZone: 'Africa/Douala' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileBase}-${today}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
