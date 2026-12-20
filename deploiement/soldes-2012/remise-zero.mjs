// Remise à zéro des soldes des distributeurs (20/12) : les vendeurs les ont déjà payés hors Netpass.
// Ajoute pour chacun un retrait « payé » du montant disponible (l'historique des gains reste intact).
// À lancer SERVICE ARRÊTÉ. Usage : node remise-zero.mjs <base> <vendeurs|tous>
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
const [base, portee] = process.argv.slice(2);
if (!base || !['vendeurs', 'tous'].includes(portee)) { console.log('usage : remise-zero.mjs <base> <vendeurs|tous>'); process.exit(1); }
const db = new DatabaseSync(base);
const R = {}, O = [], W = [];
for (const r of db.prepare("select collection c, json from entites where collection in ('resellers','orders','withdrawals')").iterate()) {
  const j = JSON.parse(r.json);
  if (r.c === 'resellers') R[j.login] = j; else if (r.c === 'orders') O.push(j); else W.push(j);
}
const earned = {};
const add = (l, v) => { if (l && v > 0) earned[l] = (earned[l] || 0) + Math.round(Number(v) || 0); };
for (const o of O) { if (o.status !== 'succeeded') continue; add(o.reseller_login, o.reseller_share); add(o.upline, o.upline_share); add(o.upline2, o.upline2_share); }
const pris = {};
for (const w of W) if (['paid', 'pending', 'sending'].includes(w.status)) pris[w.reseller] = (pris[w.reseller] || 0) + w.amount;
const ins = db.prepare('INSERT INTO entites (collection, id, json) VALUES (?, ?, ?)');
const now = Math.floor(Date.now() / 1000);
let n = 0, tot = 0;
db.exec('BEGIN');
for (const r of Object.values(R)) {
  if (!r.promoted && !r.ancien_distributeur) continue;
  if (portee === 'vendeurs' && !r.owner) continue;
  const dispo = Math.max(0, (earned[r.login] || 0) - (pris[r.login] || 0));
  if (dispo <= 0) continue;
  const id = `RET-RAZ2012-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  ins.run('withdrawals', id, JSON.stringify({ id, reseller: r.login, owner: r.owner || null, amount: dispo, phone: '', operator: '', status: 'paid', created_at: now, decided_at: now, decided_by: 'remise-zero-20-12', note: 'Déjà payé par le vendeur hors Netpass (remise à zéro du 20/12)' }));
  n++; tot += dispo;
}
db.exec('COMMIT');
console.log(`remise-zero OK ${n} comptes ${tot} F`);
