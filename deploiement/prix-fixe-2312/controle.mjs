// Lecture seule : commission admin (sert aux forfaits hors liste) et ventes de revendeurs depuis la mise en ligne
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync('.data/netpass.db', { readOnly: true });
const lire = (c) => db.prepare('SELECT json FROM entites WHERE collection = ?').all(c).map((r) => JSON.parse(r.json));
const com = JSON.parse(db.prepare("SELECT json FROM reglages WHERE cle = 'commissions'").get()?.json || '{}')[''];
console.log('commission admin : defaut', com?.default ?? 'aucune', JSON.stringify(com?.plans || {}));
const revendeurs = new Set(lire('resellers').map((r) => r.login));
const ventes = lire('orders').filter((o) => o.customer_price > 0).sort((a, b) => b.created_at - a.created_at);
for (const nom of ['Pass Semaine Illimité', 'Pass 2 Semaines Illimité', 'Pass Mensuel Maxi']) {
  const v = ventes.filter((o) => o.plan_name === nom);
  console.log(`${nom} : id ${v[0]?.plan_id}, Geny ${v[0]?.wholesale_price}, derniers prix ${v.slice(0, 8).map((o) => o.customer_price).join(' ')}`);
}
const depuis = Number(process.argv[2]) || Date.now() / 1000 - 900;
const neuves = ventes.filter((o) => revendeurs.has(o.reseller_login) && o.created_at > depuis);
const vu = {};
for (const o of neuves) {
  const k = `${o.plan_name} ${o.customer_price} F${o.tenant ? ' (vendeur)' : ''} gains ${(o.reseller_share || 0) + (o.upline_share || 0) + (o.upline2_share || 0)} ${o.status}`;
  vu[k] = (vu[k] || 0) + 1;
}
console.log(`ventes de revendeurs depuis ${new Date(depuis * 1000).toISOString()} : ${neuves.length}`);
for (const [k, n] of Object.entries(vu)) console.log(`  ${n} x ${k}`);
