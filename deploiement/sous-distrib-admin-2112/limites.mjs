// 21/12 : limites des distributeurs de l'admin = 15 sous-distributeurs + 20 revendeurs au moins ; sous-distributeur = 10 revendeurs au moins
import { DatabaseSync } from 'node:sqlite';
const d = new DatabaseSync('.data/netpass.db');
const row = d.prepare("SELECT json FROM reglages WHERE cle = 'networkLimits'").get();
if (!row) { console.log('limites : pas encore réglées (valeurs par défaut 15/20 et 10 utilisées)'); process.exit(0); }
const l = JSON.parse(row.json);
console.log('avant', JSON.stringify(l));
// Les nombres de revendeurs déjà réglés plus haut par l'admin sont gardés (en ligne : 60 et 30)
l.distributeurAdmin = { distributeurs: 15, revendeurs: Math.max(20, Number(l.distributeurAdmin?.revendeurs) || 0) };
l.sousDistributeur = { distributeurs: 0, revendeurs: Math.max(10, Number(l.sousDistributeur?.revendeurs) || 0) };
d.prepare("UPDATE reglages SET json = ? WHERE cle = 'networkLimits'").run(JSON.stringify(l));
console.log('apres', JSON.stringify(l));
