// Retour arrière : recopie la base netpass.db dans un fichier geny-store.json (format de l'ancienne version)
// Usage : npx tsx scripts/exporter-json.ts .data/netpass.db .data/geny-store.json
import fs from 'node:fs';
import { Stockage } from '../server/stockage.ts';
const [src, dst] = process.argv.slice(2);
if (!src || !dst || !fs.existsSync(src)) {
  console.error('usage : exporter-json.ts <netpass.db> <geny-store.json>');
  process.exit(1);
}
const s = new Stockage(src);
const brut = s.lireTout();
s.fermer();
fs.writeFileSync(dst + '.tmp', JSON.stringify(brut));
fs.renameSync(dst + '.tmp', dst);
console.log(`export OK : ${Object.keys(brut.orders || {}).length} ventes`);
