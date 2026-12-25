// Lecture seule : d'où vient ce qu'un vendeur doit à son réseau. N'écrit rien ; n'affiche ni clé, ni code, ni numéro.
// Usage : node --no-warnings dette.mjs <vendeur> [detail]
import { DatabaseSync } from 'node:sqlite';
const Q = String(process.argv[2] || '').toLowerCase();
if (Q.length < 3) throw new Error('usage : dette.mjs <vendeur>');
const db = new DatabaseSync(process.env.BASE || '/opt/netpass/app/.data/netpass.db', { readOnly: true });
const lire = (c) => db.prepare('SELECT json FROM entites WHERE collection = ?').all(c).map((r) => JSON.parse(r.json));
const n = (v) => Math.round(Number(v) || 0);
// Heure de Douala (UTC+1)
const h = (t) => (t ? new Date((t + 3600) * 1000).toISOString().slice(5, 16).replace('T', ' ') : '-');
const V = lire('vendors').filter((v) => `${v.login} ${v.name}`.toLowerCase().includes(Q));
const R = Object.fromEntries(lire('resellers').map((r) => [r.login, r]));
const O = lire('orders').filter((o) => o.status === 'succeeded');
const W = lire('withdrawals');
const part = (o, l) => (o.reseller_login === l ? n(o.reseller_share) : 0) + (o.upline === l ? n(o.upline_share) : 0) + (o.upline2 === l ? n(o.upline2_share) : 0);
for (const v of V) {
  const w = W.filter((x) => x.owner === v.login);
  const o = O.filter((x) => x.tenant === v.login);
  const attente = w.filter((x) => x.status === 'pending' || x.status === 'sending');
  console.log(`== ${v.login} (${v.name}) | cle vente ${!!v.api_key} | cle retrait ${!!v.payout_key} | ventes ${o.length}, ${o.reduce((s, x) => s + n(x.customer_price), 0)} F`);
  console.log(`retraits demandes et bloques : ${attente.length}, ${attente.reduce((s, x) => s + x.amount, 0)} F`);
  const gens = new Set();
  for (const x of o) if (!x.maint_vendor) for (const l of [x.reseller_login, x.upline, x.upline2]) if (l && part(x, l)) gens.add(l);
  for (const x of w) gens.add(x.reseller);
  let du = 0;
  for (const l of gens) {
    const r = R[l];
    const mv = o.filter((x) => !x.maint_vendor && part(x, l)).sort((a, b) => a.created_at - b.created_at);
    const mr = w.filter((x) => x.reseller === l).sort((a, b) => a.created_at - b.created_at);
    const gagne = mv.reduce((s, x) => s + part(x, l), 0);
    const paye = mr.filter((x) => x.status === 'paid').reduce((s, x) => s + x.amount, 0);
    const pris = mr.filter((x) => !['rejected', 'cancelled'].includes(x.status)).reduce((s, x) => s + x.amount, 0);
    const enCours = mr.filter((x) => ['pending', 'sending'].includes(x.status)).reduce((s, x) => s + x.amount, 0);
    const reste = Math.max(0, gagne - pris) + enCours;
    du += reste;
    const role = !r ? 'SUPPRIME' : r.promoted ? 'distributeur' : r.ancien_distributeur ? 'ancien distrib' : 'revendeur simple';
    console.log(`-- ${l} [${role}] chez ${r?.parent || r?.owner || '-'} : gagne ${gagne}, paye ${paye}, en cours ${enCours}, RESTE ${reste} | ${mv.length} ventes du ${h(mv[0]?.created_at)} au ${h(mv.at(-1)?.created_at)}`);
    if (!reste) continue;
    for (const x of mr) console.log(`   retrait ${h(x.created_at)} ${x.amount} F ${x.status} par ${x.decided_by || '-'} ${x.last_failure || ''}`);
    const raz = Math.max(0, ...mr.filter((x) => x.decided_by === 'remise-zero-20-12').map((x) => x.created_at));
    const ap = mv.filter((x) => x.created_at > raz);
    console.log(`   depuis ${raz ? 'remise a zero ' + h(raz) : 'le debut'} : ${ap.length} ventes, part ${ap.reduce((s, x) => s + part(x, l), 0)} F`);
    const j = {};
    for (const x of ap) { const d = h(x.created_at).slice(0, 5); (j[d] ||= [0, 0]); j[d][0]++; j[d][1] += part(x, l); }
    console.log('   par jour : ' + Object.entries(j).map(([d, a]) => `${d}: ${a[0]}v ${a[1]}F`).join(' | '));
    const g = {};
    for (const x of ap) { const k = `${x.reseller_login}${x.reseller_login === l ? ' (lui-meme)' : ''}; ${x.plan_name}; client ${n(x.customer_price)}; marge ${n(x.margin)}; part ${part(x, l)}`; g[k] = (g[k] || 0) + 1; }
    for (const [k, c] of Object.entries(g)) console.log(`   ${c} x ${k}`);
    if (process.argv[3]) for (const x of ap) console.log(`   ${h(x.created_at)} ${x.reseller_login} ${x.plan_name} ${part(x, l)}`);
  }
  const trop = o.filter((x) => !x.maint_vendor && n(x.reseller_share) + n(x.upline_share) + n(x.upline2_share) > n(x.margin));
  console.log(`TOTAL DU ${du} F | ventes ou les parts depassent la marge : ${trop.length}, ${trop.reduce((s, x) => s + n(x.reseller_share) + n(x.upline_share) + n(x.upline2_share) - n(x.margin), 0)} F de trop`);
}
if (!V.length) console.log('aucun vendeur', Object.values(R).filter((r) => `${r.login} ${r.name}`.toLowerCase().includes(Q)).map((r) => `${r.login} chez ${r.parent || r.owner || 'admin'}`).join(', '));
