// Lecture seule : état du bot WhatsApp (liaisons, discussions, ventes, codes non envoyés, journal). N'écrit rien.
// N'affiche aucun numéro de client. Usage : node --no-warnings diagnostic.mjs
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
const APP = '/opt/netpass/app';
const db = new DatabaseSync(`${APP}/.data/netpass.db`, { readOnly: true });
const lire = (c) => db.prepare('SELECT id, json FROM entites WHERE collection = ?').all(c).map((r) => ({ _id: r.id, ...JSON.parse(r.json) }));
const reglage = (k) => JSON.parse(db.prepare('SELECT json FROM reglages WHERE cle = ?').get(k)?.json || 'null');
const now = Date.now() / 1000;
const heure = (t) => new Date((t + 3600) * 1000).toISOString().slice(5, 16).replace('T', ' ');
const compte = (l, f) => Object.entries(l.reduce((m, o) => ((m[f(o)] = (m[f(o)] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1]);
const txt = (l) => l.map(([k, v]) => `${k} x${v}`).join(' | ') || 0;
const sh = (c, a) => { try { return execFileSync(c, a, { maxBuffer: 1 << 29 }).toString(); } catch (e) { return String(e.message).slice(0, 80); } };

console.log('== service', sh('systemctl', ['show', 'netpass', '-p', 'ActiveState,ActiveEnterTimestamp,NRestarts,MemoryCurrent']).trim().replace(/\n/g, ' '));
console.log('server.ts', sh('md5sum', [`${APP}/server.ts`]).slice(0, 32), '| baileys', JSON.parse(readFileSync(`${APP}/node_modules/@whiskeysockets/baileys/package.json`)).version, '| node', process.version);

const res = Object.fromEntries(lire('resellers').map((r) => [r.login, r]));
const vend = Object.fromEntries(lire('vendors').map((r) => [r.login, r]));
let wa = [];
try { wa = readdirSync(`${APP}/.data/wa-qr`); } catch {}
const J = sh('journalctl', ['-u', 'netpass', '--since', '-48h', '-o', 'short-unix', '--no-pager']).split('\n').map((l) => { const m = l.match(/^(\d+\.\d+) \S+ \S+: (.*)$/); return m ? { t: +m[1], l: m[2] } : null; }).filter(Boolean);
const etat = {}, coupes = {};
for (const { t, l } of J) {
  const m = l.match(/\[whatsapp-qr\] (\S+) (branché|coupé|débranché|non rebranché|toujours non)(.*)/);
  if (!m) continue;
  etat[m[1]] = { e: m[2], t, d: m[3].replace(/\d{6,}/g, '#').slice(0, 60) };
  if (m[2] === 'coupé' && t > now - 86400) (coupes[m[1]] ||= []).push(m[3]);
}
const chats = lire('waChats');
const ventes = lire('orders').filter((o) => o.channel === 'whatsapp').sort((a, b) => a.created_at - b.created_at);
console.log(`== liaisons : ${wa.length} (dernier état, coupures 24 h, contacts, discussions 24 h, ventes ok/total 7 j, compte)`);
for (const l of wa) {
  const e = etat[l]; const c = vend[l] || res[l];
  let ct = '?'; try { ct = JSON.parse(readFileSync(`${APP}/.data/wa-qr/${l}/netpass-contacts.json`)).length; } catch {}
  let ok = '?'; try { const k = JSON.parse(readFileSync(`${APP}/.data/wa-qr/${l}/creds.json`)); ok = k?.me?.id ? 'ok' : 'sans me'; } catch (x) { ok = 'creds illisible'; }
  const o = ventes.filter((x) => x.wa_line === `qr:${l}` && x.created_at > now - 7 * 86400);
  const own = c?.owner ? vend[c.owner] : null;
  console.log('  ', l, '|', e ? `${e.e} ${heure(e.t)}${e.e === 'branché' ? '' : e.d}` : 'rien 48h', '|', (coupes[l] || []).length, '|', ct, '|', chats.filter((x) => x._id.startsWith(`qr:${l}|`) && x.updated_at > now - 86400).length, '|', `${o.filter((x) => x.status === 'succeeded').length}/${o.length}`, '|', vend[l] ? 'vendeur' : res[l] ? (res[l].promoted ? 'distrib' : 'simple') + (own ? ' de ' + own.login : ' admin') : 'admin/?', ok, c && !c.enabled ? 'COMPTE FERME' : '', c?.bot && !c.bot.enabled ? 'BOT COUPE' : '', res[l] && !res[l].modes?.direct ? 'SANS DIRECT' : '', own && !own.enabled ? 'VENDEUR FERME' : '', (vend[l] || own)?.api_key?.check && (vend[l] || own).api_key.check !== 'ok' ? 'CLE ' + (vend[l] || own).api_key.check : '');
}
console.log('== débranchés depuis le téléphone (48 h) :', Object.entries(etat).filter(([, x]) => x.e === 'débranché').map(([k, x]) => `${k} ${heure(x.t)}`).join(', ') || 0);
console.log('== raisons des coupures (24 h) :', txt(compte(Object.values(coupes).flat(), (x) => x.trim().replace(/\d{6,}/g, '#').slice(0, 60))));
console.log('== ventes du bot par jour (réussies / total) et discussions actives :');
const jour = (t) => new Date((t + 3600) * 1000).toISOString().slice(5, 10);
for (let d = 9; d >= 0; d--) {
  const j = jour(now - d * 86400); const l = ventes.filter((o) => jour(o.created_at) === j);
  console.log('  ', j, `${l.filter((o) => o.status === 'succeeded').length}/${l.length}`, '| dernière activité :', chats.filter((x) => x._id.startsWith('qr:') && jour(x.updated_at) === j).length);
}
const v48 = ventes.filter((o) => o.created_at > now - 48 * 3600);
console.log('== échecs 48 h :', txt(compte(v48.filter((o) => o.status !== 'succeeded'), (o) => `${o.status} ${o.customer?.operator} ${o.failure?.code || ''}`)));
console.log('== payées, code pas envoyé (7 j) :', ventes.filter((o) => o.created_at > now - 7 * 86400 && o.status === 'succeeded' && o.wa_sent !== 'code').map((o) => `${heure(o.created_at)} ${o.wa_line || 'netpass'} code=${o.code ? 'oui' : 'non'}`).join(' ; ') || 0);
console.log('== où s’arrêtent les discussions (48 h) :', txt(compte(chats.filter((x) => x._id.startsWith('qr:') && x.updated_at > now - 48 * 3600), (x) => x.step)));
console.log('   identifiants cachés (lid) :', chats.filter((x) => /\|lid/.test(x._id) && x.updated_at > now - 48 * 3600).length, '| commandes 64x (48 h) :', v48.filter((o) => /^64/.test(o.customer?.phone || '')).map((o) => `${heure(o.created_at)} ${o.status}`).join(', ') || 0);
console.log('== numéro officiel Netpass :', reglage('whatsapp') ? 'configuré' : 'non');
console.log('== journal bot 48 h');
for (const [k, v] of compte(J.filter((x) => /\[(whatsapp|bot)/.test(x.l) && !/ (branché|coupé) /.test(x.l)), (x) => x.l.replace(/\d{5,}/g, '#').slice(0, 170)).slice(0, 25)) console.log('  ', v, k);
console.log('== erreurs diverses 24 h');
for (const [k, v] of compte(J.filter((x) => x.t > now - 86400 && /error|erreur|exception|unhandled/i.test(x.l) && !/\[(whatsapp|bot)|iphone/i.test(x.l)), (x) => x.l.replace(/\d{3,}/g, '#').slice(0, 130)).slice(0, 10)) console.log('  ', v, k);
