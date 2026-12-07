// Vérifie, SANS toucher au site, que l'ancien fichier de données passe dans la nouvelle base sans rien perdre.
// Usage : npx tsx scripts/verifier-migration.ts <copie de geny-store.json> <fichier base temporaire>
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { Stockage, COLLECTIONS } from '../server/stockage.ts';

const [src, dst] = process.argv.slice(2);
if (!src || !dst || fs.existsSync(dst)) {
  console.error('Usage : verifier-migration.ts <copie geny-store.json> <base temporaire NEUVE>');
  process.exit(1);
}
const brut = JSON.parse(fs.readFileSync(src, 'utf8'));
const t0 = Date.now();
const s1 = new Stockage(dst);
s1.enregistrer(brut);
s1.fermer();
const s2 = new Stockage(dst);
const relu = s2.lireTout();
const tImport = Date.now() - t0;
let erreurs = 0;
const verif = (nom: string, a: unknown, b: unknown) => {
  try {
    assert.deepStrictEqual(a, b);
  } catch {
    erreurs++;
    console.log(`DIFFÉRENCE : ${nom}`);
  }
};
for (const c of COLLECTIONS) verif(c, relu[c] || {}, brut[c] || {});
for (const k of Object.keys(brut)) if (!(COLLECTIONS as readonly string[]).includes(k)) verif(k, relu[k], brut[k]);

// Gains : ancien calcul (reseller_share / upline_share / marge nette) = somme des parts de la nouvelle version
const n = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));
const ancien = new Map<string, number>();
const nouveau = new Map<string, number>();
const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) || 0) + v);
let ventes = 0;
let reussies = 0;
let ca = 0;
let depassements = 0;
for (const o of Object.values<any>(brut.orders || {})) {
  ventes++;
  if (o.status !== 'succeeded') continue;
  reussies++;
  ca += n(o.customer_price);
  // ancien
  if (o.reseller_login) add(ancien, o.reseller_login, Math.round(Number(o.reseller_share) || 0));
  if (o.upline) add(ancien, o.upline, Math.round(Number(o.upline_share) || 0));
  if (!o.maint_vendor) add(ancien, 'VENDEUR:' + (o.tenant || 'admin'), Math.max(0, Math.round(Number(o.margin) || 0) - Math.round(Number(o.reseller_share) || 0) - Math.round(Number(o.upline_share) || 0)));
  // nouveau (même règle que splitOrder du serveur)
  const price = n(o.customer_price);
  const margin = Math.min(n(o.margin), price);
  let somme = price - margin;
  if (o.maint_vendor) somme += margin;
  else {
    const rs = o.reseller_login ? n(o.reseller_share) : 0;
    if (rs > 0) add(nouveau, o.reseller_login, rs);
    const us = o.upline ? n(o.upline_share) : 0;
    if (us > 0) add(nouveau, o.upline, us);
    const left = Math.max(0, margin - rs - us);
    add(nouveau, 'VENDEUR:' + (o.tenant || 'admin'), left);
    somme += rs + us + left;
  }
  if (somme > price) depassements++;
  if (somme < price) {
    erreurs++;
    console.log(`VENTE ${o.order_ref} : parts ${somme} F ≠ prix ${price} F`);
  }
}
for (const k of new Set([...ancien.keys(), ...nouveau.keys()])) {
  const a = ancien.get(k) || 0;
  const b = nouveau.get(k) || 0;
  if (a !== b) {
    erreurs++;
    console.log(`GAINS ${k} : ancien ${a} F, nouveau ${b} F`);
  }
}
const taille = fs.statSync(dst).size;
s2.fermer();
console.log(`comptes : ${Object.keys(brut.resellers || {}).length} revendeurs, ${Object.keys(brut.vendors || {}).length} vendeurs`);
console.log(`ventes : ${ventes} (réussies ${reussies}, encaissé ${ca} F) · retraits : ${Object.keys(brut.withdrawals || {}).length}`);
if (depassements) console.log(`info : ${depassements} ancienne(s) vente(s) où la part du revendeur dépassait la marge (gardée telle quelle)`);
console.log(`import en ${tImport} ms · base ${Math.round(taille / 1024)} Ko`);
console.log(erreurs ? `ERREURS : ${erreurs}` : 'migration OK');
process.exit(erreurs ? 2 : 0);
