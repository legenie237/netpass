// Promo de Noël 2026 : prix baissés pour le réseau de l'admin (jamais sous Geny), annonce de promo et vœux.
// Usage : node promo.mjs plan <etat.json> | appliquer <etat.json> | finir <etat.json>   (depuis le dossier de l'application)
// « plan » lit seulement ; « appliquer » et « finir » écrivent dans la base, service arrêté.
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [action, fichier] = process.argv.slice(2);
if (!['plan', 'appliquer', 'finir'].includes(action) || !fichier) throw new Error('usage : promo.mjs plan|appliquer|finir <etat.json>');

const NOEL = { 'pass week-end': 650, 'pass semaine max': 1350, 'pass mensuel decouverte': 3000, 'pass mensuel standard': 6800 };
// Forfaits déjà connus et laissés au même prix ; tous les autres (« les nouveaux ») suivent la règle des deux tiers
const INCHANGES = ['pass flash', 'nuit blanche', 'pass journee', 'pass semaine eco'];
const PART_GARDEE = 0.6;

const VOEUX = `🎄 Joyeux Noël !

Chers vendeurs, distributeurs et revendeurs,

Toute l'équipe Netpass vous souhaite un joyeux Noël, à vous et à vos familles. Merci pour votre travail et votre confiance cette année.

Que ces fêtes vous apportent la paix, la santé et de belles ventes. 🎁

L'équipe Netpass`;

const f = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ' ');
const db = new DatabaseSync('.data/netpass.db', { readOnly: action === 'plan' });
db.exec('PRAGMA busy_timeout = 5000');
const reglage = (cle) => JSON.parse(db.prepare('SELECT json FROM reglages WHERE cle = ?').get(cle)?.json || '{}') || {};
const ecrirePrix = (prix) =>
  db.prepare('INSERT INTO reglages (cle, json) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET json = excluded.json').run('prixReseau', JSON.stringify(prix));

// Deux tiers du gain gardés, arrondi au-dessus
function regle(geny, actuel) {
  const pas = actuel < 500 ? 25 : 50;
  return Math.ceil((geny + ((actuel - geny) * 2) / 3) / pas) * pas;
}

async function preparer() {
  const { cleForfait, prixReseauDepart } = await import(pathToFileURL(process.cwd() + '/src/prixReseau.ts').href);
  const base = (process.env.GENY_API_BASE_URL || 'https://genyinter.net/api/v1/partner').replace(/\/+$/, '');
  const r = await fetch(`${base}/plans`, { headers: { Authorization: `Bearer ${process.env.GENY_API_KEY}`, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`Geny ne donne pas ses prix (HTTP ${r.status})`);
  const plans = ((await r.json()).data || []).filter((p) => !p.free && Number(p.wholesale_price) > 0);
  if (!plans.length) throw new Error('Geny ne donne aucun forfait');
  const regles = reglage('prixReseau');
  const com = reglage('commissions')[''];
  const lignes = [];
  for (const p of plans) {
    const cle = cleForfait(p.name);
    const geny = Number(p.wholesale_price);
    const min = Math.max(Number(p.customer_price?.min ?? geny), geny);
    const max = Number(p.customer_price?.max ?? geny * 3);
    const c = com ? (com.plans?.[p.id] ?? com.default) : null;
    const defaut = Number(p.customer_price?.default ?? p.public_price ?? geny);
    const actuel = Math.min(Math.max(Math.round(regles[cle] ?? prixReseauDepart(p.name) ?? (typeof c === 'number' ? geny + c : defaut)), min), max);
    let noel = actuel;
    if (!INCHANGES.includes(cle)) {
      const voulu = NOEL[cle];
      noel = voulu && voulu < actuel && voulu - geny >= (actuel - geny) * PART_GARDEE ? voulu : regle(geny, actuel);
    }
    const baisse = noel < actuel && noel > geny && noel >= min && noel <= max;
    lignes.push({ cle, nom: p.name, geny, actuel, noel: baisse ? noel : actuel, baisse, avant: regles[cle] ?? null });
  }
  const baisses = lignes.filter((l) => l.baisse);
  if (!baisses.length) throw new Error('aucun prix à baisser');
  const promo = `🎄 Promo de Noël Netpass

Joyeux Noël à tous ! Jusqu'au 3 janvier, vous payez moins cher :
${baisses.map((l) => `• ${l.nom} : ${f(l.noel)} F au lieu de ${f(l.actuel)} F`).join('\n')}

Vous fixez votre prix client et vous gardez toute la différence.
Distributeurs, passez le message à vos revendeurs.

⛔ Pas de publicité sur les réseaux sociaux : écrivez seulement à vos clients, en privé.`;
  if (promo.length > 1500) throw new Error('annonce trop longue');
  console.log('FORFAIT | Geny | avant | Noël | gain');
  for (const l of lignes) console.log(`${l.nom} | ${l.geny} | ${l.actuel} | ${l.baisse ? l.noel : 'inchangé'} | ${l.noel - l.geny}`);
  writeFileSync(fichier, JSON.stringify({ lignes, promo }, null, 1), { mode: 0o600 });
}

function appliquer() {
  const { lignes, promo } = JSON.parse(readFileSync(fichier, 'utf8'));
  const baisses = lignes.filter((l) => l.baisse);
  if (baisses.some((l) => !(l.noel > l.geny))) throw new Error('un prix serait sous Geny');
  const annonces = db.prepare("SELECT json FROM entites WHERE collection = 'announcements'").all().map((r) => JSON.parse(r.json));
  const auteur = annonces.filter((a) => a.scope === '|').sort((a, b) => b.created_at - a.created_at)[0]?.author_name || 'Netpass';
  const ajouter = db.prepare("INSERT INTO entites (collection, id, json) VALUES ('announcements', ?, ?)");
  const publier = (text, plus, created_at) => {
    const id = randomBytes(8).toString('hex');
    ajouter.run(id, JSON.stringify({ id, scope: '|', author_name: auteur, text, ...plus, created_at, read_by: [] }));
  };
  db.exec('BEGIN IMMEDIATE');
  try {
    const prix = reglage('prixReseau');
    for (const l of baisses) prix[l.cle] = l.noel;
    ecrirePrix(prix);
    const t = Math.floor(Date.now() / 1000);
    publier(promo, {}, t); // réseau direct de l'admin seulement : les vendeurs fixent leurs prix
    publier(VOEUX, { to_network: true }, t + 1); // tout Netpass
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  console.log(`promo-noel OK : ${baisses.length} prix, 2 annonces`);
}

function finir() {
  const { lignes } = JSON.parse(readFileSync(fichier, 'utf8'));
  const prix = reglage('prixReseau');
  let n = 0;
  for (const l of lignes.filter((x) => x.baisse)) {
    if (prix[l.cle] !== l.noel) {
      console.log(`${l.nom} : changé depuis, laissé à ${prix[l.cle]} F`);
      continue;
    }
    if (l.avant === null) delete prix[l.cle];
    else prix[l.cle] = l.avant;
    n++;
    console.log(`${l.nom} : ${l.actuel} F`);
  }
  ecrirePrix(prix);
  console.log(`fin-promo OK : ${n} prix remis`);
}

if (action === 'plan') await preparer();
else if (action === 'appliquer') appliquer();
else finir();
db.close();
