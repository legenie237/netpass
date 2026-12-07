// Génère une clé maître pour NETPASS_MASTER_KEY (à coller dans .env, jamais ailleurs).
import crypto from 'crypto';
console.log(crypto.randomBytes(32).toString('hex'));
