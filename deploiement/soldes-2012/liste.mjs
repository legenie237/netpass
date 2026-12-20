// Lecture seule : soldes non retirés des distributeurs (et anciens sous-distributeurs), par vendeur
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(process.argv[2] || '/opt/netpass/app/.data/netpass.db', { readOnly: true });
const R = {}, O = [], W = [];
for (const r of db.prepare("select collection c, json from entites where collection in ('resellers','orders','withdrawals')").iterate()) {
  const j = JSON.parse(r.json);
  if (r.c === 'resellers') R[j.login] = j; else if (r.c === 'orders') O.push(j); else W.push(j);
}
const earned = {};
const add = (l, v) => { if (l && v > 0) earned[l] = (earned[l] || 0) + Math.round(Number(v) || 0); };
for (const o of O) {
  if (o.status !== 'succeeded') continue;
  add(o.reseller_login, o.reseller_share); add(o.upline, o.upline_share); add(o.upline2, o.upline2_share);
}
const paid = {}, pend = {}, npend = {};
for (const w of W) {
  if (w.status === 'paid') paid[w.reseller] = (paid[w.reseller] || 0) + w.amount;
  else if (w.status === 'pending' || w.status === 'sending') { pend[w.reseller] = (pend[w.reseller] || 0) + w.amount; npend[w.reseller] = (npend[w.reseller] || 0) + 1; }
}
const par = {}; let tot = 0, totP = 0, n = 0;
for (const r of Object.values(R)) {
  if (!r.promoted && !r.ancien_distributeur) continue;
  const dispo = Math.max(0, (earned[r.login] || 0) - (paid[r.login] || 0) - (pend[r.login] || 0));
  const p = pend[r.login] || 0;
  if (dispo + p <= 0) continue;
  const v = r.owner || 'ADMIN';
  (par[v] = par[v] || []).push(`${r.login}=${dispo}${p ? `(+${p} en attente)` : ''}`);
  tot += dispo; totP += p; n++;
}
for (const [v, l] of Object.entries(par).sort((a, b) => b[1].length - a[1].length)) console.log(`${v} (${l.length}) : ${l.join(', ')}`);
console.log(`TOTAL ${n} comptes, ${tot} F disponibles, ${totP} F en demandes en attente`);
