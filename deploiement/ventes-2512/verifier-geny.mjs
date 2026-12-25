// Lecture seule : compare les ventes ratées avec Geny, mesure les délais, essaie la recharge. N'écrit rien ; n'affiche ni clé, ni code, ni numéro.
// Usage (dans /opt/netpass/app) : node --no-warnings --env-file=.env verifier-geny.mjs [ventes ratées à relire]
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
const MAX = Number(process.argv[2] || 200);
const db = new DatabaseSync('/opt/netpass/app/.data/netpass.db', { readOnly: true });
const lire = (c) => db.prepare('SELECT json FROM entites WHERE collection = ?').all(c).map((r) => JSON.parse(r.json));
const now = Date.now() / 1000;
const V = Object.fromEntries(lire('vendors').map((v) => [v.login, v]));
const O = lire('orders').filter((o) => o.created_at > now - 48 * 3600 && o.customer?.operator);
const base = (process.env.GENY_API_BASE_URL || 'https://genyinter.net/api/v1/partner').replace(/\/+$/, '');
const maitre = (() => {
  const v = process.env.NETPASS_MASTER_KEY || '';
  const b = /^[a-f0-9]{64}$/i.test(v) ? Buffer.from(v, 'hex') : Buffer.from(v, 'base64');
  return b.length === 32 ? b : null;
})();
function cle(o) {
  if (!o.tenant) return process.env.GENY_API_KEY;
  try {
    const [, iv, tag, data] = V[o.tenant].api_key.enc.split(':');
    const d = crypto.createDecipheriv('aes-256-gcm', maitre, Buffer.from(iv, 'base64'));
    d.setAAD(Buffer.from(`netpass-vendor:${o.tenant}`));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString();
  } catch { return null; }
}
const cpt = (l) => Object.entries(l.reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} ${k}`).join(' | ');
const tr = (s) => (s < 10 ? '<10s' : s < 30 ? '10-30s' : s < 60 ? '30-60s' : s < 120 ? '1-2min' : s < 300 ? '2-5min' : '>5min');
const ordre = ['<10s', '10-30s', '30-60s', '1-2min', '2-5min', '>5min'];
const delais = (l) => ordre.map((t) => `${t} ${l.filter((o) => tr((o.code_at || o.updated_at) - o.created_at) === t).length}`).join(' | ');
const rate = O.filter((o) => o.status === 'failed' || o.status === 'expired');
for (const op of ['mtn', 'orange']) {
  console.log(`${op} ratées, délai :`, delais(rate.filter((o) => o.customer.operator === op)));
  console.log(`${op} réussies, délai :`, delais(O.filter((o) => o.customer.operator === op && o.status === 'succeeded')));
}
console.log('ratées marquées définitives :', cpt(rate.map((o) => String(o.final))), '| avec OTP :', rate.filter((o) => o.payment?.requires_otp).length);
const ap = rate.filter((o) => O.some((x) => x.reseller_login === o.reseller_login && x.status === 'succeeded' && x.created_at > o.created_at && x.created_at < o.created_at + 1800)).length;
console.log('ratées suivies d’une réussite du même compte en 30 min :', ap, '/', rate.length);
const parN = {}; for (const o of rate) parN[o.customer.phone] = (parN[o.customer.phone] || 0) + 1;
console.log('numéros ayant raté :', Object.keys(parN).length, '| avec 5 ratés ou plus :', Object.values(parN).filter((x) => x >= 5).length, 'numéros,', Object.values(parN).filter((x) => x >= 5).reduce((a, b) => a + b, 0), 'ratés');
async function geny(chemin, k, corps) {
  const r = await fetch(base + chemin, { method: corps ? 'POST' : 'GET', headers: { Authorization: `Bearer ${k}`, Accept: 'application/json', 'User-Agent': 'Netpass/2.1', ...(corps ? { 'Content-Type': 'application/json' } : {}) }, body: corps && JSON.stringify(corps), signal: AbortSignal.timeout(15000) });
  return { st: r.status, j: await r.json().catch(() => ({})) };
}
const vus = []; const payees = [];
for (const o of rate.sort((a, b) => b.created_at - a.created_at).slice(0, MAX)) {
  const k = cle(o);
  if (!k) { vus.push('clé illisible'); continue; }
  try {
    const { st, j } = await geny(`/orders/${encodeURIComponent(o.order_ref)}`, k);
    vus.push(st === 200 ? `${j.status}${j.code ? '+code' : ''} final=${j.final}` : `HTTP ${st} ${j.code || ''}`);
    if (j.status === 'succeeded') payees.push(`${o.tenant || 'admin'}/${o.reseller_login} ${o.plan_name}`);
  } catch (e) { vus.push('injoignable ' + e.name); }
  await new Promise((r) => setTimeout(r, 250));
}
console.log('== ratées chez nous, état chez Geny :', cpt(vus));
if (payees.length) console.log('   PAYÉES chez Geny :', payees.slice(0, 20).join(' ; '));
const rec = [];
for (const o of O.filter((x) => x.status === 'succeeded' && x.code).filter((_, i, l) => i % Math.ceil(l.length / 24) === 0)) {
  try { const { st, j } = await geny('/codes/lookup', cle(o), { code: o.code }); rec.push(st === 200 ? `rechargeable=${j.rechargeable} ${j.balance?.status || ''}` : `HTTP ${st} ${j.code || ''} ${String(j.error || '').slice(0, 90)}`); } catch (e) { rec.push('injoignable'); }
  await new Promise((r) => setTimeout(r, 300));
}
console.log('== recharge essayée sur des codes récents :'); console.log(cpt(rec).split(' | ').join('\n'));
