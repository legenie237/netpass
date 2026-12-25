// Lecture seule : les achats d'une personne, ce que Geny répond, et les achats du même montant chez les autres.
// N'affiche ni clé, ni code ; numéros masqués. Usage (dans /opt/netpass/app) : node --no-warnings --env-file=.env personne.mjs <nom>
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
const Q = String(process.argv[2] || '').toLowerCase();
if (Q.length < 3) throw new Error('usage : personne.mjs <nom>');
const db = new DatabaseSync('/opt/netpass/app/.data/netpass.db', { readOnly: true });
const lire = (c) => db.prepare('SELECT json FROM entites WHERE collection = ?').all(c).map((r) => JSON.parse(r.json));
const V = Object.fromEntries(lire('vendors').map((v) => [v.login, v]));
const O = lire('orders').sort((a, b) => b.created_at - a.created_at);
const base = (process.env.GENY_API_BASE_URL || 'https://genyinter.net/api/v1/partner').replace(/\/+$/, '');
const maitre = Buffer.from((process.env.NETPASS_MASTER_KEY || '').trim(), 'hex');
function cle(t) {
  if (!t) return process.env.GENY_API_KEY;
  const [, iv, tag, data] = V[t].api_key.enc.split(':');
  const d = crypto.createDecipheriv('aes-256-gcm', maitre, Buffer.from(iv, 'base64'));
  d.setAAD(Buffer.from(`netpass-vendor:${t}`));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString();
}
const masque = (n) => (n ? `${String(n).slice(0, 3)}***${String(n).slice(-2)}` : '-');
const h = (t) => new Date((t + 3600) * 1000).toISOString().slice(5, 16).replace('T', ' ');
// Préfixes camerounais : à qui appartient le numéro
const reseau = (n) => (/^(67|65[0-4]|68[0-3])/.test(n) ? 'mtn' : /^(69|65[5-9]|68[6-9]|640)/.test(n) ? 'orange' : 'autre');
for (const r of lire('resellers').filter((x) => `${x.login} ${x.name}`.toLowerCase().includes(Q))) {
  const p = r.payment_phones || {};
  console.log(`== ${r.login} (${r.name}) ${r.promoted ? 'distributeur' : 'revendeur'} chez ${r.parent || r.owner || 'admin'} | actif ${r.enabled !== false} | MTN ${masque(p.mtn)} ${p.mtn ? reseau(p.mtn) : ''} | Orange ${masque(p.orange)} ${p.orange ? reseau(p.orange) : ''} | changé ${p.changed_at ? h(p.changed_at) : 'non'}`);
  const l = O.filter((o) => o.reseller_login === r.login && o.customer?.operator);
  console.log(`   achats payants : ${l.length}, réussis ${l.filter((o) => o.status === 'succeeded').length} (dernier ${l.find((o) => o.status === 'succeeded') ? h(l.find((o) => o.status === 'succeeded').created_at) : 'aucun'}, plus gros ${Math.max(0, ...l.filter((o) => o.status === 'succeeded').map((o) => o.customer_price))} F)`);
  for (const o of l.slice(0, 9)) {
    let g = '';
    try {
      const x = await (await fetch(`${base}/orders/${encodeURIComponent(o.order_ref)}`, { headers: { Authorization: `Bearer ${cle(o.tenant)}`, Accept: 'application/json', 'User-Agent': 'Netpass/2.1' }, signal: AbortSignal.timeout(15000) })).json();
      g = `${x.status} ${JSON.stringify(x.failure)?.slice(0, 130)} pay=${JSON.stringify(x.payment)?.slice(0, 90)}`;
    } catch (e) { g = 'injoignable'; }
    console.log(`   ${h(o.created_at)} ${o.plan_name} ${o.customer_price} F ${o.customer.operator} ${masque(o.customer.phone)} ${o.status} ${o.updated_at - o.created_at}s | Geny: ${g}`);
  }
}
const D = O.filter((o) => o.created_at > Date.now() / 1000 - 7 * 86400 && o.customer?.operator && (o.status === 'failed' || o.status === 'succeeded'));
const T = [[0, 500], [500, 1500], [1500, 4000], [4000, 8000], [8000, 1e9]];
for (const op of ['orange', 'mtn']) console.log(`7 jours ${op}, réussis/total par montant :`, T.map(([a, b]) => { const l = D.filter((o) => o.customer.operator === op && o.customer_price >= a && o.customer_price < b); return `${a}+ : ${l.filter((o) => o.status === 'succeeded').length}/${l.length}`; }).join(' | '));
const mal = D.filter((o) => reseau(o.customer.phone) !== o.customer.operator);
console.log(`numéro d'un autre réseau que l'opérateur choisi : ${mal.length} achats, réussis ${mal.filter((o) => o.status === 'succeeded').length}`);
