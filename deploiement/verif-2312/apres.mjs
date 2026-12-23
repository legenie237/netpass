// Lecture seule : ventes et commissions depuis la mise à jour du soir ; retraits en attente. Usage : node apres.mjs <heure unix>
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync('/opt/netpass/app/.data/netpass.db', { readOnly: true });
const lire = (c) => db.prepare('SELECT json FROM entites WHERE collection = ?').all(c).map((r) => JSON.parse(r.json));
const res = Object.fromEntries(lire('resellers').map((r) => [r.login, r]));
const depuis = Number(process.argv[2]);
const l = lire('orders').filter((o) => o.created_at > depuis && o.customer_price > 0 && res[o.reseller_login]);
console.log('ventes de revendeurs', l.length);
for (const o of l.slice(-14)) console.log(` ${o.tenant || 'admin'} | ${o.plan_name} ${o.customer_price} F (Geny ${o.wholesale_price}) ${o.status} | distributeur ${o.upline || '-'} part ${o.upline_share || 0} | sa part ${o.reseller_share || 0}${o.channel ? ' | bot' : ''}`);
for (const w of lire('withdrawals').filter((x) => x.status === 'pending')) console.log(`retrait en attente ${w.reseller} (${w.owner || 'admin'}) ${w.amount} F`, new Date(w.created_at * 1000).toISOString().slice(5, 16), w.last_failure || '');
