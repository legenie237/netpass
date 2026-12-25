// Lecture seule : affiche les préfixes que Geny annonce pour chaque opérateur. N'affiche pas la clé.
// Usage (dans /opt/netpass/app) : node --env-file=.env prefixes-geny.mjs
const base = (process.env.GENY_API_BASE_URL || 'https://genyinter.net/api/v1/partner').replace(/\/+$/, '');
const r = await fetch(base + '/plans', { headers: { Authorization: `Bearer ${process.env.GENY_API_KEY}`, Accept: 'application/json', 'User-Agent': 'Netpass/2.1' }, signal: AbortSignal.timeout(15000) });
const j = await r.json().catch(() => ({}));
console.log('HTTP', r.status);
for (const o of j.operators || []) console.log(o.id, (o.prefixes || []).join(' '));
