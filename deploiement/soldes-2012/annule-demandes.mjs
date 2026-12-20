// 20/12 : annule les demandes de retrait EN ATTENTE (pending) des distributeurs. Les envois déjà en cours chez Geny (sending) ne sont pas touchés.
// Le solde reste à zéro : la somme libérée est notée « déjà payé hors Netpass », comme la remise à zéro.
// À lancer SERVICE ARRÊTÉ. Usage : node annule-demandes.mjs <base>
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
const [base] = process.argv.slice(2);
if (!base) { console.log('usage : annule-demandes.mjs <base>'); process.exit(1); }
const db = new DatabaseSync(base);
const R = {};
for (const r of db.prepare("select json from entites where collection='resellers'").iterate()) { const j = JSON.parse(r.json); R[j.login] = j; }
const W = [...db.prepare("select id, json from entites where collection='withdrawals'").iterate()].map((r) => ({ id: r.id, w: JSON.parse(r.json) }));
const upd = db.prepare("UPDATE entites SET json=? WHERE collection='withdrawals' AND id=?");
const ins = db.prepare('INSERT INTO entites (collection, id, json) VALUES (?, ?, ?)');
const now = Math.floor(Date.now() / 1000);
let n = 0, tot = 0, enCours = 0;
db.exec('BEGIN');
for (const { id, w } of W) {
  const r = R[w.reseller];
  if (!r || (!r.promoted && !r.ancien_distributeur)) continue;
  if (w.status === 'sending') { enCours++; continue; }
  if (w.status !== 'pending') continue;
  w.status = 'cancelled'; w.decided_at = now; w.decided_by = 'annulation-20-12'; w.note = 'Demande annulée (déjà payé par le vendeur hors Netpass, 20/12)';
  upd.run(JSON.stringify(w), id);
  const nid = `RET-RAZ2012-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  ins.run('withdrawals', nid, JSON.stringify({ id: nid, reseller: w.reseller, owner: w.owner || null, amount: w.amount, phone: '', operator: '', status: 'paid', created_at: now, decided_at: now, decided_by: 'remise-zero-20-12', note: 'Déjà payé par le vendeur hors Netpass (remise à zéro du 20/12)' }));
  n++; tot += w.amount;
}
db.exec('COMMIT');
console.log(`annulation OK ${n} demandes ${tot} F ; envois en cours chez Geny non touches : ${enCours}`);
