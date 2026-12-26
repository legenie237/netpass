// Lecture seule : coupures du bot depuis une date UTC. Usage : node suite.mjs '2026-12-25 18:15:00'
// Affiche un point par seconde : la console hPanel coupe quand rien ne s'affiche.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
const depuis = process.argv[2] || '2026-12-25 18:15:00';
const p = spawn('journalctl', ['-u', 'netpass', '--since', `${depuis} UTC`, '-o', 'short-unix', '--no-pager']);
const tic = setInterval(() => process.stdout.write('.'), 1000);
const h = (t) => new Date((t + 3600) * 1000).toISOString().slice(8, 16).replace('T', ' ');
const vagues = {}, par = {}, etat = {}, speciaux = [], erreurs = {}, volume = {};
for await (const l of createInterface({ input: p.stdout })) {
  const m = l.match(/^(\d+\.\d+) \S+ \S+: (.*)$/); if (!m) continue;
  const t = +m[1], x = m[2], hh = h(t).slice(0, 5); volume[hh] = (volume[hh] || 0) + 1;
  const q = x.match(/\[whatsapp-qr\] (\S+) (branché|coupé|débranché)(?: \(code (\S+) : ([^)]*))?/);
  if (q) {
    etat[q[1]] = q[2];
    if (q[2] === 'coupé') { const k = `${h(t)} code ${q[3]}`; vagues[k] = (vagues[k] || 0) + 1; par[q[1]] = (par[q[1]] || 0) + 1; }
    if (q[2] === 'débranché' || q[3] === '401') speciaux.push(`${h(t)} ${q[1]} ${q[2]} ${q[3] || ''}`);
  } else if (/error|erreur|exception/i.test(x) && !/iphone/i.test(x)) { const k = x.replace(/\d{3,}/g, '#').slice(0, 110); erreurs[k] = (erreurs[k] || 0) + 1; }
}
clearInterval(tic);
const tri = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]);
console.log('\nheures de Paris');
console.log('coupures par minute :', Object.entries(vagues).map(([k, v]) => `${k} x${v}`).slice(-60).join(' | ') || 0);
console.log('par compte :', tri(par).slice(0, 40).map((x) => x.join(' ')).join(', '));
console.log('débranchés :', speciaux.join(' ; ') || 0);
console.log('branchés à la fin :', Object.values(etat).filter((x) => x === 'branché').length, '| autres :', Object.entries(etat).filter((x) => x[1] !== 'branché').map((x) => x.join(' ')).join(', ') || 0);
console.log('lignes de journal par heure :', Object.entries(volume).map((x) => x.join('h ')).join(' | '));
for (const [k, v] of tri(erreurs).slice(0, 8)) console.log('  ', v, k);
