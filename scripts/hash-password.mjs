// Génère l'empreinte du mot de passe admin pour PORTAL_ADMIN_PASSWORD_HASH.
// Utilisation : npm run hash-password -- "votre-mot-de-passe"
import crypto from 'crypto';

const password = process.argv[2];
if (!password) {
  console.error('Utilisation : npm run hash-password -- "votre-mot-de-passe"');
  process.exit(1);
}
const salt = crypto.randomBytes(16).toString('hex');
const derived = crypto.scryptSync(password, Buffer.from(salt, 'hex'), 64).toString('hex');
console.log(`scrypt:${salt}:${derived}`);
