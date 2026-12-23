// Lecture seule : état général de Netpass (ventes, commissions, retraits, bot, journal). N'écrit rien.
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
const db = new DatabaseSync('/opt/netpass/app/.data/netpass.db', { readOnly: true });
const lire = (c) => db.prepare('SELECT json FROM entites WHERE collection = ?').all(c).map((r) => JSON.parse(r.json));
const n = (v) => Math.round(Number(v) || 0);
const now = Date.now() / 1000;
const FIXE = Date.UTC(2026, 11, 23, 7, 13) / 1000; // mise en ligne des prix fixes
const res = Object.fromEntries(lire('resellers').map((r) => [r.login, r]));
const vend = lire('vendors');
const ventes = lire('orders').sort((a, b) => a.created_at - b.created_at);
const parts = (o) => n(o.reseller_share) + n(o.upline_share) + n(o.upline2_share);
const jour = (t) => new Date((t + 3600) * 1000).toISOString().slice(5, 10);

console.log('== ventes par jour (Paris) : total / réussies / échouées / en cours / CA / parts distributeurs / par revendeurs / bot');
for (let d = 6; d >= 0; d--) {
  const j = jour(now - d * 86400);
  const l = ventes.filter((o) => jour(o.created_at) === j);
  const ok = l.filter((o) => o.status === 'succeeded');
  const s = (f) => l.filter(f).length;
  console.log(j, l.length, ok.length, s((o) => ['failed', 'expired', 'refunded'].includes(o.status)), s((o) => o.status === 'pending'), ok.reduce((t, o) => t + n(o.customer_price), 0), ok.reduce((t, o) => t + parts(o), 0), ok.filter((o) => res[o.reseller_login]).length, ok.filter((o) => o.channel === 'whatsapp').length);
}
const compte = (l, f) => Object.entries(l.reduce((m, o) => ((m[f(o)] = (m[f(o)] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1]);
console.log('== causes des échecs (24 h)');
for (const [k, v] of compte(ventes.filter((o) => o.created_at > now - 86400 && ['failed', 'expired', 'refunded'].includes(o.status)), (o) => `${o.status} ${o.failure?.code || ''} ${(o.failure_reason || o.failure?.message || '').slice(0, 70)}`).slice(0, 8)) console.log('  ', v, k);
console.log('== réussies sans code (24 h) :', ventes.filter((o) => o.created_at > now - 86400 && o.status === 'succeeded' && !o.code).length, ' en cours > 30 min :', ventes.filter((o) => o.status === 'pending' && o.created_at < now - 1800 && o.created_at > now - 3 * 86400).length);

const ap = ventes.filter((o) => o.status === 'succeeded' && o.created_at > FIXE && res[o.reseller_login]);
const sousV = ap.filter((o) => o.tenant && o.upline);
const sousA = ap.filter((o) => !o.tenant && o.upline);
console.log('== depuis les prix fixes : ventes de revendeurs', ap.length, '| chez un distributeur de vendeur', sousV.length, '| chez un distributeur admin', sousA.length, '| parts versées', ap.reduce((t, o) => t + parts(o), 0));
// Ce que ces ventes auraient rapporté : dernière part connue avant, même forfait, même revendeur (sinon même distributeur)
const avant = {};
for (const o of ventes) if (o.status === 'succeeded' && o.created_at <= FIXE && o.upline) {
  avant[`${o.reseller_login}|${o.plan_id}`] = o;
  avant[`^${o.upline}|${o.plan_id}`] = o;
}
for (const [nom, l] of [['vendeurs', sousV], ['admin', sousA]]) {
  const m = {}; let inconnu = 0, total = 0;
  for (const o of l) {
    const a = avant[`${o.reseller_login}|${o.plan_id}`] || avant[`^${o.upline}|${o.plan_id}`];
    if (!a) { inconnu++; continue; }
    const p = n(a.upline_share); total += p;
    m[o.upline] = (m[o.upline] || 0) + p;
  }
  console.log(`   parts manquées (${nom}) ~${total} F, sans repère ${inconnu} :`, Object.entries(m).filter((x) => x[1]).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${v}`).join(', '));
}
console.log('   prix payés :', compte(ap, (o) => `${o.plan_name} ${o.customer_price}`).map(([k, v]) => `${k}F x${v}`).join(', '));

const com = JSON.parse(db.prepare("SELECT json FROM reglages WHERE cle = 'commissions'").get()?.json || '{}');
const rv = Object.values(res).filter((r) => r.owner);
const a = (r, k) => r[k] && Object.keys(r[k]).length > 0;
console.log('== prix gardés en base chez les vendeurs : commissions', Object.keys(com).filter(Boolean).length, '| comptes', rv.length, '| base', rv.filter((r) => a(r, 'base_prices')).length, '| perso', rv.filter((r) => a(r, 'specific_prices')).length, '| sans aucun prix', rv.filter((r) => !a(r, 'base_prices') && !a(r, 'specific_prices') && !a(r, 'custom_prices')).length, '| créés aujourd’hui', rv.filter((r) => r.created_at > FIXE).length);
const wd = lire('withdrawals');
console.log('== retraits : en attente', wd.filter((w) => w.status === 'pending').length, wd.filter((w) => w.status === 'pending').reduce((t, w) => t + w.amount, 0), 'F | envoi', wd.filter((w) => w.status === 'sending').length, '|', compte(wd.filter((w) => w.status === 'pending'), (w) => `${w.owner || 'admin'}: ${(w.last_failure || '').slice(0, 60)}`).slice(0, 6).map((x) => x.join(' x')).join(' ; '));
console.log('== vendeurs', vend.length, '| sans clé', vend.filter((v) => !v.api_key).map((v) => v.login).join(',') || 0, '| clé à problème', vend.filter((v) => v.api_key && v.api_key.check !== 'ok').map((v) => `${v.login}:${v.api_key.check}`).join(',') || 0);
const J = execFileSync('journalctl', ['-u', 'netpass', '--since', '-24h', '-o', 'cat', '--no-pager'], { maxBuffer: 1 << 29 }).toString().split('\n');
let wa = [];
try { wa = readdirSync('/opt/netpass/app/.data/wa-qr'); } catch {}
const etat = {};
for (const l of J) { let m; if ((m = l.match(/\[whatsapp-qr\] (\S+) (branché|coupé|débranché)/))) etat[m[1]] = m[2]; }
console.log('== bot : sessions', wa.length, '| dernier état', compte(Object.values(etat), (x) => x).map((x) => x.join(' ')).join(', '), '| pas branchés :', Object.entries(etat).filter((x) => x[1] !== 'branché').map((x) => x[0]).join(',') || 0);
console.log('== journal 24 h');
for (const [k, v] of compte(J.filter((l) => /^\[|error|erreur|exception|TypeError/i.test(l)), (l) => l.replace(/\b(ORD|WD|req|NP)[-_][\w-]+/g, '*').replace(/\] [\w.-]+ (coupé|branché|:)/, '] X $1').replace(/\d{3,}/g, '#').slice(0, 105)).slice(0, 22)) console.log('  ', v, k);
