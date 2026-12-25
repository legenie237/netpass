// Lecture seule : heures des coupures WhatsApp et lignes du journal du bot (sans les contacts).
import { execFileSync } from 'node:child_process';
const J = execFileSync('journalctl', ['-u', 'netpass', '--since', '-48h', '-o', 'short-unix', '--no-pager'], { maxBuffer: 1 << 29 }).toString().split('\n').map((l) => { const m = l.match(/^(\d+\.\d+) \S+ \S+: (.*)$/); return m ? { t: +m[1], l: m[2] } : null; }).filter(Boolean);
const h = (t) => new Date((t + 3600) * 1000).toISOString().slice(8, 19).replace('T', ' ');
let g = [], out = [];
for (const x of J.filter((x) => / coupé \(code 500/.test(x.l))) { if (g.length && x.t - g[0].t > 5) { out.push(g); g = []; } g.push(x); }
if (g.length) out.push(g);
console.log('vagues de coupures 48 h :', out.length);
console.log(out.slice(-45).map((g) => `${h(g[0].t)} x${g.length}`).join(' | '));
const lib = J.filter((x) => /\[(whatsapp|bot)/.test(x.l) && !/ (branché|coupé) |contact\(s\)/.test(x.l));
const m = {}; for (const x of lib) { const k = x.l.replace(/\d{5,}/g, '#').slice(0, 170); m[k] = (m[k] || 0) + 1; }
console.log('journal bot :', lib.length); for (const [k, v] of Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log('  ', v, k);
console.log('démarrages :', J.filter((x) => /Started|listening|démarr/i.test(x.l)).map((x) => h(x.t)).slice(-10).join(' | '));
// Combien de temps chaque coupure dure
const c = {}, d = []; for (const x of J) { const k = x.l.match(/\[whatsapp-qr\] (\S+) (branché|coupé)/); if (!k) continue; if (k[2] === 'coupé') c[k[1]] ||= x.t; else if (c[k[1]]) { d.push(x.t - c[k[1]]); delete c[k[1]]; } }
d.sort((a, b) => a - b); console.log('durée des coupures (s) : médiane', d[d.length >> 1]?.toFixed(1), 'max', d.at(-1)?.toFixed(1), 'plus de 30 s :', d.filter((x) => x > 30).length, '/', d.length);
