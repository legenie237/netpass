# Netpass · Boutique & espace revendeurs

Boutique en ligne et portail revendeur Netpass : vente de forfaits Internet payés par MTN Mobile Money et Orange Money, avec livraison automatique du code.

- **Page de connexion** des revendeurs agréés (`/`)
- **Page de vente** : choix du forfait, paiement Mobile Money, code livré automatiquement, vérification et recharge d'un code
- **Console admin** (`/revendeur`) : revendeurs, appareils, commandes, statistiques, webhook

Le serveur (`server.ts`, Express) garde la clé API du fournisseur côté serveur et reçoit ses notifications (webhook).

## Installer sur un serveur (Ubuntu / Debian)

Prérequis : Node.js 22.

```bash
npm ci                 # installe les dépendances
cp .env.example .env   # puis remplir .env (voir ci-dessous)
npm run build          # construit les pages
npm start              # lance le site sur le port 3000
```

## Réglages (.env)

| Nom | Obligatoire | Rôle |
|---|---|---|
| `GENY_API_KEY` | Oui | Clé API du fournisseur (`gk_live_...` ou `gk_test_...`) |
| `GENY_API_BASE_URL` | Non | Adresse de l'API, par défaut `https://genyinter.net/api/v1/partner` |
| `GENY_WEBHOOK_SECRET` | Non | Secret du webhook (`whsec_...`) |
| `SITE_URL` | Non | Adresse publique du site. Vide = l'adresse sur laquelle le site est ouvert |
| `PORTAL_ADMIN_LOGIN` | Oui | Identifiant de l'administrateur |
| `PORTAL_ADMIN_PASSWORD_HASH` | Oui | Empreinte du mot de passe admin : `npm run hash-password -- "mot-de-passe"` |
| `ORDER_TOKEN_SECRET` | Conseillé | Longue chaîne au hasard (sinon elle change à chaque redémarrage) |
| `NETPASS_MASTER_KEY` | Oui pour les vendeurs | Clé maître qui chiffre les clés API et secrets des vendeurs : `npm run master-key`. À sauvegarder à part : si elle est perdue, chaque vendeur doit entrer de nouveau sa clé |
| `IPHONE_MIGRATION_SOURCE_PANEL_URL` | Non | URL HTTPS du panel SSH source pour la migration des clients iPhone NPV |
| `IPHONE_MIGRATION_SOURCE_PANEL_USERNAME` + `IPHONE_MIGRATION_SOURCE_PANEL_PASSWORD`, ou `IPHONE_MIGRATION_SOURCE_PANEL_TOKEN` | Non | Identifiants du panel source, conservés uniquement dans l’environnement serveur; nécessaires uniquement pendant la migration |
| `PORT` | Non | Port interne, 3000 par défaut |

Adresse du webhook à déclarer chez le fournisseur : `https://<votre-site>/api/webhooks/geny`.

Les données (revendeurs, vendeurs, commandes) sont enregistrées dans `.data/` : à sauvegarder régulièrement. Les clés des vendeurs y sont chiffrées ; ne gardez jamais la sauvegarde de `.data/` et le fichier `.env` au même endroit.

Sur le VPS, réglez `SITE_URL` (adresse https) pour que les vendeurs puissent activer leur webhook.

Pour migrer les clients iPhone NPV, configurez temporairement les variables `IPHONE_MIGRATION_SOURCE_PANEL_*` sur le serveur; le panel destination reste celui configuré dans **Admin → iPhone NPV → Panel SSH**. Dans l’onglet Panel SSH, faites d’abord l’aperçu puis confirmez la migration. Les deux panels doivent exposer l’API compatible `/api/ssh/accounts`; la destination doit aussi accepter la création de comptes par cette API. L’aperçu ne crée pas de compte de test, donc la compatibilité d’écriture n’est vérifiée qu’au cours de la migration, avec arrêt compte par compte en cas d’erreur. Seuls les comptes rattachés au panel central sont pris en charge; les comptes des panels vendeurs distincts, les collisions et les comptes dont le mot de passe n’est pas renvoyé par la source sont bloqués. Les comptes source ne sont jamais supprimés. Après vérification en staging et bascule, retirez les variables source et redémarrez l’application. Les compteurs de consommation ne peuvent pas être importés par cette API, mais les quotas individuels et expirations sont vérifiés sur la destination.

Dans **Admin → iPhone NPV → Panel SSH**, la zone de danger permet aussi de prévisualiser puis de supprimer les fiches client iPhone NPV et leurs seuls comptes SSH liés; les revendeurs/distributeurs, soldes, grand livre, paramètres et forfaits restent intacts. Chaque suppression exige de saisir `SUPPRIMER`; les suppressions distantes échouées gardent leur fiche pour une nouvelle tentative.

Dans **Admin → iPhone NPV → Comptes & Go**, le reset des soldes disponibles propose un aperçu puis exige `SUPPRIMER`. Il ramène le crédit des comptes concernés à leur quota déjà alloué, sans toucher aux allocations ni ajouter de mouvement au grand livre. Une sauvegarde dédiée est gardée; le retour arrière exige `RESTAURER` et est refusé si des soldes ont changé depuis le reset. Les lignes déjà à zéro ou incohérentes ne sont pas augmentées ni corrigées automatiquement.

## Vérifier le code

```bash
npm run lint    # vérification TypeScript
npm run build   # construction des pages
```

La documentation de l'API du fournisseur est dans `docs/reference-api/` (non publiée sur le site).
