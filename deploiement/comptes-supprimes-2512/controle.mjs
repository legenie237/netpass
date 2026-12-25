// Lecture seule : « Encore dû à mes distributeurs » de chaque vendeur, avant et après la correction des comptes supprimés.
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(process.argv[2] || '/opt/netpass/app/.data/netpass.db', { readOnly: true });
const lire = (c) => db.prepare('SELECT json FROM entites WHERE collection = ?').all(c).map((r) => JSON.parse(r.json));
const n = (v) => Math.round(Number(v) || 0);
const R = Object.fromEntries(lire('resellers').map((r) => [r.login, r]));
const W = lire('withdrawals');
const G = {}, S = {}, A = {};
const plus = (m, v, l, x) => { (m[v] ||= {})[l] = (m[v][l] || 0) + x; };
for (const o of lire('orders')) {
  if (o.status !== 'succeeded' || o.maint_vendor) continue;
  for (const [l, p] of [[o.reseller_login, o.reseller_share], [o.upline, o.upline_share], [o.upline2, o.upline2_share]]) if (l && n(p)) plus(G, o.tenant || 'ADMIN', l, n(p));
}
for (const w of W) {
  const v = w.owner || 'ADMIN';
  if (!['rejected', 'cancelled'].includes(w.status)) plus(S, v, w.reseller, w.amount);
  if (['pending', 'sending'].includes(w.status)) plus(A, v, w.reseller, w.amount);
}
let tav = 0, tap = 0, k = 0, tsimples = 0;
for (const v of new Set([...Object.keys(G), ...Object.keys(A)])) {
  let vivants = 0, sup = 0, simples = 0, supAttente = 0;
  const qui = [];
  for (const [l, g] of Object.entries(G[v] || {})) {
    const reste = Math.max(0, g - (S[v]?.[l] || 0));
    if (!reste) continue;
    if (!R[l]) { sup += reste; qui.push(`${l} ${reste}`); } else { vivants += reste; if (!R[l].promoted && !R[l].ancien_distributeur) simples += reste; }
  }
  for (const [l, a] of Object.entries(A[v] || {})) { vivants += a; if (!R[l]) supAttente += a; }
  tav += vivants + sup; tap += vivants; tsimples += simples;
  if (sup) k++;
  if (sup || simples || supAttente) console.log(`${v} : avant ${vivants + sup}, apres ${vivants}${simples ? ` (dont revendeurs simples ${simples})` : ''}${supAttente ? ` (dont demandes de comptes supprimes ${supAttente})` : ''} | ${qui.length} supprimes : ${qui.slice(0, 4).join(', ')}`);
}
console.log(`TOTAL avant ${tav} F, apres ${tap} F, en trop ${tav - tap} F chez ${k} comptes | revendeurs simples ${tsimples} F`);
