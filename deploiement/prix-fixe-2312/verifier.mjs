// Lecture seule : forfaits vendus par les revendeurs depuis 30 jours et leur prix fixe, comptes concernés, soldes restants
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
const { prixReseauDepart } = await import(pathToFileURL(process.cwd() + '/src/prixReseau.ts').href);
const db = new DatabaseSync('.data/netpass.db', { readOnly: true });
const lire = (c) => db.prepare('SELECT json FROM entites WHERE collection = ?').all(c).map((r) => JSON.parse(r.json));
const comptes = lire('resellers');
const ventes = lire('orders');
const retraits = lire('withdrawals');
const depuis = Date.now() / 1000 - 30 * 86400;
const logins = new Set(comptes.map((r) => r.login));
const noms = new Set(ventes.filter((o) => logins.has(o.reseller_login) && o.customer_price > 0 && o.created_at > depuis).map((o) => o.plan_name));
for (const n of noms) console.log(`${n} : ${prixReseauDepart(n) ?? 'PAS DANS LA CAPTURE'}`);
let reste = 0;
let nb = 0;
let petits = 0;
for (const r of comptes) {
  let s = 0;
  for (const o of ventes) {
    if (o.status !== 'succeeded') continue;
    if (o.reseller_login === r.login) s += Math.round(o.reseller_share || 0);
    if (o.upline === r.login) s += Math.round(o.upline_share || 0);
    if (o.upline2 === r.login) s += Math.round(o.upline2_share || 0);
  }
  for (const w of retraits) if (w.reseller === r.login && ['paid', 'pending', 'sending'].includes(w.status)) s -= w.amount;
  if (r.promoted && s > 0) {
    reste += s;
    nb++;
    if (r.owner && s < 500) petits++;
  }
}
console.log(`comptes au prix fixe ${comptes.length} (distributeurs ${comptes.filter((r) => r.promoted).length}) ; soldes à retirer : ${nb} comptes, ${reste} F (dont ${petits} chez un vendeur sous 500 F)`);
