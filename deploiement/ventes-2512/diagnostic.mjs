// Lecture seule : pourquoi des achats échouent ou restent sans code. N'écrit rien ; n'affiche ni clé, ni code, ni numéro.
// Usage (dans /opt/netpass/app) : node --no-warnings --env-file=.env diagnostic.mjs [heures]
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
const H = Number(process.argv[2] || 48);
const db = new DatabaseSync('/opt/netpass/app/.data/netpass.db', { readOnly: true });
const lire = (c) => db.prepare('SELECT json FROM entites WHERE collection = ?').all(c).map((r) => JSON.parse(r.json));
const now = Date.now() / 1000;
const O = lire('orders').filter((o) => o.created_at > now - H * 3600);
const V = Object.fromEntries(lire('vendors').map((v) => [v.login, v]));
const R = lire('resellers');
const cpt = (l, f) => Object.entries(l.reduce((m, o) => ((m[f(o)] = (m[f(o)] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1]);
const lib = (l, f, k = 10) => cpt(l, f).slice(0, k).map((x) => x[1] + ' ' + x[0]).join(' | ');
const rate = (o) => o.status === 'failed' || o.status === 'expired';
console.log(`== ${H} h : ${O.length} ventes :`, lib(O, (o) => o.status));
console.log('par opérateur :', lib(O, (o) => `${o.customer?.operator || '-'}:${o.status}`));
console.log('par 6 h (ok/ratées/attente) :', [...Array(Math.ceil(H / 6)).keys()].reverse().map((i) => { const l = O.filter((o) => now - o.created_at >= i * 21600 && now - o.created_at < (i + 1) * 21600); return `${l.filter((o) => o.status === 'succeeded').length}/${l.filter(rate).length}/${l.filter((o) => o.status === 'pending').length}`; }).join('  '));
console.log('== causes :'); for (const [k, v] of cpt(O.filter(rate), (o) => `${o.customer?.operator} ${o.status} ${o.failure?.code || ''} ${(o.failure_reason || o.failure?.message || '').slice(0, 80)}`).slice(0, 9)) console.log('  ', v, k);
console.log('== sans code (réussies) :', O.filter((o) => o.status === 'succeeded' && !o.code).length, '| en attente > 15 min :', O.filter((o) => o.status === 'pending' && now - o.created_at > 900).length, '| bot non envoyé :', O.filter((o) => o.channel === 'whatsapp' && o.status === 'succeeded' && o.wa_sent !== 'code').length);
console.log('== vendeurs les plus touchés (ratées/total) :', cpt(O, (o) => o.tenant || 'admin').slice(0, 14).map(([k, v]) => `${k} ${O.filter((o) => (o.tenant || 'admin') === k && rate(o)).length}/${v}`).join(', '));
const parR = {}; for (const o of O) (parR[o.reseller_login] ||= []).push(o);
console.log('== 3 essais ou plus sans une réussite :', Object.entries(parR).filter(([, l]) => l.length >= 3 && !l.some((o) => o.status === 'succeeded')).length);
const loc = R.filter((r) => r.enabled !== false);
console.log('== comptes sans numéro de paiement :', loc.filter((r) => !(r.payment_phones?.locked_at && (r.payment_phones.mtn || r.payment_phones.orange))).length, '/', loc.length, '| direct coupé :', loc.filter((r) => r.modes?.direct === false).length, '| vendeur sans clé :', loc.filter((r) => r.owner && !V[r.owner]?.api_key).length);
const J = execFileSync('journalctl', ['-u', 'netpass', '--since', `-${H}h`, '-o', 'cat', '--no-pager'], { maxBuffer: 1 << 29 }).toString().split('\n');
console.log('== refus de Geny :'); for (const [k, v] of cpt(J.filter((l) => l.startsWith('[geny-api]')), (l) => l.replace(/request_id=.*/, '').replace(/\/orders\/[^ /]+/, '/orders/X').replace(/\/payouts\/[^ /]+/, '/payouts/X').slice(10)).slice(0, 12)) console.log('  ', v, k);
try {
  const N = execFileSync('sh', ['-c', "cat /var/log/nginx/access.log.1 /var/log/nginx/access.log | grep -E 'POST /api/shop/orders[ /]'"], { maxBuffer: 1 << 29 }).toString().split('\n').filter(Boolean);
  console.log('== réponses du site aux achats (journal Nginx) :', lib(N, (l) => `${/orders\/[^ ]+\/otp/.test(l) ? 'otp' : 'achat'} ${l.match(/" (\d{3}) /)?.[1]}`, 14));
} catch { console.log('journal Nginx illisible'); }
