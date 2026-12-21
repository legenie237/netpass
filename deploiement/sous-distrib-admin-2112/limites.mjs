// 21/12 : limites des distributeurs de l'admin = 15 sous-distributeurs + 20 revendeurs ; sous-distributeur = 10 revendeurs
import { DatabaseSync } from 'node:sqlite';
const d = new DatabaseSync('.data/netpass.db');
const row = d.prepare("SELECT json FROM reglages WHERE cle = 'networkLimits'").get();
if (!row) { console.log('limites : pas encore réglées (valeurs par défaut 15/20 et 10 utilisées)'); process.exit(0); }
const l = JSON.parse(row.json);
console.log('avant', JSON.stringify(l));
l.distributeurAdmin = { distributeurs: 15, revendeurs: 20 };
l.sousDistributeur = { distributeurs: 0, revendeurs: 10 };
d.prepare("UPDATE reglages SET json = ? WHERE cle = 'networkLimits'").run(JSON.stringify(l));
console.log('apres', JSON.stringify(l));
