import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Stockage } from './server/stockage.ts';
import { appareilsDuCode } from './server/appareils.ts';
import { createIphoneNpvModule } from './src/components/iphone/iphoneNpvModule.ts';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Load .env manually so standalone node server.ts works with or without dotenv CLI
const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx > 0) {
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

// Lu après le chargement de .env pour que PORT puisse y être réglé
const PORT = Number(process.env.PORT || 3000);
const GENY_API_KEY = process.env.GENY_API_KEY || '';
const GENY_API_BASE_URL = (process.env.GENY_API_BASE_URL || 'https://genyinter.net/api/v1/partner').replace(/\/+$/, '');
const GENY_WEBHOOK_SECRET = process.env.GENY_WEBHOOK_SECRET || '';
const ORDER_TOKEN_SECRET = process.env.ORDER_TOKEN_SECRET || crypto.randomBytes(32).toString('hex');
const ADMIN_LOGIN = (process.env.PORTAL_ADMIN_LOGIN || 'admin').trim().toLowerCase();
const ADMIN_DISPLAY_NAME = (process.env.PORTAL_ADMIN_NAME || 'Admin').trim().slice(0, 60);
const ADMIN_PASSWORD_HASH = process.env.PORTAL_ADMIN_PASSWORD_HASH || '';
const IS_PROD = process.env.NODE_ENV === 'production';
// Clé maître qui chiffre les clés API des vendeurs (64 caractères hexadécimaux).
// Générer avec : npm run master-key. Ne JAMAIS la mettre dans .data ni la publier.
const NETPASS_MASTER_KEY: Buffer | null = (() => {
  const raw = (process.env.NETPASS_MASTER_KEY || '').trim();
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, 'hex');
  if (raw) console.error('[vault] NETPASS_MASTER_KEY invalide : 64 caractères hexadécimaux attendus.');
  return null;
})();
// Adresse publique du site (ex : https://netpass.cm). Vide = adresse utilisée par le visiteur.
const SITE_URL = (process.env.SITE_URL || '').trim().replace(/\/+$/, '');
function siteHost(req: express.Request): string {
  if (SITE_URL) {
    try {
      return new URL(SITE_URL).host;
    } catch {
      // SITE_URL invalide : on retombe sur l'adresse de la requête
    }
  }
  return req.get('host') || '';
}

// Persistent storage
const DATA_DIR = path.resolve(process.cwd(), '.data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
}
const STORE_FILE = path.resolve(DATA_DIR, 'geny-store.json');

export interface PaymentPhonesRecord {
  mtn?: string;
  orange?: string;
  locked_at?: number | null;
  changed_at?: number;
  history?: { mtn?: string; orange?: string; until: number }[];
}

export interface BlockedDeviceRecord {
  device_id: string;
  label: string;
  ip: string;
  blocked_at: number;
}

export interface ResellerRecord {
  login: string;
  name: string;
  phone: string;
  payment_phones?: PaymentPhonesRecord;
  blocked_devices?: Record<string, BlockedDeviceRecord>;
  password_hash: string;
  enabled: boolean;
  modes: { direct: boolean; wallet: boolean };
  custom_prices: Record<string, number>;
  notes: string;
  created_at: number;
  last_login_at: number | null;
  // Vendeur propriétaire (absent = revendeur du compte principal)
  owner?: string;
  // Revendeur promu : peut créer ses propres revendeurs
  promoted?: boolean;
  // Revendeur promu qui a créé ce sous-revendeur
  parent?: string;
  // Prix de base par forfait, fixé par celui qui gère ce revendeur : le revendeur garde l'écart
  base_prices?: Record<string, number>;
  // Quand ces prix de base ont été fixés (07/12) : fixés APRÈS la commission du vendeur, ils passent avant elle
  base_set_at?: number;
  // Prix fixé pour CETTE personne seulement (07/12, « prix selon le rang ») : passe avant le prix général
  // et avant la commission, n'est jamais écrasé par « Prix pour tous » ; jamais sous le prix Geny.
  specific_prices?: Record<string, number>;
  // Prix client choisi par le revendeur ou distributeur lui-même (jamais sous ce qu'il paie)
  own_prices?: Record<string, number>;
  // Réglages de son bot WhatsApp (lien Netpass)
  bot?: BotSettings;
  // Son propre numéro WhatsApp (option), identifiants Meta chiffrés
  wa_own?: WhatsAppConfig | null;
}

// Bot WhatsApp : réglages d'un vendeur, revendeur ou de l'admin
export interface BotSettings {
  enabled: boolean;
  hidden: string[];
  // Prix du bot (vendeur et admin seulement ; les revendeurs gardent leurs prix habituels)
  prices: Record<string, number>;
}

// Numéro WhatsApp officiel de Netpass (WhatsApp Cloud API de Meta) ; jeton et secret chiffrés
export interface WhatsAppConfig {
  phone_number_id: string;
  display_phone: string;
  verified_name: string;
  enc_token: string;
  token_last4: string;
  enc_app_secret: string;
  verify_token: string;
  configured_at: number;
  check: string;
  checked_at: number;
  // Numéro d'un vendeur : adresse webhook à lui (/api/webhooks/whatsapp/a/<hook_id>)
  hook_id?: string;
}

// Conversation d'un client avec le bot
export interface WaChat {
  seller: string | null;
  step: 'idle' | 'phone' | 'phone_other' | 'operator' | 'confirm' | 'otp' | 'waiting';
  plan_id?: string;
  phone?: string;
  op?: 'mtn' | 'orange';
  order_ref?: string;
  name?: string;
  updated_at: number;
}

// Demande de retrait de gains d'un revendeur (payée à la main par son vendeur ou l'admin)
export interface WithdrawalRecord {
  id: string;
  reseller: string;
  owner: string | null;
  amount: number;
  phone: string;
  operator: 'mtn' | 'orange' | '';
  status: 'pending' | 'sending' | 'paid' | 'rejected' | 'cancelled';
  created_at: number;
  decided_at: number | null;
  decided_by: string | null;
  note: string;
  // Envoi automatique par Geny (POST /payouts) : payout_ref = id de la demande + numéro d'essai
  payout?: {
    ref: string;
    status: string;
    sent: number | null;
    fee: number | null;
    reference: string;
    started_at: number;
    checked_at: number;
    by: string;
  } | null;
  last_failure?: string;
}

// Clé de retrait Geny (gk_pay_…), chiffrée ; jamais renvoyée en clair
export interface PayoutKeyRecord {
  enc: string;
  last4: string;
  mode: 'live' | 'test';
  added_at: number;
  check: string;
}

export interface StoredOrder {
  order_ref: string;
  reference: string;
  reseller_login: string;
  plan_id: string;
  plan_name: string;
  mode: 'direct' | 'wallet';
  status: 'pending' | 'succeeded' | 'failed' | 'expired' | 'refunded';
  final: boolean;
  currency: string;
  wholesale_price: number;
  customer_price: number;
  margin: number;
  customer: { phone: string; operator: string; name?: string };
  payment: { requires_otp: boolean; otp_instruction?: string } | null;
  code: string | null;
  code_kind: string | null;
  code_balance: any;
  failure: { code?: string; message?: string } | null;
  failure_reason?: string;
  request_id?: string;
  created_at: number;
  updated_at: number;
  code_at?: number; // heure à laquelle le code a été obtenu
  order_token: string;
  // Identifiant du vendeur propriétaire (absent = ventes du compte principal)
  tenant?: string;
  // Vente d'un sous-revendeur : revendeur promu au-dessus et sa part (prix vendu - son prix)
  upline?: string;
  upline_share?: number;
  // 3e génération : distributeur au-dessus du distributeur (prix du distributeur du milieu - son prix)
  upline2?: string;
  upline2_share?: number;
  // Gain du revendeur sur cette vente (prix vendu - son prix de base)
  reseller_share?: number;
  // Vente faite par le bot WhatsApp : numéro WhatsApp du client et suivi des messages envoyés
  channel?: 'whatsapp';
  wa_id?: string;
  wa_sent?: 'code' | 'failed' | 'timeout';
  // Numéro qui a servi : '' ou absent = numéro Netpass, sinon identifiant du vendeur dont c'est le numéro
  wa_line?: string;
  wa_polled?: number;
  // Vente d'entretien : 1 vente sur 3 des revendeurs simples d'un vendeur passe par le compte de la plateforme.
  // Elle reste visible chez ce vendeur (« Entretien plateforme »).
  maint_vendor?: string;
  // Netpass 2027 : carnet des gains, écrit une seule fois quand la vente réussit (jamais recalculé)
  parts?: OrderPart[];
}
export interface OrderPart {
  role: 'geny' | 'vendeur' | 'distributeur' | 'revendeur' | 'plateforme';
  qui: string; // login ('' pour Geny, 'admin' pour la plateforme ou le réseau de l'admin)
  montant: number;
}

// Vendeur indépendant : utilise SA propre clé API (configurée par lui-même, chiffrée).
export interface VendorRecord {
  login: string;
  name: string;
  phone: string;
  password_hash: string;
  enabled: boolean;
  notes: string;
  created_at: number;
  last_login_at: number | null;
  api_key?: VendorApiKeyRecord | null;
  webhook?: VendorWebhookRecord | null;
  payout_key?: PayoutKeyRecord | null;
  bot?: BotSettings;
  wa_own?: WhatsAppConfig | null;
}

// Webhook propre au vendeur : adresse opaque /api/webhooks/v/<id>, secret stocké chiffré
export interface VendorWebhookRecord {
  id: string;
  enc_secret: string | null;
  url: string;
  enabled: boolean;
  configured_at: number;
}

// La clé elle-même n'est stockée que chiffrée (AES-256-GCM, liée à l'identifiant du vendeur).
export type VendorKeyCheck = 'ok' | 'ip_not_allowed' | 'suspended' | 'rejected' | 'unverified';
export interface VendorApiKeyRecord {
  enc: string; // v1:<iv b64>:<tag b64>:<données b64>
  last4: string;
  mode: 'live' | 'test';
  added_at: number;
  check: VendorKeyCheck;
  checked_at: number;
}

type SessionRole = 'admin' | 'reseller' | 'vendor';

interface SessionRecord {
  login: string;
  name: string;
  role: SessionRole;
  expiresAt: number;
  deviceId?: string;
  deviceLabel?: string;
  deviceModel?: string; // modèle exact envoyé par le téléphone (ex. SM-A145F)
  deviceType?: 'mobile' | 'tablet' | 'desktop';
  ip?: string;
  userAgent?: string;
  createdAt?: number;
  lastSeenAt?: number;
}

export interface FinancialAlertRecord {
  id: string;
  type: 'wallet.low_balance' | 'wallet.credited' | 'earnings.paid_out' | string;
  title: string;
  message: string;
  amount?: number;
  balance?: number;
  threshold?: number;
  reference?: string;
  created_at: number;
  read: boolean;
}

interface StoreData {
  resellers: Record<string, ResellerRecord>;
  vendors: Record<string, VendorRecord>;
  orders: Record<string, StoredOrder>;
  sessions: Record<string, SessionRecord>;
  processedWebhookEvents: Record<string, number>;
  financialAlerts?: FinancialAlertRecord[];
  webhookSecretOverride?: string;
  withdrawals?: Record<string, WithdrawalRecord>;
  adminPayoutKey?: PayoutKeyRecord | null;
  adminBot?: BotSettings;
  whatsapp?: WhatsAppConfig | null;
  waChats?: Record<string, WaChat>;
  botAppMessage?: string; // liens de l'application envoyés par le bot (modifiable par l'admin)
  priceGrids?: Record<string, PriceGrid>;
  announcements?: Record<string, Announcement>;
  // Pause des ventes levée à la main par l'admin jusqu'à cette heure (vendeur -> horodatage)
  pauseLifts?: Record<string, number>;
  // Vente d'entretien (1 sur 3) : activée et date de départ du compte
  maintenance?: { enabled: boolean; since: number };
  // Netpass 2027 : commission fixe du vendeur (« fournisseur ») par forfait, clé = login du vendeur ('' = admin)
  commissions?: Record<string, CommissionGrid>;
}
interface CommissionGrid {
  default: number | null; // même montant pour tous les forfaits
  plans: Record<string, number>; // montant propre à un forfait (prioritaire)
  updated_at: number;
}
interface Announcement {
  id: string;
  scope: string; // même clé que la grille de prix : "<vendeur>|<revendeur promu>"
  author_name: string;
  text: string;
  to_vendors?: boolean; // annonce de l'admin aussi envoyée aux vendeurs
  to_network?: boolean; // 08/12 : à tout le réseau (tous les niveaux en dessous ; admin = tout le monde, vendeurs compris)
  created_at: number;
  read_by: string[];
}
interface PriceGrid {
  custom_prices: Record<string, number>;
  base_prices: Record<string, number>;
  updated_at: number;
  my_part?: number; // « Ma part par forfait » choisie par le vendeur (F)
}

function prixPropres(m: any): Record<string, number> {
  const r: Record<string, number> = {};
  for (const [k, v] of Object.entries<any>(m || {})) if (typeof v === 'number' && v > 0) r[String(k).slice(0, 64)] = Math.round(v);
  return r;
}
function hydratePriceGrids(raw: any): Record<string, PriceGrid> {
  const out: Record<string, PriceGrid> = {};
  if (!raw || typeof raw !== 'object') return out;
  const clean = (m: any) => {
    const r: Record<string, number> = {};
    if (m && typeof m === 'object') for (const [k, v] of Object.entries<any>(m)) if (typeof v === 'number' && v > 0) r[String(k).slice(0, 64)] = Math.round(v);
    return r;
  };
  for (const [k, g] of Object.entries<any>(raw)) {
    if (!g || typeof g !== 'object') continue;
    out[String(k).slice(0, 100)] = { custom_prices: clean(g.custom_prices), base_prices: clean(g.base_prices), updated_at: Number(g.updated_at || 0), ...(Number(g.my_part) > 0 ? { my_part: Math.round(Number(g.my_part)) } : {}) };
  }
  return out;
}

let memoryStore: StoreData | null = null;
let storeWriteCounter = 0;
let savePending = false;
let saveInFlight: Promise<void> | null = null;

function hydratePayoutKey(k: any): PayoutKeyRecord | null {
  if (!k || typeof k.enc !== 'string' || !k.enc.startsWith('v1:')) return null;
  return {
    enc: k.enc,
    last4: String(k.last4 || '').slice(-4),
    mode: k.mode === 'live' ? 'live' : 'test',
    added_at: Number(k.added_at || 0),
    check: String(k.check || 'unverified').slice(0, 30),
  };
}

function hydrateBot(b: any): BotSettings | undefined {
  if (!b || typeof b !== 'object') return undefined;
  const prices: Record<string, number> = {};
  if (b.prices && typeof b.prices === 'object') {
    for (const [k, v] of Object.entries<any>(b.prices)) if (typeof v === 'number' && v > 0) prices[String(k).slice(0, 64)] = Math.round(v);
  }
  return {
    enabled: b.enabled !== false,
    hidden: Array.isArray(b.hidden) ? b.hidden.filter((x: any) => typeof x === 'string').slice(0, 200) : [],
    prices,
  };
}

function hydrateWhatsApp(w: any): WhatsAppConfig | null {
  if (!w || typeof w.enc_token !== 'string' || !w.enc_token.startsWith('v1:') || !/^\d{5,30}$/.test(String(w.phone_number_id || ''))) return null;
  return {
    phone_number_id: String(w.phone_number_id),
    display_phone: String(w.display_phone || '').replace(/\D/g, '').slice(0, 20),
    verified_name: String(w.verified_name || '').slice(0, 80),
    enc_token: w.enc_token,
    token_last4: String(w.token_last4 || '').slice(-4),
    enc_app_secret: typeof w.enc_app_secret === 'string' ? w.enc_app_secret : '',
    verify_token: String(w.verify_token || ''),
    configured_at: Number(w.configured_at || 0),
    check: String(w.check || 'unverified').slice(0, 30),
    checked_at: Number(w.checked_at || 0),
    ...(typeof w.hook_id === 'string' && /^[a-f0-9]{32}$/.test(w.hook_id) ? { hook_id: w.hook_id } : {}),
  };
}

// Commissions des vendeurs. Première fois : reprise de « Ma part par forfait » (my_part) déjà choisie.
function hydrateCommissions(raw: any, grids: any): Record<string, CommissionGrid> {
  const out: Record<string, CommissionGrid> = {};
  const n = (v: any) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(100000, Math.round(v)) : null);
  if (raw && typeof raw === 'object') {
    for (const [k, g] of Object.entries<any>(raw)) {
      if (!g || typeof g !== 'object') continue;
      const plans: Record<string, number> = {};
      if (g.plans && typeof g.plans === 'object') for (const [id, v] of Object.entries<any>(g.plans)) if (n(v) !== null) plans[String(id).slice(0, 64)] = n(v)!;
      out[String(k).toLowerCase().slice(0, 64)] = { default: n(g.default), plans, updated_at: Number(g.updated_at || 0) };
    }
    return out;
  }
  if (grids && typeof grids === 'object') {
    for (const [k, g] of Object.entries<any>(grids)) {
      const [owner, parent] = String(k).split('|');
      if (parent || !(Number(g?.my_part) > 0)) continue;
      out[owner] = { default: n(Number(g.my_part)), plans: {}, updated_at: Number(g.updated_at || 0) };
    }
  }
  return out;
}

function buildEmptyStore(): StoreData {
  return { resellers: {}, vendors: {}, orders: {}, sessions: {}, processedWebhookEvents: {}, financialAlerts: [], withdrawals: {} };
}

// Base SQLite : .data/netpass.db. Au premier démarrage, l'ancien geny-store.json y est importé (et gardé).
const DB_FILE = path.resolve(DATA_DIR, 'netpass.db');
let stockage: Stockage | null = null;
function lireMagasinBrut(): any | null {
  stockage = new Stockage(DB_FILE);
  if (stockage.estVide()) {
    if (!fs.existsSync(STORE_FILE)) return null;
    const ancien = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
    stockage.enregistrer(ancien);
    console.log('[store] ancien geny-store.json importé dans netpass.db (le fichier JSON est gardé tel quel)');
    return ancien;
  }
  return stockage.lireTout();
}

function hydrateStoreFromDisk(): StoreData {
  try {
    const raw = lireMagasinBrut();
    if (raw) {
      const resellers: Record<string, ResellerRecord> = {};
      if (raw.resellers && typeof raw.resellers === 'object') {
        for (const [k, v] of Object.entries<any>(raw.resellers)) {
          // Skip legacy/demo seeded records that don't have scrypt password_hash
          if (k === 'demo' || !v || typeof v.password_hash !== 'string' || !v.password_hash.startsWith('scrypt:')) continue;
          // Do not store main admin as a sub-reseller
          if (k.toLowerCase() === ADMIN_LOGIN) continue;
          const ppRaw = v.payment_phones && typeof v.payment_phones === 'object' ? v.payment_phones : null;
          const ppMtn = ppRaw?.mtn ? normalizeCmPhone9(String(ppRaw.mtn)) || '' : '';
          const ppOrange = ppRaw?.orange ? normalizeCmPhone9(String(ppRaw.orange)) || '' : '';
          const ppLockedAt = ppRaw?.locked_at ? Number(ppRaw.locked_at) : null;
          const blockedRaw = v.blocked_devices && typeof v.blocked_devices === 'object' ? v.blocked_devices : {};
          const blockedDevices: Record<string, BlockedDeviceRecord> = {};
          for (const [did, bd] of Object.entries<any>(blockedRaw)) {
            if (bd && typeof bd === 'object' && did) {
              blockedDevices[did] = {
                device_id: String(bd.device_id || did),
                label: String(bd.label || 'Appareil'),
                ip: String(bd.ip || ''),
                blocked_at: Number(bd.blocked_at || Math.floor(Date.now() / 1000)),
              };
            }
          }
          resellers[k.toLowerCase()] = {
            login: k.toLowerCase(),
            name: String(v.name || k),
            phone: String(v.phone || ''),
            payment_phones: {
              ...(ppMtn ? { mtn: ppMtn } : {}),
              ...(ppOrange ? { orange: ppOrange } : {}),
              locked_at: ppLockedAt,
            },
            blocked_devices: blockedDevices,
            password_hash: v.password_hash,
            enabled: v.enabled !== false,
            modes: {
              direct: v.modes?.direct !== false,
              wallet: Boolean(v.modes?.wallet),
            },
            custom_prices: v.custom_prices && typeof v.custom_prices === 'object' ? v.custom_prices : {},
            notes: String(v.notes || ''),
            created_at: Number(v.created_at || Math.floor(Date.now() / 1000)),
            last_login_at: v.last_login_at ? Number(v.last_login_at) : null,
            ...(typeof v.owner === 'string' && v.owner ? { owner: v.owner.toLowerCase() } : {}),
            ...(v.promoted === true ? { promoted: true } : {}),
            ...(typeof v.parent === 'string' && v.parent ? { parent: v.parent.toLowerCase() } : {}),
            ...(v.base_prices && typeof v.base_prices === 'object' && Object.keys(v.base_prices).length
              ? { base_prices: v.base_prices }
              : {}),
            ...(Number(v.base_set_at) > 0 ? { base_set_at: Number(v.base_set_at) } : {}),
            ...(v.specific_prices && typeof v.specific_prices === 'object' && !Array.isArray(v.specific_prices) ? { specific_prices: prixPropres(v.specific_prices) } : {}),
            ...(v.own_prices && typeof v.own_prices === 'object' && !Array.isArray(v.own_prices) && Object.keys(v.own_prices).length ? { own_prices: prixPropres(v.own_prices) } : {}),
            ...(hydrateBot(v.bot) ? { bot: hydrateBot(v.bot) } : {}),
            ...(hydrateWhatsApp(v.wa_own) ? { wa_own: hydrateWhatsApp(v.wa_own) } : {}),
          };
        }
      }
      const vendors: Record<string, VendorRecord> = {};
      if (raw.vendors && typeof raw.vendors === 'object') {
        for (const [k, v] of Object.entries<any>(raw.vendors)) {
          if (!v || typeof v.password_hash !== 'string' || !v.password_hash.startsWith('scrypt:')) continue;
          const key = k.toLowerCase();
          if (key === ADMIN_LOGIN || resellers[key]) continue;
          vendors[key] = {
            login: key,
            name: String(v.name || k),
            phone: String(v.phone || ''),
            password_hash: v.password_hash,
            enabled: v.enabled !== false,
            notes: String(v.notes || ''),
            created_at: Number(v.created_at || Math.floor(Date.now() / 1000)),
            last_login_at: v.last_login_at ? Number(v.last_login_at) : null,
            api_key:
              v.api_key && typeof v.api_key.enc === 'string' && v.api_key.enc.startsWith('v1:')
                ? {
                    enc: v.api_key.enc,
                    last4: String(v.api_key.last4 || '').slice(-4),
                    mode: v.api_key.mode === 'live' ? 'live' : 'test',
                    added_at: Number(v.api_key.added_at || 0),
                    check: (['ok', 'ip_not_allowed', 'suspended', 'rejected', 'unverified'].includes(v.api_key.check)
                      ? v.api_key.check
                      : 'unverified') as VendorKeyCheck,
                    checked_at: Number(v.api_key.checked_at || 0),
                  }
                : null,
            webhook:
              v.webhook && typeof v.webhook.id === 'string' && /^[a-f0-9]{32}$/.test(v.webhook.id)
                ? {
                    id: v.webhook.id,
                    enc_secret: typeof v.webhook.enc_secret === 'string' ? v.webhook.enc_secret : null,
                    url: String(v.webhook.url || ''),
                    enabled: v.webhook.enabled === true,
                    configured_at: Number(v.webhook.configured_at || 0),
                  }
                : null,
            payout_key: hydratePayoutKey(v.payout_key),
            ...(hydrateBot(v.bot) ? { bot: hydrateBot(v.bot) } : {}),
            ...(hydrateWhatsApp(v.wa_own) ? { wa_own: hydrateWhatsApp(v.wa_own) } : {}),
          };
        }
      }
      const sessions: Record<string, SessionRecord> = {};
      const now = Date.now();
      if (raw.sessions && typeof raw.sessions === 'object') {
        for (const [sid, s] of Object.entries<any>(raw.sessions)) {
          if (s && s.login && s.expiresAt > now && (s.role === 'admin' || s.role === 'reseller' || s.role === 'vendor')) {
            sessions[sid] = s;
          }
        }
      }
      const alerts: FinancialAlertRecord[] = Array.isArray(raw.financialAlerts)
        ? raw.financialAlerts
            .filter((a: any) => a && typeof a === 'object' && a.id && a.type)
            .slice(0, 30)
        : [];
      return {
        resellers,
        vendors,
        orders: raw.orders && typeof raw.orders === 'object' ? raw.orders : {},
        sessions,
        processedWebhookEvents:
          raw.processedWebhookEvents && typeof raw.processedWebhookEvents === 'object'
            ? raw.processedWebhookEvents
            : {},
        financialAlerts: alerts,
        withdrawals: raw.withdrawals && typeof raw.withdrawals === 'object' ? raw.withdrawals : {},
        adminPayoutKey: hydratePayoutKey(raw.adminPayoutKey),
        ...(hydrateBot(raw.adminBot) ? { adminBot: hydrateBot(raw.adminBot) } : {}),
        whatsapp: hydrateWhatsApp(raw.whatsapp),
        waChats: raw.waChats && typeof raw.waChats === 'object' ? raw.waChats : {},
        priceGrids: hydratePriceGrids(raw.priceGrids),
        announcements: raw.announcements && typeof raw.announcements === 'object' ? raw.announcements : {},
        pauseLifts: raw.pauseLifts && typeof raw.pauseLifts === 'object' ? raw.pauseLifts : {},
        commissions: hydrateCommissions(raw.commissions, raw.priceGrids),
        ...(raw.maintenance && typeof raw.maintenance === 'object'
          ? { maintenance: { enabled: raw.maintenance.enabled !== false, since: Number(raw.maintenance.since) || 0 } }
          : {}),
        ...(typeof raw.webhookSecretOverride === 'string' && raw.webhookSecretOverride
          ? { webhookSecretOverride: raw.webhookSecretOverride }
          : {}),
      };
    }
  } catch (err) {
    console.error('[store] Failed to load:', err);
  }
  return buildEmptyStore();
}

function getStore(): StoreData {
  if (!memoryStore) {
    memoryStore = hydrateStoreFromDisk();
  }
  return memoryStore;
}

function pruneStoreInPlace(store: StoreData) {
  const cutoff = Math.floor(Date.now() / 1000) - 30 * 86400;
  for (const [id, ts] of Object.entries(store.processedWebhookEvents)) {
    if (ts < cutoff) delete store.processedWebhookEvents[id];
  }
  const now = Date.now();
  for (const [sid, s] of Object.entries(store.sessions)) {
    if (s.expiresAt <= now) delete store.sessions[sid];
  }
  if (store.waChats) {
    for (const [id, c] of Object.entries(store.waChats)) {
      if (!c || (c.updated_at || 0) < cutoff) delete store.waChats[id];
    }
  }
  if (Array.isArray(store.financialAlerts) && store.financialAlerts.length > 30) {
    store.financialAlerts = store.financialAlerts.slice(0, 30);
  }
}

function writeStoreSnapshotSync(store: StoreData) {
  pruneStoreInPlace(store);
  storeWriteCounter += 1;
  stockage!.enregistrer(store as any);
}

// Les enregistrements demandés dans le même tour sont regroupés en un seul (seules les lignes changées sont écrites)
function flushStoreAsync(): Promise<void> {
  if (saveInFlight) {
    savePending = true;
    return saveInFlight;
  }
  saveInFlight = new Promise<void>((resolve) => {
    setImmediate(() => {
      try {
        savePending = false;
        writeStoreSnapshotSync(getStore());
      } catch (err) {
        console.error('[store] Failed to save:', err);
      } finally {
        saveInFlight = null;
        resolve();
        if (savePending) void flushStoreAsync();
      }
    });
  });
  return saveInFlight;
}

function saveStore(store: StoreData, sync = false) {
  memoryStore = store;
  // Heure d'obtention du code : notée dès qu'un code apparaît ; carnet écrit une fois la vente réussie
  for (const o of Object.values(store.orders)) {
    if (o.code && !o.code_at) o.code_at = o.updated_at || Math.floor(Date.now() / 1000);
    if (o.status === 'succeeded' && !o.parts) o.parts = splitOrder(store, o);
  }
  if (sync) {
    try {
      writeStoreSnapshotSync(store);
    } catch (err) {
      console.error('[store] Sync save failed:', err);
    }
    return;
  }
  void flushStoreAsync();
}

// Password & Token helpers
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, Buffer.from(salt, 'hex'), 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !password) return false;
  if (storedHash.startsWith('scrypt:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 3) return false;
    const [, saltHex, hashHex] = parts;
    const derived = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64);
    const target = Buffer.from(hashHex, 'hex');
    return derived.length === target.length && crypto.timingSafeEqual(derived, target);
  }
  return false;
}

function generateGenyStylePassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(16);
  let out = '';
  for (let i = 0; i < 16; i++) {
    if (i > 0 && i % 4 === 0) out += '-';
    out += chars[bytes[i] % chars.length];
  }
  return out; // e.g. xxxx-xxxx-xxxx-xxxx matching Geny's password format
}

// Cameroon Mobile Money canonical helpers (exact Geny operator prefixes)
function normalizeCmPhone9(raw: string): string | null {
  const digits = String(raw || '').replace(/\D/g, '').replace(/^(?:00)?237/, '');
  return /^6\d{8}$/.test(digits) ? digits : null;
}

function matchesOperatorPrefix(phone9: string, op: 'mtn' | 'orange'): boolean {
  if (op === 'mtn') {
    return /^6(?:5[0-4]|7|8[0-4])/.test(phone9);
  }
  return /^6(?:40|5[5-9]|8[5-9]|9)/.test(phone9);
}

function hasLockedPaymentPhones(r: ResellerRecord | null | undefined): boolean {
  return Boolean(r?.payment_phones?.locked_at && (r.payment_phones.mtn || r.payment_phones.orange));
}

function findPhoneConflict(
  store: StoreData,
  excludeLogin: string,
  numbers: string[]
): { phone: string; owner: string } | null {
  const wanted = new Set(numbers.filter(Boolean));
  if (wanted.size === 0) return null;
  for (const r of Object.values(store.resellers)) {
    if (r.login === excludeLogin) continue;
    const existing = [r.payment_phones?.mtn, r.payment_phones?.orange].filter(Boolean) as string[];
    for (const num of existing) {
      if (wanted.has(num)) {
        return { phone: num, owner: r.login };
      }
    }
  }
  return null;
}

function validateAndSanitizePaymentPhones(
  store: StoreData,
  excludeLogin: string,
  rawMtnInput: unknown,
  rawOrangeInput: unknown,
  allowEmptyBoth: boolean
): { phones?: PaymentPhonesRecord; error?: string; status?: number; code?: string } {
  const rawMtn = String(rawMtnInput || '').trim();
  const rawOrange = String(rawOrangeInput || '').trim();

  if (!rawMtn && !rawOrange) {
    if (allowEmptyBoth) {
      return { phones: { locked_at: null } };
    }
    return {
      status: 400,
      code: 'invalid_phones',
      error: 'Indiquez au moins un numéro Mobile Money (MTN MoMo ou Orange Money).',
    };
  }

  let normMtn: string | undefined;
  let normOrange: string | undefined;

  if (rawMtn) {
    const n = normalizeCmPhone9(rawMtn);
    if (!n) {
      return {
        status: 400,
        code: 'invalid_phone',
        error: 'Le numéro MTN MoMo doit contenir 9 chiffres et commencer par 6 (ex: 670000000).',
      };
    }
    if (!matchesOperatorPrefix(n, 'mtn')) {
      return {
        status: 400,
        code: 'invalid_operator_prefix',
        error: `Le numéro ${n} ne correspond pas aux préfixes MTN Mobile Money (650–654, 67x, 680–684).`,
      };
    }
    normMtn = n;
  }

  if (rawOrange) {
    const n = normalizeCmPhone9(rawOrange);
    if (!n) {
      return {
        status: 400,
        code: 'invalid_phone',
        error: 'Le numéro Orange Money doit contenir 9 chiffres et commencer par 6 (ex: 690000000).',
      };
    }
    if (!matchesOperatorPrefix(n, 'orange')) {
      return {
        status: 400,
        code: 'invalid_operator_prefix',
        error: `Le numéro ${n} ne correspond pas aux préfixes Orange Money (640, 655–659, 685–689, 69x).`,
      };
    }
    normOrange = n;
  }

  if (normMtn && normOrange && normMtn === normOrange) {
    return {
      status: 400,
      code: 'duplicate_phones',
      error: 'Les numéros MTN MoMo et Orange Money doivent être différents.',
    };
  }

  const conflict = findPhoneConflict(
    store,
    excludeLogin,
    [normMtn || '', normOrange || ''].filter(Boolean)
  );
  if (conflict) {
    return {
      status: 409,
      code: 'phone_already_used',
      error: `Le numéro ${conflict.phone} est déjà enregistré sur un autre compte revendeur. Chaque numéro est strictement exclusif à un seul compte.`,
    };
  }

  return {
    phones: {
      ...(normMtn ? { mtn: normMtn } : {}),
      ...(normOrange ? { orange: normOrange } : {}),
      locked_at: Math.floor(Date.now() / 1000),
    },
  };
}

function signOrderToken(orderRef: string): string {
  return crypto.createHmac('sha256', ORDER_TOKEN_SECRET).update(orderRef).digest('hex');
}

function verifyOrderToken(orderRef: string, token: string | undefined): boolean {
  if (!token) return false;
  const expected = Buffer.from(signOrderToken(orderRef), 'hex');
  try {
    const provided = Buffer.from(token.trim(), 'hex');
    return expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
  } catch {
    return false;
  }
}

// Cookie parser
function parseCookies(req: express.Request): Record<string, string> {
  const header = req.headers.cookie || '';
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

function extractClientIp(req: express.Request): string {
  const xff = req.headers['x-forwarded-for'];
  const raw =
    typeof xff === 'string'
      ? xff.split(',')[0].trim()
      : Array.isArray(xff) && xff[0]
      ? String(xff[0]).split(',')[0].trim()
      : String(req.headers['x-real-ip'] || req.ip || req.socket?.remoteAddress || '');
  return raw.replace(/^::ffff:/, '').slice(0, 64) || '—';
}

function parseDeviceInfo(uaRaw: string): { label: string; type: 'mobile' | 'tablet' | 'desktop' } {
  const ua = uaRaw || '';
  let os = 'Appareil';
  let type: 'mobile' | 'tablet' | 'desktop' = 'desktop';

  if (/iPad/i.test(ua)) {
    os = 'iPad';
    type = 'tablet';
  } else if (/iPhone/i.test(ua)) {
    os = 'iPhone';
    type = 'mobile';
  } else if (/Android/i.test(ua)) {
    const modelMatch = ua.match(/Android\s[\d.]+;\s*([^;)]+?)(?:\s+Build|\)|;)/i);
    const model = modelMatch?.[1]?.trim();
    os = model && model.length <= 24 && !/^K$/i.test(model) ? `Android (${model})` : 'Android';
    type = /Mobile/i.test(ua) ? 'mobile' : 'tablet';
  } else if (/Windows NT/i.test(ua)) {
    os = 'Windows';
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    os = 'macOS';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
  }

  let browser = '';
  if (/EdgA?|EdgiOS/i.test(ua)) browser = 'Edge';
  else if (/OPR|Opera/i.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/CriOS|Chrome/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua)) browser = 'Safari';

  const label = browser ? `${os} · ${browser}` : os;
  return { label, type };
}

function hashSessionId(sid: string): string {
  return crypto.createHash('sha256').update(sid).digest('hex').slice(0, 16);
}

function getOrIssueDeviceId(req: express.Request, res: express.Response): string {
  const cookies = parseCookies(req);
  const existing = cookies.geny_device;
  if (existing && /^[a-f0-9]{16,48}$/i.test(existing)) {
    return existing;
  }
  const devId = crypto.randomBytes(16).toString('hex');
  res.cookie('geny_device', devId, {
    httpOnly: true,
    secure: IS_PROD || req.secure || req.headers['x-forwarded-proto'] === 'https',
    sameSite: 'lax',
    path: '/',
    maxAge: 365 * 24 * 60 * 60 * 1000,
  });
  return devId;
}

function getSession(req: express.Request): (SessionRecord & { sid: string }) | null {
  const cookies = parseCookies(req);
  const sid = cookies.geny_session;
  if (!sid) return null;
  const store = getStore();
  const s = store.sessions[sid];
  if (!s || s.expiresAt <= Date.now()) {
    if (s) delete store.sessions[sid];
    return null;
  }
  if (s.role === 'vendor') {
    const v = store.vendors[s.login];
    if (!v || !v.enabled) return null;
  }
  if (s.role === 'reseller') {
    const res = store.resellers[s.login];
    if (!res || !res.enabled) return null;
    if (res.owner && !store.vendors[res.owner]?.enabled) return null;
    if (res.parent && !(store.resellers[res.parent]?.enabled && store.resellers[res.parent]?.promoted)) return null;
    const gp = res.parent ? store.resellers[res.parent]?.parent : undefined;
    if (gp && !(store.resellers[gp]?.enabled && store.resellers[gp]?.promoted)) return null;
    const reqDevId = cookies.geny_device;
    const activeDevId = s.deviceId || reqDevId;
    if (activeDevId && res.blocked_devices && res.blocked_devices[activeDevId]) {
      delete store.sessions[sid];
      saveStore(store);
      return null;
    }
  }
  // Lightly keep device metadata fresh for active sessions
  const now = Date.now();
  const prevSeen = s.lastSeenAt || 0;
  s.lastSeenAt = now;
  if (!s.ip || s.ip === '—') {
    s.ip = extractClientIp(req);
  }
  if (!s.deviceLabel) {
    const ua = String(req.headers['user-agent'] || '');
    const parsed = parseDeviceInfo(ua);
    s.userAgent = ua.slice(0, 220);
    s.deviceLabel = parsed.label;
    s.deviceType = parsed.type;
  }
  if (!s.deviceId && cookies.geny_device && /^[a-f0-9]{16,48}$/i.test(cookies.geny_device)) {
    s.deviceId = cookies.geny_device;
  }
  if (now - prevSeen > 120_000) {
    saveStore(store);
  }
  return { ...s, sid };
}

function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const session = getSession(req);
  if (!session) {
    return res.status(401).json({ error: 'Authentification requise.', code: 'unauthorized' });
  }
  (req as any).session = session;
  next();
}

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const session: SessionRecord | undefined = (req as any).session;
  if (!session || session.role !== 'admin') {
    return res.status(403).json({ error: 'Accès réservé à l’administrateur principal.', code: 'forbidden' });
  }
  next();
}

// Les vendeurs indépendants n'utilisent JAMAIS la clé API principale.
// Tant que leur propre clé n'est pas branchée, les routes de vente leur sont fermées.
function blockVendorOnMainKey(req: express.Request, res: express.Response, next: express.NextFunction) {
  const session: SessionRecord | undefined = (req as any).session;
  if (session?.role === 'vendor') {
    return res.status(409).json({
      error: 'Votre clé API n’est pas encore configurée. Ajoutez-la dans « Mon espace vendeur ».',
      code: 'vendor_key_missing',
    });
  }
  next();
}

// Choisit la clé API de la requête : celle du vendeur connecté, sinon la clé principale.
function resolveApiCtx(req: express.Request, res: express.Response, next: express.NextFunction) {
  const session: SessionRecord | undefined = (req as any).session;
  if (session?.role === 'vendor') {
    const v = getStore().vendors[session.login];
    if (!v?.api_key) {
      return res.status(409).json({
        error: 'Votre clé API n’est pas encore configurée. Ajoutez-la dans « Mon espace vendeur ».',
        code: 'vendor_key_missing',
      });
    }
    const key = decryptVendorKey(v.login, v.api_key.enc);
    if (!key) {
      return res.status(500).json({ error: 'Votre clé est illisible : enregistrez-la de nouveau.', code: 'vault_error' });
    }
    (req as any).api = { tenant: v.login, key } as ApiCtx;
  } else if (session?.role === 'reseller' && getStore().resellers[session.login]?.owner) {
    const ctx = ctxForOwner(getStore().resellers[session.login].owner!);
    if (!ctx) {
      return res.status(409).json({
        error: 'Votre vendeur n’a pas encore branché sa clé API. Contactez-le.',
        code: 'vendor_key_missing',
      });
    }
    (req as any).api = ctx;
  } else {
    (req as any).api = MAIN_CTX;
  }
  next();
}

// Prix d'un revendeur pour un forfait.
// - prix de base : fixé par son vendeur (ou son revendeur promu) ; jamais sous le prix de base du niveau au-dessus.
//   Sans prix de base fixé, il vaut son prix de vente (gain 0, comme avant).
// - prix de vente : son prix personnalisé (s'il est dans la plage), sinon le prix conseillé ; jamais sous son prix de base.
// Gain du revendeur = prix de vente - prix de base ; part du revendeur promu = prix de base - prix de base du promu.
function planBounds(plan: any) {
  const def = Number(plan.customer_price?.default ?? plan.public_price ?? plan.wholesale_price);
  const minP = Number(plan.customer_price?.min ?? plan.wholesale_price);
  const maxP = Number(plan.customer_price?.max ?? plan.wholesale_price * 3);
  return { def, minP, maxP };
}
function ownRawPrice(r: ResellerRecord, plan: any): number {
  const { def, minP, maxP } = planBounds(plan);
  const cp = r.custom_prices?.[plan.id];
  return typeof cp === 'number' && cp >= minP && cp <= maxP ? Math.round(cp) : def;
}
function hasExplicitBase(r: ResellerRecord | null | undefined, plan: any): boolean {
  if (!r) return false;
  if (hasSpecificBase(r, plan)) return true;
  const { minP, maxP } = planBounds(plan);
  const b = r.base_prices?.[plan.id];
  return typeof b === 'number' && b >= minP && b <= maxP;
}
// Prix fixé pour cette personne seulement (prioritaire sur le prix général et la commission)
function hasSpecificBase(r: ResellerRecord | null | undefined, plan: any): boolean {
  if (!r) return false;
  const { minP, maxP } = planBounds(plan);
  const b = r.specific_prices?.[plan.id];
  return typeof b === 'number' && b >= minP && b <= maxP;
}
// Prix de base fixé (prix pour lui d'abord, sinon prix général appliqué) ; à n'appeler que si hasExplicitBase
function explicitBase(r: ResellerRecord, plan: any): number {
  return Math.round(hasSpecificBase(r, plan) ? r.specific_prices![plan.id] : r.base_prices![plan.id]);
}
// Prix client choisi par le revendeur lui-même (null = pas choisi ou hors limites)
function ownSellPrice(r: ResellerRecord, plan: any): number | null {
  const { minP, maxP } = planBounds(plan);
  const v = r.own_prices?.[plan.id];
  return typeof v === 'number' && v >= minP && v <= maxP ? Math.round(v) : null;
}
// Commission fixe du vendeur sur ce forfait (null = pas réglée : on garde l'ancien calcul)
function vendorCommission(store: StoreData, owner: string | null | undefined, plan: any): number | null {
  const g = store.commissions?.[owner || ''];
  if (!g) return null;
  const v = g.plans[plan.id] ?? g.default;
  return typeof v === 'number' && v >= 0 ? v : null;
}
// Prix fournisseur = prix Geny + commission du vendeur : le plus bas prix possible pour un distributeur et son réseau
function supplierPrice(store: StoreData, owner: string | null | undefined, plan: any): number | null {
  const c = vendorCommission(store, owner, plan);
  if (c === null) return null;
  const { minP, maxP } = planBounds(plan);
  return Math.min(Math.max(Math.round(Number(plan.wholesale_price || 0) + c), minP), maxP);
}
function resellerBasePrice(store: StoreData, r: ResellerRecord | null | undefined, plan: any, depth = 0): number {
  const isFree = Boolean(plan.free) || plan.wholesale_price === 0;
  if (isFree) return 0;
  const { def, maxP } = planBounds(plan);
  if (!r) return def;
  // Distributeur d'un réseau où la commission est réglée : il paie le prix fournisseur (ou plus si son vendeur l'a fixé)
  if (r.promoted && !r.parent) {
    const floor = supplierPrice(store, r.owner, plan);
    if (floor !== null) {
      // Prix fixé pour lui seulement : toujours appliqué (jamais sous le prix Geny), la commission ne l'annule pas
      if (hasSpecificBase(r, plan)) return Math.min(Math.max(explicitBase(r, plan), Math.round(Number(plan.wholesale_price) || 0)), maxP);
      // Prix fixé par le vendeur pour CE distributeur après avoir réglé sa commission : c'est son choix, il passe avant
      // (07/12 : avant, un prix plus bas que « prix Geny + commission » était enregistré mais jamais appliqué).
      const fixeApres = hasExplicitBase(r, plan) && (r.base_set_at || 0) >= (store.commissions?.[r.owner || '']?.updated_at || 0);
      if (fixeApres) return Math.min(Math.max(explicitBase(r, plan), Math.round(Number(plan.wholesale_price) || 0)), maxP);
      return Math.min(Math.max(hasExplicitBase(r, plan) ? explicitBase(r, plan) : floor, floor), maxP);
    }
  }
  const parentBase = r.parent && depth < 3 ? resellerBasePrice(store, store.resellers[r.parent], plan, depth + 1) : 0;
  const b = hasExplicitBase(r, plan) ? explicitBase(r, plan) : ownRawPrice(r, plan);
  return Math.min(Math.max(b, parentBase), maxP);
}
function resellerPlanPrice(store: StoreData, r: ResellerRecord | null | undefined, plan: any): number {
  const isFree = Boolean(plan.free) || plan.wholesale_price === 0;
  if (isFree) return 0;
  const { def, maxP } = planBounds(plan);
  if (!r) return def;
  // Règle du 08/12 : chacun (distributeur, sous-distributeur, revendeur) paie exactement le prix fixé au-dessus de lui.
  // Personne ne gagne sur son propre achat : son bénéfice, il le prend directement auprès de son client (OM / MoMo).
  return Math.min(resellerBasePrice(store, r, plan), maxP);
}
// Découpe d'une vente réussie en parts qui s'additionnent exactement au prix payé par le client
function splitOrder(store: StoreData, o: StoredOrder): OrderPart[] {
  const n = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));
  const price = n(o.customer_price);
  const margin = Math.min(n(o.margin), price);
  const parts: OrderPart[] = [{ role: 'geny', qui: '', montant: price - margin }];
  if (o.maint_vendor) {
    if (margin) parts.push({ role: 'plateforme', qui: 'admin', montant: margin });
    return parts;
  }
  // Parts des revendeurs gardées telles qu'enregistrées (jamais rognées : ce qui leur est dû reste dû)
  const rs = o.reseller_login ? n(o.reseller_share) : 0;
  if (rs > 0) parts.push({ role: store.resellers[o.reseller_login!]?.promoted ? 'distributeur' : 'revendeur', qui: o.reseller_login!, montant: rs });
  const us = o.upline ? n(o.upline_share) : 0;
  if (us > 0) parts.push({ role: 'distributeur', qui: o.upline!, montant: us });
  const u2 = o.upline2 ? n(o.upline2_share) : 0;
  if (u2 > 0) parts.push({ role: 'distributeur', qui: o.upline2!, montant: u2 });
  const left = Math.max(0, margin - rs - us - u2);
  if (left > 0) parts.push({ role: 'vendeur', qui: o.tenant || 'admin', montant: left });
  return parts;
}
// Marge qui reste au vendeur (ou à l'admin) une fois les gains des revendeurs retirés
function netMargin(o: StoredOrder): number {
  return Math.max(
    0,
    Math.round(Number(o.margin) || 0) - Math.round(Number(o.reseller_share) || 0) - Math.round(Number(o.upline_share) || 0) - Math.round(Number(o.upline2_share) || 0)
  );
}
// Ce que gagne un revendeur / distributeur précis sur une vente (sa propre vente ou celle de son réseau, 2 niveaux)
function shareOf(o: StoredOrder, login: string): number {
  return (
    (o.reseller_login === login ? Math.round(Number(o.reseller_share) || 0) : 0) +
    (o.upline === login ? Math.round(Number(o.upline_share) || 0) : 0) +
    (o.upline2 === login ? Math.round(Number(o.upline2_share) || 0) : 0)
  );
}
function inNetworkOf(o: StoredOrder, login: string): boolean {
  return o.upline === login || o.upline2 === login;
}
// Niveau d'un compte dans le réseau : 1 = revendeur/distributeur direct du vendeur, 2 = chez un distributeur, 3 = chez un sous-distributeur
function resellerLevel(store: StoreData, r: ResellerRecord | null | undefined): number {
  if (!r?.parent) return 1;
  return store.resellers[r.parent]?.parent ? 3 : 2;
}
// Parts des distributeurs au-dessus du revendeur qui vend (figées au moment de la vente)
function uplineFields(store: StoreData, reseller: ResellerRecord | null | undefined, plan: any, price: number, paid: boolean) {
  if (!reseller?.parent) return {};
  const p1 = store.resellers[reseller.parent];
  const out: Partial<StoredOrder> = {
    upline: reseller.parent,
    upline_share: paid ? Math.max(0, Math.min(price, resellerBasePrice(store, reseller, plan)) - resellerBasePrice(store, p1, plan)) : 0,
  };
  if (p1?.parent) {
    out.upline2 = p1.parent;
    out.upline2_share = paid
      ? Math.max(0, Math.min(price, resellerBasePrice(store, p1, plan)) - resellerBasePrice(store, store.resellers[p1.parent], plan))
      : 0;
  }
  return out;
}
// Gains d'un revendeur : ventes réussies (son écart + sa part sur ses sous-revendeurs) moins les retraits
function resellerEarnings(store: StoreData, login: string) {
  let earned = 0;
  for (const o of Object.values(store.orders)) {
    if (o.status !== 'succeeded') continue;
    earned += shareOf(o, login);
  }
  let paid = 0;
  let pending = 0;
  for (const w of Object.values(store.withdrawals || {})) {
    if (w.reseller !== login) continue;
    if (w.status === 'paid') paid += w.amount;
    else if (w.status === 'pending' || w.status === 'sending') pending += w.amount;
  }
  return { earned, paid, pending, available: Math.max(0, earned - paid - pending) };
}

// D'où vient l'argent dû à un distributeur, depuis le début : ses propres ventes (prix de vente − prix fixé
// pour lui) et les ventes de ses revendeurs (dont ceux qui ne sont plus chez lui, ex. passés directs le 06/12)
function origineGains(store: StoreData, login: string) {
  const out = { ventes: 0, ventes_n: 0, reseau: 0, reseau_n: 0, ancien_reseau: 0 };
  for (const o of Object.values(store.orders)) {
    if (o.status !== 'succeeded') continue;
    if (o.reseller_login === login) {
      out.ventes += Math.round(Number(o.reseller_share) || 0);
      out.ventes_n++;
    }
    const part = (o.upline === login ? Math.round(Number(o.upline_share) || 0) : 0) + (o.upline2 === login ? Math.round(Number(o.upline2_share) || 0) : 0);
    if (o.upline === login || o.upline2 === login) {
      out.reseau += part;
      out.reseau_n++;
      const vendeur = store.resellers[o.reseller_login];
      const encoreChezLui = vendeur && (vendeur.parent === login || store.resellers[vendeur.parent || '']?.parent === login);
      if (!encoreChezLui) out.ancien_reseau += part;
    }
  }
  return out;
}

// Clé API d'un vendeur (pour ses revendeurs) ; null si absente ou illisible
function ctxForOwner(owner: string): ApiCtx | null {
  const v = getStore().vendors[owner];
  if (!v?.api_key) return null;
  const key = decryptVendorKey(v.login, v.api_key.enc);
  return key ? { tenant: v.login, key } : null;
}

function isLoginTaken(store: StoreData, login: string): boolean {
  if (login === ADMIN_LOGIN || store.resellers[login] || store.vendors[login]) return true;
  // L'identifiant d'un compte supprimé reste réservé tant que ses ventes ou retraits existent
  // (sinon un nouveau revendeur du même nom héritait des ventes et du solde de gains de l'ancien)
  if (Object.values(store.orders).some((o) => o.tenant === login || o.reseller_login === login || o.upline === login || o.upline2 === login)) return true;
  return Object.values(store.withdrawals || {}).some((w) => w.reseller === login);
}

// ── Vente d'entretien : 1 vente sur 3 des revendeurs simples d'un vendeur va à la plateforme (annoncée) ──
const MAINT_EVERY = 3;
function maintenanceSettings(store: StoreData): { enabled: boolean; since: number } {
  if (!store.maintenance) {
    store.maintenance = { enabled: true, since: Math.floor(Date.now() / 1000) };
    saveStore(store);
  }
  return store.maintenance;
}
// Revendeur simple d'un vendeur (ni distributeur, ni sous-revendeur d'un distributeur)
function isMaintReseller(r: ResellerRecord | null | undefined): boolean {
  return Boolean(r && r.owner && !r.promoted && !r.parent);
}
// Netpass 2027 : la vente d'entretien est supprimée (demande du 05/12/2026).
// Les anciennes ventes d'entretien restent visibles dans l'historique, comptées comme avant.
function maintenanceDue(_store: StoreData, _r: ResellerRecord): boolean {
  return false;
}

// Qui peut voir une commande : le vendeur pour ses ventes ; l'admin et le revendeur pour celles du compte principal
function isOrderVisibleTo(o: StoredOrder, session: SessionRecord): boolean {
  // Vente d'entretien : jamais cachée au vendeur du revendeur
  if (o.maint_vendor && session.role === 'vendor') return o.maint_vendor === session.login;
  if (o.tenant) {
    if (session.role === 'vendor') return o.tenant === session.login;
    // Revendeur d'un vendeur : ses ventes et celles de ses sous-revendeurs
    return session.role === 'reseller' && (o.reseller_login === session.login || inNetworkOf(o, session.login));
  }
  if (session.role === 'vendor') return false;
  return session.role === 'admin' || o.reseller_login === session.login || inNetworkOf(o, session.login);
}

// ── Coffre des clés API vendeurs ────────────────────────────────────────────
const VENDOR_KEY_PATTERN = /^gk_(live|test)_[A-Za-z0-9_-]{40}$/;

function encryptVendorKey(login: string, plain: string, purpose = 'vendor'): string {
  if (!NETPASS_MASTER_KEY) throw new Error('master key missing');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', NETPASS_MASTER_KEY, iv);
  cipher.setAAD(Buffer.from(`netpass-${purpose}:${login}`));
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${data.toString('base64')}`;
}

// Usage interne uniquement : la clé déchiffrée ne sort jamais du serveur.
function decryptVendorKey(login: string, enc: string, purpose = 'vendor'): string | null {
  if (!NETPASS_MASTER_KEY) return null;
  try {
    const [v, ivB64, tagB64, dataB64] = enc.split(':');
    if (v !== 'v1') return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', NETPASS_MASTER_KEY, Buffer.from(ivB64, 'base64'));
    decipher.setAAD(Buffer.from(`netpass-${purpose}:${login}`));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

// Vérifie une clé auprès du fournisseur. Renvoie 'invalid' si la clé est refusée.
async function checkVendorKey(plain: string): Promise<VendorKeyCheck | 'invalid'> {
  try {
    await callGenyApi('/account', 'GET', undefined, 12_000, plain);
    return 'ok';
  } catch (err: any) {
    if (err?.code === 'invalid_api_key' || err?.status === 401) return 'invalid';
    if (err?.code === 'ip_not_allowed') return 'ip_not_allowed';
    if (err?.code === 'partner_suspended' || err?.code === 'access_disabled') return 'suspended';
    return 'unverified';
  }
}

function vendorKeyView(rec: VendorApiKeyRecord | null | undefined) {
  if (!rec) return { configured: false as const };
  return {
    configured: true as const,
    last4: rec.last4,
    mode: rec.mode,
    added_at: rec.added_at,
    check: rec.check,
    checked_at: rec.checked_at,
  };
}

function requireVendor(req: express.Request, res: express.Response, next: express.NextFunction) {
  const session: SessionRecord | undefined = (req as any).session;
  if (session?.role !== 'vendor') return res.status(403).json({ error: 'Réservé aux vendeurs.' });
  next();
}

// Login brute-force protection: 5 failures / 15 min per IP + login
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const rec = loginAttempts.get(key);
  if (!rec || rec.resetAt <= now) return { allowed: true, retryAfterSec: 0 };
  if (rec.count >= 5) {
    return { allowed: false, retryAfterSec: Math.ceil((rec.resetAt - now) / 1000) };
  }
  return { allowed: true, retryAfterSec: 0 };
}
function recordLoginFailure(key: string) {
  const now = Date.now();
  if (loginAttempts.size > 1000) {
    for (const [k, v] of loginAttempts.entries()) {
      if (v.resetAt <= now) loginAttempts.delete(k);
    }
  }
  const rec = loginAttempts.get(key);
  if (!rec || rec.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    rec.count += 1;
  }
}
function clearLoginFailure(key: string) {
  loginAttempts.delete(key);
}

// Geny Official Partner API Client
async function callGenyApi(
  endpoint: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  body?: any,
  timeoutMs = 15000,
  apiKey?: string
) {
  const bearer = apiKey ?? GENY_API_KEY;
  if (!bearer) {
    const err: any = new Error('GENY_API_KEY non configurée sur le serveur.');
    err.status = 500;
    err.code = 'missing_api_key';
    throw err;
  }
  const url = `${GENY_API_BASE_URL}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${bearer}`,
    Accept: 'application/json',
    'User-Agent': 'Netpass/2.1',
  };
  let payload: string | undefined;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  let resp: Response;
  try {
    resp = await fetch(url, { method, headers, body: payload, signal: controller.signal });
  } catch (networkErr: any) {
    const isTimeout = networkErr?.name === 'AbortError';
    const err: any = new Error(
      isTimeout
        ? 'Délai de réponse dépassé avec le serveur.'
        : 'Connexion momentanément interrompue avec le serveur.'
    );
    err.status = isTimeout ? 504 : 502;
    err.code = isTimeout ? 'upstream_timeout' : 'upstream_network_error';
    err.isNetworkOrTimeout = true;
    throw err;
  } finally {
    clearTimeout(timeout);
  }

  const headerReqId = resp.headers.get('X-Request-Id') || undefined;
  const retryAfter = resp.headers.get('Retry-After') || undefined;
  const text = await resp.text();
  let json: any = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }

  const reqId = json.request_id || headerReqId;
  if (!resp.ok) {
    console.warn(`[geny-api] ${method} ${endpoint} -> ${resp.status} code=${json.code || 'unknown'} request_id=${reqId || 'n/a'}`);
    const err: any = new Error(json.error || `Erreur du service (${resp.status})`);
    err.status = resp.status;
    err.code = json.code || 'api_error';
    err.request_id = reqId;
    err.retry_after = retryAfter;
    err.details = json;
    throw err;
  }
  return { data: json, request_id: reqId, status: resp.status };
}

// Contexte API : quelle clé utiliser. tenant null = compte principal, sinon identifiant du vendeur.
interface ApiCtx {
  tenant: string | null;
  key: string;
}
const MAIN_CTX: ApiCtx = { tenant: null, key: GENY_API_KEY };

// Live cache for account + plans, séparé par compte (60s TTL, request deduplication & stale fallback)
type CacheEntry = { data: any; fetchedAt: number };
const accountCache = new Map<string, CacheEntry>();
const plansCache = new Map<string, CacheEntry>();
const inflightAccount = new Map<string, Promise<any>>();
const inflightPlans = new Map<string, Promise<any>>();
const cacheKey = (ctx: ApiCtx) => ctx.tenant || '';

function invalidateAccountCache(tenant: string | null = null) {
  accountCache.delete(tenant || '');
}

function cachedFetch(
  cache: Map<string, CacheEntry>,
  inflight: Map<string, Promise<any>>,
  endpoint: string,
  force: boolean,
  ctx: ApiCtx
) {
  const k = cacheKey(ctx);
  const hit = cache.get(k);
  if (!force && hit && Date.now() - hit.fetchedAt < 60_000) return Promise.resolve(hit.data);
  const running = inflight.get(k);
  if (!force && running) return running;
  const p: Promise<any> = callGenyApi(endpoint, 'GET', undefined, 12_000, ctx.key)
    .then(({ data }) => {
      cache.set(k, { data, fetchedAt: Date.now() });
      return data;
    })
    .catch((err) => {
      const old = cache.get(k);
      if (!force && old && Date.now() - old.fetchedAt < 10 * 60_000) return old.data;
      throw err;
    })
    .finally(() => {
      if (inflight.get(k) === p) inflight.delete(k);
    });
  inflight.set(k, p);
  return p;
}

async function getLiveGenyAccount(force = false, ctx: ApiCtx = MAIN_CTX) {
  return cachedFetch(accountCache, inflightAccount, '/account', force, ctx);
}

async function getLiveGenyPlans(force = false, ctx: ApiCtx = MAIN_CTX) {
  return cachedFetch(plansCache, inflightPlans, '/plans', force, ctx);
}

// Clé à utiliser pour une commande existante (celle du compte qui l'a créée)
function ctxForOrder(rec: StoredOrder): ApiCtx | null {
  if (!rec.tenant) return MAIN_CTX;
  const v = getStore().vendors[rec.tenant];
  if (!v?.api_key) return null;
  const key = decryptVendorKey(v.login, v.api_key.enc);
  return key ? { tenant: v.login, key } : null;
}

// Totaux de ventes, mêmes règles que le tableau de bord admin :
// seules les commandes réussies comptent ; montant = prix client ; gain = marge.
function summarizeOrders(orders: StoredOrder[], nowSec = Math.floor(Date.now() / 1000)) {
  const dayKey = (t: number) => new Date((t + 3600) * 1000).toISOString().slice(0, 10); // heure de Douala
  const today = dayKey(nowSec);
  const out = {
    total_orders: 0,
    succeeded_orders: 0,
    pending_orders: 0,
    failed_orders: 0,
    revenue_fcfa: 0,
    margin_fcfa: 0,
    today_orders: 0,
    today_succeeded: 0,
    today_revenue: 0,
    today_margin: 0,
  };
  for (const o of orders) {
    out.total_orders++;
    const ok = o.status === 'succeeded';
    if (ok) out.succeeded_orders++;
    else if (o.status === 'pending') out.pending_orders++;
    else out.failed_orders++;
    const price = ok ? Math.round(Number(o.customer_price) || 0) : 0;
    const margin = ok ? netMargin(o) : 0;
    out.revenue_fcfa += price;
    out.margin_fcfa += margin;
    if (dayKey(o.created_at || nowSec) === today) {
      out.today_orders++;
      if (ok) {
        out.today_succeeded++;
        out.today_revenue += price;
        out.today_margin += margin;
      }
    }
  }
  return out;
}

const OFFICIAL_ASSETS = {
  apps: {
    android: { version_name: '1.3.8', version_code: 54, size: 11593286, url: '/api/v1/app/android.apk' },
    windows: { version_name: '1.3.8', version_code: 41, size: 22691840, url: '/api/v1/app/windows.exe' },
  },
  guide: { url: '/api/v1/guide.pdf', size: 2559148 },
  community: [{ title: 'WhatsApp', url: 'https://whatsapp.com/channel/0029VbDHCLBATRSfzRtsWV3D' }],
};

// ─────────────────────────────────────────────────────────────────────────────
// 1. WEBHOOKS (MUST BE BEFORE express.json() to preserve raw Buffer body)
// ─────────────────────────────────────────────────────────────────────────────
function verifyGenyWebhookSignature(secret: string, sigHeader: string, rawBody: Buffer): boolean {
  if (!secret || !sigHeader || !Buffer.isBuffer(rawBody)) return false;
  const parts: Record<string, string> = {};
  for (const p of sigHeader.split(',')) {
    const idx = p.indexOf('=');
    if (idx > 0) parts[p.slice(0, idx).trim()] = p.slice(idx + 1).trim();
  }
  const t = Number(parts.t);
  const v1 = parts.v1;
  if (!Number.isFinite(t) || !v1 || Math.abs(Date.now() / 1000 - t) > 300) {
    return false;
  }
  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(`${parts.t}.`)
    .update(rawBody)
    .digest('hex');
  try {
    const a = Buffer.from(expectedHex, 'hex');
    const b = Buffer.from(v1, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function getEffectiveWebhookSecret(store: StoreData): string {
  return store.webhookSecretOverride || GENY_WEBHOOK_SECRET;
}

function pushFinancialAlert(store: StoreData, alert: FinancialAlertRecord) {
  if (!Array.isArray(store.financialAlerts)) store.financialAlerts = [];
  if (store.financialAlerts.some((a) => a.id === alert.id)) return;
  store.financialAlerts.unshift(alert);
  if (store.financialAlerts.length > 30) {
    store.financialAlerts = store.financialAlerts.slice(0, 30);
  }
}

async function handleWebhook(req: express.Request, res: express.Response) {
  const sig = req.get('Geny-Signature') || '';
  const rawBody = req.body;
  const store = getStore();
  const secret = getEffectiveWebhookSecret(store);

  if (!verifyGenyWebhookSignature(secret, sig, rawBody)) {
    // 07/12 : comme pour les vendeurs, plus jamais d'échec chez Geny. Le secret connu de Geny a changé :
    // après 3 refus en 1 h on en demande un nouveau ; en attendant on répond « reçu » et on relit chez Geny.
    const t = Date.now();
    const refus = (signaturesRefusees.get('') || []).filter((x) => t - x < 3600_000);
    refus.push(t);
    signaturesRefusees.set('', refus);
    if (refus.length >= 3) {
      signaturesRefusees.delete('');
      reparerWebhookAdmin('signatures refusées');
    }
    res.sendStatus(204);
    relireEvenementChezGeny(null, rawBody);
    return;
  }
  signaturesRefusees.delete('');

  let event: any;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return res.status(400).send('Invalid JSON');
  }

  const eventId = String(event?.id || req.get('Geny-Event-Id') || '');
  if (!eventId) {
    return res.status(400).send('Missing event id');
  }

  if (store.processedWebhookEvents[eventId]) {
    // Already deduplicated
    return res.sendStatus(204);
  }

  store.processedWebhookEvents[eventId] = Math.floor(Date.now() / 1000);
  saveStore(store);

  // Acknowledge fast (< 10s rule)
  res.sendStatus(204);

  // Process asynchronously
  setImmediate(async () => {
    try {
      const type = String(event.type || '');
      const obj = event.data?.object;
      const nowSec = Math.floor(Date.now() / 1000);

      if (type === 'wallet.low_balance') {
        const st = getStore();
        const bal = Number(obj?.balance ?? 0);
        const thr = Number(obj?.threshold ?? 0);
        pushFinancialAlert(st, {
          id: eventId,
          type,
          title: 'Alerte solde Wallet bas',
          message: `Votre solde Wallet est passé à ${bal.toLocaleString('fr-FR')} FCFA (seuil d’alerte : ${thr.toLocaleString('fr-FR')} FCFA). Pensez à recharger.`,
          balance: bal,
          threshold: thr,
          created_at: Number(event.created_at || nowSec),
          read: false,
        });
        invalidateAccountCache();
        saveStore(st);
        return;
      }

      if (type === 'wallet.credited') {
        const st = getStore();
        const amt = Number(obj?.amount ?? 0);
        const balAfter = typeof obj?.balance_after === 'number' ? obj.balance_after : undefined;
        const ref = String(obj?.ref || '');
        pushFinancialAlert(st, {
          id: eventId,
          type,
          title: 'Solde Wallet crédité',
          message: `+${amt.toLocaleString('fr-FR')} FCFA crédités${ref ? ` (réf. ${ref})` : ''}${balAfter !== undefined ? ` · Nouveau solde : ${balAfter.toLocaleString('fr-FR')} FCFA` : ''}.`,
          amount: amt,
          balance: balAfter,
          reference: ref || undefined,
          created_at: Number(event.created_at || obj?.created_at || nowSec),
          read: false,
        });
        invalidateAccountCache();
        saveStore(st);
        return;
      }

      if (type === 'earnings.paid_out') {
        const st = getStore();
        const amt = Number(obj?.amount ?? 0);
        const ref = String(obj?.reference || '');
        const earnBal = typeof obj?.earnings_balance === 'number' ? obj.earnings_balance : undefined;
        pushFinancialAlert(st, {
          id: eventId,
          type,
          title: 'Versement des marges effectué',
          message: `Versement de ${amt.toLocaleString('fr-FR')} FCFA${ref ? ` (${ref})` : ''}${earnBal !== undefined ? ` · Solde gains restant : ${earnBal.toLocaleString('fr-FR')} FCFA` : ''}.`,
          amount: amt,
          balance: earnBal,
          reference: ref || undefined,
          created_at: Number(event.created_at || nowSec),
          read: false,
        });
        invalidateAccountCache();
        saveStore(st);
        return;
      }

      if (type === 'payout.succeeded' || type === 'payout.failed') {
        payoutEvent(null, obj);
        return;
      }
      const orderRef = obj?.order_ref;
      if (!orderRef) return;

      if (getStore().orders[orderRef]?.tenant) return;

      if (type === 'order.succeeded') {
        invalidateAccountCache();
        let authOrder: any = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const resp = await callGenyApi(`/orders/${encodeURIComponent(orderRef)}`, 'GET', undefined, 12_000);
            authOrder = resp.data;
            break;
          } catch (fetchErr: any) {
            if (fetchErr?.status === 404 || attempt === 2) throw fetchErr;
            await new Promise((r) => setTimeout(r, (attempt + 1) * 2500));
          }
        }
        const st = getStore();
        const found = st.orders[orderRef];
        // Les commandes des vendeurs ne sont jamais modifiées par le webhook du compte principal
        const existing = found && !found.tenant ? found : undefined;
        if (existing && authOrder) {
          existing.status = authOrder.status || 'succeeded';
          existing.final = Boolean(authOrder.final ?? true);
          existing.payment = authOrder.payment ?? existing.payment;
          existing.code = authOrder.code ?? existing.code;
          existing.code_kind = authOrder.code_kind ?? existing.code_kind;
          existing.code_balance = authOrder.code_balance ?? existing.code_balance;
          existing.margin = typeof authOrder.margin === 'number' ? authOrder.margin : existing.margin;
          existing.failure = null;
          existing.failure_reason = undefined;
          existing.updated_at = Math.floor(Date.now() / 1000);
          saveStore(st);
        }
      } else if (type === 'order.failed' || type === 'order.expired' || type === 'order.refunded') {
        invalidateAccountCache();
        const st = getStore();
        const found = st.orders[orderRef];
        const existing = found && !found.tenant ? found : undefined;
        // Never downgrade an already succeeded order (out-of-order protection)
        if (existing && (existing.status !== 'succeeded' || type === 'order.refunded')) {
          existing.status =
            type === 'order.failed' ? 'failed' : type === 'order.expired' ? 'expired' : 'refunded';
          existing.final = type === 'order.refunded';
          existing.failure = obj.failure || existing.failure;
          existing.failure_reason = obj.failure?.message || existing.failure_reason;
          existing.updated_at = Math.floor(Date.now() / 1000);
          saveStore(st);
        }
      }
    } catch (err) {
      console.error('[webhook-async] Error processing event:', err);
    }
  });
}

app.post('/geny/webhook', express.raw({ type: 'application/json', limit: '64kb' }), handleWebhook);
app.post('/api/webhooks/geny', express.raw({ type: 'application/json', limit: '64kb' }), handleWebhook);

// Webhook d'un vendeur : signature vérifiée avec SON secret, seules SES commandes sont touchées
async function handleVendorWebhook(req: express.Request, res: express.Response) {
  const hookId = String(req.params.hook_id || '');
  const store = getStore();
  const vendor = /^[a-f0-9]{32}$/.test(hookId)
    ? Object.values(store.vendors).find((v) => v.webhook?.id === hookId)
    : undefined;
  if (!vendor) return res.sendStatus(404);
  // Adresse connue mais secret effacé (clé API ré-enregistrée…) alors que Geny envoie encore ici :
  // on répond « reçu » pour ne pas déclencher d'alerte chez Geny, et on rebranche le webhook tout seul.
  if (!vendor.webhook?.enc_secret || !vendor.api_key) {
    if (vendor.api_key) reparerWebhookVendeur(vendor.login, 'appel reçu sur un webhook coupé');
    res.sendStatus(204);
    if (vendor.api_key) relireEvenementChezGeny(vendor.login, req.body);
    return;
  }
  const secret = decryptVendorKey(vendor.login, vendor.webhook.enc_secret, 'webhook');
  if (!secret || !verifyGenyWebhookSignature(secret, req.get('Geny-Signature') || '', req.body)) {
    // Plusieurs signatures refusées en peu de temps = le secret connu de Geny a changé : on rebranche
    const t = Date.now();
    const refus = (signaturesRefusees.get(vendor.login) || []).filter((x) => t - x < 3600_000);
    refus.push(t);
    signaturesRefusees.set(vendor.login, refus);
    if (refus.length >= 3) {
      signaturesRefusees.delete(vendor.login);
      reparerWebhookVendeur(vendor.login, 'signatures refusées');
    }
    // Plus jamais d'échec chez Geny (06/12) : le secret peut être désynchronisé sans qu'on puisse le réparer
    // (clé limitée par IP, secret changé à la main chez Geny…). On répond « reçu » mais on ne croit PAS
    // le contenu : on relit seulement la commande ou le retrait chez Geny avec la clé du vendeur.
    res.sendStatus(204);
    relireEvenementChezGeny(vendor.login, req.body);
    return;
  }
  signaturesRefusees.delete(vendor.login);
  let event: any;
  try {
    event = JSON.parse(req.body.toString('utf8'));
  } catch {
    return res.status(400).send('Invalid JSON');
  }
  const eventId = String(event?.id || req.get('Geny-Event-Id') || '');
  if (!eventId) return res.status(400).send('Missing event id');
  const dedupKey = `v:${vendor.login}:${eventId}`;
  if (store.processedWebhookEvents[dedupKey]) return res.sendStatus(204);
  store.processedWebhookEvents[dedupKey] = Math.floor(Date.now() / 1000);
  saveStore(store);
  res.sendStatus(204);

  const login = vendor.login;
  setImmediate(async () => {
    try {
      const type = String(event.type || '');
      const orderRef = event.data?.object?.order_ref;
      accountCache.delete(login);
      if (type === 'payout.succeeded' || type === 'payout.failed') return payoutEvent(login, event.data?.object);
      if (!orderRef || !type.startsWith('order.')) return;
      const st = getStore();
      const rec = st.orders[orderRef];
      if (!rec || rec.tenant !== login) return; // jamais la commande d'un autre compte
      if (type === 'order.succeeded') {
        const ctx = ctxForOrder(rec);
        if (!ctx) return;
        const { data: authOrder } = await callGenyApi(`/orders/${encodeURIComponent(orderRef)}`, 'GET', undefined, 12_000, ctx.key);
        const cur = getStore().orders[orderRef];
        if (!cur || !authOrder) return;
        cur.reference = authOrder.reference || cur.reference;
        cur.status = authOrder.status || cur.status;
        cur.final = Boolean(authOrder.final ?? cur.final);
        cur.payment = authOrder.payment ?? cur.payment;
        cur.code = authOrder.code ?? cur.code;
        cur.code_kind = authOrder.code_kind ?? cur.code_kind;
        cur.code_balance = authOrder.code_balance ?? cur.code_balance;
        cur.margin = typeof authOrder.margin === 'number' ? authOrder.margin : cur.margin;
        if (cur.status === 'succeeded') {
          cur.failure = null;
          cur.failure_reason = undefined;
        }
        cur.updated_at = Math.floor(Date.now() / 1000);
        saveStore(getStore());
      } else if (type === 'order.failed' || type === 'order.expired' || type === 'order.refunded') {
        if (rec.status === 'succeeded' && type !== 'order.refunded') return; // jamais de retour en arrière
        rec.status = type === 'order.failed' ? 'failed' : type === 'order.expired' ? 'expired' : 'refunded';
        rec.final = type === 'order.refunded';
        rec.failure = event.data?.object?.failure || rec.failure;
        rec.failure_reason = event.data?.object?.failure?.message || rec.failure_reason;
        rec.updated_at = Math.floor(Date.now() / 1000);
        saveStore(st);
      }
    } catch (err: any) {
      console.error(`[vendor-webhook] ${login}: ${err?.code || err?.message || 'erreur'}`);
    }
  });
}
// Événement dont la signature n'est pas reconnue : son contenu sert seulement à savoir QUOI relire chez Geny.
const relecturesNonSignees = new Map<string, number[]>();
const derniereAlerteSignature = new Map<string, number>();
function relireEvenementChezGeny(login: string | null, body: Buffer) {
  const qui = login || '';
  const t = Date.now();
  const l = (relecturesNonSignees.get(qui) || []).filter((x) => t - x < 60_000);
  if (l.length >= 30) return; // pas plus de 30 relectures par minute et par compte
  l.push(t);
  relecturesNonSignees.set(qui, l);
  if (t - (derniereAlerteSignature.get(qui) || 0) > 3600_000) {
    derniereAlerteSignature.set(qui, t);
    console.warn(`[${login ? 'vendor-webhook' : 'webhook'}] ${login || 'admin'}: signature non reconnue, événement accepté puis relu chez Geny`);
  }
  let ev: any;
  try {
    ev = JSON.parse(Buffer.isBuffer(body) ? body.toString('utf8') : String(body || ''));
  } catch {
    return;
  }
  const type = String(ev?.type || '');
  const obj = ev?.data?.object || {};
  setImmediate(async () => {
    try {
      if (login) accountCache.delete(login);
      else invalidateAccountCache();
      if (type === 'payout.succeeded' || type === 'payout.failed') return payoutEvent(login, obj);
      const orderRef = typeof obj.order_ref === 'string' ? obj.order_ref : '';
      if (!orderRef || !type.startsWith('order.')) return;
      const rec = getStore().orders[orderRef];
      if (!rec || (rec.tenant || null) !== login) return; // jamais la commande d'un autre compte
      let key: string | undefined;
      if (login) {
        const ctx = ctxForOrder(rec);
        if (!ctx) return;
        key = ctx.key;
      }
      const { data: o } = await callGenyApi(`/orders/${encodeURIComponent(orderRef)}`, 'GET', undefined, 12_000, key);
      const st = getStore();
      const cur = st.orders[orderRef];
      if (!cur || !o || typeof o.status !== 'string') return;
      if (cur.status === 'succeeded' && o.status !== 'succeeded' && o.status !== 'refunded') return; // jamais de retour en arrière
      cur.reference = o.reference || cur.reference;
      cur.status = o.status;
      cur.final = Boolean(o.final ?? cur.final);
      cur.payment = o.payment ?? cur.payment;
      cur.code = o.code ?? cur.code;
      cur.code_kind = o.code_kind ?? cur.code_kind;
      cur.code_balance = o.code_balance ?? cur.code_balance;
      cur.margin = typeof o.margin === 'number' ? o.margin : cur.margin;
      if (o.status === 'succeeded') {
        cur.failure = null;
        cur.failure_reason = undefined;
      } else if (o.failure) {
        cur.failure = o.failure;
        cur.failure_reason = o.failure?.message || cur.failure_reason;
      }
      cur.updated_at = Math.floor(Date.now() / 1000);
      saveStore(st);
    } catch (err: any) {
      console.error(`[${login ? 'vendor-webhook' : 'webhook'}] ${login || 'admin'}: relecture impossible (${err?.code || err?.message || 'erreur'})`);
    }
  });
}
app.post('/api/webhooks/v/:hook_id', express.raw({ type: 'application/json', limit: '64kb' }), handleVendorWebhook);
// Bot WhatsApp (Meta) : vérification de l'adresse puis messages des clients
app.get('/api/webhooks/whatsapp', (req, res) => handleWhatsAppVerify(req, res));
app.post('/api/webhooks/whatsapp', express.raw({ type: 'application/json', limit: '512kb' }), (req, res) => handleWhatsAppWebhook(req, res));
app.get('/api/webhooks/whatsapp/a/:hook_id', (req, res) => handleWhatsAppVerify(req, res));
app.post('/api/webhooks/whatsapp/a/:hook_id', express.raw({ type: 'application/json', limit: '512kb' }), (req, res) => handleWhatsAppWebhook(req, res));

// Standard JSON middleware for all other routes
app.use(express.json({ limit: '64kb' }));

// Global security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. HEALTH & DOWNLOAD REDIRECTS
// ─────────────────────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    tenant: siteHost(req),
    mode: GENY_API_KEY.startsWith('gk_live_') ? 'live' : 'test',
    timestamp: Math.floor(Date.now() / 1000),
  });
});

app.get('/api/v1/app/android.apk', (_req, res) => {
  res.redirect(302, 'https://genyinter.net/api/v1/app/android.apk');
});
app.get('/api/v1/app/windows.exe', (_req, res) => {
  res.redirect(302, 'https://genyinter.net/api/v1/app/windows.exe');
});
app.get('/api/v1/guide.pdf', (_req, res) => {
  res.redirect(302, 'https://genyinter.net/api/v1/guide.pdf');
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. PORTAL AUTHENTICATION (/api/v1/portal/me, login, logout)
// ─────────────────────────────────────────────────────────────────────────────
app.get('/api/v1/portal/me', async (req, res) => {
  const session = getSession(req);
  if (!session) {
    return res.json({
      signed_in: false,
      ...OFFICIAL_ASSETS,
    });
  }
  const store = getStore();
  if (!session.deviceId) {
    const devId = getOrIssueDeviceId(req, res);
    if (store.sessions[session.sid]) {
      store.sessions[session.sid].deviceId = devId;
      saveStore(store);
    }
    const rCheck = session.role === 'reseller' ? store.resellers[session.login] : null;
    if (rCheck?.blocked_devices?.[devId]) {
      delete store.sessions[session.sid];
      saveStore(store);
      return res.json({ signed_in: false, ...OFFICIAL_ASSETS });
    }
  }

  let directEnabled = true;
  let walletEnabled = false;
  const vendorRec = session.role === 'vendor' ? store.vendors[session.login] : null;
  if (session.role === 'vendor') {
    // Jamais d'appel avec la clé principale pour un vendeur : on utilise la sienne
    directEnabled = false;
    const vKey = vendorRec?.api_key ? decryptVendorKey(vendorRec.login, vendorRec.api_key.enc) : null;
    if (vKey) {
      try {
        const acc = await getLiveGenyAccount(false, { tenant: vendorRec!.login, key: vKey });
        directEnabled = Boolean(acc.modes?.direct);
        walletEnabled = Boolean(acc.modes?.wallet);
      } catch {
        // valeurs par défaut si le fournisseur est injoignable
      }
    }
  } else if (session.role === 'reseller' && store.resellers[session.login]?.owner) {
    directEnabled = false;
    const oCtx = ctxForOwner(store.resellers[session.login].owner!);
    if (oCtx) {
      try {
        const acc = await getLiveGenyAccount(false, oCtx);
        directEnabled = Boolean(acc.modes?.direct);
        walletEnabled = Boolean(acc.modes?.wallet);
      } catch {
        // valeurs par défaut si le fournisseur est injoignable
      }
    }
  } else {
    try {
      const acc = await getLiveGenyAccount();
      directEnabled = Boolean(acc.modes?.direct);
      walletEnabled = Boolean(acc.modes?.wallet);
    } catch {
      // Keep defaults if transient network error
    }
  }

  const reseller = session.role === 'reseller' ? store.resellers[session.login] : null;
  const phonesLocked = reseller ? hasLockedPaymentPhones(reseller) : false;

  return res.json({
    signed_in: true,
    login: session.login,
    name: session.name,
    role: session.role,
    phones: reseller?.payment_phones
      ? {
          mtn: reseller.payment_phones.mtn || '',
          orange: reseller.payment_phones.orange || '',
          locked_at: reseller.payment_phones.locked_at || null,
        }
      : null,
    phones_required: session.role === 'reseller' ? !phonesLocked : false,
    modes: reseller
      ? {
          direct: directEnabled && reseller.modes.direct,
          wallet: walletEnabled && reseller.modes.wallet,
        }
      : { direct: directEnabled, wallet: walletEnabled },
    direct_enabled: directEnabled,
    wallet_enabled: walletEnabled,
    ...(session.role === 'vendor' ? { vendor_key_configured: Boolean(vendorRec?.api_key) } : {}),
    ...(reseller?.promoted && resellerLevel(store, reseller) <= 2 ? { promoted: true, level: resellerLevel(store, reseller) } : {}),
    ...(reseller && !reseller.promoted ? { level: resellerLevel(store, reseller) } : {}),
    // 08/12 : les revendeurs simples n'ont plus de gains ni de retraits dans Netpass (ils gagnent directement auprès de leurs clients)
    ...(reseller?.parent ? { parent_name: store.resellers[reseller.parent]?.name || reseller.parent } : {}),
    ...(reseller?.promoted
      ? { gains_enabled: true }
      : {}),
    ...OFFICIAL_ASSETS,
  });
});

app.post('/api/v1/portal/login', (req, res) => {
  const login = String(req.body?.login || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const ip = req.ip || 'unknown';
  const rateKey = `${ip}:${login}`;

  const rl = checkLoginRateLimit(rateKey);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    return res.status(429).json({
      error: 'Trop de tentatives pour cet identifiant. Réessayez dans 15 minutes.',
      code: 'rate_limited',
    });
  }

  if (!login || !password) {
    return res.status(400).json({ error: 'Indiquez votre identifiant et votre mot de passe.' });
  }

  const store = getStore();
  let role: SessionRole | null = null;
  let displayName = login;

  if (login === ADMIN_LOGIN && ADMIN_PASSWORD_HASH && verifyPassword(password, ADMIN_PASSWORD_HASH)) {
    role = 'admin';
    displayName = ADMIN_LOGIN;
  } else if (store.resellers[login]) {
    const r = store.resellers[login];
    if (!r.enabled) {
      return res.status(403).json({ error: 'Ce compte revendeur est suspendu.' });
    }
    if (r.owner && !store.vendors[r.owner]?.enabled) {
      return res.status(403).json({ error: 'Le compte de votre vendeur est suspendu.' });
    }
    const gpl = r.parent ? store.resellers[r.parent]?.parent : undefined;
    if (
      (r.parent && !(store.resellers[r.parent]?.enabled && store.resellers[r.parent]?.promoted)) ||
      (gpl && !(store.resellers[gpl]?.enabled && store.resellers[gpl]?.promoted))
    ) {
      return res.status(403).json({ error: 'Le compte de votre revendeur principal est suspendu.' });
    }
    if (verifyPassword(password, r.password_hash)) {
      role = 'reseller';
      displayName = r.name;
      r.last_login_at = Math.floor(Date.now() / 1000);
    }
  } else if (store.vendors[login]) {
    const v = store.vendors[login];
    if (!v.enabled) {
      return res.status(403).json({ error: 'Ce compte vendeur est suspendu par l’administrateur.' });
    }
    if (verifyPassword(password, v.password_hash)) {
      role = 'vendor';
      displayName = v.name;
      v.last_login_at = Math.floor(Date.now() / 1000);
    }
  }

  if (!role) {
    recordLoginFailure(rateKey);
    return res.status(401).json({ error: 'Identifiant ou mot de passe incorrect.' });
  }

  const deviceId = getOrIssueDeviceId(req, res);
  if (role === 'reseller' && store.resellers[login]?.blocked_devices?.[deviceId]) {
    return res.status(403).json({
      error: 'L’accès de cet appareil à ce compte revendeur est suspendu par l’administrateur.',
      code: 'device_suspended',
    });
  }

  clearLoginFailure(rateKey);
  const sid = crypto.randomBytes(32).toString('hex');
  const ua = String(req.headers['user-agent'] || '');
  const devInfo = parseDeviceInfo(ua);
  const nowMs = Date.now();
  store.sessions[sid] = {
    login,
    name: displayName,
    role,
    expiresAt: nowMs + 7 * 24 * 60 * 60 * 1000,
    deviceId,
    deviceLabel: devInfo.label,
    deviceType: devInfo.type,
    ip: extractClientIp(req),
    userAgent: ua.slice(0, 220),
    createdAt: nowMs,
    lastSeenAt: nowMs,
  };
  saveStore(store);

  res.cookie('geny_session', sid, {
    httpOnly: true,
    secure: IS_PROD || req.secure || req.headers['x-forwarded-proto'] === 'https',
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  return res.json({ ok: true, login, name: displayName, role });
});

app.post('/api/v1/portal/logout', (req, res) => {
  const cookies = parseCookies(req);
  if (cookies.geny_session) {
    const store = getStore();
    delete store.sessions[cookies.geny_session];
    saveStore(store);
  }
  res.clearCookie('geny_session', { path: '/' });
  return res.json({ ok: true });
});

// ── Mon compte : chaque revendeur / vendeur peut changer son nom et son mot de passe ──
// L'identifiant (login) ne change jamais : il relie le compte à ses ventes.
function getOwnAccountRecord(store: StoreData, session: SessionRecord) {
  if (session.role === 'reseller') return store.resellers[session.login] || null;
  if (session.role === 'vendor') return store.vendors[session.login] || null;
  return null;
}

function cleanDisplayName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.replace(/[\u0000-\u001F\u007F<>]/g, '').replace(/\s+/g, ' ').trim();
  if (name.length < 2 || name.length > 60) return null;
  return name;
}

app.put('/api/v1/account/name', requireAuth, (req, res) => {
  const session: SessionRecord & { sid: string } = (req as any).session;
  const store = getStore();
  const rec = getOwnAccountRecord(store, session);
  if (!rec) {
    return res.status(403).json({ error: 'Le nom de ce compte ne se change pas ici.', code: 'forbidden' });
  }
  const name = cleanDisplayName(req.body?.name);
  if (!name) {
    return res.status(422).json({ error: 'Le nom doit faire entre 2 et 60 caractères.', code: 'invalid_name' });
  }
  rec.name = name;
  for (const s of Object.values(store.sessions)) {
    if (s.login === session.login && s.role === session.role) s.name = name;
  }
  saveStore(store);
  return res.json({ ok: true, name });
});

app.post('/api/v1/account/password', requireAuth, (req, res) => {
  const session: SessionRecord & { sid: string } = (req as any).session;
  const store = getStore();
  const rec = getOwnAccountRecord(store, session);
  if (!rec) {
    return res.status(403).json({ error: 'Le mot de passe de ce compte ne se change pas ici.', code: 'forbidden' });
  }
  const rateKey = `account:${req.ip || 'unknown'}:${session.login}`;
  const rl = checkLoginRateLimit(rateKey);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    return res.status(429).json({ error: 'Trop de tentatives. Réessayez dans 15 minutes.', code: 'rate_limited' });
  }
  const current = String(req.body?.current_password || '');
  const next = String(req.body?.new_password || '');
  if (!current || !verifyPassword(current, rec.password_hash)) {
    recordLoginFailure(rateKey);
    return res.status(401).json({ error: 'Mot de passe actuel incorrect.', code: 'wrong_password' });
  }
  if (next.length < 8 || next.length > 128) {
    return res.status(422).json({ error: 'Le nouveau mot de passe doit faire au moins 8 caractères.', code: 'weak_password' });
  }
  if (next === current) {
    return res.status(422).json({ error: 'Le nouveau mot de passe doit être différent de l’ancien.', code: 'same_password' });
  }
  clearLoginFailure(rateKey);
  rec.password_hash = hashPassword(next);
  // Déconnecte tous les autres appareils, garde la session actuelle
  let others = 0;
  for (const [sid, s] of Object.entries(store.sessions)) {
    if (s.login === session.login && sid !== session.sid) {
      delete store.sessions[sid];
      others++;
    }
  }
  saveStore(store, true);
  return res.json({ ok: true, other_sessions_closed: others });
});

// ── Tableau de bord et recherche des codes (vendeur, revendeur, revendeur promu) ──
// Mêmes règles partout : seules les ventes réussies comptent ; « gain » = ce que GAGNE la personne connectée.
function myGainOn(o: StoredOrder, session: SessionRecord): number {
  if (o.status !== 'succeeded') return 0;
  if (session.role === 'vendor' && o.maint_vendor) return 0; // vente d'entretien : la marge va à la plateforme
  if (session.role === 'reseller') return shareOf(o, session.login);
  return netMargin(o);
}
// Partage d'une vente, montré à la personne connectée (pour éviter les litiges) :
// vendeur/admin seulement : toutes les parts
function splitFor(store: StoreData, o: StoredOrder, session: SessionRecord) {
  if (o.status !== 'succeeded' || o.maint_vendor) return null;
  const nom = (l: string) => (l === session.login ? 'Moi' : store.resellers[l]?.name || `${l} (supprimé)`);
  const chaine: { qui: string; montant: number; role: string }[] = [];
  const pousse = (l: string | null | undefined, v: unknown) => {
    const m = Math.round(Number(v) || 0);
    if (l && m > 0) chaine.push({ qui: l, montant: m, role: !store.resellers[l] ? 'supprime' : store.resellers[l]?.promoted ? (store.resellers[l]?.parent ? 'sous-distributeur' : 'distributeur') : 'revendeur' });
  };
  pousse(o.reseller_login, o.reseller_share);
  pousse(o.upline, o.upline_share);
  pousse(o.upline2, o.upline2_share);
  const prix = Math.round(Number(o.customer_price) || 0);
  // Revendeurs et distributeurs : seulement leur gain (« Mon gain »), jamais le partage de la vente
  if (session.role === 'reseller') return null;
  const marge = Math.min(Math.round(Number(o.margin) || 0), prix);
  return {
    price: prix,
    lines: [
      ...chaine.map((c) => ({ label: nom(c.qui), role: c.role, amount: c.montant })),
      { label: 'Moi', role: 'moi', amount: netMargin(o) },
      { label: 'Geny', role: 'geny', amount: prix - marge },
    ],
  };
}
function dashboardOrders(store: StoreData, session: SessionRecord): StoredOrder[] {
  return Object.values(store.orders).filter(
    (o) => isOrderVisibleTo(o, session) && (session.role !== 'admin' || !o.tenant)
  );
}
const doualaDay = (t: number) => new Date((t + 3600) * 1000).toISOString().slice(0, 10);
// Cloisonnement : le vendeur (ou l'admin) ne voit le réseau d'un revendeur promu qu'en total, rangé sous le promu
function networkHidden(session: SessionRecord, o: StoredOrder): boolean {
  return (session.role === 'vendor' || session.role === 'admin') && Boolean(o.upline);
}
function sellerKey(session: SessionRecord, o: StoredOrder): string {
  return networkHidden(session, o) ? (o.upline2 || o.upline)! : o.reseller_login;
}

app.get('/api/v1/dashboard', requireAuth, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const orders = dashboardOrders(store, session);
  const nowSec = Math.floor(Date.now() / 1000);
  const days = [1, 7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const detail = req.query.detail === '1';
  const empty = () => ({ sales: 0, revenue: 0, gain: 0, pending: 0, failed: 0 });
  const periods = { today: empty(), d7: empty(), d30: empty(), all: empty() };
  const today = doualaDay(nowSec);
  const series = new Map<string, { date: string; sales: number; revenue: number; gain: number }>();
  for (let i = days - 1; i >= 0; i--) {
    const d = doualaDay(nowSec - i * 86400);
    series.set(d, { date: d, sales: 0, revenue: 0, gain: 0 });
  }
  const sinceN = nowSec - days * 86400;
  const byReseller = new Map<string, { login: string; sales: number; revenue: number; gain: number; last_sale_at: number; network?: boolean; via?: string }>();
  const byPlan = new Map<string, { plan_name: string; sales: number; revenue: number }>();
  for (const o of orders) {
    const t = o.created_at || nowSec;
    const ok = o.status === 'succeeded';
    const price = ok ? Math.round(Number(o.customer_price) || 0) : 0;
    const gain = myGainOn(o, session);
    const buckets: Array<keyof typeof periods> = ['all'];
    if (t >= nowSec - 30 * 86400) buckets.push('d30');
    if (t >= nowSec - 7 * 86400) buckets.push('d7');
    if (doualaDay(t) === today) buckets.push('today');
    for (const b of buckets) {
      const p = periods[b];
      if (ok) {
        p.sales++;
        p.revenue += price;
        p.gain += gain;
      } else if (o.status === 'pending') p.pending++;
      else p.failed++;
    }
    if (!ok) continue;
    const s = series.get(doualaDay(t));
    if (s) {
      s.sales++;
      s.revenue += price;
      s.gain += gain;
    }
    if (t >= sinceN) {
      // ?detail=1 (classement) : chaque revendeur à part, même ceux du réseau d'un distributeur
      const key = detail ? o.reseller_login : sellerKey(session, o);
      const r = byReseller.get(key) || { login: key, sales: 0, revenue: 0, gain: 0, last_sale_at: 0, ...(detail && o.upline ? { via: o.upline } : {}) };
      r.sales++;
      r.revenue += price;
      r.gain += gain;
      r.last_sale_at = Math.max(r.last_sale_at, t);
      if (!detail && networkHidden(session, o)) r.network = true;
      byReseller.set(key, r);
      const pl = byPlan.get(o.plan_name) || { plan_name: o.plan_name, sales: 0, revenue: 0 };
      pl.sales++;
      pl.revenue += price;
      byPlan.set(o.plan_name, pl);
    }
  }
  const nameOf = (login: string) =>
    login === session.login ? session.name || login : store.resellers[login]?.name || login;
  return res.json({
    days,
    periods,
    series: [...series.values()],
    resellers: [...byReseller.values()]
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 300)
      .map((r) => ({ ...r, name: nameOf(r.login), me: r.login === session.login, ...(r.via ? { via: r.via === session.login ? '' : nameOf(r.via) } : {}) })),
    plans: [...byPlan.values()].sort((a, b) => b.sales - a.sales).slice(0, 10),
  });
});

app.get('/api/v1/codes', requireAuth, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const nowSec = Math.floor(Date.now() / 1000);
  const q = String(req.query.q || '').trim().toLowerCase().slice(0, 60);
  const qDigits = q.replace(/\D/g, '');
  const qCode = q.replace(/[^a-z0-9]/g, '');
  const status = String(req.query.status || '');
  const days = Number(req.query.days) || 0;
  const reseller = String(req.query.reseller || '').trim().toLowerCase();
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const list = dashboardOrders(store, session)
    .filter((o) => {
      if (networkHidden(session, o)) return false;
      if (status === 'succeeded' && o.status !== 'succeeded') return false;
      if (status === 'pending' && o.status !== 'pending') return false;
      if (status === 'failed' && (o.status === 'succeeded' || o.status === 'pending')) return false;
      if (status === 'nocode' && !(o.status === 'succeeded' && !o.code)) return false;
      if (days > 0 && (o.created_at || 0) < nowSec - days * 86400) return false;
      if (reseller && o.reseller_login !== reseller) return false;
      if (!q) return true;
      const code = String(o.code || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const phone = String(o.customer?.phone || '');
      return (
        (qCode.length >= 3 && code.includes(qCode)) ||
        (qDigits.length >= 3 && phone.includes(qDigits.replace(/^(?:00)?237/, ''))) ||
        String(o.plan_name || '').toLowerCase().includes(q) ||
        o.reseller_login.includes(q) ||
        String(store.resellers[o.reseller_login]?.name || '').toLowerCase().includes(q) ||
        o.order_ref.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => b.created_at - a.created_at);
  return res.json({
    total: list.length,
    offset,
    orders: list.slice(offset, offset + limit).map((o) => ({
      order_ref: o.order_ref,
      reseller_login: o.reseller_login,
      reseller_name: o.reseller_login === session.login ? session.name || o.reseller_login : store.resellers[o.reseller_login]?.name || o.reseller_login,
      me: o.reseller_login === session.login,
      plan_name: o.plan_name,
      status: o.status,
      customer_price: o.customer_price,
      gain: myGainOn(o, session),
      split: splitFor(store, o, session),
      phone: o.customer?.phone || '',
      operator: o.customer?.operator || '',
      code: o.code,
      created_at: o.created_at,
      ...(o.channel === 'whatsapp' ? { channel: 'whatsapp' } : {}),
      ...(o.maint_vendor ? { maintenance: true } : {}),
    })),
  });
});

// ── 07/12 : toutes les transactions de MON réseau (ventes + retraits), sans cloisonnement interne ──
// Admin : son réseau (comptes sans vendeur). Vendeur : le sien. Les ventes des revendeurs des distributeurs sont incluses.
app.get(['/api/v1/portal/admin/transactions', '/api/v1/vendor/transactions'], requireAuth, requireWithdrawalManager, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const owner = managerOwner(req);
  const store = getStore();
  const nowSec = Math.floor(Date.now() / 1000);
  const q = String(req.query.q || '').trim().toLowerCase().slice(0, 60);
  const qDigits = q.replace(/\D/g, '').replace(/^(?:00)?237/, '');
  const qCode = q.replace(/[^a-z0-9]/g, '');
  const type = String(req.query.type || '');
  const status = String(req.query.status || '');
  const who = String(req.query.who || '').trim().toLowerCase();
  const days = Number(req.query.days) || 0;
  const jour = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
  const from = jour(req.query.from);
  const to = jour(req.query.to);
  const exporter = req.query.export === '1';
  const limit = exporter ? 10000 : Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const offset = exporter ? 0 : Math.max(0, Number(req.query.offset) || 0);
  const nom = (l: string | null | undefined) => (!l ? '' : l === session.login ? 'Moi' : store.resellers[l]?.name || `${l} (supprimé)`);
  const dansPeriode = (t: number) => {
    if (days > 0 && t < nowSec - days * 86400) return false;
    const d = doualaDay(t);
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  };
  const etat = (s: string) => (s === 'succeeded' || s === 'paid' ? 'succeeded' : s === 'pending' || s === 'sending' ? 'pending' : 'failed');
  const okStatut = (s: string) => !status || etat(s) === status;
  type Ligne = {
    kind: 'vente' | 'retrait';
    ref: string;
    at: number;
    login: string;
    name: string;
    via: string;
    via_name: string;
    me: boolean;
    plan: string;
    phone: string;
    operator: string;
    code: string | null;
    amount: number;
    status: string;
    state: string;
    gain: number;
    channel?: string;
    split?: ReturnType<typeof splitFor>;
    note?: string;
  };
  const lignes: Ligne[] = [];
  if (type !== 'retraits') {
    for (const o of dashboardOrders(store, session)) {
      const t = o.created_at || 0;
      if (!dansPeriode(t) || !okStatut(o.status)) continue;
      if (who && o.reseller_login !== who && !inNetworkOf(o, who)) continue;
      if (q) {
        const code = String(o.code || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const phone = String(o.customer?.phone || '');
        const trouve =
          (qCode.length >= 3 && code.includes(qCode)) ||
          (qDigits.length >= 3 && phone.includes(qDigits)) ||
          String(o.plan_name || '').toLowerCase().includes(q) ||
          o.reseller_login.includes(q) ||
          String(store.resellers[o.reseller_login]?.name || '').toLowerCase().includes(q) ||
          Boolean(o.upline && (o.upline.includes(q) || String(store.resellers[o.upline]?.name || '').toLowerCase().includes(q))) ||
          o.order_ref.toLowerCase().includes(q);
        if (!trouve) continue;
      }
      const via = o.upline || ''; // celui juste au-dessus (distributeur ou sous-distributeur)
      lignes.push({
        kind: 'vente',
        ref: o.order_ref,
        at: t,
        login: o.reseller_login,
        name: nom(o.reseller_login),
        via,
        via_name: nom(via),
        me: o.reseller_login === session.login,
        plan: o.plan_name,
        phone: o.customer?.phone || '',
        operator: o.customer?.operator || '',
        code: o.code,
        amount: Math.round(Number(o.customer_price) || 0),
        status: o.status,
        state: etat(o.status),
        gain: myGainOn(o, session),
        ...(o.channel === 'whatsapp' ? { channel: 'whatsapp' } : {}),
      });
    }
  }
  if (type !== 'ventes') {
    for (const w of Object.values(store.withdrawals || {})) {
      if ((w.owner || null) !== owner) continue;
      const t = w.created_at || 0;
      if (!dansPeriode(t) || !okStatut(w.status)) continue;
      if (who && w.reseller !== who) continue;
      if (q) {
        const trouve =
          (qDigits.length >= 3 && String(w.phone || '').includes(qDigits)) ||
          w.reseller.includes(q) ||
          String(store.resellers[w.reseller]?.name || '').toLowerCase().includes(q) ||
          w.id.toLowerCase().includes(q);
        if (!trouve) continue;
      }
      const via = store.resellers[w.reseller]?.parent || '';
      lignes.push({
        kind: 'retrait',
        ref: w.id,
        at: t,
        login: w.reseller,
        name: nom(w.reseller),
        via,
        via_name: nom(via),
        me: false,
        plan: 'Retrait de gains',
        phone: w.phone || '',
        operator: w.operator || '',
        code: null,
        amount: Math.round(Number(w.amount) || 0),
        status: w.status,
        state: etat(w.status),
        gain: 0,
        note: w.last_failure || w.note || '',
      });
    }
  }
  lignes.sort((a, b) => b.at - a.at);
  const totaux = { ventes: 0, ventes_reussies: 0, encaisse: 0, mes_gains: 0, retraits: 0, retraits_payes: 0, montant_retire: 0 };
  for (const l of lignes) {
    if (l.kind === 'vente') {
      totaux.ventes++;
      if (l.state === 'succeeded') {
        totaux.ventes_reussies++;
        totaux.encaisse += l.amount;
        totaux.mes_gains += l.gain;
      }
    } else {
      totaux.retraits++;
      if (l.state === 'succeeded') {
        totaux.retraits_payes++;
        totaux.montant_retire += l.amount;
      }
    }
  }
  const personnes = Object.values(store.resellers)
    .filter((r) => (r.owner || null) === owner)
    .map((r) => ({ login: r.login, name: r.name || r.login, distributeur: Boolean(r.promoted), chez: r.parent ? nom(r.parent) : '' }))
    .sort((a, b) => Number(b.distributeur) - Number(a.distributeur) || a.name.localeCompare(b.name, 'fr'));
  // Partage de la vente : seulement pour les lignes affichées (pas pour le PDF)
  const rows = lignes.slice(offset, offset + limit).map((l) => (l.kind === 'vente' && !exporter && store.orders[l.ref] ? { ...l, split: splitFor(store, store.orders[l.ref], session) } : l));
  return res.json({ total: lignes.length, offset, totaux, rows, personnes });
});

// ── Netpass 2027 : appareils connectés sur un code vendu (Geny POST /codes/lookup) ──
app.post('/api/v1/codes/devices', requireAuth, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const ref = String(req.body?.order_ref || '').slice(0, 64);
  const store = getStore();
  const o = dashboardOrders(store, session).find((x) => x.order_ref === ref); // vendeur/admin : aussi les ventes des revendeurs de ses distributeurs
  if (!o || !o.code) return res.status(404).json({ error: 'Code introuvable.', code: 'not_found' });
  const ctx = o.tenant ? ctxForOwner(o.tenant) : MAIN_CTX;
  if (!ctx?.key) return res.status(409).json({ error: 'Clé API indisponible pour ce code.', code: 'key_missing' });
  try {
    const etat = await appareilsDuCode(
      async (route, corps) => (await callGenyApi(route, 'POST', corps, 15000, ctx.key)).data,
      ctx.tenant || '',
      o.code
    );
    return res.json({ available: true, ...etat });
  } catch (err: any) {
    // Code expiré, désactivé ou jamais activé : Geny ne donne pas d'appareils
    return res.json({ available: false, message: err.message || 'Information indisponible pour ce code.', code: err.code || 'unavailable' });
  }
});

// ── Mes prix et mes gains (revendeur) ──
const MIN_WITHDRAWAL = 500;
const MAX_WITHDRAWAL = 50_000;

app.get('/api/v1/account/prices', requireAuth, resolveApiCtx, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const me = session.role === 'reseller' ? store.resellers[session.login] : null;
  if (!me && session.role !== 'vendor' && session.role !== 'admin') return res.status(403).json({ error: 'Accès refusé.', code: 'forbidden' });
  if (!me) {
    // Vendeur ou admin : il paie le prix Geny, il choisit son prix client
    try {
      const payload = await getLiveGenyPlans(false, (req as any).api);
      const plans = (payload?.data || [])
        .filter((p: any) => !(p.free || p.wholesale_price === 0))
        .map((p: any) => {
          const { def, minP, maxP } = planBounds(p);
          const base = Math.round(Number(p.wholesale_price) || 0);
          const mien = sellerOwnPrice(store, session, p);
          const sell = mien ?? def;
          return { id: p.id, name: p.name, min: minP, max: maxP, base, price: sell, gain: Math.max(0, sell - base), mine: mien !== null, usual: def, editable: true };
        });
      return res.json({ plans, seller: true });
    } catch {
      return res.status(502).json({ error: 'Catalogue momentanément indisponible, réessayez.', code: 'upstream_unavailable' });
    }
  }
  try {
    const payload = await getLiveGenyPlans(false, (req as any).api);
    const plans = (payload?.data || [])
      .filter((p: any) => !(p.free || p.wholesale_price === 0))
      .map((p: any) => {
        const { minP, maxP } = planBounds(p);
        const base = resellerBasePrice(store, me, p);
        const sell = resellerPlanPrice(store, me, p);
        return {
          id: p.id,
          name: p.name,
          min: Math.max(minP, base),
          max: maxP,
          base,
          price: sell,
          gain: Math.max(0, sell - base),
          mine: ownSellPrice(me, p) !== null,
          usual: resellerPlanPrice(store, { ...me, own_prices: {} }, p),
          editable: true,
        };
      });
    return res.json({ plans, distributor: Boolean(me.promoted) });
  } catch (err: any) {
    return res.status(502).json({ error: 'Catalogue momentanément indisponible, réessayez.', code: 'upstream_unavailable' });
  }
});

app.put('/api/v1/account/prices', requireAuth, resolveApiCtx, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const me = session.role === 'reseller' ? store.resellers[session.login] : null;
  const botRec = myBotRecord(store, session);
  if (!me && (!botRec || (session.role !== 'vendor' && session.role !== 'admin'))) return res.status(403).json({ error: 'Accès refusé.', code: 'forbidden' });
  // 07/12 : distributeurs ET revendeurs simples fixent leur prix client (jamais sous ce qu'ils paient)
  const raw = req.body?.own_prices ?? req.body?.custom_prices;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return res.status(400).json({ error: 'Prix manquants.' });
  }
  let livePlans: any[] = [];
  try {
    livePlans = (await getLiveGenyPlans(false, (req as any).api))?.data || [];
  } catch {
    return res.status(502).json({ error: 'Catalogue momentanément indisponible, réessayez.', code: 'upstream_unavailable' });
  }
  // Forfaits envoyés : un prix = son prix ; vide = il reprend le prix habituel
  const editable: Record<string, any> = {};
  for (const p of livePlans) {
    if (Object.prototype.hasOwnProperty.call(raw, p.id)) editable[p.id] = raw[p.id];
  }
  const { prices, error } = await sanitizeCustomPrices(editable, (req as any).api, me ? (plan: any) => resellerBasePrice(store, me, plan) : null);
  if (error) return res.status(422).json({ error, code: 'invalid_custom_price' });
  if (!me) {
    // Vendeur / admin : ses prix sont ceux du bot (un seul prix, sur le site et dans le bot)
    const b = botRec!.get();
    const bp: Record<string, number> = { ...(b.prices || {}) };
    for (const k of Object.keys(editable)) delete bp[k];
    Object.assign(bp, prices);
    botRec!.set({ ...b, prices: bp });
    saveStore(store);
    return res.json({ ok: true });
  }
  // Son bot suit ce prix (on retire l'ancien prix du bot pour ces forfaits)
  if (me.bot?.prices) for (const k of Object.keys(editable)) delete me.bot.prices[k];
  const next: Record<string, number> = {};
  for (const [k, v] of Object.entries(me.own_prices || {})) {
    if (!Object.prototype.hasOwnProperty.call(editable, k)) next[k] = v;
  }
  Object.assign(next, prices);
  if (Object.keys(next).length) me.own_prices = next;
  else delete me.own_prices;
  saveStore(store);
  return res.json({ ok: true });
});

function withdrawalOut(store: StoreData, w: WithdrawalRecord) {
  return {
    ...w,
    reseller_name: store.resellers[w.reseller]?.name || w.reseller,
  };
}

app.get('/api/v1/account/earnings', requireAuth, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const me = session.role === 'reseller' ? store.resellers[session.login] : null;
  if (!me) return res.status(403).json({ error: 'Réservé aux revendeurs.', code: 'forbidden' });
  const withdrawals = Object.values(store.withdrawals || {})
    .filter((w) => w.reseller === me.login)
    .sort((a, b) => b.created_at - a.created_at)
    .slice(0, 50)
    .map((w) => withdrawalOut(store, w));
  const recent = Object.values(store.orders)
    .filter((o) => o.status === 'succeeded' && shareOf(o, me.login) > 0)
    .sort((a, b) => b.created_at - a.created_at)
    .slice(0, 20)
    .map((o) => ({
      order_ref: o.order_ref,
      plan_name: o.plan_name,
      created_at: o.created_at,
      customer_price: o.customer_price,
      gain: shareOf(o, me.login),
      from: o.reseller_login === me.login ? null : o.reseller_login,
    }));
  return res.json({
    ...resellerEarnings(store, me.login),
    distributor: Boolean(me.promoted),
    min_withdrawal: MIN_WITHDRAWAL,
    max_withdrawal: MAX_WITHDRAWAL,
    default_phone: me.payment_phones?.mtn || me.payment_phones?.orange || me.phone || '',
    withdrawals,
    recent,
  });
});

app.post('/api/v1/account/withdrawals', requireAuth, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const me = session.role === 'reseller' ? store.resellers[session.login] : null;
  if (!me) return res.status(403).json({ error: 'Réservé aux revendeurs.', code: 'forbidden' });
  if (!me.promoted) return res.status(403).json({ error: 'Les revendeurs simples ne retirent pas dans Netpass : votre bénéfice, vous le prenez directement auprès de vos clients.', code: 'simple_no_withdrawal' });
  const amount = Math.round(Number(req.body?.amount));
  const phone = normalizeCmPhone9(String(req.body?.phone || ''));
  if (!phone) {
    return res.status(422).json({ error: 'Numéro Mobile Money invalide (9 chiffres, commence par 6).', code: 'invalid_phone' });
  }
  const operator: 'mtn' | 'orange' | '' = matchesOperatorPrefix(phone, 'mtn') ? 'mtn' : matchesOperatorPrefix(phone, 'orange') ? 'orange' : '';
  if (!Number.isFinite(amount) || amount < MIN_WITHDRAWAL) {
    return res.status(422).json({ error: `Montant minimum : ${MIN_WITHDRAWAL} FCFA.`, code: 'amount_too_small' });
  }
  // Geny n'envoie pas plus de 50 000 F par retrait : au-delà, l'envoi échouait et mettait le vendeur en pause
  if (amount > MAX_WITHDRAWAL) {
    return res.status(422).json({ error: `Montant maximum : ${MAX_WITHDRAWAL.toLocaleString('fr-FR')} FCFA par retrait. Faites plusieurs retraits.`, code: 'amount_too_large' });
  }
  if (!store.withdrawals) store.withdrawals = {};
  if (Object.values(store.withdrawals).some((w) => w.reseller === me.login && (w.status === 'pending' || w.status === 'sending'))) {
    return res.status(409).json({ error: 'Vous avez déjà une demande en attente. Attendez qu’elle soit traitée.', code: 'already_pending' });
  }
  const bal = resellerEarnings(store, me.login);
  if (amount > bal.available) {
    return res.status(422).json({ error: `Solde insuffisant : ${bal.available} FCFA disponibles.`, code: 'insufficient_balance' });
  }
  const id = `RET-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const w: WithdrawalRecord = {
    id,
    reseller: me.login,
    owner: me.owner || null,
    amount,
    phone,
    operator,
    status: 'pending',
    created_at: Math.floor(Date.now() / 1000),
    decided_at: null,
    decided_by: null,
    note: '',
  };
  store.withdrawals[id] = w;
  saveStore(store, true);
  // Envoi direct par l'API Geny (POST /payouts), sans confirmation de personne :
  // revendeur d'un vendeur → compte Geny du vendeur ; distributeur de l'admin → compte de l'admin s'il a sa clé de retrait
  const auto = Boolean(w.owner || payoutKeyFor(null));
  if (auto) {
    await sendPayout(w, 'auto');
  }
  return res.status(201).json({ ok: true, auto, withdrawal: withdrawalOut(getStore(), w) });
});

app.post('/api/v1/account/withdrawals/:id/cancel', requireAuth, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const w = store.withdrawals?.[String(req.params.id)];
  if (!w || session.role !== 'reseller' || w.reseller !== session.login) return res.status(404).json({ error: 'Demande introuvable.' });
  if (w.status !== 'pending') return res.status(409).json({ error: 'Cette demande est déjà traitée.', code: 'not_pending' });
  w.status = 'cancelled';
  w.decided_at = Math.floor(Date.now() / 1000);
  w.decided_by = session.login;
  saveStore(store, true);
  return res.json({ ok: true });
});

// ── Retraits : le vendeur (ou l'admin) voit les demandes de ses revendeurs, paie à la main puis valide ──
function requireWithdrawalManager(req: express.Request, res: express.Response, next: express.NextFunction) {
  const session: SessionRecord | undefined = (req as any).session;
  const url = req.originalUrl;
  if (url.startsWith('/api/v1/portal/admin/') && session?.role === 'admin') (req as any).owner = null;
  else if (url.startsWith('/api/v1/vendor/') && session?.role === 'vendor') (req as any).owner = session.login;
  else return res.status(403).json({ error: 'Accès réservé.', code: 'forbidden' });
  next();
}

app.get(['/api/v1/portal/admin/withdrawals', '/api/v1/vendor/withdrawals'], requireAuth, requireWithdrawalManager, async (req, res) => {
  const owner = managerOwner(req);
  // Envois en cours : on relit leur état chez Geny avant d'afficher
  const sending = Object.values(getStore().withdrawals || {}).filter((w) => w.status === 'sending' && (w.owner || null) === owner);
  if (sending.length) await Promise.all(sending.slice(0, 5).map((w) => refreshPayout(w)));
  const store = getStore();
  const list = Object.values(store.withdrawals || {})
    .filter((w) => (w.owner || null) === owner)
    .sort((a, b) => (a.status === 'pending' || a.status === 'sending' ? 0 : 1) - (b.status === 'pending' || b.status === 'sending' ? 0 : 1) || b.created_at - a.created_at)
    .slice(0, 200)
    .map((w) => ({ ...withdrawalOut(store, w), available: resellerEarnings(store, w.reseller).available }));
  const balances = Object.values(store.resellers)
    .filter((r) => (r.owner || null) === owner)
    .map((r) => ({ login: r.login, name: r.name, ...resellerEarnings(store, r.login) }))
    .filter((b) => b.earned > 0 || b.pending > 0);
  return res.json({
    withdrawals: list,
    balances,
    total_owed: balances.reduce((s, b) => s + b.available + b.pending, 0),
    payout: payoutKeyView(getPayoutKeyRecord(owner)),
  });
});

// 06/12 : les sous-distributeurs n'existent plus. Au démarrage, chaque sous-distributeur (et chaque revendeur
// d'un sous-distributeur) devient revendeur direct de son vendeur. Les ventes passées et leurs parts ne changent pas :
// un gain pas encore retiré reste retirable (page Argent). Sans effet une fois fait.
// 07/12 « prix selon le rang » : les prix déjà fixés pour UNE personne (différents du prix général) deviennent
// des « prix pour lui » que « Prix pour tous » n'écrase plus. Rien ne change dans les prix appliqués aujourd'hui.
// Une seule fois par compte (specific_prices présent = déjà fait).
// 08/12 : bilan au démarrage des revendeurs simples qui avaient encore des gains non retirés (plus de retrait pour eux)
function bilanGainsSimples() {
  try {
    const store = getStore();
    let n = 0;
    let total = 0;
    const qui: string[] = [];
    for (const r of Object.values(store.resellers)) {
      if (r.promoted) continue;
      const e = resellerEarnings(store, r.login);
      const reste = e.available + e.pending;
      if (reste <= 0) continue;
      n++;
      total += reste;
      if (qui.length < 15) qui.push(`${r.login}=${reste}`);
    }
    console.log(`[prix] règle du 08/12 : ${n} revendeurs simples avaient encore ${total} F de gains non retirés${qui.length ? ` (${qui.join(', ')}${n > qui.length ? '…' : ''})` : ''}`);
  } catch (e: any) {
    console.warn('[prix] bilan gains simples impossible :', e?.message || e);
  }
}
function prixSelonRang() {
  const store = getStore();
  let comptes = 0;
  let prix = 0;
  let vus = 0;
  for (const r of Object.values(store.resellers)) {
    if (r.specific_prices) continue;
    vus++;
    const g = store.priceGrids?.[`${r.owner || ''}|${r.parent || ''}`];
    const com = store.commissions?.[r.owner || ''];
    // Distributeur dont le prix a été fixé AVANT la commission : ce prix est ignoré aujourd'hui, on le laisse tel quel
    const ignoreParCommission = Boolean(r.promoted && !r.parent && com && (r.base_set_at || 0) < (com.updated_at || 0));
    const spec: Record<string, number> = {};
    if (!ignoreParCommission) {
      for (const [k, v] of Object.entries(r.base_prices || {})) {
        if (typeof v !== 'number') continue;
        if (!g || g.base_prices[k] !== v) {
          spec[k] = v;
          delete r.base_prices![k];
        }
      }
      if (r.base_prices && !Object.keys(r.base_prices).length) delete r.base_prices;
    }
    r.specific_prices = spec;
    if (Object.keys(spec).length) {
      comptes++;
      prix += Object.keys(spec).length;
    }
  }
  if (!vus) return;
  saveStore(store, true);
  console.log(`[prix] ${comptes} comptes avec des prix rien qu'à eux (${prix} prix) gardés à part du prix général`);
}
function plusDeSousDistributeurs() {
  const store = getStore();
  const niveau = new Map(Object.values(store.resellers).map((r) => [r.login, resellerLevel(store, r)]));
  let sous = 0;
  let enDessous = 0;
  for (const r of Object.values(store.resellers)) {
    const n = niveau.get(r.login);
    if (!r.parent || n === 1) continue;
    // Réseau de l'admin : ses distributeurs gardent leurs sous-distributeurs (06/12 soir)
    if (!r.owner) continue;
    if (n === 3) {
      // revendeur d'un sous-distributeur (3e génération)
      delete r.parent;
      enDessous++;
    } else if (r.promoted) {
      // sous-distributeur (2e génération, promu)
      delete r.parent;
      r.promoted = false;
      sous++;
    }
  }
  if (!sous && !enDessous) return;
  saveStore(store, true);
  console.log(`[reseau] ${sous} sous-distributeurs et ${enDessous} de leurs revendeurs passés revendeurs directs du vendeur`);
}

// ── « Mon argent » du vendeur / de l'admin : gagné, déjà retiré, reste (relevé des gains chez Geny) ──
// Le relevé est lu page par page une première fois, puis seulement les nouveaux mouvements (cache 2 min).
type ReleveGains = { ids: Set<number>; margin: number; payout: number; release: number; transfer: number; other: number; balance: number; partial: boolean; at: number };
const relevesGains = new Map<string, ReleveGains>();
const relevesEnCours = new Map<string, Promise<ReleveGains>>();
async function lireReleveGains(ctx: ApiCtx): Promise<ReleveGains> {
  const k = ctx.tenant || '';
  const old = relevesGains.get(k);
  if (old && Date.now() - old.at < 120_000) return old;
  const running = relevesEnCours.get(k);
  if (running) return running;
  const p = (async () => {
    const r: ReleveGains = old
      ? { ...old, ids: new Set(old.ids) }
      : { ids: new Set(), margin: 0, payout: 0, release: 0, transfer: 0, other: 0, balance: 0, partial: false, at: 0 };
    let after = '';
    let balance: number | null = null;
    let pages = 0;
    for (;;) {
      const q = new URLSearchParams({ account: 'earnings', limit: '100' });
      if (after) q.set('starting_after', after);
      const { data } = await callGenyApi(`/ledger?${q.toString()}`, 'GET', undefined, 15_000, ctx.key);
      if (balance === null && typeof data?.balance === 'number') balance = data.balance;
      const rows: any[] = Array.isArray(data?.data) ? data.data : [];
      let nouveaux = 0;
      for (const m of rows) {
        const id = Number(m?.id);
        if (!Number.isFinite(id) || r.ids.has(id)) continue;
        r.ids.add(id);
        nouveaux++;
        const a = Number(m.amount) || 0;
        if (m.kind === 'margin') r.margin += a;
        else if (m.kind === 'payout') r.payout += -a;
        else if (m.kind === 'payout_release') r.release += a;
        else if (m.kind === 'transfer') r.transfer += -a;
        else r.other += a;
      }
      pages++;
      if (!data?.has_more || !rows.length || (old && nouveaux === 0)) break;
      if (pages >= 120) {
        r.partial = true;
        break;
      }
      after = String(rows[rows.length - 1].id);
    }
    if (balance !== null) r.balance = balance;
    r.at = Date.now();
    relevesGains.set(k, r);
    return r;
  })().finally(() => relevesEnCours.delete(k));
  relevesEnCours.set(k, p);
  return p;
}

app.get(['/api/v1/portal/admin/mon-argent', '/api/v1/vendor/mon-argent'], requireAuth, requireWithdrawalManager, async (req, res) => {
  const owner = managerOwner(req);
  const ctx = owner ? ctxForOwner(owner) : MAIN_CTX.key ? MAIN_CTX : null;
  if (!ctx) return res.status(409).json({ error: 'Enregistrez d’abord votre clé API.', code: 'vendor_key_missing' });
  let rel: ReleveGains;
  try {
    rel = await lireReleveGains(ctx);
  } catch (err: any) {
    return res.status(502).json({ error: 'Geny ne répond pas pour le moment. Réessayez dans un instant.', code: 'geny_unavailable' });
  }
  const store = getStore();
  // Ce que le vendeur a versé à son réseau, et ce qu'il lui doit encore
  let verse = 0;
  let verseParGeny = 0;
  for (const w of Object.values(store.withdrawals || {})) {
    if ((w.owner || null) !== owner || w.status !== 'paid') continue;
    verse += w.amount;
    if (w.payout) verseParGeny += w.amount;
  }
  const gains = new Map<string, number>();
  let maPart = 0;
  for (const o of Object.values(store.orders)) {
    if (o.status !== 'succeeded' || (o.tenant || null) !== owner || o.maint_vendor) continue;
    maPart += netMargin(o);
    for (const l of new Set([o.reseller_login, o.upline, o.upline2])) {
      if (!l) continue;
      const s = shareOf(o, l);
      if (s) gains.set(l, (gains.get(l) || 0) + s);
    }
  }
  const sorties = new Map<string, number>();
  for (const w of Object.values(store.withdrawals || {})) {
    if ((w.owner || null) !== owner || w.status === 'rejected' || w.status === 'cancelled') continue;
    sorties.set(w.reseller, (sorties.get(w.reseller) || 0) + w.amount);
  }
  let du = 0;
  for (const [login, g] of gains) du += Math.max(0, g - (sorties.get(login) || 0));
  for (const w of Object.values(store.withdrawals || {})) {
    if ((w.owner || null) === owner && (w.status === 'pending' || w.status === 'sending')) du += w.amount;
  }
  const retireTotal = Math.max(0, rel.payout - rel.release) + rel.transfer;
  return res.json({
    gagne: rel.margin + Math.max(0, rel.other),
    retire: retireTotal,
    reste: rel.balance,
    // détails
    retire_par_moi: Math.max(0, retireTotal - verseParGeny),
    verse_reseau: verse,
    verse_reseau_par_geny: verseParGeny,
    du_reseau: du,
    libre: Math.max(0, rel.balance - du),
    ma_part: maPart,
    partiel: rel.partial,
    mis_a_jour: Math.floor(rel.at / 1000),
  });
});

// ── Historique des comptes (revendeur et vendeur) : chaque vente et chaque retrait, avec le solde ──
type LedgerEntry = {
  kind: 'sale' | 'withdrawal';
  at: number;
  ref: string;
  plan_name?: string;
  price?: number;
  base?: number;
  cost?: number;
  gain: number;
  from?: string | null;
  status?: string;
  amount?: number;
  delta: number;
  balance: number;
};
// Période choisie dans « Mon argent » / « Mon compte » : aujourd'hui (heure de Douala), 7 jours, 30 jours ou tout
type Period = 'day' | 'week' | 'month' | 'all';
function periodOf(q: any): Period {
  const p = String(q || '');
  return p === 'day' || p === 'week' || p === 'month' ? p : 'all';
}
function periodStart(p: Period): number {
  const now = Math.floor(Date.now() / 1000);
  if (p === 'day') return Math.floor((now + 3600) / 86400) * 86400 - 3600;
  if (p === 'week') return now - 7 * 86400;
  if (p === 'month') return now - 30 * 86400;
  return 0;
}
function resellerLedger(store: StoreData, login: string): LedgerEntry[] {
  const list: LedgerEntry[] = [];
  for (const o of Object.values(store.orders)) {
    if (o.status !== 'succeeded' || o.mode !== 'direct' || !(o.customer_price > 0)) continue;
    if (o.reseller_login === login) {
      const g = Math.round(Number(o.reseller_share) || 0);
      list.push({ kind: 'sale', at: o.created_at, ref: o.order_ref, plan_name: o.plan_name, price: o.customer_price, base: o.customer_price - g, gain: g, from: null, delta: g, balance: 0 });
    }
    if (o.upline === login) {
      const g = Math.round(Number(o.upline_share) || 0);
      const subBase = o.customer_price - Math.round(Number(o.reseller_share) || 0);
      list.push({ kind: 'sale', at: o.created_at, ref: o.order_ref, plan_name: o.plan_name, price: subBase, base: subBase - g, gain: g, from: o.reseller_login, delta: g, balance: 0 });
    }
    if (o.upline2 === login) {
      const g = Math.round(Number(o.upline2_share) || 0);
      const midBase = o.customer_price - Math.round(Number(o.reseller_share) || 0) - Math.round(Number(o.upline_share) || 0);
      list.push({ kind: 'sale', at: o.created_at, ref: o.order_ref, plan_name: o.plan_name, price: midBase, base: midBase - g, gain: g, from: o.reseller_login, delta: g, balance: 0 });
    }
  }
  for (const w of Object.values(store.withdrawals || {})) {
    if (w.reseller !== login) continue;
    const counts = w.status === 'paid' || w.status === 'pending' || w.status === 'sending';
    list.push({ kind: 'withdrawal', at: w.created_at, ref: w.id, status: w.status, amount: w.amount, gain: 0, delta: counts ? -w.amount : 0, balance: 0 });
  }
  list.sort((a, b) => a.at - b.at);
  let bal = 0;
  for (const e of list) {
    bal += e.delta;
    e.balance = Math.max(0, bal);
  }
  return list.reverse();
}

app.get('/api/v1/account/ledger', requireAuth, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const me = session.role === 'reseller' ? store.resellers[session.login] : null;
  if (!me) return res.status(403).json({ error: 'Réservé aux revendeurs.', code: 'forbidden' });
  const period = periodOf(req.query.period);
  const since = periodStart(period);
  const entries = resellerLedger(store, me.login).filter((e) => e.at >= since);
  const zero = entries.filter((e) => e.kind === 'sale' && e.gain === 0 && !e.from).length;
  const sales = entries.filter((e) => e.kind === 'sale');
  const summary = {
    sales: sales.length,
    earned: sales.reduce((s, e) => s + e.gain, 0),
    withdrawn: entries.filter((e) => e.kind === 'withdrawal' && e.status === 'paid').reduce((s, e) => s + (e.amount || 0), 0),
  };
  return res.json({ ...resellerEarnings(store, me.login), period, summary, zero_gain_sales: zero, entries: entries.slice(0, 200) });
});

// Compte du vendeur (ou de l'admin) : ce que rapportent les ventes, la part des revendeurs, ce qui leur est dû et payé
app.get(['/api/v1/portal/admin/account', '/api/v1/vendor/account'], requireAuth, requireWithdrawalManager, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const owner = managerOwner(req);
  const store = getStore();
  const period = periodOf(req.query.period);
  const since = periodStart(period);
  const totals = { sales: 0, revenue: 0, cost: 0, margin: 0, resellers_part: 0, my_part: 0, owed: 0, paid_out: 0, maintenance_sales: 0, maintenance_amount: 0 };
  const entries: Array<Record<string, any>> = [];
  for (const o of Object.values(store.orders)) {
    if (o.status !== 'succeeded' || o.created_at < since) continue;
    // Vente d'entretien d'un de mes revendeurs : affichée, mais la marge va à la plateforme
    if (owner && o.maint_vendor === owner) {
      totals.maintenance_sales++;
      totals.maintenance_amount += netMargin(o);
      entries.push({
        kind: 'sale',
        maintenance: true,
        at: o.created_at,
        ref: o.order_ref,
        plan_name: o.plan_name,
        seller: sellerKey(session, o),
        network: false,
        price: o.customer_price,
        cost: o.mode === 'direct' ? o.wholesale_price : 0,
        resellers_part: 0,
        platform: netMargin(o),
        gain: 0,
      });
      continue;
    }
    if ((o.tenant || null) !== owner) continue;
    if (o.maint_vendor) {
      totals.maintenance_sales++;
      totals.maintenance_amount += netMargin(o);
    }
    const part = Math.round(Number(o.reseller_share) || 0) + Math.round(Number(o.upline_share) || 0) + Math.round(Number(o.upline2_share) || 0);
    const mine = netMargin(o);
    totals.sales++;
    totals.revenue += o.customer_price || 0;
    totals.cost += o.mode === 'direct' ? o.wholesale_price || 0 : 0;
    totals.margin += Math.round(Number(o.margin) || 0);
    totals.resellers_part += part;
    totals.my_part += mine;
    entries.push({
      kind: 'sale',
      at: o.created_at,
      ref: o.order_ref,
      plan_name: o.plan_name,
      seller: o.reseller_login === session.login ? null : sellerKey(session, o),
      network: networkHidden(session, o),
      price: o.customer_price,
      cost: o.mode === 'direct' ? o.wholesale_price : 0,
      resellers_part: part,
      gain: mine,
      ...(o.maint_vendor ? { maintenance: true } : {}),
    });
  }
  const balances = new Map<string, { login: string; name: string; earned: number; paid: number; pending: number; available: number; network: boolean }>();
  for (const r of Object.values(store.resellers)) {
    if ((r.owner || null) !== owner) continue;
    const key = r.parent && store.resellers[r.parent] ? r.parent : r.login;
    const e = resellerEarnings(store, r.login);
    const b = balances.get(key) || { login: key, name: store.resellers[key]?.name || key, earned: 0, paid: 0, pending: 0, available: 0, network: false };
    b.earned += e.earned;
    b.paid += e.paid;
    b.pending += e.pending;
    b.available += e.available;
    if (key !== r.login) b.network = true;
    balances.set(key, b);
  }
  for (const w of Object.values(store.withdrawals || {})) {
    if ((w.owner || null) !== owner || w.status !== 'paid' || (w.decided_at || w.created_at) < since) continue;
    totals.paid_out += w.amount;
    entries.push({ kind: 'payout', at: w.decided_at || w.created_at, ref: w.id, seller: w.reseller, network: Boolean(store.resellers[w.reseller]?.parent), amount: w.amount, gain: 0 });
  }
  const list = [...balances.values()].filter((b) => b.earned > 0 || b.pending > 0).sort((a, b) => b.available + b.pending - (a.available + a.pending));
  totals.owed = list.reduce((s, b) => s + b.available + b.pending, 0);
  entries.sort((a, b) => b.at - a.at);
  const m = maintenanceSettings(store);
  return res.json({ period, totals, balances: list, entries: entries.slice(0, 200), maintenance: { enabled: m.enabled, every: MAINT_EVERY } });
});

// Admin : activer / couper la vente d'entretien (1 sur 3)
app.post('/api/v1/portal/admin/maintenance', requireAuth, requireAdmin, (req, res) => {
  const store = getStore();
  const m = maintenanceSettings(store);
  const on = req.body?.enabled === true;
  if (on && !m.enabled) m.since = Math.floor(Date.now() / 1000);
  m.enabled = on;
  saveStore(store, true);
  return res.json({ enabled: m.enabled, every: MAINT_EVERY });
});

app.post(
  ['/api/v1/portal/admin/withdrawals/:id/:action', '/api/v1/vendor/withdrawals/:id/:action'],
  requireAuth,
  requireWithdrawalManager,
  (req, res) => {
    const session: SessionRecord = (req as any).session;
    const store = getStore();
    const action = String(req.params.action);
    if (action !== 'paid' && action !== 'reject' && action !== 'send') return res.status(404).json({ error: 'Action inconnue.' });
    const w = store.withdrawals?.[String(req.params.id)];
    if (!w || (w.owner || null) !== managerOwner(req)) return res.status(404).json({ error: 'Demande introuvable.' });
    if (w.status !== 'pending') return res.status(409).json({ error: w.status === 'sending' ? 'Envoi déjà en cours par Geny.' : 'Cette demande est déjà traitée.', code: 'not_pending' });
    if (action === 'send') return void startPayout(req, res, w, session.login);
    if (session.role === 'vendor') {
      return res.status(403).json({ error: 'Les retraits de vos revendeurs sont payés automatiquement par Geny. Seul l’admin peut marquer une demande payée ou refusée.', code: 'auto_only' });
    }
    w.status = action === 'paid' ? 'paid' : 'rejected';
    w.decided_at = Math.floor(Date.now() / 1000);
    w.decided_by = session.login;
    w.note = String(req.body?.note || '').replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 160);
    saveStore(store, true);
    return res.json({ ok: true, withdrawal: withdrawalOut(store, w) });
  }
);

// ── Retraits envoyés automatiquement par Geny (POST /payouts, clé de retrait gk_pay_…) ──
// Les frais de l'opérateur sont déduits par Geny du montant : le revendeur reçoit « sent ».
const SERVER_PUBLIC_IP = (process.env.NETPASS_SERVER_IP || '189.105.41.9').trim();
const PAYOUT_KEY_PATTERN = /^gk_pay_(live|test)_[A-Za-z0-9_-]{16,96}$/;
const payoutVaultLogin = (owner: string | null) => owner || '__admin__';
function getPayoutKeyRecord(owner: string | null): PayoutKeyRecord | null {
  const store = getStore();
  return (owner ? store.vendors[owner]?.payout_key : store.adminPayoutKey) || null;
}
function payoutKeyFor(owner: string | null): string | null {
  const rec = getPayoutKeyRecord(owner);
  return rec ? decryptVendorKey(payoutVaultLogin(owner), rec.enc, 'payout') : null;
}
function payoutKeyView(rec: PayoutKeyRecord | null) {
  const base = { vault_ready: Boolean(NETPASS_MASTER_KEY), server_ip: SERVER_PUBLIC_IP };
  if (!rec) return { configured: false as const, ...base };
  return { configured: true as const, last4: rec.last4, mode: rec.mode, check: rec.check, added_at: rec.added_at, ...base };
}
async function checkPayoutKey(plain: string): Promise<string> {
  try {
    await callGenyApi('/payouts?limit=1', 'GET', undefined, 12_000, plain);
    return 'ok';
  } catch (err: any) {
    if (err?.status === 401 || err?.code === 'invalid_api_key' || err?.code === 'wrong_key_type') return 'invalid';
    const map: Record<string, string> = {
      payout_api_disabled: 'disabled',
      payout_ip_required: 'ip_required',
      payout_ip_pending: 'ip_pending',
      ip_not_allowed: 'ip_not_allowed',
    };
    return map[err?.code] || 'unverified';
  }
}
function payoutErrorMessage(err: any): string {
  const m: Record<string, string> = {
    payout_api_disabled: 'Geny n’a pas encore activé les retraits par API pour votre compte. Contactez Geny.',
    payout_ip_required: 'Ajoutez l’adresse IP du serveur dans Geny (Paramètres → Adresses IP de retrait).',
    payout_ip_pending: 'Les adresses IP de retrait ont changé il y a moins d’1 heure chez Geny. Réessayez plus tard.',
    ip_not_allowed: 'L’adresse IP du serveur n’est pas dans vos adresses IP de retrait chez Geny.',
    wrong_key_type: 'Ce n’est pas une clé de retrait (gk_pay_…).',
    invalid_api_key: 'Geny refuse la clé de retrait. Enregistrez-en une nouvelle.',
    insufficient_balance: 'Vos gains chez Geny sont insuffisants pour ce retrait.',
    amount_out_of_range: 'Montant hors des limites de Geny pour un retrait.',
    daily_cap_reached: 'Plafond de retraits du jour atteint chez Geny. Réessayez demain.',
    phone_cap_reached: 'Ce numéro a déjà reçu son nombre de retraits du jour.',
    payout_unavailable: 'Retraits Mobile Money momentanément indisponibles chez Geny. Réessayez plus tard.',
    rate_limited: 'Trop de demandes chez Geny. Réessayez dans un instant.',
  };
  return m[err?.code] || String(err?.message || 'Geny a refusé l’envoi.').slice(0, 200);
}
function applyPayout(store: StoreData, w: WithdrawalRecord, data: any) {
  if (!w.payout || !data) return;
  const nowSec = Math.floor(Date.now() / 1000);
  w.payout.status = String(data.status || w.payout.status);
  w.payout.sent = typeof data.sent === 'number' ? data.sent : w.payout.sent;
  w.payout.fee = typeof data.fee === 'number' ? data.fee : w.payout.fee;
  w.payout.reference = String(data.reference || w.payout.reference || '');
  w.payout.checked_at = nowSec;
  if (w.status !== 'sending') return;
  if (data.status === 'succeeded') {
    w.status = 'paid';
    w.decided_at = nowSec;
    w.decided_by = w.payout.by;
    w.last_failure = undefined;
    const sent = w.payout.sent ?? w.amount;
    w.note = `Envoyé par Geny : ${sent} F reçus${w.payout.fee ? ` (frais ${w.payout.fee} F)` : ''}`;
  } else if (data.status === 'failed') {
    // Geny a rendu le montant sur les gains : la demande redevient « en attente »
    w.status = 'pending';
    w.last_failure = String(data.failure?.message || 'L’envoi a échoué chez l’opérateur.').slice(0, 200);
    w.payout = null;
  }
  saveStore(store, true);
}
function payoutBody(w: WithdrawalRecord) {
  return { payout_ref: w.payout!.ref, amount: w.amount, phone: w.phone, customer_ref: w.reseller };
}
type PayoutOutcome = { ok: boolean; pending_check?: boolean; error?: string; code?: string; status?: number };
async function sendPayout(w: WithdrawalRecord, by: string): Promise<PayoutOutcome> {
  const owner = w.owner || null;
  const key = payoutKeyFor(owner);
  if (!key) {
    w.last_failure = owner
      ? 'Le vendeur n’a pas de clé de retrait Geny : le paiement automatique est impossible.'
      : 'Le paiement automatique n’est pas configuré : ajoutez votre clé de retrait Geny.';
    saveStore(getStore(), true);
    return { ok: false, error: 'Le paiement automatique n’est pas configuré : ajoutez votre clé de retrait Geny.', code: 'payout_not_configured', status: 409 };
  }
  const store = getStore();
  const nowSec = Math.floor(Date.now() / 1000);
  const attempt = Object.values(store.withdrawals || {}).length; // simple compteur pour un payout_ref unique
  const ref = `${w.id}-${Date.now().toString(36).toUpperCase()}${attempt % 10}`.slice(0, 60);
  w.status = 'sending';
  w.last_failure = undefined;
  w.payout = { ref, status: 'creating', sent: null, fee: null, reference: '', started_at: nowSec, checked_at: nowSec, by };
  saveStore(store, true); // enregistré AVANT l'appel (doc Geny)
  try {
    const { data } = await callGenyApi('/payouts', 'POST', payoutBody(w), 20_000, key);
    applyPayout(getStore(), w, data);
    return { ok: true };
  } catch (err: any) {
    const uncertain = err?.isNetworkOrTimeout || (err?.status >= 500 && err?.code !== 'payout_unavailable');
    // Réponse incertaine : on garde « en cours », la vérification automatique relira le retrait
    if (uncertain) return { ok: true, pending_check: true };
    w.status = 'pending';
    w.payout = null;
    w.last_failure = payoutErrorMessage(err);
    saveStore(getStore(), true);
    return { ok: false, error: w.last_failure, code: err?.code || 'payout_error', status: err?.status && err.status < 500 ? err.status : 503 };
  }
}
async function startPayout(req: express.Request, res: express.Response, w: WithdrawalRecord, by: string) {
  const r = await sendPayout(w, by);
  if (r.ok) return res.status(r.pending_check ? 202 : 200).json({ ok: true, ...(r.pending_check ? { pending_check: true } : {}), withdrawal: withdrawalOut(getStore(), w) });
  return res.status(r.status || 503).json({ error: r.error, code: r.code });
}

// ── Protection des revendeurs : un vendeur qui ne paie pas ses revendeurs est mis en pause ──
// Pause = au moins une demande de retrait d'un de ses revendeurs reste « en attente » (l'envoi automatique a échoué).
function vendorDebt(store: StoreData, vendor: string) {
  const list = Object.values(store.withdrawals || {}).filter((w) => w.owner === vendor && w.status === 'pending');
  const owed = list.reduce((s, w) => s + w.amount, 0);
  const last = list.sort((a, b) => b.created_at - a.created_at)[0];
  return { count: list.length, owed, reason: last?.last_failure || '', since: list.length ? Math.min(...list.map((w) => w.created_at)) : 0 };
}
function vendorPaused(store: StoreData, vendor: string | null | undefined) {
  if (!vendor) return null;
  const d = vendorDebt(store, vendor);
  if (!d.count) return null;
  const lift = store.pauseLifts?.[vendor] || 0;
  if (lift > Date.now() / 1000) return null;
  return d;
}
function pauseMessage(store: StoreData, vendor: string, forVendor: boolean): string {
  const d = vendorDebt(store, vendor);
  return forVendor
    ? `Vos ventes sont en pause : vous devez ${d.owed.toLocaleString('fr-FR')} F à vos revendeurs et le paiement automatique a échoué. Réglez le problème puis cliquez « Réessayer » dans Mon compte.`
    : 'Les ventes sont en pause : votre vendeur doit d’abord payer les retraits de ses revendeurs. Réessayez plus tard.';
}
// Réessai automatique des retraits bloqués des vendeurs (toutes les 30 minutes)
let autoRetrying = false;
async function retryVendorPayouts() {
  if (autoRetrying) return;
  autoRetrying = true;
  try {
    for (const w of Object.values(getStore().withdrawals || {})) {
      if (w.status === 'pending' && payoutKeyFor(w.owner || null)) await sendPayout(w, 'auto');
    }
  } finally {
    autoRetrying = false;
  }
}
async function refreshPayout(w: WithdrawalRecord) {
  if (w.status !== 'sending' || !w.payout) return;
  const key = payoutKeyFor(w.owner || null);
  if (!key) return;
  try {
    const { data } = await callGenyApi(`/payouts/${encodeURIComponent(w.payout.ref)}`, 'GET', undefined, 12_000, key);
    applyPayout(getStore(), w, data);
  } catch (err: any) {
    if (err?.code === 'payout_not_found' && Date.now() / 1000 - w.payout.started_at > 20) {
      // La création n'est jamais arrivée : on renvoie EXACTEMENT la même requête (même payout_ref)
      try {
        const { data } = await callGenyApi('/payouts', 'POST', payoutBody(w), 20_000, key);
        applyPayout(getStore(), w, data);
      } catch (e2: any) {
        if (!(e2?.isNetworkOrTimeout || e2?.status >= 500)) {
          w.status = 'pending';
          w.payout = null;
          w.last_failure = payoutErrorMessage(e2);
          saveStore(getStore(), true);
        }
      }
    }
  }
}
let payoutsChecking = false;
async function reconcilePayouts() {
  if (payoutsChecking) return;
  payoutsChecking = true;
  try {
    for (const w of Object.values(getStore().withdrawals || {})) {
      if (w.status === 'sending') await refreshPayout(w);
    }
  } finally {
    payoutsChecking = false;
  }
}
function payoutEvent(owner: string | null, obj: any) {
  const ref = String(obj?.payout_ref || '');
  if (!ref) return;
  const w = Object.values(getStore().withdrawals || {}).find((x) => x.payout?.ref === ref && (x.owner || null) === owner);
  if (w) void refreshPayout(w);
}

// État de pause du vendeur connecté, et bouton « Réessayer » (renvoie tous les retraits bloqués)
function pauseView(store: StoreData, vendor: string) {
  const d = vendorDebt(store, vendor);
  const lift = store.pauseLifts?.[vendor] || 0;
  return { paused: Boolean(vendorPaused(store, vendor)), owed: d.owed, count: d.count, reason: d.reason, since: d.since, lifted_until: lift > Date.now() / 1000 ? lift : null };
}
app.get('/api/v1/vendor/pause', requireAuth, requireWithdrawalManager, (req, res) => {
  const owner = managerOwner(req)!;
  return res.json(pauseView(getStore(), owner));
});
app.post('/api/v1/vendor/withdrawals-retry', requireAuth, requireWithdrawalManager, async (req, res) => {
  const owner = managerOwner(req)!;
  const rl = checkLoginRateLimit(`retry:${owner}`);
  if (!rl.allowed) return res.status(429).json({ error: 'Patientez un instant avant de réessayer.', code: 'rate_limited' });
  recordLoginFailure(`retry:${owner}`);
  for (const w of Object.values(getStore().withdrawals || {})) {
    if (w.owner === owner && w.status === 'pending') await sendPayout(w, owner);
  }
  return res.json(pauseView(getStore(), owner));
});

// Admin : vendeurs qui doivent de l'argent à leurs revendeurs, levée de pause et arbitrage
app.get('/api/v1/portal/admin/vendor-debts', requireAuth, requireAdmin, (req, res) => {
  const store = getStore();
  const out = Object.values(store.vendors)
    .map((v) => {
      const list = Object.values(store.withdrawals || {})
        .filter((w) => w.owner === v.login && (w.status === 'pending' || w.status === 'sending'))
        .sort((a, b) => a.created_at - b.created_at)
        .map((w) => ({ id: w.id, reseller: w.reseller, reseller_name: store.resellers[w.reseller]?.name || w.reseller, amount: w.amount, phone: w.phone, status: w.status, created_at: w.created_at, last_failure: w.last_failure || '' }));
      return { login: v.login, name: v.name, payout_configured: Boolean(v.payout_key), ...pauseView(store, v.login), withdrawals: list };
    })
    .filter((v) => v.withdrawals.length > 0);
  return res.json({ vendors: out });
});
app.post('/api/v1/portal/admin/vendors/:login/lift-pause', requireAuth, requireAdmin, (req, res) => {
  const store = getStore();
  const login = String(req.params.login || '').toLowerCase();
  if (!store.vendors[login]) return res.status(404).json({ error: 'Vendeur introuvable.' });
  const hours = Math.max(0, Math.min(72, Math.round(Number(req.body?.hours) || 0)));
  if (!store.pauseLifts) store.pauseLifts = {};
  if (hours) store.pauseLifts[login] = Math.floor(Date.now() / 1000) + hours * 3600;
  else delete store.pauseLifts[login];
  saveStore(store, true);
  return res.json({ ok: true, ...pauseView(store, login) });
});
app.post('/api/v1/portal/admin/vendor-withdrawals/:id/:action', requireAuth, requireAdmin, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const action = String(req.params.action);
  if (action !== 'paid' && action !== 'reject') return res.status(404).json({ error: 'Action inconnue.' });
  const w = store.withdrawals?.[String(req.params.id)];
  if (!w || !w.owner) return res.status(404).json({ error: 'Demande introuvable.' });
  if (w.status !== 'pending') return res.status(409).json({ error: 'Cette demande n’est plus en attente.', code: 'not_pending' });
  w.status = action === 'paid' ? 'paid' : 'rejected';
  w.decided_at = Math.floor(Date.now() / 1000);
  w.decided_by = session.login;
  w.note = String(req.body?.note || '').replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 160) || (action === 'paid' ? 'Payé (vérifié par l’admin)' : 'Refusé par l’admin');
  saveStore(store, true);
  return res.json({ ok: true });
});

app.get(['/api/v1/portal/admin/payout-key', '/api/v1/vendor/payout-key'], requireAuth, requireWithdrawalManager, (req, res) => {
  return res.json(payoutKeyView(getPayoutKeyRecord(managerOwner(req))));
});

app.put(['/api/v1/portal/admin/payout-key', '/api/v1/vendor/payout-key'], requireAuth, requireWithdrawalManager, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const owner = managerOwner(req);
  if (!NETPASS_MASTER_KEY) {
    return res.status(503).json({ error: 'Le coffre des clés n’est pas activé sur le serveur.', code: 'vault_not_ready' });
  }
  const plain = String(req.body?.payout_key || '').trim();
  const password = String(req.body?.password || '');
  const rlKey = `payout-key:${session.login}`;
  const rl = checkLoginRateLimit(rlKey);
  if (!rl.allowed) return res.status(429).json({ error: `Trop d’essais. Réessayez dans ${Math.ceil(rl.retryAfterSec / 60)} min.`, code: 'rate_limited' });
  const hash = owner ? getStore().vendors[owner]?.password_hash : ADMIN_PASSWORD_HASH;
  if (!hash || !verifyPassword(password, hash)) {
    recordLoginFailure(rlKey);
    return res.status(401).json({ error: 'Mot de passe incorrect.', code: 'wrong_password' });
  }
  clearLoginFailure(rlKey);
  const m = PAYOUT_KEY_PATTERN.exec(plain);
  if (!m) return res.status(400).json({ error: 'Format invalide : une clé de retrait commence par gk_pay_live_ ou gk_pay_test_.', code: 'bad_key_format' });
  const check = await checkPayoutKey(plain);
  if (check === 'invalid') return res.status(400).json({ error: 'Geny refuse cette clé de retrait. Vérifiez-la et réessayez.', code: 'key_rejected' });
  const store = getStore();
  const rec: PayoutKeyRecord = {
    enc: encryptVendorKey(payoutVaultLogin(owner), plain, 'payout'),
    last4: plain.slice(-4),
    mode: m[1] === 'live' ? 'live' : 'test',
    added_at: Math.floor(Date.now() / 1000),
    check,
  };
  if (owner) {
    const v = store.vendors[owner];
    if (!v) return res.status(404).json({ error: 'Compte vendeur introuvable.' });
    v.payout_key = rec;
  } else store.adminPayoutKey = rec;
  saveStore(store, true);
  return res.json({ ok: true, ...payoutKeyView(rec) });
});

app.post(['/api/v1/portal/admin/payout-key/check', '/api/v1/vendor/payout-key/check'], requireAuth, requireWithdrawalManager, async (req, res) => {
  const owner = managerOwner(req);
  const key = payoutKeyFor(owner);
  const rec = getPayoutKeyRecord(owner);
  if (!key || !rec) return res.status(404).json({ error: 'Aucune clé de retrait enregistrée.' });
  rec.check = await checkPayoutKey(key);
  saveStore(getStore(), true);
  return res.json({ ok: true, ...payoutKeyView(rec) });
});

app.delete(['/api/v1/portal/admin/payout-key', '/api/v1/vendor/payout-key'], requireAuth, requireWithdrawalManager, (req, res) => {
  const owner = managerOwner(req);
  const store = getStore();
  if (owner) {
    if (store.vendors[owner]) store.vendors[owner].payout_key = null;
  } else store.adminPayoutKey = null;
  saveStore(store, true);
  return res.json({ ok: true, configured: false });
});

app.post('/api/v1/portal/register', (_req, res) => {
  return res.status(403).json({
    error: 'L’inscription publique est désactivée. Seul l’administrateur peut créer un compte revendeur.',
    code: 'forbidden',
  });
});

// First-login immutable payment phone registration for sub-resellers
app.post('/api/v1/portal/phones', requireAuth, (req, res) => {
  const session: SessionRecord = (req as any).session;
  if (session.role !== 'reseller') {
    return res.json({ ok: true, phones: null, phones_required: false });
  }

  const store = getStore();
  const rec = store.resellers[session.login];
  if (!rec) {
    return res.status(404).json({ error: 'Compte revendeur introuvable.', code: 'not_found' });
  }

  if (hasLockedPaymentPhones(rec)) {
    return res.status(403).json({
      error: 'Vos numéros de paiement sont déjà enregistrés et verrouillés sur ce compte. Contactez l’administrateur principal pour toute modification.',
      code: 'phones_locked',
    });
  }

  const result = validateAndSanitizePaymentPhones(
    store,
    session.login,
    req.body?.mtn,
    req.body?.orange,
    false
  );
  if (result.error || !result.phones) {
    return res.status(result.status || 400).json({
      error: result.error || 'Numéros de paiement invalides.',
      code: result.code || 'invalid_phones',
    });
  }

  rec.payment_phones = result.phones;
  saveStore(store);

  return res.json({
    ok: true,
    phones: {
      mtn: rec.payment_phones.mtn || '',
      orange: rec.payment_phones.orange || '',
      locked_at: rec.payment_phones.locked_at || null,
    },
    phones_required: false,
  });
});

// Netpass 2027 : le revendeur / distributeur change lui-même ses numéros de paiement
// (mot de passe exigé, une fois tous les 7 jours, son responsable est prévenu)
const DELAI_CHANGEMENT_NUMEROS = 7 * 86400;
app.post('/api/v1/portal/phones/change', requireAuth, (req, res) => {
  const session: SessionRecord = (req as any).session;
  if (session.role !== 'reseller') {
    return res.status(403).json({ error: 'Réservé aux revendeurs et distributeurs.', code: 'forbidden' });
  }
  const store = getStore();
  const rec = store.resellers[session.login];
  if (!rec) return res.status(404).json({ error: 'Compte introuvable.', code: 'not_found' });
  if (!verifyPassword(String(req.body?.password || ''), rec.password_hash)) {
    return res.status(403).json({ error: 'Mot de passe incorrect.', code: 'invalid_password' });
  }
  const now = Math.floor(Date.now() / 1000);
  const last = rec.payment_phones?.changed_at || 0;
  if (last && now - last < DELAI_CHANGEMENT_NUMEROS) {
    const quand = new Date((last + DELAI_CHANGEMENT_NUMEROS) * 1000).toLocaleDateString('fr-FR', { timeZone: 'Africa/Douala', day: '2-digit', month: '2-digit' });
    return res.status(429).json({ error: `Vous avez déjà changé vos numéros récemment. Vous pourrez les changer de nouveau à partir du ${quand}, ou demandez à votre responsable.`, code: 'too_soon' });
  }
  const result = validateAndSanitizePaymentPhones(store, session.login, req.body?.mtn, req.body?.orange, false);
  if (result.error || !result.phones) {
    return res.status(result.status || 400).json({ error: result.error || 'Numéros invalides.', code: result.code || 'invalid_phones' });
  }
  const old = rec.payment_phones || {};
  if ((old.mtn || '') === (result.phones.mtn || '') && (old.orange || '') === (result.phones.orange || '')) {
    return res.status(400).json({ error: 'Ce sont déjà vos numéros actuels.', code: 'unchanged' });
  }
  const history = [...(old.history || []), ...(old.mtn || old.orange ? [{ mtn: old.mtn, orange: old.orange, until: now }] : [])].slice(-5);
  rec.payment_phones = { mtn: result.phones.mtn, orange: result.phones.orange, locked_at: old.locked_at || now, changed_at: now, history };
  saveStore(store);
  return res.json({
    ok: true,
    phones: { mtn: rec.payment_phones.mtn || '', orange: rec.payment_phones.orange || '', locked_at: rec.payment_phones.locked_at || null },
    phones_required: false,
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. SHOP CATALOG, ORDERS, OTP, CODE LOOKUP (Authenticated Resellers & Admin)
// ─────────────────────────────────────────────────────────────────────────────
app.get('/api/shop/catalog', requireAuth, resolveApiCtx, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const ctx: ApiCtx = (req as any).api;
  const force = req.query.refresh === '1';

  try {
    const [acc, plansPayload] = await Promise.all([
      getLiveGenyAccount(force, ctx),
      getLiveGenyPlans(force, ctx),
    ]);

    const store = getStore();
    const reseller = session.role === 'reseller' ? store.resellers[session.login] : null;
    const rawPlans: any[] = plansPayload.data || [];

    const plans = rawPlans.map((rp) => {
      const isFree = Boolean(rp.free) || rp.wholesale_price === 0;
      const defaultPrice = isFree
        ? 0
        : (rp.customer_price?.default ?? rp.public_price ?? rp.wholesale_price);

      let priceFcfa = defaultPrice;
      if (!isFree && reseller) priceFcfa = resellerPlanPrice(store, reseller, rp);
      else if (!isFree) priceFcfa = sellerOwnPrice(store, session, rp) ?? priceFcfa;

      const planOut: any = {
        id: rp.id,
        name: rp.name,
        quota_bytes: rp.quota_bytes ?? null,
        duration_value: rp.duration_value,
        duration_unit: rp.duration_unit,
        window: rp.window || null,
        device_limit: rp.device_limit || null,
        price_fcfa: priceFcfa,
        public_price: rp.public_price,
        customer_price: rp.customer_price || null,
        modes: rp.modes || [],
        free: isFree,
        featured: rp.name === 'Pass Semaine Max',
      };
      if (session.role === 'admin' || session.role === 'vendor') {
        planOut.wholesale_fcfa = rp.wholesale_price;
      } else {
        // 08/12 : un revendeur / distributeur ne voit que SON prix (pas le prix public ni la plage Geny)
        delete planOut.public_price;
        delete planOut.customer_price;
        if (!isFree) planOut.max_fcfa = planBounds(rp).maxP;
      }
      return planOut;
    });

    const effectiveDirect = Boolean(acc.modes?.direct) && (!reseller || reseller.modes.direct);
    const effectiveWallet = Boolean(acc.modes?.wallet) && (!reseller || reseller.modes.wallet);

    return res.json({
      source: 'live_api',
      livemode: Boolean(acc.livemode),
      direct_enabled: effectiveDirect,
      wallet_enabled: effectiveWallet,
      reseller_name: session.name,
      domain: siteHost(req),
      currency: acc.balances?.currency || 'XAF',
      plans,
      operators: plansPayload.operators || [],
      ...OFFICIAL_ASSETS,
    });
  } catch (err: any) {
    return res.status(err.status || 502).json({
      error: err.message || 'Impossible de charger le catalogue.',
      code: err.code || 'upstream_unavailable',
      request_id: err.request_id,
    });
  }
});

// List current reseller's orders (for "Mes codes")
app.get('/api/shop/orders', requireAuth, resolveApiCtx, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const list = Object.values(store.orders)
    .filter((o) => isOrderVisibleTo(o, session) && !(session.role === 'vendor' && o.upline) && (session.role !== 'admin' || o.reseller_login === session.login || req.query.scope === 'all'))
    .sort((a, b) => b.created_at - a.created_at)
    .slice(0, 100)
    .map((o) => ({
      order_ref: o.order_ref,
      reference: o.reference,
      reseller_login: o.reseller_login,
      plan_id: o.plan_id,
      plan_name: o.plan_name,
      mode: o.mode,
      status: o.status,
      final: o.final,
      currency: o.currency,
      customer_price: o.customer_price,
      wholesale_price: session.role === 'admin' || session.role === 'vendor' ? o.wholesale_price : undefined,
      margin: session.role === 'admin' || session.role === 'vendor' ? o.margin : undefined,
      upline_share: session.role === 'reseller' && inNetworkOf(o, session.login) ? shareOf(o, session.login) : undefined,
      customer: o.customer,
      code: o.code,
      code_kind: o.code_kind,
      code_balance: o.code_balance,
      failure: o.failure,
      failure_reason: o.failure_reason,
      created_at: o.created_at,
      updated_at: o.updated_at,
      code_at: o.code_at,
      order_token: o.order_token,
    }));

  return res.json({ orders: list });
});

// Create order via Geny Partner API
app.post('/api/shop/orders', requireAuth, resolveApiCtx, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  let ctx: ApiCtx = (req as any).api;
  const { plan_id, mode: requestedMode = 'direct', customer, topup_code } = req.body || {};
  if (ctx.tenant && vendorPaused(getStore(), ctx.tenant)) {
    return res.status(423).json({ error: pauseMessage(getStore(), ctx.tenant, session.role === 'vendor'), code: 'vendor_paused' });
  }

  if (!plan_id || typeof plan_id !== 'string') {
    return res.status(400).json({ error: 'Forfait invalide.', code: 'invalid_request', param: 'plan_id' });
  }

  let plansPayload: any;
  let accountPayload: any;
  try {
    [accountPayload, plansPayload] = await Promise.all([getLiveGenyAccount(false, ctx), getLiveGenyPlans(false, ctx)]);
  } catch (err: any) {
    return res.status(503).json({
      error: err.message || 'Service momentanément indisponible.',
      code: 'service_unavailable',
      request_id: err.request_id,
    });
  }

  let plan = (plansPayload.data || []).find((p: any) => p.id === plan_id);
  if (!plan) {
    return res.status(404).json({ error: 'Forfait introuvable dans votre catalogue.', code: 'plan_not_found' });
  }

  const store = getStore();
  const reseller = session.role === 'reseller' ? store.resellers[session.login] : null;
  const mode: 'direct' | 'wallet' = requestedMode === 'wallet' ? 'wallet' : 'direct';

  // Vente d'entretien : la 3e vente (6e, 9e…) d'un revendeur simple passe par le compte de la plateforme.
  // Même prix pour le revendeur ; la vente reste affichée chez son vendeur (« Entretien plateforme »).
  let maintVendor = '';
  if (
    ctx.tenant && reseller && isMaintReseller(reseller) && reseller.owner === ctx.tenant && mode === 'direct' &&
    !(Boolean(plan.free) || plan.wholesale_price === 0) && !(typeof topup_code === 'string' && topup_code.trim()) &&
    MAIN_CTX.key && maintenanceDue(store, reseller)
  ) {
    try {
      const [mAcc, mPlans] = await Promise.all([getLiveGenyAccount(false, MAIN_CTX), getLiveGenyPlans(false, MAIN_CTX)]);
      const mPlan = (mPlans?.data || []).find((p: any) => p.id === plan_id);
      if (mPlan && mAcc?.modes?.direct) {
        maintVendor = ctx.tenant;
        ctx = MAIN_CTX;
        accountPayload = mAcc;
        plan = mPlan;
      }
    } catch {
      // compte plateforme injoignable : vente normale chez le vendeur
    }
  }

  if (mode === 'direct' && (!accountPayload.modes?.direct || (reseller && !reseller.modes.direct))) {
    return res.status(403).json({ error: 'Le mode direct n’est pas activé pour ce compte.', code: 'mode_not_enabled' });
  }
  if (mode === 'wallet' && (!accountPayload.modes?.wallet || (reseller && !reseller.modes.wallet))) {
    return res.status(403).json({ error: 'Le mode prépayé (wallet) n’est pas activé.', code: 'mode_not_enabled' });
  }

  const isFree = Boolean(plan.free) || plan.wholesale_price === 0;

  // Validate customer phone & operator (required for paid direct Mobile Money orders; optional for free Pass Test)
  const rawPhone = String(customer?.phone || '').replace(/\s+/g, '');
  const digits = rawPhone.replace(/^\+/, '');
  if (digits) {
    if (!/^(?:(?:00)?237)?6\d{8}$/.test(digits)) {
      return res.status(400).json({
        error: 'Entrez un numéro camerounais valide à 9 chiffres commençant par 6.',
        code: 'invalid_phone',
        param: 'customer.phone',
      });
    }
  } else if (!isFree && mode === 'direct') {
    return res.status(400).json({
      error: 'Entrez un numéro camerounais valide à 9 chiffres commençant par 6.',
      code: 'invalid_phone',
      param: 'customer.phone',
    });
  }

  const op = String(customer?.operator || '').toLowerCase();
  if (!isFree && mode === 'direct' && op !== 'mtn' && op !== 'orange') {
    return res.status(400).json({
      error: 'Choisissez un opérateur valide (mtn ou orange).',
      code: 'invalid_operator',
      param: 'customer.operator',
    });
  }

  // Enforce exclusive locked payment phone numbers for sub-resellers on ALL paid plans
  if (!isFree && session.role === 'reseller') {
    if (!hasLockedPaymentPhones(reseller)) {
      return res.status(403).json({
        error: 'Vous devez d’abord enregistrer vos numéros de paiement autorisés sur votre compte.',
        code: 'phones_required',
      });
    }
    const normSubmitted = digits ? normalizeCmPhone9(digits) : null;
    if (mode === 'direct') {
      const allowedForOp = reseller?.payment_phones?.[op as 'mtn' | 'orange'] || '';
      if (!allowedForOp || !normSubmitted || normSubmitted !== allowedForOp) {
        return res.status(403).json({
          error: `Paiement refusé : vous devez sélectionner votre numéro ${op === 'mtn' ? 'MTN MoMo' : 'Orange Money'} verrouillé sur ce compte.`,
          code: 'phone_not_authorized',
        });
      }
    } else {
      const allowedList = [reseller?.payment_phones?.mtn, reseller?.payment_phones?.orange].filter(Boolean);
      if (!normSubmitted || !allowedList.includes(normSubmitted)) {
        return res.status(403).json({
          error: 'Paiement refusé : sélectionnez l’un de vos numéros verrouillés sur ce compte.',
          code: 'phone_not_authorized',
        });
      }
    }
  }

  // Determine authoritative customer_price within Geny range
  let finalCustomerPrice = isFree
    ? 0
    : (plan.customer_price?.default ?? plan.public_price ?? plan.wholesale_price);

  if (!isFree && mode === 'direct' && plan.customer_price) {
    const minP = Number(plan.customer_price.min);
    const maxP = Number(plan.customer_price.max);
    const prixVendeur = reseller ? null : sellerOwnPrice(store, session, plan);
    if (prixVendeur !== null) finalCustomerPrice = prixVendeur;
    if (reseller) {
      finalCustomerPrice = resellerPlanPrice(store, reseller, plan);
    } else if (typeof req.body?.customer_price === 'number') {
      const requestedPrice = Math.round(req.body.customer_price);
      if (requestedPrice >= minP && requestedPrice <= maxP) {
        finalCustomerPrice = requestedPrice;
      }
    }
  }

  // Generate unique order_ref (1..64 chars ^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$)
  const orderRef = `CMD-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const orderToken = signOrderToken(orderRef);
  const nowSec = Math.floor(Date.now() / 1000);

  const canonicalPhone = digits ? (normalizeCmPhone9(digits) || digits) : '';

  // Rule: Save order_ref locally BEFORE calling POST /orders (sync flush to prevent loss on crash)
  store.orders[orderRef] = {
    order_ref: orderRef,
    reference: orderRef,
    reseller_login: session.login,
    plan_id: plan.id,
    plan_name: plan.name,
    mode,
    status: 'pending',
    final: false,
    currency: accountPayload.balances?.currency || 'XAF',
    wholesale_price: Number(plan.wholesale_price || 0),
    customer_price: finalCustomerPrice,
    margin: mode === 'direct' && !isFree ? Math.max(0, finalCustomerPrice - Number(plan.wholesale_price || 0)) : 0,
    customer: {
      phone: canonicalPhone,
      operator: mode === 'direct' && !isFree ? op : '',
      name: customer?.name ? String(customer.name).slice(0, 80) : undefined,
    },
    payment: null,
    code: null,
    code_kind: null,
    code_balance: null,
    failure: null,
    created_at: nowSec,
    updated_at: nowSec,
    order_token: orderToken,
    ...(ctx.tenant ? { tenant: ctx.tenant } : {}),
    ...(maintVendor ? { maint_vendor: maintVendor } : {}),
    ...(reseller && mode === 'direct' && !isFree
      ? { reseller_share: 0 } // 08/12 : pas de gain sur son propre achat
      : {}),
    ...uplineFields(store, reseller, plan, finalCustomerPrice, mode === 'direct' && !isFree),
  };
  saveStore(store, true);

  // Strict Geny POST /orders body (never include unknown keys)
  const genyBody: any = {
    mode,
    order_ref: orderRef,
    plan_id: plan.id,
    customer_ref: session.login.replace(/[^A-Za-z0-9 ._-]/g, '').slice(0, 30),
  };
  if (canonicalPhone || customer?.name) {
    genyBody.customer = {};
    if (canonicalPhone) genyBody.customer.phone = canonicalPhone;
    if (mode === 'direct' && !isFree && (op === 'mtn' || op === 'orange')) {
      genyBody.customer.operator = op;
    }
    if (customer?.name) {
      genyBody.customer.name = String(customer.name).trim().slice(0, 80);
    }
  }
  if (mode === 'direct' && !isFree && plan.customer_price) {
    genyBody.customer_price = finalCustomerPrice;
  }
  if (topup_code && typeof topup_code === 'string' && topup_code.trim()) {
    genyBody.topup_code = topup_code.trim().replace(/^geny-/i, 'GENY-');
  }

  const syncOrderFromGenyResponse = (genyResp: any, reqId?: string) => {
    const st = getStore();
    const rec = st.orders[orderRef];
    if (rec) {
      rec.reference = genyResp.reference || orderRef;
      rec.status = genyResp.status || 'pending';
      rec.final = Boolean(genyResp.final);
      rec.wholesale_price = typeof genyResp.wholesale_price === 'number' ? genyResp.wholesale_price : rec.wholesale_price;
      rec.customer_price = typeof genyResp.customer_price === 'number' ? genyResp.customer_price : rec.customer_price;
      rec.margin = typeof genyResp.margin === 'number' ? genyResp.margin : rec.margin;
      rec.payment = genyResp.payment || null;
      rec.code = genyResp.code || null;
      rec.code_kind = genyResp.code_kind || null;
      rec.code_balance = genyResp.code_balance || null;
      rec.failure = genyResp.status === 'succeeded' ? null : (genyResp.failure || null);
      if (genyResp.status === 'succeeded') rec.failure_reason = undefined;
      rec.request_id = reqId;
      rec.updated_at = Math.floor(Date.now() / 1000);
      saveStore(st);
    }
  };

  try {
    const { data: genyResp, request_id, status: httpStatus } = await callGenyApi('/orders', 'POST', genyBody, 30_000, ctx.key);
    syncOrderFromGenyResponse(genyResp, request_id);

    return res.status(httpStatus === 200 ? 200 : 201).json({
      ...genyResp,
      ...(maintVendor ? { maintenance: true } : {}),
      plan_name: plan.name,
      order_ref: orderRef,
      order_token: orderToken,
      request_id,
    });
  } catch (err: any) {
    const st = getStore();
    const code = err.code || 'api_error';
    const status = err.status || 500;

    // 402 payment_refused consumes order_ref and includes failed order object
    if (status === 402 && code === 'payment_refused' && err.details?.order) {
      const failedOrd = err.details.order;
      const rec = st.orders[orderRef];
      if (rec) {
        rec.reference = failedOrd.reference || rec.reference;
        rec.status = 'failed';
        rec.final = Boolean(failedOrd.final);
        rec.failure = failedOrd.failure || { code: 'payment_refused', message: err.message };
        rec.failure_reason = err.message;
        rec.request_id = err.request_id;
        rec.updated_at = Math.floor(Date.now() / 1000);
        saveStore(st);
      }
      return res.status(402).json({
        error: err.message,
        code,
        request_id: err.request_id,
        order: {
          ...failedOrd,
          order_ref: orderRef,
          order_token: orderToken,
          plan_name: plan.name,
        },
      });
    }

    // 503 payment_unavailable / operator_unavailable: Geny guarantees nothing was requested -> order_ref stays free
    if (code === 'payment_unavailable' || code === 'operator_unavailable') {
      delete st.orders[orderRef];
      saveStore(st);
      return res.status(503).json({
        error: err.message || 'Service Mobile Money momentanément indisponible.',
        code,
        request_id: err.request_id,
      });
    }

    // Ambiguous network timeout / 5xx error: probe GET /orders/{order_ref} per Geny idempotency rule
    if (err.isNetworkOrTimeout || status >= 500) {
      try {
        await new Promise((r) => setTimeout(r, 600));
        const probe = await callGenyApi(`/orders/${encodeURIComponent(orderRef)}`, 'GET', undefined, 10_000, ctx.key);
        if (probe?.data?.order_ref) {
          syncOrderFromGenyResponse(probe.data, probe.request_id);
          return res.status(200).json({
            ...probe.data,
            plan_name: plan.name,
            order_ref: orderRef,
            order_token: orderToken,
            request_id: probe.request_id,
          });
        }
      } catch (probeErr: any) {
        if (probeErr?.status === 404) {
          // Confirmed Geny never created the order -> clean local placeholder
          delete st.orders[orderRef];
          saveStore(st);
        }
      }
    } else if (status < 500 && status !== 0) {
      // Validation / 4xx errors before payment prompt do NOT consume order_ref
      delete st.orders[orderRef];
      saveStore(st);
    }

    if (err.retry_after) res.setHeader('Retry-After', String(err.retry_after));
    return res.status(status >= 400 ? status : 502).json({
      error: err.message || 'Erreur lors de la création de la commande.',
      code,
      param: err.details?.param,
      request_id: err.request_id,
    });
  }
});

// Get authoritative order status (checks session ownership OR HMAC X-Order-Token)
app.get('/api/shop/orders/:order_ref', requireAuth, resolveApiCtx, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const orderRef = String(req.params.order_ref || '');
  const token = req.get('X-Order-Token');

  const store = getStore();
  const local = store.orders[orderRef];
  if (!local) {
    return res.status(404).json({ error: 'Commande introuvable.', code: 'order_not_found' });
  }

  // L'admin ne voit jamais le détail des ventes d'un vendeur
  const isOwner = isOrderVisibleTo(local, session);
  if (!isOwner && !verifyOrderToken(orderRef, token)) {
    return res.status(403).json({ error: 'Accès non autorisé à cette commande.', code: 'forbidden' });
  }
  const orderCtx = ctxForOrder(local);
  if (!orderCtx) return res.json(local);

  try {
    const { data: authOrder, request_id } = await callGenyApi(`/orders/${encodeURIComponent(orderRef)}`, 'GET', undefined, 12_000, orderCtx.key);
    const rec = store.orders[orderRef];
    if (rec) {
      // Never downgrade already-delivered succeeded order
      if (rec.status !== 'succeeded' || authOrder.status === 'succeeded' || authOrder.status === 'refunded') {
        rec.reference = authOrder.reference || rec.reference;
        rec.status = authOrder.status || rec.status;
        rec.final = Boolean(authOrder.final);
        rec.payment = authOrder.payment ?? rec.payment;
        rec.code = authOrder.code ?? rec.code;
        rec.code_kind = authOrder.code_kind ?? rec.code_kind;
        rec.code_balance = authOrder.code_balance ?? rec.code_balance;
        rec.margin = typeof authOrder.margin === 'number' ? authOrder.margin : rec.margin;
        if (authOrder.status === 'succeeded') {
          rec.failure = null;
          rec.failure_reason = undefined;
        } else {
          rec.failure = authOrder.failure ?? rec.failure;
          rec.failure_reason = authOrder.failure?.message || rec.failure_reason;
        }
        rec.updated_at = Math.floor(Date.now() / 1000);
        saveStore(store);
      }
    }
    return res.json({
      ...authOrder,
      plan_name: local.plan_name,
      order_ref: orderRef,
      order_token: local.order_token,
      request_id,
    });
  } catch (err: any) {
    // If Geny rate-limits polling or is temporarily unreachable, return last known state cleanly
    if (!err.status || err.isNetworkOrTimeout || err.status === 429 || err.status >= 500) {
      return res.json(local);
    }
    return res.status(err.status || 502).json({
      error: err.message,
      code: err.code || 'api_error',
      request_id: err.request_id,
    });
  }
});

// Submit OTP
app.post('/api/shop/orders/:order_ref/otp', requireAuth, resolveApiCtx, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const orderRef = String(req.params.order_ref || '');
  const otp = String(req.body?.otp || '').trim();
  const token = req.get('X-Order-Token');

  const store = getStore();
  const local = store.orders[orderRef];
  if (!local) {
    return res.status(404).json({ error: 'Commande introuvable.', code: 'order_not_found' });
  }

  const isOwner = isOrderVisibleTo(local, session);
  if (!isOwner && !verifyOrderToken(orderRef, token)) {
    return res.status(403).json({ error: 'Accès non autorisé.', code: 'forbidden' });
  }
  const orderCtx = ctxForOrder(local);
  if (!orderCtx) {
    return res.status(409).json({ error: 'La clé API de ce vendeur n’est plus disponible.', code: 'vendor_key_missing' });
  }

  if (!otp) {
    return res.status(400).json({ error: 'Code de confirmation requis.', code: 'invalid_otp' });
  }

  try {
    const { data: authOrder, request_id } = await callGenyApi(
      `/orders/${encodeURIComponent(orderRef)}/otp`,
      'POST',
      { otp },
      20_000,
      orderCtx.key
    );
    const rec = store.orders[orderRef];
    if (rec && (rec.status !== 'succeeded' || authOrder.status === 'succeeded' || authOrder.status === 'refunded')) {
      rec.status = authOrder.status || rec.status;
      rec.final = Boolean(authOrder.final);
      rec.payment = authOrder.payment ?? rec.payment;
      rec.code = authOrder.code ?? rec.code;
      rec.code_kind = authOrder.code_kind ?? rec.code_kind;
      rec.code_balance = authOrder.code_balance ?? rec.code_balance;
      if (authOrder.status === 'succeeded') {
        rec.failure = null;
        rec.failure_reason = undefined;
      } else {
        rec.failure = authOrder.failure ?? rec.failure;
        rec.failure_reason = authOrder.failure?.message || rec.failure_reason;
      }
      rec.updated_at = Math.floor(Date.now() / 1000);
      saveStore(store);
    }
    return res.json({
      ...authOrder,
      plan_name: local.plan_name,
      order_ref: orderRef,
      order_token: local.order_token,
      request_id,
    });
  } catch (err: any) {
    if (err.retry_after) res.setHeader('Retry-After', String(err.retry_after));
    return res.status(err.status || 400).json({
      error: err.message || 'Code OTP refusé.',
      code: err.code || 'invalid_otp',
      request_id: err.request_id,
    });
  }
});

// Code lookup via Geny Partner API
app.post('/api/shop/codes/lookup', requireAuth, resolveApiCtx, async (req, res) => {
  const code = String(req.body?.code || '').trim().replace(/^geny-/i, 'GENY-');
  if (!code) {
    return res.status(400).json({ error: 'Indiquez un code à vérifier.', code: 'invalid_request' });
  }
  try {
    const ctx: ApiCtx = (req as any).api;
    const { data, request_id } = await callGenyApi('/codes/lookup', 'POST', { code }, 15000, ctx.key);
    return res.json({ ...data, request_id });
  } catch (err: any) {
    return res.status(err.status || 422).json({
      error: err.message || 'Code non rechargeable.',
      code: err.code || 'topup_refused',
      request_id: err.request_id,
    });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. PORTAL ADMIN & RESELLER MANAGEMENT (/api/v1/portal/admin/* & /portal/api)
// ─────────────────────────────────────────────────────────────────────────────
app.get('/api/v1/portal/api', requireAuth, blockVendorOnMainKey, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();

  if (session.role !== 'admin') {
    const ownOrders = Object.values(store.orders)
      .filter((o) => o.reseller_login === session.login)
      .sort((a, b) => b.created_at - a.created_at);
    const succeeded = ownOrders.filter((o) => o.status === 'succeeded');
    return res.json({
      ok: true,
      role: 'reseller',
      name: session.name,
      login: session.login,
      stats: {
        total_orders: ownOrders.length,
        succeeded_orders: succeeded.length,
        revenue_fcfa: succeeded.reduce((acc, o) => acc + (o.customer_price || 0), 0),
      },
      orders: ownOrders.slice(0, 50).map((o) => ({
        order_ref: o.order_ref,
        reference: o.reference,
        plan_name: o.plan_name,
        mode: o.mode,
        status: o.status,
        customer: o.customer,
        customer_price: o.customer_price,
        code: o.code,
        created_at: o.created_at,
      })),
    });
  }

  try {
    const [accRes, plansRes, ordersRes, ledgerEarningsRes, ledgerWalletRes, eventsRes] = await Promise.all([
      callGenyApi('/account', 'GET'),
      callGenyApi('/plans', 'GET'),
      callGenyApi('/orders?limit=50', 'GET'),
      callGenyApi('/ledger?account=earnings&limit=50', 'GET'),
      callGenyApi('/ledger?account=wallet&limit=50', 'GET'),
      callGenyApi('/events?limit=30', 'GET'),
    ]);

    const enrichedOrders = (ordersRes.data.data || []).map((o: any) => {
      const found = store.orders[o.order_ref];
      const localRec = found && !found.tenant ? found : undefined;
      return {
        ...o,
        is_local: Boolean(localRec),
        reseller_login: localRec?.reseller_login || null,
      };
    });

    return res.json({
      ok: true,
      role: 'admin',
      partner_id: accRes.data.id,
      name: accRes.data.name,
      livemode: accRes.data.livemode,
      modes: accRes.data.modes,
      balances: accRes.data.balances,
      limits: accRes.data.limits,
      webhook: accRes.data.webhook,
      code_days: accRes.data.code_days,
      plans: plansRes.data.data || [],
      orders: enrichedOrders,
      orders_has_more: Boolean(ordersRes.data?.has_more),
      ledger_earnings: ledgerEarningsRes.data.data || [],
      ledger_earnings_has_more: Boolean(ledgerEarningsRes.data?.has_more),
      ledger_wallet: ledgerWalletRes.data.data || [],
      ledger_wallet_has_more: Boolean(ledgerWalletRes.data?.has_more),
      events: eventsRes.data.data || [],
      events_has_more: Boolean(eventsRes.data?.has_more),
      alerts: (store.financialAlerts || []).slice(0, 20),
      local_orders_count: Object.values(store.orders).filter((o) => !o.tenant).length,
      resellers_count: Object.values(store.resellers).filter((r) => !r.owner).length,
    });
  } catch (err: any) {
    return res.status(err.status || 502).json({ error: err.message, code: err.code });
  }
});

// Gestion des revendeurs : l'admin gère ceux du compte principal, un vendeur gère les siens.
function requireResellerManager(req: express.Request, res: express.Response, next: express.NextFunction) {
  const session: SessionRecord | undefined = (req as any).session;
  const url = req.originalUrl;
  (req as any).parentScope = null;
  if (url.startsWith('/api/v1/portal/admin/') && session?.role === 'admin') (req as any).owner = null;
  else if (url.startsWith('/api/v1/vendor/') && session?.role === 'vendor') (req as any).owner = session.login;
  else if (url.startsWith('/api/v1/reseller/') && session?.role === 'reseller') {
    // Revendeur promu : gère seulement les revendeurs qu'il a créés
    const me = getStore().resellers[session.login];
    if (!me?.promoted || resellerLevel(store0(), me) > 2) return res.status(403).json({ error: 'Votre compte n’est pas distributeur.', code: 'not_promoted' });
    (req as any).owner = me.owner || null;
    (req as any).parentScope = me.login;
    // Ce qu'un revendeur promu ne peut pas changer chez ses revendeurs
    // (un distributeur direct du vendeur peut nommer des sous-distributeurs : 3 générations au plus)
    if (req.body && typeof req.body === 'object') {
      if (me.parent) delete req.body.promoted;
      delete req.body.modes;
      delete req.body.payment_phones;
    }
  } else return res.status(403).json({ error: 'Accès réservé.', code: 'forbidden' });
  next();
}
// Le compte et tout son réseau en dessous (2 niveaux)
function descendantsOf(store: StoreData, login: string): Set<string> {
  const out = new Set([login]);
  for (let i = 0; i < 2; i++) for (const c of Object.values(store.resellers)) if (c.parent && out.has(c.parent)) out.add(c.login);
  return out;
}
function store0(): StoreData {
  return getStore();
}
function managerOwner(req: express.Request): string | null {
  return (req as any).owner || null;
}
function managerParent(req: express.Request): string | null {
  return (req as any).parentScope || null;
}
// Prix plancher imposé par le revendeur promu (son propre prix de base)
function managerFloor(req: express.Request): ((plan: any) => number) | null {
  const parent = managerParent(req);
  if (!parent) return null;
  const store = getStore();
  return (plan: any) => resellerBasePrice(store, store.resellers[parent], plan);
}
function managerCtx(req: express.Request): ApiCtx | null {
  const owner = managerOwner(req);
  return owner ? ctxForOwner(owner) : MAIN_CTX;
}
function scopedReseller(store: StoreData, req: express.Request, login: string): ResellerRecord | null {
  const r = store.resellers[login];
  if (!r || (r.owner || null) !== managerOwner(req)) return null;
  const parent = managerParent(req);
  if (parent && r.parent !== parent) return null;
  // Le vendeur (ou l'admin) ne gère pas les sous-revendeurs d'un revendeur promu
  if (!parent && r.parent) return null;
  return r;
}

// « Prix pour tous » : une grille de prix appliquée en une fois à tous ses revendeurs directs
function priceGridKey(req: express.Request): string {
  return `${managerOwner(req) || ''}|${managerParent(req) || ''}`;
}
// 07/12 : un prix général par rang (distributeurs / revendeurs simples). Sans rang : ancienne grille commune.
type Rang = 'distrib' | 'simple';
function rangDe(req: express.Request): Rang | null {
  const v = String(req.query?.rang || req.body?.rang || '');
  return v === 'distrib' || v === 'simple' ? v : null;
}
function rangDuCompte(r: ResellerRecord): Rang {
  return r.promoted ? 'distrib' : 'simple';
}
// Grille qui s'applique à un rang : la sienne si elle existe, sinon l'ancienne grille commune
function grilleDuRang(store: StoreData, cle: string, rang: Rang): PriceGrid | undefined {
  return store.priceGrids?.[`${cle}|${rang}`] || store.priceGrids?.[cle];
}
function directResellers(store: StoreData, req: express.Request): ResellerRecord[] {
  const owner = managerOwner(req);
  const parent = managerParent(req);
  return Object.values(store.resellers).filter((r) => (r.owner || null) === owner && (parent ? r.parent === parent : !r.parent));
}
const PRICE_GRID_ROUTES = ['/api/v1/portal/admin/resellers-prices', '/api/v1/vendor/resellers-prices', '/api/v1/reseller/resellers-prices'];
// Revendeurs qui ne rapportent rien au vendeur (prix de base = son coût) ou qui ne gagnent rien eux-mêmes
async function gridWarnings(store: StoreData, req: express.Request) {
  const out = { zero_me: [] as string[], zero_them: [] as string[] };
  let plans: any[] = [];
  try {
    const ctx = managerCtx(req);
    if (ctx) plans = ((await getLiveGenyPlans(false, ctx))?.data || []).filter((p: any) => !p.free && p.wholesale_price > 0);
  } catch {
    return out;
  }
  const parent = managerParent(req);
  for (const r of directResellers(store, req)) {
    let me = false;
    let them = false;
    for (const p of plans) {
      const cost = parent ? resellerBasePrice(store, store.resellers[parent], p) : Number(p.wholesale_price);
      const base = resellerBasePrice(store, r, p);
      if (base <= cost) me = true;
    }
    if (me) out.zero_me.push(r.name || r.login);
    if (them) out.zero_them.push(r.name || r.login);
  }
  return out;
}
app.get(PRICE_GRID_ROUTES, requireAuth, requireResellerManager, async (req, res) => {
  const store = getStore();
  const rang = rangDe(req);
  const g = rang ? grilleDuRang(store, priceGridKey(req), rang) : store.priceGrids?.[priceGridKey(req)];
  return res.json({
    rang,
    custom_prices: g?.custom_prices || {},
    base_prices: g?.base_prices || {},
    my_part: g?.my_part || null,
    updated_at: g?.updated_at || null,
    resellers: directResellers(store, req).filter((r) => !rang || rangDuCompte(r) === rang).length,
    warnings: await gridWarnings(store, req),
  });
});
app.put(PRICE_GRID_ROUTES, requireAuth, requireResellerManager, async (req, res) => {
  const pick = (m: any) => (m && typeof m === 'object' && !Array.isArray(m) ? m : {});
  const rawCustom = pick(req.body?.custom_prices);
  const rawBase = pick(req.body?.base_prices);
  const c = await sanitizeCustomPrices(rawCustom, managerCtx(req), managerFloor(req));
  if (c.error) return res.status(422).json({ error: c.error, code: 'invalid_custom_price' });
  const b = await sanitizeCustomPrices(rawBase, managerCtx(req), managerFloor(req));
  if (b.error) return res.status(422).json({ error: b.error, code: 'invalid_base_price' });
  if (!Object.keys(c.prices).length && !Object.keys(b.prices).length) {
    return res.status(400).json({ error: 'Remplissez au moins un prix.', code: 'empty_grid' });
  }
  for (const [id, v] of Object.entries(c.prices)) {
    if (b.prices[id] && v < b.prices[id]) {
      return res.status(422).json({ error: 'Le prix de vente ne peut pas être plus bas que le prix de base.', code: 'invalid_custom_price' });
    }
  }
  const store = getStore();
  const rang = rangDe(req);
  // « Choisir des revendeurs » : seulement ceux cochés (parmi les siens), sans toucher aux prix des futurs revendeurs
  const picked = Array.isArray(req.body?.logins) ? new Set(req.body.logins.map((l: unknown) => String(l).toLowerCase())) : null;
  const targets = directResellers(store, req).filter((r) => (picked ? picked.has(r.login) : !rang || rangDuCompte(r) === rang));
  if (picked && !targets.length) return res.status(400).json({ error: 'Choisissez au moins un revendeur.', code: 'no_reseller' });
  for (const r of targets) {
    r.custom_prices = { ...(r.custom_prices || {}), ...c.prices };
    if (!Object.keys(b.prices).length) continue;
    if (picked) {
      // Revendeurs cochés : c'est un prix rien qu'à eux (le prix général ne l'écrasera plus)
      r.specific_prices = { ...(r.specific_prices || {}), ...b.prices };
    } else {
      // Prix général : il ne touche pas aux prix fixés pour une personne précise
      r.base_prices = { ...(r.base_prices || {}), ...b.prices };
    }
    r.base_set_at = Math.floor(Date.now() / 1000);
  }
  if (picked) {
    saveStore(store);
    return res.json({ ok: true, updated: targets.length, picked: true });
  }
  if (!store.priceGrids) store.priceGrids = {};
  const key = rang ? `${priceGridKey(req)}|${rang}` : priceGridKey(req);
  const prev = store.priceGrids[key] || (rang ? store.priceGrids[priceGridKey(req)] : undefined);
  store.priceGrids[key] = {
    custom_prices: { ...(prev?.custom_prices || {}), ...c.prices },
    base_prices: { ...(prev?.base_prices || {}), ...b.prices },
    updated_at: Math.floor(Date.now() / 1000),
    ...(Number(req.body?.my_part) > 0 ? { my_part: Math.min(100000, Math.round(Number(req.body.my_part))) } : prev?.my_part ? { my_part: prev.my_part } : {}),
  };
  saveStore(store);
  return res.json({ ok: true, updated: targets.length });
});

// ── Netpass 2027 : commission du vendeur (« fournisseur ») en francs par forfait ──
// Le vendeur la touche sur toutes les ventes de ses distributeurs et de leurs revendeurs.
const COMMISSION_ROUTES = ['/api/v1/portal/admin/commission', '/api/v1/vendor/commission'];
app.get(COMMISSION_ROUTES, requireAuth, requireResellerManager, async (req, res) => {
  if (managerParent(req)) return res.status(403).json({ error: 'Réservé au vendeur.', code: 'forbidden' });
  const store = getStore();
  const owner = managerOwner(req) || '';
  const g = store.commissions?.[owner] || null;
  let plans: any[] = [];
  try {
    const ctx = managerCtx(req);
    if (ctx) plans = ((await getLiveGenyPlans(false, ctx))?.data || []).filter((p: any) => !p.free && Number(p.wholesale_price) > 0);
  } catch {
    // catalogue injoignable : on renvoie quand même les réglages
  }
  return res.json({
    default: g?.default ?? null,
    plans: g?.plans || {},
    updated_at: g?.updated_at || null,
    catalog: plans.map((p) => {
      const c = vendorCommission(store, owner, p);
      return { id: p.id, name: p.name, wholesale_price: Number(p.wholesale_price), commission: c, supplier_price: supplierPrice(store, owner, p), min_price: planBounds(p).minP, max_price: planBounds(p).maxP };
    }),
  });
});
app.put(COMMISSION_ROUTES, requireAuth, requireResellerManager, (req, res) => {
  if (managerParent(req)) return res.status(403).json({ error: 'Réservé au vendeur.', code: 'forbidden' });
  const n = (v: any) => (v === null || v === '' || v === undefined ? null : Number(v));
  const def = n(req.body?.default);
  if (def !== null && (!Number.isFinite(def) || def < 0 || def > 100000)) {
    return res.status(422).json({ error: 'Commission invalide : un montant en francs entre 0 et 100 000.', code: 'invalid_commission' });
  }
  const plans: Record<string, number> = {};
  const raw = req.body?.plans && typeof req.body.plans === 'object' && !Array.isArray(req.body.plans) ? req.body.plans : {};
  for (const [id, v] of Object.entries<any>(raw)) {
    const x = n(v);
    if (x === null) continue;
    if (!Number.isFinite(x) || x < 0 || x > 100000) {
      return res.status(422).json({ error: 'Commission invalide : un montant en francs entre 0 et 100 000.', code: 'invalid_commission' });
    }
    plans[String(id).slice(0, 64)] = Math.round(x);
  }
  if (Object.keys(plans).length > 300) return res.status(422).json({ error: 'Trop de forfaits.', code: 'invalid_commission' });
  const store = getStore();
  if (!store.commissions) store.commissions = {};
  const owner = managerOwner(req) || '';
  store.commissions[owner] = { default: def === null ? null : Math.round(def), plans, updated_at: Math.floor(Date.now() / 1000) };
  saveStore(store);
  return res.json({ ok: true });
});

// ── Annonces : un message envoyé à tous ses revendeurs (et aux vendeurs pour l'admin) ──
const ANNOUNCE_ROUTES = ['/api/v1/portal/admin/announcements', '/api/v1/vendor/announcements', '/api/v1/reseller/announcements'];
// Le compte r est-il en dessous de `parent` (à n'importe quel niveau) ?
function sousDe(store: StoreData, r: ResellerRecord, parent: string): boolean {
  let p = r.parent;
  for (let i = 0; p && i < 5; i++) {
    if (p === parent) return true;
    p = store.resellers[p]?.parent;
  }
  return false;
}
function estDestinataire(store: StoreData, a: Announcement, role: 'reseller' | 'vendor', login: string): boolean {
  const [owner, parent] = a.scope.split('|');
  if (role === 'vendor') return !owner && !parent && Boolean(a.to_vendors || a.to_network);
  const r = store.resellers[login];
  if (!r) return false;
  if (a.to_network) {
    if (!owner && !parent) return true; // admin : tout le monde
    if ((r.owner || '') !== owner) return false;
    return parent ? sousDe(store, r, parent) : true;
  }
  return (r.owner || '') === owner && (parent ? r.parent === parent : !r.parent);
}
function announcementRecipients(store: StoreData, a: Announcement): string[] {
  if (a.to_network) {
    const list = Object.values(store.resellers).filter((r) => estDestinataire(store, a, 'reseller', r.login)).map((r) => r.login);
    const [o, p] = a.scope.split('|');
    if (!o && !p) list.push(...Object.keys(store.vendors));
    return list;
  }
  const [owner, parent] = a.scope.split('|');
  const list = Object.values(store.resellers)
    .filter((r) => (r.owner || '') === owner && (parent ? r.parent === parent : !r.parent))
    .map((r) => r.login);
  if (a.to_vendors && !owner && !parent) list.push(...Object.keys(store.vendors));
  return list;
}
app.get(ANNOUNCE_ROUTES, requireAuth, requireResellerManager, (req, res) => {
  const store = getStore();
  const key = priceGridKey(req);
  const list = Object.values(store.announcements || {})
    .filter((a) => a.scope === key)
    .sort((a, b) => b.created_at - a.created_at)
    .map((a) => {
      const to = announcementRecipients(store, a);
      return { id: a.id, text: a.text, created_at: a.created_at, to_vendors: Boolean(a.to_vendors), to_network: Boolean(a.to_network), recipients: to.length, read: to.filter((l) => a.read_by.includes(l)).length };
    });
  const key2 = priceGridKey(req);
  const reseau = announcementRecipients(store, { id: '', scope: key2, author_name: '', text: '', to_network: true, created_at: 0, read_by: [] }).length;
  return res.json({ announcements: list, recipients: directResellers(store, req).length, network: reseau, vendors: managerOwner(req) || managerParent(req) ? 0 : Object.keys(store.vendors).length });
});
app.post(ANNOUNCE_ROUTES, requireAuth, requireResellerManager, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const text = String(req.body?.text || '').replace(/\r/g, '').trim().slice(0, 600);
  if (text.length < 2) return res.status(400).json({ error: 'Écrivez votre message.', code: 'empty' });
  const store = getStore();
  if (!store.announcements) store.announcements = {};
  const key = priceGridKey(req);
  const mine = Object.values(store.announcements).filter((a) => a.scope === key).sort((a, b) => b.created_at - a.created_at);
  for (const old of mine.slice(19)) delete store.announcements[old.id];
  const a: Announcement = {
    id: crypto.randomBytes(8).toString('hex'),
    scope: key,
    author_name: String(session.name || session.login).slice(0, 80),
    text,
    ...(session.role === 'admin' && req.body?.to_vendors ? { to_vendors: true } : {}),
    ...(req.body?.to_network ? { to_network: true } : {}),
    created_at: Math.floor(Date.now() / 1000),
    read_by: [],
  };
  store.announcements[a.id] = a;
  saveStore(store);
  return res.status(201).json({ ok: true, id: a.id, recipients: announcementRecipients(store, a).length });
});
app.delete(ANNOUNCE_ROUTES.map((r) => `${r}/:id`), requireAuth, requireResellerManager, (req, res) => {
  const store = getStore();
  const a = store.announcements?.[String(req.params.id)];
  if (!a || a.scope !== priceGridKey(req)) return res.status(404).json({ error: 'Message introuvable.' });
  delete store.announcements![a.id];
  saveStore(store);
  return res.json({ ok: true });
});
// Côté revendeur (ou vendeur) : les annonces reçues
function announcementsFor(store: StoreData, session: SessionRecord): Announcement[] {
  if (session.role !== 'reseller' && session.role !== 'vendor') return [];
  return Object.values(store.announcements || {})
    .filter((a) => estDestinataire(store, a, session.role as 'reseller' | 'vendor', session.login))
    .sort((a, b) => b.created_at - a.created_at)
    .slice(0, 20);
}
// ── Notifications du site (cloche) : calculées à partir des données, rien de nouveau n'est stocké ──
// Chaque notification a un id stable : le téléphone garde lui-même ce qui a déjà été vu.
app.get('/api/v1/notifications', requireAuth, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const since = Math.floor(Date.now() / 1000) - 14 * 86400;
  type Notif = { id: string; at: number; kind: 'vente' | 'retrait' | 'reseau' | 'annonce' | 'alerte'; title: string; text: string; tab?: string };
  const out: Notif[] = [];
  const nom = (l: string) => store.resellers[l]?.name || store.vendors[l]?.name || l;
  // Annonces reçues
  for (const a of announcementsFor(store, session)) {
    if (a.created_at < since) continue;
    out.push({ id: `a:${a.id}`, at: a.created_at, kind: 'annonce', title: `Annonce de ${a.author_name}`, text: a.text.slice(0, 160), tab: 'accueil' });
  }
  if (session.role === 'admin' || session.role === 'vendor') {
    const owner = session.role === 'vendor' ? session.login : null;
    // Demandes de retrait à payer
    for (const w of Object.values(store.withdrawals || {})) {
      if ((w.owner || null) !== owner || w.created_at < since) continue;
      if (w.status === 'pending' || w.status === 'sending')
        out.push({ id: `w:${w.id}:p`, at: w.created_at, kind: 'retrait', title: 'Demande de retrait', text: `${nom(w.reseller)} demande ${w.amount.toLocaleString('fr-FR')} F.`, tab: 'compte' });
    }
    // Comptes ajoutés par mes distributeurs
    for (const r of Object.values(store.resellers)) {
      if ((r.owner || null) !== owner || !r.parent || r.created_at < since) continue;
      out.push({ id: `r:${r.login}`, at: r.created_at, kind: 'reseau', title: 'Nouveau dans mon réseau', text: `${nom(r.parent)} a ajouté ${r.name}${r.promoted ? ' (sous-distributeur)' : ''}.`, tab: 'reseau' });
    }
    // Numéros de paiement changés par un compte de mon réseau
    for (const r of Object.values(store.resellers)) {
      const t = r.payment_phones?.changed_at || 0;
      if ((r.owner || null) !== owner || t < since) continue;
      out.push({ id: `ph:${r.login}:${t}`, at: t, kind: 'reseau', title: 'Numéros de paiement changés', text: `${r.name} a changé ses numéros : ${[r.payment_phones?.mtn && 'MTN ' + r.payment_phones.mtn, r.payment_phones?.orange && 'Orange ' + r.payment_phones.orange].filter(Boolean).join(' · ')}.`, tab: 'reseau' });
    }
    // Ventes en pause (retraits impayés)
    if (owner) {
      const p = vendorPaused(store, owner);
      if (p) out.push({ id: `pause:${p.since || 0}`, at: p.since || Math.floor(Date.now() / 1000), kind: 'alerte', title: 'Ventes en pause', text: `Des retraits de vos distributeurs attendent (${p.owed.toLocaleString('fr-FR')} F). Payez-les pour relancer les ventes.`, tab: 'compte' });
    }
    // Admin : vendeurs en pause
    if (session.role === 'admin') {
      for (const v of Object.values(store.vendors)) {
        const p = vendorPaused(store, v.login);
        if (p) out.push({ id: `vp:${v.login}:${p.since || 0}`, at: p.since || Math.floor(Date.now() / 1000), kind: 'alerte', title: 'Vendeur en pause', text: `${v.name} doit ${p.owed.toLocaleString('fr-FR')} F à ses distributeurs.`, tab: 'compte' });
      }
    }
  }
  if (session.role === 'reseller') {
    const me = store.resellers[session.login];
    // Mes retraits traités
    for (const w of Object.values(store.withdrawals || {})) {
      if (w.reseller !== session.login || !w.decided_at || w.decided_at < since) continue;
      if (w.status === 'paid') out.push({ id: `w:${w.id}:ok`, at: w.decided_at, kind: 'retrait', title: 'Retrait payé', text: `${w.amount.toLocaleString('fr-FR')} F envoyés au ${w.phone}.`, tab: 'argent' });
      else if (w.status === 'rejected') out.push({ id: `w:${w.id}:ko`, at: w.decided_at, kind: 'retrait', title: 'Retrait refusé', text: `${w.amount.toLocaleString('fr-FR')} F${w.note ? ` : ${w.note}` : ''}.`, tab: 'argent' });
    }
    // Distributeur : ventes de mon réseau qui me rapportent
    if (me?.promoted) {
      const ventes = Object.values(store.orders)
        .filter((o) => o.status === 'succeeded' && o.created_at >= since && o.reseller_login !== session.login && inNetworkOf(o, session.login) && shareOf(o, session.login) > 0)
        .sort((a, b) => b.created_at - a.created_at)
        .slice(0, 30);
      for (const o of ventes)
        out.push({ id: `o:${o.order_ref}`, at: o.created_at, kind: 'vente', title: `+${shareOf(o, session.login).toLocaleString('fr-FR')} F pour vous`, text: `${nom(o.reseller_login)} a vendu ${o.plan_name}.`, tab: 'ventes' });
      for (const r of Object.values(store.resellers)) {
        const t = r.payment_phones?.changed_at || 0;
        if (r.parent !== session.login || t < since) continue;
        out.push({ id: `ph:${r.login}:${t}`, at: t, kind: 'reseau', title: 'Numéros de paiement changés', text: `${r.name} a changé ses numéros : ${[r.payment_phones?.mtn && 'MTN ' + r.payment_phones.mtn, r.payment_phones?.orange && 'Orange ' + r.payment_phones.orange].filter(Boolean).join(' · ')}.`, tab: 'reseau' });
      }
      for (const r of Object.values(store.resellers)) {
        if (r.parent !== session.login && !(r.parent && store.resellers[r.parent]?.parent === session.login)) continue;
        if (r.created_at < since || r.parent === session.login) continue;
        out.push({ id: `r:${r.login}`, at: r.created_at, kind: 'reseau', title: 'Nouveau dans mon réseau', text: `${nom(r.parent!)} a ajouté ${r.name}.`, tab: 'reseau' });
      }
    }
  }
  out.sort((a, b) => b.at - a.at);
  return res.json({ notifications: out.slice(0, 60), now: Math.floor(Date.now() / 1000) });
});

app.get('/api/v1/account/announcements', requireAuth, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const list = announcementsFor(getStore(), session).map((a) => ({
    id: a.id,
    from: a.author_name,
    text: a.text,
    created_at: a.created_at,
    read: a.read_by.includes(session.login),
  }));
  return res.json({ announcements: list, unread: list.filter((a) => !a.read).length });
});
app.post('/api/v1/account/announcements/:id/read', requireAuth, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const a = announcementsFor(store, session).find((x) => x.id === String(req.params.id));
  if (!a) return res.status(404).json({ error: 'Message introuvable.' });
  if (!a.read_by.includes(session.login)) {
    a.read_by.push(session.login);
    saveStore(store);
  }
  return res.json({ ok: true });
});

// Nom du téléphone : Chrome sur Android cache le modèle dans l'en-tête, la page l'envoie elle-même
app.post('/api/v1/account/device', requireAuth, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const model = String(req.body?.model || '').replace(/[^A-Za-z0-9 ._()+-]/g, '').trim().slice(0, 40);
  if (model.length < 2 || /^k$/i.test(model)) return res.json({ ok: false });
  const store = getStore();
  const s = store.sessions[(session as any).sid];
  if (!s) return res.json({ ok: false });
  if (s.deviceModel !== model) {
    s.deviceModel = model;
    const parsed = parseDeviceInfo(s.userAgent || String(req.headers['user-agent'] || ''));
    const browser = parsed.label.includes(' · ') ? parsed.label.split(' · ').pop() : '';
    s.deviceLabel = `${model}${browser ? ` · ${browser}` : ''}`;
    saveStore(store);
  }
  return res.json({ ok: true, label: s.deviceLabel });
});
function activeDevices(store: StoreData, login: string) {
  const nowMs = Date.now();
  const seen = new Map<string, { label: string; type: string; last_seen_at: number | null }>();
  for (const s of Object.values(store.sessions)) {
    if (s.login !== login || s.expiresAt <= nowMs) continue;
    const label = s.deviceLabel || 'Appareil';
    const last = s.lastSeenAt ? Math.floor(s.lastSeenAt / 1000) : null;
    const prev = seen.get(label);
    if (!prev || (last || 0) > (prev.last_seen_at || 0)) seen.set(label, { label, type: s.deviceType || 'desktop', last_seen_at: last });
  }
  return [...seen.values()].sort((a, b) => (b.last_seen_at || 0) - (a.last_seen_at || 0)).slice(0, 5);
}

// Admin: list resellers with computed stats & active sessions
app.get(['/api/v1/portal/admin/resellers', '/api/v1/vendor/resellers', '/api/v1/reseller/resellers'], requireAuth, requireResellerManager, (req, res) => {
  const store = getStore();
  const owner = managerOwner(req);
  const allOrders = Object.values(store.orders).filter((o) => (owner ? o.tenant === owner || o.maint_vendor === owner : !o.tenant));
  const nowMs = Date.now();
  const sessionCounts = new Map<string, number>();
  for (const s of Object.values(store.sessions)) {
    if (s.expiresAt > nowMs) {
      sessionCounts.set(s.login, (sessionCounts.get(s.login) || 0) + 1);
    }
  }

  // Netpass 2027 : ventes regroupées une seule fois par revendeur (avant : une boucle sur toutes les ventes par revendeur)
  const byReseller = new Map<string, StoredOrder[]>();
  const byUpline = new Map<string, StoredOrder[]>();
  const childCount = new Map<string, number>();
  for (const o of allOrders) {
    const a = byReseller.get(o.reseller_login);
    if (a) a.push(o);
    else byReseller.set(o.reseller_login, [o]);
    if (o.status === 'succeeded') {
      for (const up of [o.upline, o.upline2]) {
        if (!up) continue;
        const u = byUpline.get(up);
        if (u) u.push(o);
        else byUpline.set(up, [o]);
      }
    }
  }
  for (const c of Object.values(store.resellers)) if (c.parent) childCount.set(c.parent, (childCount.get(c.parent) || 0) + 1);
  // Gains de chaque revendeur calculés en un seul passage (même règle que resellerEarnings)
  const earnedBy = new Map<string, number>();
  for (const o of Object.values(store.orders)) {
    if (o.status !== 'succeeded') continue;
    const rs = Math.round(Number(o.reseller_share) || 0);
    const us = Math.round(Number(o.upline_share) || 0);
    const u2 = Math.round(Number(o.upline2_share) || 0);
    if (rs) earnedBy.set(o.reseller_login, (earnedBy.get(o.reseller_login) || 0) + rs);
    if (us && o.upline) earnedBy.set(o.upline, (earnedBy.get(o.upline) || 0) + us);
    if (u2 && o.upline2) earnedBy.set(o.upline2, (earnedBy.get(o.upline2) || 0) + u2);
  }
  const paidBy = new Map<string, { paid: number; pending: number }>();
  for (const w of Object.values(store.withdrawals || {})) {
    const x = paidBy.get(w.reseller) || { paid: 0, pending: 0 };
    if (w.status === 'paid') x.paid += w.amount;
    else if (w.status === 'pending' || w.status === 'sending') x.pending += w.amount;
    paidBy.set(w.reseller, x);
  }
  const earningsOf = (login: string) => {
    const earned = earnedBy.get(login) || 0;
    const { paid, pending } = paidBy.get(login) || { paid: 0, pending: 0 };
    return { earned, paid, pending, available: Math.max(0, earned - paid - pending) };
  };
  const resellers = Object.values(store.resellers)
    .filter((r) => (r.owner || null) === owner && (managerParent(req) ? r.parent === managerParent(req) : !r.parent))
    .sort((a, b) => b.created_at - a.created_at)
    .map((r) => {
      const rOrders = byReseller.get(r.login) || [];
      const rSucceeded = rOrders.filter((o) => o.status === 'succeeded');
      return {
        login: r.login,
        name: r.name,
        phone: r.phone,
        payment_phones: r.payment_phones || { locked_at: null },
        enabled: r.enabled,
        modes: r.modes,
        custom_prices: r.custom_prices,
        base_prices: r.base_prices || {},
        earnings: earningsOf(r.login),
        notes: r.notes,
        created_at: r.created_at,
        last_login_at: r.last_login_at,
        active_sessions: sessionCounts.get(r.login) || 0,
        devices: activeDevices(store, r.login),
        blocked_devices_count: Object.keys(r.blocked_devices || {}).length,
        promoted: Boolean(r.promoted),
        parent: r.parent || null,
        parent_name: r.parent ? store.resellers[r.parent]?.name || r.parent : null,
        children_count: childCount.get(r.login) || 0,
        // Revendeur promu : son réseau en total seulement (ni noms, ni prix, ni codes)
        ...(r.promoted
          ? (() => {
              const net = byUpline.get(r.login) || [];
              return {
                network: {
                  sales: net.length,
                  revenue: net.reduce((sum, o) => sum + (o.customer_price || 0), 0),
                  margin: net.reduce((sum, o) => sum + netMargin(o), 0),
                },
              };
            })()
          : {}),
        stats: {
          total_orders: rOrders.length,
          succeeded_orders: rSucceeded.length,
          revenue_fcfa: rSucceeded.reduce((sum, o) => sum + (o.customer_price || 0), 0),
          // Pour un revendeur promu : sa part sur ce revendeur ; sinon la marge du compte
          margin_fcfa: managerParent(req)
            ? rSucceeded.reduce((sum, o) => sum + shareOf(o, managerParent(req)!), 0)
            : rSucceeded.reduce((sum, o) => sum + netMargin(o), 0),
        },
      };
    });

  return res.json({ resellers, limites: limitesOut(store, req) });
});

// Prix d'un revendeur précis (en dehors du prix général) : ce qu'il paie par forfait, et ce que ça me rapporte
// 07/12 : réutiliser les mêmes prix : ce que paie cette personne devient le prix « rien qu'à eux » d'une ou plusieurs autres
app.post(['/api/v1/portal/admin/resellers/:login/copy-prices', '/api/v1/vendor/resellers/:login/copy-prices', '/api/v1/reseller/resellers/:login/copy-prices'], requireAuth, requireResellerManager, async (req, res) => {
  const store = getStore();
  const src = scopedReseller(store, req, String(req.params.login || '').trim().toLowerCase());
  if (!src) return res.status(404).json({ error: 'Revendeur introuvable.' });
  const logins = Array.isArray(req.body?.logins) ? Array.from(new Set(req.body.logins.map((l: unknown) => String(l).trim().toLowerCase()))).slice(0, 500) : [];
  const targets = logins.map((l) => scopedReseller(store, req, l as string)).filter((r): r is ResellerRecord => Boolean(r) && r!.login !== src.login);
  if (!targets.length) return res.status(400).json({ error: 'Choisissez au moins une personne.', code: 'no_reseller' });
  const ctx = managerCtx(req);
  if (!ctx) return res.status(409).json({ error: 'Clé API du vendeur absente.', code: 'vendor_key_missing' });
  let plans: any[] = [];
  try {
    plans = ((await getLiveGenyPlans(false, ctx))?.data || []).filter((p: any) => !p.free && Number(p.wholesale_price) > 0);
  } catch {
    return res.status(503).json({ error: 'Catalogue momentanément indisponible, réessayez.' });
  }
  const floor = managerFloor(req);
  const prix: Record<string, number> = {};
  for (const p of plans) {
    const { minP, maxP } = planBounds(p);
    const v = resellerBasePrice(store, src, p);
    if (v >= minP && v <= maxP && (!floor || v >= floor(p))) prix[p.id] = v;
  }
  if (!Object.keys(prix).length) return res.status(422).json({ error: 'Aucun prix à copier.', code: 'no_price' });
  const now = Math.floor(Date.now() / 1000);
  for (const r of targets) {
    r.specific_prices = { ...(r.specific_prices || {}), ...prix };
    r.base_set_at = now;
  }
  saveStore(store);
  return res.json({ ok: true, updated: targets.length, prices: prix });
});
app.get(['/api/v1/portal/admin/resellers/:login/prices', '/api/v1/vendor/resellers/:login/prices', '/api/v1/reseller/resellers/:login/prices'], requireAuth, requireResellerManager, async (req, res) => {
  const store = getStore();
  const r = scopedReseller(store, req, String(req.params.login || '').trim().toLowerCase());
  if (!r) return res.status(404).json({ error: 'Revendeur introuvable.' });
  const ctx = managerCtx(req);
  if (!ctx) return res.status(409).json({ error: 'Clé API du vendeur absente.', code: 'vendor_key_missing' });
  let plans: any[] = [];
  try {
    plans = ((await getLiveGenyPlans(false, ctx))?.data || []).filter((p: any) => !p.free && p.wholesale_price > 0);
  } catch {
    return res.status(503).json({ error: 'Catalogue momentanément indisponible, réessayez.' });
  }
  const parent = managerParent(req);
  // Prix général de son rang = son prix sans le prix fixé pour lui seul
  const sansPerso = (p: any): ResellerRecord => {
    const copy = { ...r, specific_prices: { ...(r.specific_prices || {}) } };
    delete copy.specific_prices[p.id];
    return copy;
  };
  return res.json({
    login: r.login,
    name: r.name,
    promoted: Boolean(r.promoted),
    plans: plans.map((p) => {
      const { minP, maxP } = planBounds(p);
      const myCost = parent ? resellerBasePrice(store, store.resellers[parent], p) : Number(p.wholesale_price);
      const price = resellerBasePrice(store, r, p);
      return {
        id: p.id,
        name: p.name,
        my_cost: myCost,
        min: Math.max(minP, myCost),
        max: maxP,
        general: resellerBasePrice(store, sansPerso(p), p),
        price,
        custom: hasSpecificBase(r, p),
        my_gain: Math.max(0, price - myCost),
        sells_at: r.promoted ? resellerPlanPrice(store, r, p) : price,
        // Prix client conseillé fixé par son vendeur (distributeur) et prix qu'il a mis lui-même
        client_price: typeof r.custom_prices?.[p.id] === 'number' && r.custom_prices[p.id] >= minP && r.custom_prices[p.id] <= maxP ? Math.round(r.custom_prices[p.id]) : null,
        his_own: ownSellPrice(r, p),
      };
    }),
  });
});

// « Mes gains sur mes distributeurs » : ce que le vendeur (ou l'admin) gagne exactement sur chaque distributeur
// et sur chaque revendeur de celui-ci (jusqu'à la 3e génération), vente par vente additionnée.
app.get(['/api/v1/vendor/network-gains', '/api/v1/portal/admin/network-gains'], requireAuth, requireResellerManager, (req, res) => {
  if (managerParent(req)) return res.status(403).json({ error: 'Accès réservé.', code: 'forbidden' });
  const owner = managerOwner(req);
  const store = getStore();
  const days = [1, 7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 0;
  const nowSec = Math.floor(Date.now() / 1000);
  const since = days === 1 ? Math.floor((nowSec + 3600) / 86400) * 86400 - 3600 : days ? nowSec - days * 86400 : 0;
  type Ligne = { sales: number; revenue: number; my_gain: number; dist_gain: number; seller_gain: number };
  const vide = (): Ligne => ({ sales: 0, revenue: 0, my_gain: 0, dist_gain: 0, seller_gain: 0 });
  const add = (l: Ligne, o: StoredOrder, distLogin: string | null, seller: string) => {
    l.sales++;
    l.revenue += o.customer_price || 0;
    l.my_gain += netMargin(o);
    if (distLogin) l.dist_gain += shareOf(o, distLogin);
    l.seller_gain += shareOf(o, seller);
  };
  const nom = (login: string) => store.resellers[login]?.name || login;
  type Rev = Ligne & { login: string; name: string; promoted: boolean; level: number; resellers?: Map<string, any> };
  const dists = new Map<string, { login: string; name: string; enabled: boolean; own: Ligne; total: Ligne; resellers: Map<string, Rev>; plans: Map<string, { plan_name: string; sales: number; my_gain: number }> }>();
  for (const r of Object.values(store.resellers)) {
    if ((r.owner || null) !== owner || r.parent || !r.promoted) continue;
    dists.set(r.login, { login: r.login, name: r.name, enabled: r.enabled, own: vide(), total: vide(), resellers: new Map(), plans: new Map() });
  }
  const direct = vide();
  const total = vide();
  for (const o of Object.values(store.orders)) {
    if (o.status !== 'succeeded' || (o.tenant || null) !== owner || o.created_at < since || o.maint_vendor) continue;
    const top = o.upline2 || o.upline || o.reseller_login;
    total.sales++;
    total.revenue += o.customer_price || 0;
    total.my_gain += netMargin(o);
    const d = dists.get(top);
    if (!d) {
      add(direct, o, null, o.reseller_login);
      continue;
    }
    add(d.total, o, top, o.reseller_login);
    const pl = d.plans.get(o.plan_id) || { plan_name: o.plan_name, sales: 0, my_gain: 0 };
    pl.sales++;
    pl.my_gain += netMargin(o);
    d.plans.set(o.plan_id, pl);
    if (o.reseller_login === top) {
      add(d.own, o, top, top);
      continue;
    }
    const mid = o.upline2 ? o.upline! : o.reseller_login;
    let m = d.resellers.get(mid);
    if (!m) {
      const rr = store.resellers[mid];
      m = { login: mid, name: nom(mid), promoted: Boolean(rr?.promoted), level: 2, ...vide(), resellers: new Map() };
      d.resellers.set(mid, m);
    }
    add(m, o, top, o.reseller_login);
    if (o.upline2) {
      let sub = m.resellers!.get(o.reseller_login);
      if (!sub) {
        sub = { login: o.reseller_login, name: nom(o.reseller_login), level: 3, ...vide(), mid_gain: 0 };
        m.resellers!.set(o.reseller_login, sub);
      }
      add(sub, o, top, o.reseller_login);
      sub.mid_gain += shareOf(o, mid);
    }
  }
  const tri = (a: { my_gain: number; sales: number }, b: { my_gain: number; sales: number }) => b.my_gain - a.my_gain || b.sales - a.sales;
  return res.json({
    days,
    total,
    direct,
    distributors: [...dists.values()]
      .map((d) => ({
        login: d.login,
        name: d.name,
        enabled: d.enabled,
        own: d.own,
        total: d.total,
        balance: { ...resellerEarnings(store, d.login), origine: origineGains(store, d.login) },
        plans: [...d.plans.values()].sort(tri).slice(0, 6),
        resellers: [...d.resellers.values()]
          .map((m) => ({ ...m, resellers: [...(m.resellers?.values() || [])].sort(tri) }))
          .sort(tri),
      }))
      .sort((a, b) => tri(a.total, b.total)),
  });
});

async function sanitizeCustomPrices(
  rawInput: any,
  ctx: ApiCtx | null = MAIN_CTX,
  floor: ((plan: any) => number) | null = null
): Promise<{ prices: Record<string, number>; error?: string }> {
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return { prices: {} };
  }
  let livePlans: any[] = [];
  try {
    if (!ctx) throw new Error('no key');
    const payload = await getLiveGenyPlans(false, ctx);
    livePlans = payload?.data || [];
  } catch {
    // Allow saving numeric prices if upstream temporarily unreachable, while enforcing positive integers
    if (floor) return { prices: {}, error: 'Catalogue momentanément indisponible, réessayez.' };
  }
  const byId = new Map<string, any>(livePlans.map((p) => [String(p.id), p]));
  const cleaned: Record<string, number> = {};

  for (const [planId, rawVal] of Object.entries(rawInput)) {
    if (rawVal === null || rawVal === undefined || rawVal === '') continue;
    const num = Math.round(Number(rawVal));
    if (!Number.isFinite(num) || num <= 0) continue;

    const livePlan = byId.get(planId);
    if (livePlan) {
      if (livePlan.free || livePlan.wholesale_price === 0) continue;
      const minP = Number(livePlan.customer_price?.min ?? livePlan.wholesale_price ?? 0);
      const maxP = Number(livePlan.customer_price?.max ?? livePlan.wholesale_price * 5);
      if (num < minP || num > maxP) {
        return {
          prices: {},
          error: `Prix personnalisé invalide pour « ${livePlan.name} » (${num} FCFA). Plage autorisée : ${minP} à ${maxP} FCFA.`,
        };
      }
      const minFloor = floor ? floor(livePlan) : 0;
      if (num < minFloor) {
        return {
          prices: {},
          error: `Prix trop bas pour « ${livePlan.name} » : minimum ${minFloor} FCFA.`,
        };
      }
    }
    cleaned[planId] = num;
  }
  return { prices: cleaned };
}

// Admin: create reseller (auto-generates password if omitted, returns plaintext ONCE)
// « Marie Ngo-Ébé » → « marie.ngo-ebe » (lettres sans accents, chiffres, . _ -), 3 à 40 caractères
function loginFromName(name: string): string {
  const s = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 36);
  return /^[a-z0-9][a-z0-9._-]{2,39}$/.test(s) ? s : s.length && s.length < 3 ? (s + '000').slice(0, 3) : '';
}
// Limites du réseau (05/12) : un vendeur a au plus 15 distributeurs et 50 revendeurs simples ;
// un distributeur (ou sous-distributeur) au plus 5 sous-distributeurs et 25 revendeurs. L'admin n'a pas de limite.
// Les comptes déjà là au-delà de la limite sont gardés : seuls les nouveaux ajouts sont refusés.
// Depuis le 06/12 : plus de sous-distributeurs ; 20 distributeurs par vendeur, 5 revendeurs par distributeur
// 06/12 soir : 10 revendeurs par distributeur ; seuls les distributeurs de l'ADMIN peuvent avoir des
// sous-distributeurs (5 au plus), et un sous-distributeur ajoute au plus 10 revendeurs, sans sous-distributeur.
const LIMITES_RESEAU = {
  vendeur: { distributeurs: 20, revendeurs: 50 },
  distributeur: { distributeurs: 0, revendeurs: 10 },
  distributeurAdmin: { distributeurs: 15, revendeurs: 20 },
  sousDistributeur: { distributeurs: 0, revendeurs: 10 },
};
// Distributeur direct de l'admin (pas d'un vendeur) : lui seul peut nommer des sous-distributeurs
function estDistributeurAdmin(r: ResellerRecord | null | undefined): boolean {
  return Boolean(r && r.promoted && !r.parent && !r.owner);
}
function limitesDe(req: express.Request) {
  const parent = managerParent(req);
  if (parent) {
    const p = getStore().resellers[parent];
    if (p?.parent) return LIMITES_RESEAU.sousDistributeur;
    return estDistributeurAdmin(p) ? LIMITES_RESEAU.distributeurAdmin : LIMITES_RESEAU.distributeur;
  }
  if (managerOwner(req)) return LIMITES_RESEAU.vendeur;
  return null;
}
function compteReseau(store: StoreData, req: express.Request, sauf?: string) {
  const parent = managerParent(req);
  const owner = managerOwner(req);
  const liste = Object.values(store.resellers).filter((r) => r.login !== sauf && (parent ? r.parent === parent : (r.owner || null) === owner && !r.parent));
  const distributeurs = liste.filter((r) => r.promoted).length;
  return { distributeurs, revendeurs: liste.length - distributeurs };
}
function limiteAtteinte(store: StoreData, req: express.Request, promoted: boolean, sauf?: string): string | null {
  const lim = limitesDe(req);
  if (!lim) return null;
  const n = compteReseau(store, req, sauf);
  const sous = Boolean(managerParent(req));
  if (promoted && sous && lim.distributeurs <= 0) return 'Vous ne pouvez pas ajouter de sous-distributeur : ajoutez un revendeur simple.';
  if (promoted && n.distributeurs >= lim.distributeurs) {
    return `Limite atteinte : ${lim.distributeurs} ${sous ? 'sous-distributeurs' : 'distributeurs'} au plus. Supprimez-en un ou passez-le en revendeur simple avant d’en ajouter un autre.`;
  }
  if (!promoted && n.revendeurs >= lim.revendeurs) {
    return `Limite atteinte : ${lim.revendeurs} revendeurs simples au plus. Supprimez-en un avant d’en ajouter un autre.`;
  }
  return null;
}
function limitesOut(store: StoreData, req: express.Request) {
  const lim = limitesDe(req);
  if (!lim) return null;
  const n = compteReseau(store, req);
  const parent = managerParent(req);
  // Un sous-distributeur (3e génération en dessous) ne peut pas avoir de distributeurs
  if (parent && store.resellers[parent]?.parent) return { distributeurs: 0, revendeurs: lim.revendeurs, nb_distributeurs: 0, nb_revendeurs: n.revendeurs };
  return { distributeurs: lim.distributeurs, revendeurs: lim.revendeurs, nb_distributeurs: n.distributeurs, nb_revendeurs: n.revendeurs };
}
app.post(['/api/v1/portal/admin/resellers', '/api/v1/vendor/resellers', '/api/v1/reseller/resellers'], requireAuth, requireResellerManager, async (req, res) => {
  // Netpass 2027 : l'identifiant est facultatif ; sans lui, il est tiré du nom (Marie Ngo → marie.ngo, puis marie.ngo2…)
  const typedLogin = String(req.body?.login || '').trim().toLowerCase();
  const name = String(req.body?.name || typedLogin).trim();
  let rawLogin = typedLogin;
  if (!rawLogin) {
    const base = loginFromName(name);
    if (!base) return res.status(400).json({ error: 'Indiquez au moins un nom (3 lettres ou chiffres).', code: 'name_required' });
    const st = getStore();
    rawLogin = base;
    for (let i = 2; (isLoginTaken(st, rawLogin) || rawLogin === ADMIN_LOGIN) && i < 1000; i++) rawLogin = `${base.slice(0, 36)}${i}`;
  }
  const phone = String(req.body?.phone || '').trim();
  const notes = String(req.body?.notes || '').trim();
  const customPassword = typeof req.body?.password === 'string' && req.body.password.trim().length >= 6
    ? req.body.password.trim()
    : null;

  if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(rawLogin)) {
    return res.status(400).json({
      error: 'L’identifiant doit contenir 3 à 40 caractères (lettres, chiffres, . _ -).',
    });
  }
  if (rawLogin === ADMIN_LOGIN) {
    return res.status(409).json({ error: 'Cet identifiant est réservé à l’administrateur principal.' });
  }

  const store = getStore();
  {
    const veutDistrib = req.body?.promoted === true && !(managerParent(req) && store.resellers[managerParent(req)!]?.parent);
    const lim = limiteAtteinte(store, req, veutDistrib);
    if (lim) return res.status(409).json({ error: lim, code: 'limite_atteinte' });
  }
  if (isLoginTaken(store, rawLogin)) {
    // Les identifiants sont uniques dans tout Netpass : on propose le premier libre (paul → paul2, paul3…)
    let suggestion = '';
    for (let i = 2; i < 1000 && !suggestion; i++) {
      const s = `${rawLogin.slice(0, 36)}${i}`;
      if (!isLoginTaken(store, s)) suggestion = s;
    }
    return res.status(409).json({
      error: `L’identifiant « ${rawLogin} » est déjà pris sur Netpass${suggestion ? ` : essayez « ${suggestion} »` : ''}.`,
      code: 'login_taken',
      suggestion,
    });
  }

  const { prices: sanitizedPrices, error: priceError } = await sanitizeCustomPrices(req.body?.custom_prices, managerCtx(req), managerFloor(req));
  if (priceError) {
    return res.status(422).json({ error: priceError, code: 'invalid_custom_price' });
  }

  // Prix communs (« Prix pour tous ») appliqués d'office au nouveau revendeur
  const grid = grilleDuRang(store, priceGridKey(req), req.body?.promoted === true ? 'distrib' : 'simple');
  const gridCustom = grid && !Object.keys(sanitizedPrices).length ? { ...grid.custom_prices } : null;
  const gridBase = grid && Object.keys(grid.base_prices).length ? { ...grid.base_prices } : null;

  const generatedPassword = customPassword || generateGenyStylePassword();
  const record: ResellerRecord = {
    login: rawLogin,
    name: name.slice(0, 80),
    phone: phone.slice(0, 30),
    payment_phones: { locked_at: null },
    password_hash: hashPassword(generatedPassword),
    enabled: true,
    modes: {
      direct: req.body?.modes?.direct !== false,
      wallet: Boolean(req.body?.modes?.wallet),
    },
    custom_prices: gridCustom || sanitizedPrices,
    ...(gridBase ? { base_prices: gridBase, base_set_at: grid!.updated_at || 0 } : {}),
    specific_prices: {},
    notes: notes.slice(0, 200),
    created_at: Math.floor(Date.now() / 1000),
    last_login_at: null,
    ...(managerOwner(req) ? { owner: managerOwner(req)! } : {}),
    ...(managerParent(req) ? { parent: managerParent(req)! } : {}),
    // Case « Distributeur » cochée à la création (pas pour les revendeurs d'un distributeur)
    ...(req.body?.promoted === true && !(managerParent(req) && getStore().resellers[managerParent(req)!]?.parent) ? { promoted: true } : {}),
  };

  store.resellers[rawLogin] = record;
  saveStore(store);

  return res.status(201).json({
    ok: true,
    generated_password: generatedPassword,
    reseller: {
      login: record.login,
      name: record.name,
      phone: record.phone,
      payment_phones: record.payment_phones,
      enabled: record.enabled,
      modes: record.modes,
      custom_prices: record.custom_prices,
      notes: record.notes,
      created_at: record.created_at,
      last_login_at: null,
      active_sessions: 0,
    },
  });
});

// Admin: update reseller (toggle enabled, modes, custom prices, or reset password)
app.put(['/api/v1/portal/admin/resellers/:login', '/api/v1/vendor/resellers/:login', '/api/v1/reseller/resellers/:login'], requireAuth, requireResellerManager, async (req, res) => {
  const login = String(req.params.login || '').trim().toLowerCase();
  const store = getStore();
  const rec = scopedReseller(store, req, login);
  if (!rec) {
    return res.status(404).json({ error: 'Revendeur introuvable.' });
  }

  if (req.body?.custom_prices !== undefined) {
    const { prices: sanitizedPrices, error: priceError } = await sanitizeCustomPrices(req.body.custom_prices, managerCtx(req), managerFloor(req));
    if (priceError) {
      return res.status(422).json({ error: priceError, code: 'invalid_custom_price' });
    }
    rec.custom_prices = sanitizedPrices;
    // 07/12 : le prix client fixé par son vendeur remplace celui qu'il avait mis lui-même (il pourra le rechanger)
    if (rec.own_prices) {
      for (const k of Object.keys(sanitizedPrices)) delete rec.own_prices[k];
      if (!Object.keys(rec.own_prices).length) delete rec.own_prices;
    }
  }

  if (req.body?.base_prices !== undefined) {
    const { prices: sanitizedBase, error: baseError } = await sanitizeCustomPrices(req.body.base_prices, managerCtx(req), managerFloor(req));
    if (baseError) {
      return res.status(422).json({ error: baseError, code: 'invalid_base_price' });
    }
    // 07/12 : ce sont ses prix à lui seul (vide = il reprend le prix général de son rang)
    rec.specific_prices = sanitizedBase;
    rec.base_set_at = Math.floor(Date.now() / 1000);
  }

  if (req.body?.payment_phones && typeof req.body.payment_phones === 'object') {
    const ppCheck = validateAndSanitizePaymentPhones(
      store,
      login,
      req.body.payment_phones.mtn,
      req.body.payment_phones.orange,
      true
    );
    if (ppCheck.error || !ppCheck.phones) {
      return res.status(ppCheck.status || 400).json({
        error: ppCheck.error || 'Numéros de paiement invalides.',
        code: ppCheck.code || 'invalid_phones',
      });
    }
    rec.payment_phones = ppCheck.phones;
  }

  if (typeof req.body?.name === 'string' && req.body.name.trim()) {
    rec.name = req.body.name.trim().slice(0, 80);
  }
  if (typeof req.body?.phone === 'string') {
    rec.phone = req.body.phone.trim().slice(0, 30);
  }
  if (typeof req.body?.notes === 'string') {
    rec.notes = req.body.notes.trim().slice(0, 200);
  }
  if (typeof req.body?.enabled === 'boolean') {
    rec.enabled = req.body.enabled;
    if (!rec.enabled) {
      // Immediately revoke active sessions (et celles de ses sous-revendeurs)
      const kicked = descendantsOf(store, login);
      for (const [sid, s] of Object.entries(store.sessions)) {
        if (kicked.has(s.login)) delete store.sessions[sid];
      }
    }
  }
  if (typeof req.body?.promoted === 'boolean' && !(managerParent(req) && store.resellers[managerParent(req)!]?.parent)) {
    if (req.body.promoted !== Boolean(rec.promoted)) {
      const lim = limiteAtteinte(store, req, req.body.promoted, rec.login);
      if (lim) return res.status(409).json({ error: lim, code: 'limite_atteinte' });
    }
    // Sous-distributeur permis seulement sous un distributeur de l'admin
    const sousAdmin = resellerLevel(store, rec) === 2 && estDistributeurAdmin(store.resellers[rec.parent || '']);
    if (req.body.promoted && resellerLevel(store, rec) > 1 && !sousAdmin) {
      return res.status(409).json({ error: 'Seul un revendeur direct du vendeur peut devenir distributeur.', code: 'cannot_promote' });
    }
    if (!req.body.promoted && Object.values(store.resellers).some((c) => c.parent === rec.login)) {
      return res.status(409).json({
        error: 'Ce revendeur a encore ses propres revendeurs : supprimez-les ou suspendez-le à la place.',
        code: 'has_children',
      });
    }
    const avant = Boolean(rec.promoted);
    if (req.body.promoted) rec.promoted = true;
    else delete rec.promoted;
    // Changement de rang : il prend le prix général de son nouveau rang (ses prix à lui restent)
    if (avant !== Boolean(rec.promoted)) {
      const g = store.priceGrids?.[`${priceGridKey(req)}|${rangDuCompte(rec)}`];
      if (g && Object.keys(g.base_prices).length) {
        rec.base_prices = { ...g.base_prices };
        rec.base_set_at = Math.floor(Date.now() / 1000);
      }
    }
  }
  if (req.body?.modes && typeof req.body.modes === 'object') {
    rec.modes = {
      direct: req.body.modes.direct !== false,
      wallet: Boolean(req.body.modes.wallet),
    };
  }

  let newPassword: string | null = null;
  if (req.body?.reset_password === true) {
    newPassword = generateGenyStylePassword();
    rec.password_hash = hashPassword(newPassword);
    for (const [sid, s] of Object.entries(store.sessions)) {
      if (s.login === login) delete store.sessions[sid];
    }
  }

  saveStore(store);
  return res.json({
    ok: true,
    generated_password: newPassword,
    reseller: {
      login: rec.login,
      name: rec.name,
      phone: rec.phone,
      payment_phones: rec.payment_phones || { locked_at: null },
      enabled: rec.enabled,
      modes: rec.modes,
      custom_prices: rec.custom_prices,
      notes: rec.notes,
      created_at: rec.created_at,
      last_login_at: rec.last_login_at,
      promoted: Boolean(rec.promoted),
    },
  });
});

// Admin: inspect active sessions & blocked devices of a reseller
app.get(['/api/v1/portal/admin/resellers/:login/sessions', '/api/v1/vendor/resellers/:login/sessions', '/api/v1/reseller/resellers/:login/sessions'], requireAuth, requireResellerManager, (req, res) => {
  const login = String(req.params.login || '').trim().toLowerCase();
  const store = getStore();
  const rec = scopedReseller(store, req, login);
  if (!rec) {
    return res.status(404).json({ error: 'Revendeur introuvable.' });
  }
  const nowMs = Date.now();
  const sessions = Object.entries(store.sessions)
    .filter(([, s]) => s.login === login && s.expiresAt > nowMs)
    .map(([sid, s]) => ({
      session_key: hashSessionId(sid),
      device_id: s.deviceId || '',
      label: s.deviceLabel || 'Appareil (session active)',
      device_type: s.deviceType || 'desktop',
      ip: s.ip || '—',
      created_at: s.createdAt ? Math.floor(s.createdAt / 1000) : null,
      last_seen_at: s.lastSeenAt ? Math.floor(s.lastSeenAt / 1000) : null,
      expires_at: Math.floor(s.expiresAt / 1000),
    }))
    .sort((a, b) => (b.last_seen_at || 0) - (a.last_seen_at || 0));

  const blockedDevices = Object.values(rec.blocked_devices || {}).sort((a, b) => b.blocked_at - a.blocked_at);
  return res.json({ sessions, blocked_devices: blockedDevices });
});

// Admin: disconnect ONE specific session of a reseller
app.post(['/api/v1/portal/admin/resellers/:login/sessions/:sessionKey/revoke', '/api/v1/vendor/resellers/:login/sessions/:sessionKey/revoke', '/api/v1/reseller/resellers/:login/sessions/:sessionKey/revoke'], requireAuth, requireResellerManager, (req, res) => {
  const login = String(req.params.login || '').trim().toLowerCase();
  const sessionKey = String(req.params.sessionKey || '').trim();
  const store = getStore();
  if (!scopedReseller(store, req, login)) {
    return res.status(404).json({ error: 'Revendeur introuvable.' });
  }
  let revoked = 0;
  for (const [sid, s] of Object.entries(store.sessions)) {
    if (s.login === login && hashSessionId(sid) === sessionKey) {
      delete store.sessions[sid];
      revoked++;
    }
  }
  if (revoked > 0) saveStore(store);
  return res.json({ ok: true, revoked_count: revoked });
});

// Admin: suspend access of a specific device to this reseller account (+ kick its sessions)
app.post(['/api/v1/portal/admin/resellers/:login/devices/block', '/api/v1/vendor/resellers/:login/devices/block', '/api/v1/reseller/resellers/:login/devices/block'], requireAuth, requireResellerManager, (req, res) => {
  const login = String(req.params.login || '').trim().toLowerCase();
  const store = getStore();
  const rec = scopedReseller(store, req, login);
  if (!rec) {
    return res.status(404).json({ error: 'Revendeur introuvable.' });
  }
  const sessionKey = String(req.body?.session_key || '').trim();
  let deviceId = String(req.body?.device_id || '').trim();
  let label = String(req.body?.label || '').trim();
  let ip = String(req.body?.ip || '').trim();

  if (sessionKey) {
    for (const [sid, s] of Object.entries(store.sessions)) {
      if (s.login === login && hashSessionId(sid) === sessionKey) {
        if (!deviceId && s.deviceId) deviceId = s.deviceId;
        if (!label && s.deviceLabel) label = s.deviceLabel;
        if (!ip && s.ip) ip = s.ip;
      }
    }
  }

  let revoked = 0;
  for (const [sid, s] of Object.entries(store.sessions)) {
    if (s.login === login && ((sessionKey && hashSessionId(sid) === sessionKey) || (deviceId && s.deviceId === deviceId))) {
      delete store.sessions[sid];
      revoked++;
    }
  }

  if (deviceId) {
    if (!rec.blocked_devices) rec.blocked_devices = {};
    rec.blocked_devices[deviceId] = {
      device_id: deviceId,
      label: label || 'Appareil suspendu',
      ip: ip || '—',
      blocked_at: Math.floor(Date.now() / 1000),
    };
  }
  saveStore(store);
  return res.json({ ok: true, blocked: Boolean(deviceId), revoked_count: revoked });
});

// Admin: unblock a suspended device for this reseller account
app.delete(['/api/v1/portal/admin/resellers/:login/devices/:deviceId', '/api/v1/vendor/resellers/:login/devices/:deviceId', '/api/v1/reseller/resellers/:login/devices/:deviceId'], requireAuth, requireResellerManager, (req, res) => {
  const login = String(req.params.login || '').trim().toLowerCase();
  const deviceId = String(req.params.deviceId || '').trim();
  const store = getStore();
  const rec = scopedReseller(store, req, login);
  if (!rec) {
    return res.status(404).json({ error: 'Revendeur introuvable.' });
  }
  if (rec.blocked_devices && rec.blocked_devices[deviceId]) {
    delete rec.blocked_devices[deviceId];
    saveStore(store);
  }
  return res.json({ ok: true });
});

// Admin: force logout all active sessions of a reseller
app.post(['/api/v1/portal/admin/resellers/:login/logout-all', '/api/v1/vendor/resellers/:login/logout-all', '/api/v1/reseller/resellers/:login/logout-all'], requireAuth, requireResellerManager, (req, res) => {
  const login = String(req.params.login || '').trim().toLowerCase();
  const store = getStore();
  if (!scopedReseller(store, req, login)) {
    return res.status(404).json({ error: 'Revendeur introuvable.' });
  }
  let revoked = 0;
  for (const [sid, s] of Object.entries(store.sessions)) {
    if (s.login === login) {
      delete store.sessions[sid];
      revoked++;
    }
  }
  if (revoked > 0) saveStore(store);
  return res.json({ ok: true, revoked_count: revoked });
});

// Admin: delete reseller
app.delete(['/api/v1/portal/admin/resellers/:login', '/api/v1/vendor/resellers/:login', '/api/v1/reseller/resellers/:login'], requireAuth, requireResellerManager, (req, res) => {
  const login = String(req.params.login || '').trim().toLowerCase();
  const store = getStore();
  if (!scopedReseller(store, req, login)) {
    return res.status(404).json({ error: 'Revendeur introuvable.' });
  }
  const removed = descendantsOf(store, login);
  // Ce qui reste dû aux comptes supprimés (gains pas encore versés) : on prévient avant, pour éviter les litiges
  let owed = 0;
  for (const l of removed) {
    const e = resellerEarnings(store, l);
    owed += e.available + e.pending;
  }
  const preview = { count: removed.size, others: Math.max(0, removed.size - 1), owed };
  if (req.query.dry === '1') return res.json({ ok: true, ...preview });
  if (owed > 0 && req.query.force !== '1') {
    return res.status(409).json({ error: `Il reste ${owed.toLocaleString('fr-FR')} F de gains à verser. Payez-les avant de supprimer, ou confirmez la suppression.`, code: 'owed', ...preview });
  }
  for (const l of removed) delete store.resellers[l];
  for (const [sid, s] of Object.entries(store.sessions)) {
    if (removed.has(s.login)) delete store.sessions[sid];
  }
  // Son WhatsApp branché (bot QR) est débranché aussi : sinon il restait connecté sur le serveur
  for (const l of removed) void qrStop(l, true).catch(() => {});
  saveStore(store);
  return res.json({ ok: true, ...preview });
});

// ─────────────────────────────────────────────────────────────────────────────
// VENDEURS INDÉPENDANTS (gérés par l'admin, sans jamais voir leur clé ni leurs ventes)
// ─────────────────────────────────────────────────────────────────────────────
function vendorPublicView(store: StoreData, v: VendorRecord) {
  const nowMs = Date.now();
  let activeSessions = 0;
  for (const s of Object.values(store.sessions)) {
    if (s.login === v.login && s.role === 'vendor' && s.expiresAt > nowMs) activeSessions++;
  }
  return {
    login: v.login,
    name: v.name,
    phone: v.phone,
    enabled: v.enabled,
    notes: v.notes,
    created_at: v.created_at,
    last_login_at: v.last_login_at,
    active_sessions: activeSessions,
    api_key_configured: Boolean(v.api_key),
    api_key_mode: v.api_key ? v.api_key.mode : null,
    // Totaux seulement : aucun détail de vente
    totals: (() => {
      const t = summarizeOrders(Object.values(store.orders).filter((o) => o.tenant === v.login));
      return { succeeded_orders: t.succeeded_orders, revenue_fcfa: t.revenue_fcfa, today_revenue: t.today_revenue };
    })(),
  };
}

function revokeSessionsOf(store: StoreData, login: string): number {
  let revoked = 0;
  for (const [sid, s] of Object.entries(store.sessions)) {
    if (s.login === login) {
      delete store.sessions[sid];
      revoked++;
    }
  }
  return revoked;
}

// Admin : liste des vendeurs (aucune clé, aucune vente détaillée)
// ── Statistiques globales de tout Netpass (admin) ──
// Pour les vendeurs : uniquement des totaux (ventes, encaissé, comptes). Jamais leurs clients, codes ni gains.
app.get('/api/v1/portal/admin/global-stats', requireAuth, requireAdmin, (req, res) => {
  const store = getStore();
  const nowSec = Math.floor(Date.now() / 1000);
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const since = nowSec - days * 86400;
  const today = doualaDay(nowSec);
  const blank = () => ({ sales: 0, revenue: 0, mine_sales: 0, mine_revenue: 0, my_gain: 0 });
  const periods = { today: blank(), d7: blank(), d30: blank(), all: blank() };
  const series = new Map<string, { date: string; sales: number; revenue: number; mine_sales: number; mine_revenue: number }>();
  for (let i = days - 1; i >= 0; i--) {
    const d = doualaDay(nowSec - i * 86400);
    series.set(d, { date: d, sales: 0, revenue: 0, mine_sales: 0, mine_revenue: 0 });
  }
  const vendorsAgg = new Map<string, { login: string; sales: number; revenue: number; last_sale_at: number }>();
  const mineAgg = new Map<string, { login: string; sales: number; revenue: number; gain: number }>();
  const plansAgg = new Map<string, { plan_name: string; sales: number; revenue: number }>();
  const activeSellers = new Set<string>(); // revendeurs (ou vendeurs) ayant vendu sur 7 jours
  const activeVendors = new Set<string>();
  for (const o of Object.values(store.orders)) {
    if (o.status !== 'succeeded') continue;
    const t = o.created_at || 0;
    const price = Math.round(Number(o.customer_price) || 0);
    const mine = !o.tenant;
    const gain = mine ? netMargin(o) : 0;
    const buckets: Array<keyof typeof periods> = ['all'];
    if (t >= nowSec - 30 * 86400) buckets.push('d30');
    if (t >= nowSec - 7 * 86400) buckets.push('d7');
    if (doualaDay(t) === today) buckets.push('today');
    for (const b of buckets) {
      const p = periods[b];
      p.sales++;
      p.revenue += price;
      if (mine) {
        p.mine_sales++;
        p.mine_revenue += price;
        p.my_gain += gain;
      }
    }
    if (t >= nowSec - 7 * 86400) {
      activeSellers.add(o.reseller_login);
      if (o.tenant) activeVendors.add(o.tenant);
    }
    const s = series.get(doualaDay(t));
    if (s) {
      s.sales++;
      s.revenue += price;
      if (mine) {
        s.mine_sales++;
        s.mine_revenue += price;
      }
    }
    if (t < since) continue;
    if (o.tenant) {
      const v = vendorsAgg.get(o.tenant) || { login: o.tenant, sales: 0, revenue: 0, last_sale_at: 0 };
      v.sales++;
      v.revenue += price;
      v.last_sale_at = Math.max(v.last_sale_at, t);
      vendorsAgg.set(o.tenant, v);
    } else {
      const mk = o.upline2 || o.upline || o.reseller_login;
      const m = mineAgg.get(mk) || { login: mk, sales: 0, revenue: 0, gain: 0 };
      m.sales++;
      m.revenue += price;
      m.gain += gain;
      mineAgg.set(mk, m);
    }
    const key = String(o.plan_name || '') || '—';
    const pl = plansAgg.get(key) || { plan_name: key, sales: 0, revenue: 0 };
    pl.sales++;
    pl.revenue += price;
    plansAgg.set(key, pl);
  }
  const resellers = Object.values(store.resellers);
  const vendors = Object.values(store.vendors);
  const month = nowSec - 30 * 86400;
  const resellerCount = (owner: string | null) => resellers.filter((r) => (r.owner || null) === owner);
  return res.json({
    days,
    periods,
    series: [...series.values()],
    accounts: {
      vendors: vendors.length,
      vendors_enabled: vendors.filter((v) => v.enabled).length,
      vendors_active: activeVendors.size,
      vendors_new: vendors.filter((v) => (v.created_at || 0) >= month).length,
      resellers: resellers.length,
      resellers_mine: resellerCount(null).length,
      resellers_vendors: resellers.length - resellerCount(null).length,
      resellers_active: resellers.filter((r) => activeSellers.has(r.login)).length,
      resellers_new: resellers.filter((r) => (r.created_at || 0) >= month).length,
    },
    vendors: [...vendorsAgg.values()]
      .concat(vendors.filter((v) => !vendorsAgg.has(v.login)).map((v) => ({ login: v.login, sales: 0, revenue: 0, last_sale_at: 0 })))
      .sort((a, b) => b.revenue - a.revenue || a.login.localeCompare(b.login))
      .slice(0, 50)
      .map((v) => {
        const own = resellerCount(v.login);
        return {
          ...v,
          name: store.vendors[v.login]?.name || v.login,
          enabled: store.vendors[v.login]?.enabled !== false,
          resellers: own.length,
          resellers_active: own.filter((r) => activeSellers.has(r.login)).length,
        };
      }),
    my_resellers: [...mineAgg.values()]
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 20)
      .map((m) => ({ ...m, name: m.login === ADMIN_LOGIN ? 'Mes ventes directes' : store.resellers[m.login]?.name || m.login, me: m.login === ADMIN_LOGIN })),
    plans: [...plansAgg.values()].sort((a, b) => b.sales - a.sales).slice(0, 10),
  });
});

app.get('/api/v1/portal/admin/vendors', requireAuth, requireAdmin, (_req, res) => {
  const store = getStore();
  const vendors = Object.values(store.vendors)
    .sort((a, b) => b.created_at - a.created_at)
    .map((v) => vendorPublicView(store, v));
  return res.json({ vendors });
});

// Admin : créer un vendeur (mot de passe provisoire renvoyé UNE seule fois)
app.post('/api/v1/portal/admin/vendors', requireAuth, requireAdmin, (req, res) => {
  const rawLogin = String(req.body?.login || '').trim().toLowerCase();
  const name = String(req.body?.name || rawLogin).trim();
  const phone = String(req.body?.phone || '').trim();
  const notes = String(req.body?.notes || '').trim();
  if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(rawLogin)) {
    return res.status(400).json({
      error: 'L’identifiant doit contenir 3 à 40 caractères (lettres, chiffres, . _ -).',
    });
  }
  const store = getStore();
  if (isLoginTaken(store, rawLogin)) {
    return res.status(409).json({ error: 'Cet identifiant est déjà utilisé.' });
  }
  const generatedPassword = generateGenyStylePassword();
  const record: VendorRecord = {
    login: rawLogin,
    name: name.slice(0, 80) || rawLogin,
    phone: phone.slice(0, 30),
    password_hash: hashPassword(generatedPassword),
    enabled: true,
    notes: notes.slice(0, 200),
    created_at: Math.floor(Date.now() / 1000),
    last_login_at: null,
  };
  store.vendors[rawLogin] = record;
  saveStore(store);
  return res.status(201).json({ ok: true, generated_password: generatedPassword, vendor: vendorPublicView(store, record) });
});

// Admin : modifier un vendeur (nom, téléphone, note, suspendre/réactiver, nouveau mot de passe)
app.put('/api/v1/portal/admin/vendors/:login', requireAuth, requireAdmin, (req, res) => {
  const login = String(req.params.login || '').trim().toLowerCase();
  const store = getStore();
  const rec = store.vendors[login];
  if (!rec) return res.status(404).json({ error: 'Vendeur introuvable.' });
  if (typeof req.body?.name === 'string' && req.body.name.trim()) rec.name = req.body.name.trim().slice(0, 80);
  if (typeof req.body?.phone === 'string') rec.phone = req.body.phone.trim().slice(0, 30);
  if (typeof req.body?.notes === 'string') rec.notes = req.body.notes.trim().slice(0, 200);
  if (typeof req.body?.enabled === 'boolean') {
    rec.enabled = req.body.enabled;
    if (!rec.enabled) {
      revokeSessionsOf(store, login);
      for (const r of Object.values(store.resellers)) if (r.owner === login) revokeSessionsOf(store, r.login);
    }
  }
  let newPassword: string | null = null;
  if (req.body?.reset_password === true) {
    newPassword = generateGenyStylePassword();
    rec.password_hash = hashPassword(newPassword);
    revokeSessionsOf(store, login);
  }
  saveStore(store);
  return res.json({ ok: true, vendor: vendorPublicView(store, rec), ...(newPassword ? { generated_password: newPassword } : {}) });
});

// Admin : déconnecter un vendeur de tous ses appareils
app.post('/api/v1/portal/admin/vendors/:login/logout-all', requireAuth, requireAdmin, (req, res) => {
  const login = String(req.params.login || '').trim().toLowerCase();
  const store = getStore();
  if (!store.vendors[login]) return res.status(404).json({ error: 'Vendeur introuvable.' });
  const revoked = revokeSessionsOf(store, login);
  if (revoked > 0) saveStore(store);
  return res.json({ ok: true, revoked_count: revoked });
});

// Admin : supprimer un vendeur
app.delete('/api/v1/portal/admin/vendors/:login', requireAuth, requireAdmin, (req, res) => {
  const login = String(req.params.login || '').trim().toLowerCase();
  const store = getStore();
  if (!store.vendors[login]) return res.status(404).json({ error: 'Vendeur introuvable.' });
  const siens = Object.values(store.resellers).filter((r) => r.owner === login);
  let owed = 0;
  for (const r of siens) {
    const e = resellerEarnings(store, r.login);
    owed += e.available + e.pending;
  }
  const preview = { count: siens.length, owed };
  if (req.query.dry === '1') return res.json({ ok: true, ...preview });
  if (owed > 0 && req.query.force !== '1') {
    return res.status(409).json({ error: `Ce vendeur doit encore ${owed.toLocaleString('fr-FR')} F à ses distributeurs. Confirmez pour supprimer quand même.`, code: 'owed', ...preview });
  }
  delete store.vendors[login];
  revokeSessionsOf(store, login);
  // Ses revendeurs disparaissent avec lui (leurs ventes restent rattachées au vendeur)
  for (const r of Object.values(store.resellers)) {
    if (r.owner === login) {
      delete store.resellers[r.login];
      revokeSessionsOf(store, r.login);
      void qrStop(r.login, true).catch(() => {});
    }
  }
  void qrStop(login, true).catch(() => {});
  saveStore(store);
  return res.json({ ok: true, ...preview });
});

// ─────────────────────────────────────────────────────────────────────────────
// ESPACE VENDEUR : sa propre clé API (jamais renvoyée, seulement les 4 derniers caractères)
// ─────────────────────────────────────────────────────────────────────────────
app.get('/api/v1/vendor/api-key', requireAuth, requireVendor, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const rec = getStore().vendors[session.login];
  if (!rec) return res.status(404).json({ error: 'Compte vendeur introuvable.' });
  return res.json({ ...vendorKeyView(rec.api_key), vault_ready: Boolean(NETPASS_MASTER_KEY) });
});

// Enregistrer ou remplacer la clé (mot de passe du vendeur exigé)
app.put('/api/v1/vendor/api-key', requireAuth, requireVendor, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  if (!NETPASS_MASTER_KEY) {
    return res.status(503).json({ error: 'Le coffre des clés n’est pas encore activé sur le serveur. Prévenez l’administrateur.', code: 'vault_not_ready' });
  }
  const plain = String(req.body?.api_key || '').trim();
  const password = String(req.body?.password || '');
  const rec0 = getStore().vendors[session.login];
  if (!rec0) return res.status(404).json({ error: 'Compte vendeur introuvable.' });
  const rlKey = `vendor-key:${session.login}`;
  const rl = checkLoginRateLimit(rlKey);
  if (!rl.allowed) {
    return res.status(429).json({ error: `Trop d’essais. Réessayez dans ${Math.ceil(rl.retryAfterSec / 60)} min.`, code: 'rate_limited' });
  }
  if (!verifyPassword(password, rec0.password_hash)) {
    recordLoginFailure(rlKey);
    return res.status(401).json({ error: 'Mot de passe incorrect.', code: 'wrong_password' });
  }
  clearLoginFailure(rlKey);
  const m = VENDOR_KEY_PATTERN.exec(plain);
  if (!m) {
    return res.status(400).json({ error: 'Format de clé invalide : elle commence par gk_live_ ou gk_test_, suivi de 40 caractères.', code: 'bad_key_format' });
  }
  const check = await checkVendorKey(plain);
  if (check === 'invalid') {
    return res.status(400).json({ error: 'Le fournisseur refuse cette clé. Vérifiez-la et réessayez.', code: 'key_rejected' });
  }
  const store = getStore();
  const rec = store.vendors[session.login];
  if (!rec) return res.status(404).json({ error: 'Compte vendeur introuvable.' });
  const now = Math.floor(Date.now() / 1000);
  rec.api_key = {
    enc: encryptVendorKey(rec.login, plain),
    last4: plain.slice(-4),
    mode: m[1] === 'live' ? 'live' : 'test',
    added_at: now,
    check,
    checked_at: now,
  };
  accountCache.delete(rec.login);
  plansCache.delete(rec.login);
  // Nouvelle clé = peut-être un autre compte : l'ancien secret ne vaut plus.
  // Si le webhook était branché, on le rebranche tout de suite avec la nouvelle clé.
  const etaitBranche = Boolean(rec.webhook?.enc_secret);
  if (rec.webhook) rec.webhook = { ...rec.webhook, enc_secret: null, enabled: false };
  saveStore(store);
  if (etaitBranche) {
    reparationsWebhook.delete(rec.login);
    reparerWebhookVendeur(rec.login, 'nouvelle clé API');
  }
  return res.json({ ok: true, ...vendorKeyView(rec.api_key), vault_ready: true });
});

// ── Webhook du vendeur ─────────────────────────────────────────────────────
function publicBaseUrl(req: express.Request): string {
  return SITE_URL || `${req.protocol}://${req.get('host') || ''}`;
}
function isLocalAddress(base: string): boolean {
  try {
    const h = new URL(base).hostname;
    return h === 'localhost' || h.endsWith('.localhost') || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[?::1\]?$)/.test(h);
  } catch {
    return true;
  }
}
function vendorWebhookView(rec: VendorRecord, req: express.Request) {
  const w = rec.webhook;
  const active = Boolean(w?.enabled && w.enc_secret);
  return {
    active,
    url: active ? w!.url : null,
    local_address: isLocalAddress(publicBaseUrl(req)),
  };
}
// Rebranche le webhook d'un vendeur chez Geny avec sa clé actuelle (au plus une fois par heure et par vendeur)
const reparationsWebhook = new Map<string, number>();
const signaturesRefusees = new Map<string, number[]>();
function reparerWebhookVendeur(login: string, raison: string) {
  const now = Date.now();
  if (now - (reparationsWebhook.get(login) || 0) < 3600_000) return;
  reparationsWebhook.set(login, now);
  setImmediate(async () => {
    try {
      const rec0 = getStore().vendors[login];
      if (!rec0?.api_key || !rec0.webhook?.id) return;
      const key = decryptVendorKey(login, rec0.api_key.enc);
      if (!key) return;
      const base = (process.env.SITE_URL || '').replace(/\/+$/, '');
      const url = rec0.webhook.url || (base ? `${base}/api/webhooks/v/${rec0.webhook.id}` : '');
      if (!/^https:\/\//.test(url)) return;
      const { data } = await callGenyApi('/webhook', 'PUT', { url, enabled: true, rotate_secret: true }, 15_000, key);
      const secret = typeof data?.secret === 'string' && data.secret.startsWith('whsec_') ? data.secret : null;
      if (!secret) return;
      const store = getStore();
      const rec = store.vendors[login];
      if (!rec?.webhook) return;
      rec.webhook = { ...rec.webhook, url, enc_secret: encryptVendorKey(login, secret, 'webhook'), enabled: true, configured_at: Math.floor(Date.now() / 1000) };
      saveStore(store);
      console.log(`[vendor-webhook] ${login}: webhook rebranché (${raison})`);
    } catch (err: any) {
      console.warn(`[vendor-webhook] ${login}: rebranchement impossible (${err?.code || err?.message || 'erreur'})`);
      reparationsWebhook.set(login, Date.now() - 50 * 60_000); // nouvel essai dans 10 min
    }
  });
}

// Compte principal : nouveau secret demandé à Geny (au plus une fois par heure)
let reparationAdminAt = 0;
function reparerWebhookAdmin(raison: string) {
  if (!GENY_API_KEY || Date.now() - reparationAdminAt < 3600_000) return;
  reparationAdminAt = Date.now();
  setImmediate(async () => {
    try {
      const base = SITE_URL;
      if (!/^https:\/\//.test(base) || isLocalAddress(base)) return;
      const { data } = await callGenyApi('/webhook', 'PUT', { url: `${base}/api/webhooks/geny`, enabled: true, rotate_secret: true }, 15_000);
      if (typeof data?.secret !== 'string' || !data.secret.startsWith('whsec_')) return;
      const store = getStore();
      store.webhookSecretOverride = data.secret;
      saveStore(store);
      invalidateAccountCache();
      console.log(`[webhook] admin: webhook rebranché (${raison})`);
    } catch (err: any) {
      console.warn(`[webhook] admin: rebranchement impossible (${err?.code || err?.message || 'erreur'})`);
      reparationAdminAt = Date.now() - 50 * 60_000;
    }
  });
}

// Contrôle général des webhooks (06/12) : beaucoup de comptes Geny gardaient une vieille adresse
// (ex. geny.pagnol.xyz, l'ancienne boutique) qui répond 404. Au démarrage puis toutes les 6 h, pour l'admin
// et chaque vendeur qui a une clé, on lit l'adresse déclarée chez Geny ; si ce n'est pas celle de Netpass,
// ou si Netpass n'a pas le secret, on déclare la bonne adresse et on garde le nouveau secret.
let controleWebhooksEnCours = false;
async function controlerTousLesWebhooks(raison: string) {
  if (controleWebhooksEnCours) return;
  const base = SITE_URL;
  if (!/^https:\/\//.test(base) || isLocalAddress(base)) return;
  controleWebhooksEnCours = true;
  const bilan = { ok: 0, repares: 0, echecs: 0, details: [] as string[] };
  const pause = () => new Promise((r) => setTimeout(r, 1500));
  const estANous = (u: unknown) => typeof u === 'string' && u.startsWith(base + '/');
  try {
    // 1) Compte principal (admin)
    if (GENY_API_KEY) {
      try {
        const { data } = await callGenyApi('/account', 'GET', undefined, 15_000);
        const w = data?.webhook || {};
        const url = `${base}/api/webhooks/geny`;
        const secret = getEffectiveWebhookSecret(getStore());
        if (w.disabled_by_admin) bilan.details.push('admin: bloqué par Geny');
        else if (estANous(w.url) && w.enabled !== false && secret) bilan.ok++;
        else {
          const { data: d } = await callGenyApi('/webhook', 'PUT', { url, enabled: true, rotate_secret: true }, 15_000);
          if (typeof d?.secret === 'string' && d.secret.startsWith('whsec_')) {
            const store = getStore();
            store.webhookSecretOverride = d.secret;
            saveStore(store);
            invalidateAccountCache();
            bilan.repares++;
            bilan.details.push(`admin: ${String(w.url || 'aucune adresse').slice(0, 60)} → Netpass`);
          } else bilan.echecs++;
        }
      } catch (err: any) {
        bilan.echecs++;
        bilan.details.push(`admin: ${err?.code || err?.message || 'erreur'}`);
      }
      await pause();
    }
    // 2) Chaque vendeur avec une clé lisible
    for (const login of Object.keys(getStore().vendors)) {
      const v0 = getStore().vendors[login];
      if (!v0?.enabled || !v0.api_key) continue;
      const key = decryptVendorKey(login, v0.api_key.enc);
      if (!key) continue;
      try {
        const { data } = await callGenyApi('/account', 'GET', undefined, 15_000, key);
        const w = data?.webhook || {};
        const hookId = v0.webhook?.id || crypto.randomBytes(16).toString('hex');
        const url = `${base}/api/webhooks/v/${hookId}`;
        const ok = w.url === url && w.enabled !== false && Boolean(v0.webhook?.enc_secret && v0.webhook.enabled);
        if (w.disabled_by_admin) bilan.details.push(`${login}: bloqué par Geny`);
        else if (ok) bilan.ok++;
        else {
          const { data: d } = await callGenyApi('/webhook', 'PUT', { url, enabled: true, rotate_secret: true }, 15_000, key);
          const secret = typeof d?.secret === 'string' && d.secret.startsWith('whsec_') ? d.secret : null;
          if (!secret) bilan.echecs++;
          else {
            const store = getStore();
            const rec = store.vendors[login];
            if (rec) {
              rec.webhook = { id: hookId, url, enc_secret: encryptVendorKey(login, secret, 'webhook'), enabled: true, configured_at: Math.floor(Date.now() / 1000) };
              saveStore(store);
              reparationsWebhook.set(login, Date.now());
              bilan.repares++;
              bilan.details.push(`${login}: ${String(w.url || 'aucune adresse').replace(/^https:\/\//, '').slice(0, 50)} → Netpass`);
            }
          }
        }
      } catch (err: any) {
        bilan.echecs++;
        bilan.details.push(`${login}: ${err?.code || err?.message || 'erreur'}`);
      }
      await pause();
    }
  } finally {
    controleWebhooksEnCours = false;
  }
  console.log(`[webhooks] contrôle (${raison}) : ${bilan.ok} déjà bons, ${bilan.repares} rebranchés, ${bilan.echecs} en échec`);
  for (const d of bilan.details.slice(0, 80)) console.log(`[webhooks]   ${d}`);
}

function vendorCtxOrError(login: string, res: express.Response): ApiCtx | null {
  const v = getStore().vendors[login];
  if (!v?.api_key) {
    res.status(409).json({ error: 'Enregistrez d’abord votre clé API.', code: 'vendor_key_missing' });
    return null;
  }
  const key = decryptVendorKey(v.login, v.api_key.enc);
  if (!key) {
    res.status(500).json({ error: 'Votre clé est illisible : enregistrez-la de nouveau.', code: 'vault_error' });
    return null;
  }
  return { tenant: v.login, key };
}

app.get('/api/v1/vendor/webhook', requireAuth, requireVendor, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const rec = getStore().vendors[session.login];
  if (!rec) return res.status(404).json({ error: 'Compte vendeur introuvable.' });
  return res.json(vendorWebhookView(rec, req));
});

// Activer : Netpass déclare l'adresse auprès du fournisseur et garde le secret chiffré
app.post('/api/v1/vendor/webhook', requireAuth, requireVendor, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const ctx = vendorCtxOrError(session.login, res);
  if (!ctx) return;
  const store0 = getStore();
  const rec0 = store0.vendors[session.login];
  const hookId = rec0.webhook?.id || crypto.randomBytes(16).toString('hex');
  const url = `${publicBaseUrl(req)}/api/webhooks/v/${hookId}`;
  try {
    const { data } = await callGenyApi('/webhook', 'PUT', { url, enabled: true, rotate_secret: true }, 15_000, ctx.key);
    const secret = typeof data?.secret === 'string' && data.secret.startsWith('whsec_') ? data.secret : null;
    if (!secret) {
      return res.status(502).json({ error: 'Le fournisseur n’a pas renvoyé de secret. Réessayez.', code: 'no_secret' });
    }
    const store = getStore();
    const rec = store.vendors[session.login];
    if (!rec) return res.status(404).json({ error: 'Compte vendeur introuvable.' });
    rec.webhook = {
      id: hookId,
      enc_secret: encryptVendorKey(rec.login, secret, 'webhook'),
      url,
      enabled: true,
      configured_at: Math.floor(Date.now() / 1000),
    };
    saveStore(store);
    return res.json({ ok: true, ...vendorWebhookView(rec, req) });
  } catch (err: any) {
    return res.status(err.status || 502).json({
      error: err.message || 'Le fournisseur a refusé l’adresse du webhook.',
      code: err.code || 'webhook_error',
      local_address: isLocalAddress(publicBaseUrl(req)),
    });
  }
});

app.post('/api/v1/vendor/webhook/test', requireAuth, requireVendor, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const ctx = vendorCtxOrError(session.login, res);
  if (!ctx) return;
  try {
    await callGenyApi('/webhook/test', 'POST', undefined, 15_000, ctx.key);
    return res.status(202).json({ ok: true });
  } catch (err: any) {
    return res.status(err.status || 502).json({ error: err.message, code: err.code });
  }
});

app.delete('/api/v1/vendor/webhook', requireAuth, requireVendor, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const ctx = vendorCtxOrError(session.login, res);
  if (!ctx) return;
  try {
    await callGenyApi('/webhook', 'DELETE', undefined, 15_000, ctx.key);
  } catch (err: any) {
    if (err?.status !== 404) return res.status(err.status || 502).json({ error: err.message, code: err.code });
  }
  const store = getStore();
  const rec = store.vendors[session.login];
  if (rec?.webhook) rec.webhook = { ...rec.webhook, enc_secret: null, enabled: false };
  saveStore(store);
  return res.json({ ok: true, ...(rec ? vendorWebhookView(rec, req) : { active: false }) });
});

// Totaux de ventes du vendeur connecté
app.get('/api/v1/vendor/summary', requireAuth, requireVendor, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const own = Object.values(getStore().orders).filter((o) => o.tenant === session.login);
  return res.json({ totals: summarizeOrders(own) });
});

// Revérifier la clé déjà enregistrée (par exemple après avoir autorisé l'adresse IP du serveur)
app.post('/api/v1/vendor/api-key/check', requireAuth, requireVendor, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const rec0 = getStore().vendors[session.login];
  if (!rec0?.api_key) return res.status(404).json({ error: 'Aucune clé enregistrée.' });
  const plain = decryptVendorKey(rec0.login, rec0.api_key.enc);
  if (!plain) return res.status(500).json({ error: 'Clé illisible : enregistrez-la de nouveau.', code: 'vault_error' });
  const result = await checkVendorKey(plain);
  const store = getStore();
  const rec = store.vendors[session.login];
  if (!rec?.api_key) return res.status(404).json({ error: 'Aucune clé enregistrée.' });
  rec.api_key.check = result === 'invalid' ? 'rejected' : result;
  rec.api_key.checked_at = Math.floor(Date.now() / 1000);
  saveStore(store);
  return res.json({ ok: true, rejected: result === 'invalid', ...vendorKeyView(rec.api_key), vault_ready: true });
});

// Supprimer la clé (mot de passe exigé)
app.delete('/api/v1/vendor/api-key', requireAuth, requireVendor, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const rec = store.vendors[session.login];
  if (!rec) return res.status(404).json({ error: 'Compte vendeur introuvable.' });
  const rlKey = `vendor-key:${session.login}`;
  const rl = checkLoginRateLimit(rlKey);
  if (!rl.allowed) {
    return res.status(429).json({ error: `Trop d’essais. Réessayez dans ${Math.ceil(rl.retryAfterSec / 60)} min.`, code: 'rate_limited' });
  }
  if (!verifyPassword(String(req.body?.password || ''), rec.password_hash)) {
    recordLoginFailure(rlKey);
    return res.status(401).json({ error: 'Mot de passe incorrect.', code: 'wrong_password' });
  }
  clearLoginFailure(rlKey);
  rec.api_key = null;
  if (rec.webhook) rec.webhook = { ...rec.webhook, enc_secret: null, enabled: false };
  accountCache.delete(rec.login);
  plansCache.delete(rec.login);
  saveStore(store);
  return res.json({ ok: true, configured: false, vault_ready: Boolean(NETPASS_MASTER_KEY) });
});

// Admin: view all local reseller orders
app.get('/api/v1/portal/admin/orders', requireAuth, requireAdmin, (req, res) => {
  const resellerFilter = String(req.query.reseller || '').trim().toLowerCase();
  const store = getStore();
  const orders = Object.values(store.orders)
    .filter((o) => !o.tenant && (!resellerFilter || o.reseller_login === resellerFilter))
    .sort((a, b) => b.created_at - a.created_at)
    .slice(0, 500);
  return res.json({ orders });
});

// Admin: batch reconcile all pending orders immediately against Geny Partner API
app.post('/api/v1/portal/admin/orders/reconcile', requireAuth, requireAdmin, async (_req, res) => {
  const store = getStore();
  const pending = Object.values(store.orders)
    .filter((o) => o.status === 'pending' && !o.tenant)
    .sort((a, b) => b.created_at - a.created_at)
    .slice(0, 25);

  let checked = 0;
  let updated = 0;
  let stillPending = 0;
  let dirty = false;

  for (const rec of pending) {
    checked++;
    try {
      const { data: authOrder } = await callGenyApi(
        `/orders/${encodeURIComponent(rec.order_ref)}`,
        'GET',
        undefined,
        10_000
      );
      if (authOrder && authOrder.status !== rec.status) {
        if (rec.status !== 'succeeded' || authOrder.status === 'succeeded' || authOrder.status === 'refunded') {
          rec.reference = authOrder.reference || rec.reference;
          rec.status = authOrder.status || rec.status;
          rec.final = Boolean(authOrder.final);
          rec.payment = authOrder.payment ?? rec.payment;
          rec.code = authOrder.code ?? rec.code;
          rec.code_kind = authOrder.code_kind ?? rec.code_kind;
          rec.code_balance = authOrder.code_balance ?? rec.code_balance;
          rec.margin = typeof authOrder.margin === 'number' ? authOrder.margin : rec.margin;
          if (authOrder.status === 'succeeded') {
            rec.failure = null;
            rec.failure_reason = undefined;
          } else {
            rec.failure = authOrder.failure ?? rec.failure;
            rec.failure_reason = authOrder.failure?.message || rec.failure_reason;
          }
          rec.updated_at = Math.floor(Date.now() / 1000);
          updated++;
          dirty = true;
        }
      }
      if (rec.status === 'pending') stillPending++;
    } catch {
      stillPending++;
    }
  }

  if (dirty) saveStore(store);
  return res.json({ ok: true, checked, updated, still_pending: stillPending });
});

// Admin: live computed analytics (7-day series, operators, top plans, top resellers)
app.get('/api/v1/portal/admin/analytics', requireAuth, requireAdmin, (_req, res) => {
  const store = getStore();
  // Ventes du compte principal uniquement (les vendeurs ont leurs propres totaux)
  const orders = Object.values(store.orders).filter((o) => !o.tenant);
  const doualaOffsetSec = 3600; // Africa/Douala UTC+1
  const toDoualaDayKey = (unixSec: number) => {
    const d = new Date((unixSec + doualaOffsetSec) * 1000);
    return d.toISOString().slice(0, 10);
  };

  const nowSec = Math.floor(Date.now() / 1000);
  const todayKey = toDoualaDayKey(nowSec);
  const dayKeys: string[] = [];
  for (let i = 6; i >= 0; i--) {
    dayKeys.push(toDoualaDayKey(nowSec - i * 86400));
  }

  const dayMap = new Map<string, {
    date: string;
    label: string;
    total_orders: number;
    succeeded_orders: number;
    revenue_fcfa: number;
    margin_fcfa: number;
  }>();
  const weekdayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric' });
  for (const key of dayKeys) {
    const dt = new Date(`${key}T12:00:00Z`);
    dayMap.set(key, {
      date: key,
      label: weekdayFmt.format(dt).replace('.', ''),
      total_orders: 0,
      succeeded_orders: 0,
      revenue_fcfa: 0,
      margin_fcfa: 0,
    });
  }

  const operators = {
    mtn: { count: 0, revenue: 0 },
    orange: { count: 0, revenue: 0 },
    free: { count: 0, revenue: 0 },
    wallet: { count: 0, revenue: 0 },
  };

  const planAgg = new Map<string, { plan_id: string; plan_name: string; total: number; succeeded: number; revenue: number; margin: number }>();
  const resellerAgg = new Map<string, { login: string; name: string; total: number; succeeded: number; revenue: number; margin: number }>();

  let totalOrders = 0;
  let succeededOrders = 0;
  let pendingOrders = 0;
  let failedOrders = 0;
  let revenueFcfa = 0;
  let marginFcfa = 0;
  let todayOrders = 0;
  let todaySucceeded = 0;
  let todayRevenue = 0;
  let todayMargin = 0;

  for (const o of orders) {
    totalOrders++;
    const isSucceeded = o.status === 'succeeded';
    if (isSucceeded) succeededOrders++;
    else if (o.status === 'pending') pendingOrders++;
    else failedOrders++;

    const price = isSucceeded ? (o.customer_price || 0) : 0;
    const margin = isSucceeded ? netMargin(o) : 0;
    revenueFcfa += price;
    marginFcfa += margin;

    const dk = toDoualaDayKey(o.created_at || nowSec);
    if (dk === todayKey) {
      todayOrders++;
      if (isSucceeded) {
        todaySucceeded++;
        todayRevenue += price;
        todayMargin += margin;
      }
    }

    const dayBucket = dayMap.get(dk);
    if (dayBucket) {
      dayBucket.total_orders++;
      if (isSucceeded) {
        dayBucket.succeeded_orders++;
        dayBucket.revenue_fcfa += price;
        dayBucket.margin_fcfa += margin;
      }
    }

    if (isSucceeded) {
      if ((o.customer_price || 0) === 0 || (o.wholesale_price || 0) === 0) {
        operators.free.count++;
      } else if (o.mode === 'wallet') {
        operators.wallet.count++;
        operators.wallet.revenue += price;
      } else if (o.customer?.operator === 'orange') {
        operators.orange.count++;
        operators.orange.revenue += price;
      } else {
        operators.mtn.count++;
        operators.mtn.revenue += price;
      }
    }

    const pKey = o.plan_id || o.plan_name;
    const pCurr = planAgg.get(pKey) || {
      plan_id: o.plan_id,
      plan_name: o.plan_name,
      total: 0,
      succeeded: 0,
      revenue: 0,
      margin: 0,
    };
    pCurr.total++;
    if (isSucceeded) {
      pCurr.succeeded++;
      pCurr.revenue += price;
      pCurr.margin += margin;
    }
    planAgg.set(pKey, pCurr);

    const rLogin = o.reseller_login || ADMIN_LOGIN;
    const rCurr = resellerAgg.get(rLogin) || {
      login: rLogin,
      name: store.resellers[rLogin]?.name || (rLogin === ADMIN_LOGIN ? ADMIN_DISPLAY_NAME : rLogin),
      total: 0,
      succeeded: 0,
      revenue: 0,
      margin: 0,
    };
    rCurr.total++;
    if (isSucceeded) {
      rCurr.succeeded++;
      rCurr.revenue += price;
      rCurr.margin += margin;
    }
    resellerAgg.set(rLogin, rCurr);
  }

  return res.json({
    totals: {
      total_orders: totalOrders,
      succeeded_orders: succeededOrders,
      pending_orders: pendingOrders,
      failed_orders: failedOrders,
      revenue_fcfa: revenueFcfa,
      margin_fcfa: marginFcfa,
      today_orders: todayOrders,
      today_succeeded: todaySucceeded,
      today_revenue: todayRevenue,
      today_margin: todayMargin,
    },
    days: Array.from(dayMap.values()),
    operators,
    top_plans: Array.from(planAgg.values()).sort((a, b) => b.revenue - a.revenue || b.succeeded - a.succeeded).slice(0, 8),
    top_resellers: Array.from(resellerAgg.values()).sort((a, b) => b.revenue - a.revenue || b.succeeded - a.succeeded).slice(0, 8),
  });
});

// Admin: test webhook via official Geny API
app.post('/api/v1/portal/admin/webhook/test', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const { data, request_id } = await callGenyApi('/webhook/test', 'POST');
    return res.status(202).json({ ...data, request_id });
  } catch (err: any) {
    return res.status(err.status || 400).json({ error: err.message, code: err.code, request_id: err.request_id });
  }
});

// Admin: update or configure Geny webhook (URL, enabled, rotate_secret)
app.put('/api/v1/portal/admin/webhook', requireAuth, requireAdmin, async (req, res) => {
  const payload: Record<string, any> = {};
  if (typeof req.body?.url === 'string' && req.body.url.trim()) {
    payload.url = req.body.url.trim();
  }
  if (typeof req.body?.enabled === 'boolean') {
    payload.enabled = req.body.enabled;
  }
  if (req.body?.rotate_secret === true) {
    payload.rotate_secret = true;
  }
  if (Object.keys(payload).length === 0) {
    return res.status(400).json({ error: 'Aucune modification webhook fournie.', code: 'invalid_request' });
  }
  try {
    const { data, request_id } = await callGenyApi('/webhook', 'PUT', payload);
    invalidateAccountCache();
    if (typeof data?.secret === 'string' && data.secret.startsWith('whsec_')) {
      const store = getStore();
      store.webhookSecretOverride = data.secret;
      saveStore(store);
    }
    return res.json({ ...data, request_id });
  } catch (err: any) {
    return res.status(err.status || 400).json({ error: err.message, code: err.code, request_id: err.request_id });
  }
});

// Admin: delete Geny webhook
app.delete('/api/v1/portal/admin/webhook', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const { data, request_id } = await callGenyApi('/webhook', 'DELETE');
    invalidateAccountCache();
    const store = getStore();
    if (store.webhookSecretOverride) {
      delete store.webhookSecretOverride;
      saveStore(store);
    }
    return res.json({ ...data, request_id });
  } catch (err: any) {
    return res.status(err.status || 400).json({ error: err.message, code: err.code, request_id: err.request_id });
  }
});

// Admin: cursor pagination for Geny /orders, /ledger, /events
app.get('/api/v1/portal/admin/geny/list', requireAuth, requireAdmin, async (req, res) => {
  const resource = String(req.query.resource || '');
  const startingAfter = String(req.query.starting_after || '').trim();
  const limitRaw = Number(req.query.limit || 50);
  const limit = Math.min(100, Math.max(1, Number.isFinite(limitRaw) ? Math.round(limitRaw) : 50));

  const params = new URLSearchParams();
  params.set('limit', String(limit));
  if (startingAfter) params.set('starting_after', startingAfter);

  let endpoint = '';
  if (resource === 'orders') {
    const status = String(req.query.status || '').trim();
    const mode = String(req.query.mode || '').trim();
    if (status && ['pending', 'succeeded', 'failed', 'expired', 'refunded'].includes(status)) {
      params.set('status', status);
    }
    if (mode && ['direct', 'wallet'].includes(mode)) {
      params.set('mode', mode);
    }
    endpoint = `/orders?${params.toString()}`;
  } else if (resource === 'ledger_earnings') {
    params.set('account', 'earnings');
    endpoint = `/ledger?${params.toString()}`;
  } else if (resource === 'ledger_wallet') {
    params.set('account', 'wallet');
    endpoint = `/ledger?${params.toString()}`;
  } else if (resource === 'events') {
    const evType = String(req.query.type || '').trim();
    if (evType) params.set('type', evType);
    endpoint = `/events?${params.toString()}`;
  } else {
    return res.status(400).json({ error: 'Ressource invalide.', code: 'invalid_request' });
  }

  try {
    const { data, request_id } = await callGenyApi(endpoint, 'GET');
    const store = getStore();
    const rows =
      resource === 'orders'
        ? (data?.data || []).map((o: any) => {
            const found = store.orders[o.order_ref];
            const localRec = found && !found.tenant ? found : undefined;
            return {
              ...o,
              is_local: Boolean(localRec),
              reseller_login: localRec?.reseller_login || null,
            };
          })
        : data?.data || [];
    return res.json({
      ok: true,
      data: rows,
      has_more: Boolean(data?.has_more),
      ...(typeof data?.balance === 'number' ? { balance: data.balance } : {}),
      request_id,
    });
  } catch (err: any) {
    return res.status(err.status || 502).json({ error: err.message, code: err.code, request_id: err.request_id });
  }
});

// Admin: dismiss financial alerts
app.post('/api/v1/portal/admin/alerts/dismiss', requireAuth, requireAdmin, (req, res) => {
  const store = getStore();
  if (!Array.isArray(store.financialAlerts)) store.financialAlerts = [];
  const all = req.body?.all === true;
  const id = String(req.body?.id || '').trim();
  if (all) {
    for (const a of store.financialAlerts) a.read = true;
  } else if (id) {
    const item = store.financialAlerts.find((a) => a.id === id);
    if (item) item.read = true;
  }
  saveStore(store);
  return res.json({ ok: true, alerts: store.financialAlerts.slice(0, 20) });
});

// Admin: test-mode wallet credit (only works with gk_test_* key; returns 403 test_mode_only in live mode)
app.post('/api/v1/portal/admin/test/wallet/credit', requireAuth, requireAdmin, async (req, res) => {
  const amount = Math.round(Number(req.body?.amount || 0));
  const nonce = String(req.body?.nonce || `adm-${Date.now()}`).trim().slice(0, 64);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
    return res.status(400).json({ error: 'Montant invalide (1 à 1 000 000 FCFA).', code: 'invalid_request' });
  }
  try {
    const { data, request_id } = await callGenyApi('/test/wallet/credit', 'POST', { amount, nonce });
    invalidateAccountCache();
    return res.json({ ok: true, ...data, request_id });
  } catch (err: any) {
    return res.status(err.status || 400).json({ error: err.message, code: err.code, request_id: err.request_id });
  }
});

// Admin: test-mode order outcome simulation (only works with gk_test_* key)
app.post('/api/v1/portal/admin/test/orders/:order_ref/simulate', requireAuth, requireAdmin, async (req, res) => {
  const orderRef = String(req.params.order_ref || '').trim();
  const outcome = String(req.body?.outcome || '').trim();
  if (!orderRef || !['succeeded', 'failed', 'expired'].includes(outcome)) {
    return res.status(400).json({ error: 'Issue attendue : succeeded, failed ou expired.', code: 'invalid_request' });
  }
  try {
    const { data: authOrder, request_id } = await callGenyApi(
      `/test/orders/${encodeURIComponent(orderRef)}/simulate`,
      'POST',
      { outcome }
    );
    invalidateAccountCache();
    const store = getStore();
    const found = store.orders[orderRef];
    const rec = found && !found.tenant ? found : undefined;
    if (rec && authOrder) {
      rec.reference = authOrder.reference || rec.reference;
      rec.status = authOrder.status || rec.status;
      rec.final = Boolean(authOrder.final);
      rec.payment = authOrder.payment ?? rec.payment;
      rec.code = authOrder.code ?? rec.code;
      rec.code_kind = authOrder.code_kind ?? rec.code_kind;
      rec.code_balance = authOrder.code_balance ?? rec.code_balance;
      rec.margin = typeof authOrder.margin === 'number' ? authOrder.margin : rec.margin;
      if (authOrder.status === 'succeeded') {
        rec.failure = null;
        rec.failure_reason = undefined;
      } else {
        rec.failure = authOrder.failure ?? rec.failure;
        rec.failure_reason = authOrder.failure?.message || rec.failure_reason;
      }
      rec.updated_at = Math.floor(Date.now() / 1000);
      saveStore(store);
    }
    return res.json({ ok: true, order: authOrder, request_id });
  } catch (err: any) {
    return res.status(err.status || 400).json({ error: err.message, code: err.code, request_id: err.request_id });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. DISABLED SIMULATORS & PUBLIC SOURCE LEAKS
// ─────────────────────────────────────────────────────────────────────────────
app.all('/api/shop/orders/:order_ref/simulate', (_req, res) => {
  res.status(410).json({ error: 'Simulateur local désactivé en production.', code: 'not_found' });
});
// ─────────────────────────────────────────────────────────────────────────────
// 6b. BOT WHATSAPP (un numéro Netpass officiel, un lien par vendeur / revendeur)
// Le client écrit au numéro Netpass avec le code du vendeur (NP-identifiant) ;
// le bot affiche les forfaits et prix de CE vendeur, prend le numéro Mobile Money,
// lance le paiement chez Geny avec la clé du bon compte, puis renvoie le code.
// ─────────────────────────────────────────────────────────────────────────────
const WA_GRAPH_BASE = (process.env.WHATSAPP_GRAPH_URL || 'https://graph.facebook.com/v23.0').replace(/\/+$/, '');
const WA_VAULT_LOGIN = '__whatsapp__';
const WA_CODE_RE = /\bNP[-\s]?([a-z0-9][a-z0-9._-]{2,39})/i;
const BOT_DEFAULTS: BotSettings = { enabled: true, hidden: [], prices: {} };

const fmtF = (n: number) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR').replace(/[  ]/g, ' ')} F`;
const fmtPhone = (p9: string) => p9.replace(/^(\d)(\d{2})(\d{2})(\d{2})(\d{2})$/, '$1$2 $3 $4 $5');
const opLabel = (op: string) => (op === 'orange' ? 'Orange Money' : 'MTN Mobile Money');
const cut = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1) + '…');

// 07/12 : prix client choisi par le vendeur (ou l'admin) pour ses propres ventes, sur le site comme dans le bot
// (rangé avec les prix du bot : un seul prix partout). null = prix conseillé par Geny.
function sellerOwnPrice(store: StoreData, session: SessionRecord, plan: any): number | null {
  if (session.role !== 'admin' && session.role !== 'vendor') return null;
  const settings = session.role === 'admin' ? store.adminBot : store.vendors[session.login]?.bot;
  const v = settings?.prices?.[plan.id];
  const { minP, maxP } = planBounds(plan);
  return typeof v === 'number' && v >= minP && v <= maxP ? Math.round(v) : null;
}
function botSettingsOf(store: StoreData, login: string): BotSettings {
  if (login === ADMIN_LOGIN) return store.adminBot || BOT_DEFAULTS;
  return store.vendors[login]?.bot || store.resellers[login]?.bot || BOT_DEFAULTS;
}

function waConfig(): WhatsAppConfig | null {
  return getStore().whatsapp || null;
}
function waToken(cfg: WhatsAppConfig): string | null {
  return decryptVendorKey(WA_VAULT_LOGIN, cfg.enc_token, 'whatsapp');
}

// Une « ligne » = un numéro WhatsApp qui répond : celui de Netpass (key '') ou celui d'un vendeur (key = son identifiant)
interface WaLine {
  key: string;
  cfg?: WhatsAppConfig;
  seller: string | null;
  // Numéro branché par QR code : envoi par la session WhatsApp du vendeur
  send?: (to: string, message: any) => Promise<boolean>;
  token: () => string | null;
  secret: () => string | null;
}
function ownWaOf(store: StoreData, login: string): WhatsAppConfig | null {
  return store.vendors[login]?.wa_own || store.resellers[login]?.wa_own || null;
}
function netpassLine(): WaLine | null {
  const cfg = waConfig();
  if (!cfg) return null;
  return {
    key: '',
    cfg,
    seller: null,
    token: () => waToken(cfg),
    secret: () => (cfg.enc_app_secret ? decryptVendorKey(WA_VAULT_LOGIN, cfg.enc_app_secret, 'whatsapp-secret') : null),
  };
}
function ownLine(login: string): WaLine | null {
  const cfg = ownWaOf(getStore(), login);
  if (!cfg) return null;
  return {
    key: login,
    cfg,
    seller: login,
    token: () => decryptVendorKey(login, cfg.enc_token, 'wa-own'),
    secret: () => (cfg.enc_app_secret ? decryptVendorKey(login, cfg.enc_app_secret, 'wa-own-secret') : null),
  };
}
function lineByKey(key: string | undefined): WaLine | null {
  if (key && key.startsWith('qr:')) return qrLine(key.slice(3));
  return key ? ownLine(key) : netpassLine();
}
function lineByHook(hookId: string): WaLine | null {
  if (!/^[a-f0-9]{32}$/.test(hookId)) return null;
  const store = getStore();
  const owner = [...Object.values(store.vendors), ...Object.values(store.resellers)].find((r: any) => r.wa_own?.hook_id === hookId);
  return owner ? ownLine(owner.login) : null;
}

interface BotSeller {
  login: string;
  kind: 'admin' | 'vendor' | 'reseller';
  name: string;
  ctx: ApiCtx;
  reseller: ResellerRecord | null;
  settings: BotSettings;
}

// Qui vend par ce lien, avec quelle clé Geny. reason : unknown (code inexistant), off (bot coupé), closed (compte non prêt)
function resolveBotSeller(loginRaw: string, ignoreSwitch = false): { seller?: BotSeller; reason?: 'unknown' | 'off' | 'closed' } {
  const login = String(loginRaw || '').toLowerCase().replace(/[._-]+$/, '');
  const store = getStore();
  const settings = botSettingsOf(store, login);
  if (login === ADMIN_LOGIN) {
    if (!settings.enabled && !ignoreSwitch) return { reason: 'off' };
    if (!GENY_API_KEY) return { reason: 'closed' };
    return { seller: { login, kind: 'admin', name: ADMIN_DISPLAY_NAME || 'Netpass', ctx: MAIN_CTX, reseller: null, settings } };
  }
  const v = store.vendors[login];
  if (v) {
    if (!settings.enabled && !ignoreSwitch) return { reason: 'off' };
    const ctx = v.enabled ? ctxForOwner(login) : null;
    if (!ctx) return { reason: 'closed' };
    return { seller: { login, kind: 'vendor', name: v.name || login, ctx, reseller: null, settings } };
  }
  const r = store.resellers[login];
  if (r) {
    if (!settings.enabled && !ignoreSwitch) return { reason: 'off' };
    if (!r.enabled || !r.modes.direct) return { reason: 'closed' };
    let ctx: ApiCtx | null = MAIN_CTX;
    if (r.owner) {
      const owner = store.vendors[r.owner];
      ctx = owner?.enabled ? ctxForOwner(r.owner) : null;
    } else if (!GENY_API_KEY) ctx = null;
    if (!ctx) return { reason: 'closed' };
    return { seller: { login, kind: 'reseller', name: r.name || login, ctx, reseller: r, settings } };
  }
  return { reason: 'unknown' };
}

// Revendeur ou distributeur : son prix bot ne descend jamais sous le prix que son vendeur lui a fixé
function resellerBotBounds(store: StoreData, r: ResellerRecord, plan: any) {
  const { maxP } = planBounds(plan);
  const min = Math.min(resellerBasePrice(store, r, plan), maxP);
  // 08/12 : le bot d'un revendeur / distributeur vend au prix fixé par son vendeur (pas de gain dans Netpass)
  return { min, max: min, def: min };
}
function botPlanPrice(store: StoreData, s: BotSeller, plan: any): number {
  if (s.reseller) {
    const b = resellerBotBounds(store, s.reseller, plan);
    if (Boolean(plan.free) || plan.wholesale_price === 0) return 0;
    const v = s.settings.prices[plan.id];
    return typeof v === 'number' && v >= b.min && v <= b.max ? Math.round(v) : b.def;
  }
  const { def, minP, maxP } = planBounds(plan);
  const v = s.settings.prices[plan.id];
  return typeof v === 'number' && v >= minP && v <= maxP ? Math.round(v) : def;
}

function planDescription(p: any): string {
  const parts: string[] = [];
  const q = Number(p.quota_bytes);
  if (q > 0) parts.push(q >= 1e9 ? `${String(+(q / 1e9).toFixed(1)).replace(".", ",")} Go` : `${Math.round(q / 1e6)} Mo`);
  else if (p.quota_bytes === null) parts.push('Illimité');
  const dv = Number(p.duration_value);
  const units: Record<string, [string, string]> = {
    minute: ['minute', 'minutes'],
    hour: ['heure', 'heures'],
    day: ['jour', 'jours'],
    week: ['semaine', 'semaines'],
    month: ['mois', 'mois'],
  };
  const u = units[String(p.duration_unit || '')];
  if (dv > 0 && u) parts.push(`${dv} ${dv > 1 ? u[1] : u[0]}`);
  return parts.join(' · ');
}

async function botPlans(s: BotSeller, includeHidden = false) {
  const [acc, payload] = await Promise.all([getLiveGenyAccount(false, s.ctx), getLiveGenyPlans(false, s.ctx)]);
  const store = getStore();
  const direct = Boolean(acc?.modes?.direct);
  const plans = (payload?.data || [])
    .filter((p: any) => !(p.free || p.wholesale_price === 0))
    .filter((p: any) => !Array.isArray(p.modes) || !p.modes.length || p.modes.includes('direct'))
    .map((p: any) => ({ plan: p, price: botPlanPrice(store, s, p), hidden: s.settings.hidden.includes(p.id) }))
    .filter((x: any) => includeHidden || !x.hidden);
  return { direct, plans };
}

// ── Envoi des messages (WhatsApp Cloud API) ──
async function waSend(line: WaLine | null, to: string, message: any): Promise<boolean> {
  if (line?.send) return line.send(to, message);
  const cfg = line?.cfg;
  const token = line ? line.token() : null;
  if (!cfg || !token) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const resp = await fetch(`${WA_GRAPH_BASE}/${cfg.phone_number_id}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, ...message }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      console.warn(`[whatsapp] envoi refusé (${resp.status}) ${txt.slice(0, 200)}`);
      return false;
    }
    return true;
  } catch (err: any) {
    console.warn(`[whatsapp] envoi impossible : ${err?.name || err?.message || 'erreur'}`);
    return false;
  } finally {
    clearTimeout(timer);
  }
}
const waText = (line: WaLine | null, to: string, body: string) => waSend(line, to, { type: 'text', text: { body: cut(body, 4000), preview_url: false } });
function waButtons(line: WaLine | null, to: string, body: string, buttons: { id: string; title: string }[]) {
  return waSend(line, to, {
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: cut(body, 1024) },
      action: { buttons: buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: cut(b.title, 20) } })) },
    },
  });
}

// Accueil : le client a déjà l'application (→ forfaits) ou veut d'abord l'application
function botSendWelcome(line: WaLine | null, to: string, s: BotSeller, name?: string) {
  return waButtons(
    line,
    to,
    `Bonjour${name ? ' ' + name : ''} 👋\nBienvenue chez *${s.name}* : votre pass internet en Mobile Money, 24h/24.\n\nQue voulez-vous faire ?\n• Vous avez déjà l’application : achetez un forfait.\n• Vous n’avez pas encore l’application : recevez-la avec les explications.`,
    [
      { id: 'w:buy', title: 'Acheter un forfait' },
      { id: 'w:app', title: 'Je veux l’appli' },
    ]
  );
}
const BOT_APP_STEPS =
  'Comment faire :\n1. Téléchargez l’application avec le lien de votre appareil (ci-dessus) et installez-la.\n2. Choisissez un forfait ci-dessous et payez par MTN MoMo ou Orange Money.\n3. Votre code arrive ici : ouvrez l’application et entrez ce code pour vous connecter.';

async function botSendMenu(line: WaLine | null, to: string, s: BotSeller, intro: string) {
  let list: Awaited<ReturnType<typeof botPlans>>;
  try {
    list = await botPlans(s);
  } catch {
    return waText(line, to, `${intro}\n\nLes forfaits sont momentanément indisponibles. Réessayez dans quelques minutes.`);
  }
  if (!list.direct || !list.plans.length) {
    return waText(line, to, `${intro}\n\nAucun forfait n'est disponible pour le moment. Réessayez plus tard.`);
  }
  const lines = list.plans.map((x: any, i: number) => `*${i + 1}.* ${x.plan.name} : *${fmtF(x.price)}*${planDescription(x.plan) ? ` (${planDescription(x.plan)})` : ''}`);
  if (list.plans.length <= 10 || line?.key?.startsWith('qr:')) {
    return waSend(line, to, {
      type: 'interactive',
      interactive: {
        type: 'list',
        body: { text: cut(`${intro}\n\nChoisissez votre forfait 👇`, 1024) },
        footer: { text: 'Paiement MTN MoMo ou Orange Money' },
        action: {
          button: 'Voir les forfaits',
          sections: [
            {
              title: 'Forfaits',
              rows: list.plans.map((x: any) => ({
                id: `plan:${x.plan.id}`,
                title: cut(String(x.plan.name), 24),
                description: cut(`${fmtF(x.price)}${planDescription(x.plan) ? ' · ' + planDescription(x.plan) : ''}`, 72),
              })),
            },
          ],
        },
      },
    });
  }
  return waText(line, to, `${intro}\n\n${lines.join('\n')}\n\nRépondez avec le numéro du forfait (par exemple *1*).`);
}

// ── Création de la commande Geny pour le client du bot ──
async function botCreateOrder(s: BotSeller, plan: any, price: number, phone9: string, op: 'mtn' | 'orange', waId: string, name?: string, lineKey = '') {
  const store = getStore();
  const reseller = s.reseller;
  if (s.ctx?.tenant && vendorPaused(store, s.ctx.tenant)) return { ok: false as const, code: 'vendor_paused' };
  const orderRef = `CMD-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const nowSec = Math.floor(Date.now() / 1000);
  const acc = await getLiveGenyAccount(false, s.ctx).catch(() => null);
  store.orders[orderRef] = {
    order_ref: orderRef,
    reference: orderRef,
    reseller_login: s.login,
    plan_id: plan.id,
    plan_name: plan.name,
    mode: 'direct',
    status: 'pending',
    final: false,
    currency: acc?.balances?.currency || 'XAF',
    wholesale_price: Number(plan.wholesale_price || 0),
    customer_price: price,
    margin: Math.max(0, price - Number(plan.wholesale_price || 0)),
    customer: { phone: phone9, operator: op, ...(name ? { name: name.slice(0, 80) } : {}) },
    payment: null,
    code: null,
    code_kind: null,
    code_balance: null,
    failure: null,
    created_at: nowSec,
    updated_at: nowSec,
    order_token: signOrderToken(orderRef),
    channel: 'whatsapp',
    wa_id: waId,
    ...(lineKey ? { wa_line: lineKey } : {}),
    ...(s.ctx.tenant ? { tenant: s.ctx.tenant } : {}),
    ...(reseller ? { reseller_share: 0 } : {}),
    ...uplineFields(store, reseller, plan, price, true),
  };
  saveStore(store, true);

  const body: any = {
    mode: 'direct',
    order_ref: orderRef,
    plan_id: plan.id,
    customer_ref: `wa ${s.login}`.replace(/[^A-Za-z0-9 ._-]/g, '').slice(0, 30),
    customer: { phone: phone9, operator: op, ...(name ? { name: name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80) } : {}) },
  };
  if (!body.customer.name) delete body.customer.name;
  if (plan.customer_price) body.customer_price = price;

  const apply = (o: any) => {
    const rec = getStore().orders[orderRef];
    if (!rec || !o) return rec;
    rec.reference = o.reference || rec.reference;
    rec.status = o.status || rec.status;
    rec.final = Boolean(o.final);
    rec.wholesale_price = typeof o.wholesale_price === 'number' ? o.wholesale_price : rec.wholesale_price;
    rec.customer_price = typeof o.customer_price === 'number' ? o.customer_price : rec.customer_price;
    rec.margin = typeof o.margin === 'number' ? o.margin : rec.margin;
    rec.payment = o.payment || null;
    rec.code = o.code || null;
    rec.code_kind = o.code_kind || null;
    rec.code_balance = o.code_balance || null;
    rec.failure = o.status === 'succeeded' ? null : o.failure || null;
    rec.updated_at = Math.floor(Date.now() / 1000);
    saveStore(getStore());
    return rec;
  };

  try {
    const { data } = await callGenyApi('/orders', 'POST', body, 30_000, s.ctx.key);
    return { ok: true as const, order: apply(data)! };
  } catch (err: any) {
    const st = getStore();
    const code = err.code || 'api_error';
    if (err.status === 402 && code === 'payment_refused') {
      const rec = st.orders[orderRef];
      if (rec) {
        rec.status = 'failed';
        rec.final = Boolean(err.details?.order?.final);
        rec.failure = err.details?.order?.failure || { code, message: err.message };
        rec.failure_reason = err.message;
        rec.wa_sent = 'failed';
        rec.updated_at = Math.floor(Date.now() / 1000);
        saveStore(st);
      }
      return { ok: false as const, code, message: err.message };
    }
    if (err.isNetworkOrTimeout || (err.status || 0) >= 500) {
      if (code !== 'payment_unavailable' && code !== 'operator_unavailable') {
        try {
          await new Promise((r) => setTimeout(r, 600));
          const probe = await callGenyApi(`/orders/${encodeURIComponent(orderRef)}`, 'GET', undefined, 10_000, s.ctx.key);
          if (probe?.data?.order_ref) return { ok: true as const, order: apply(probe.data)! };
        } catch (probeErr: any) {
          if (probeErr?.status !== 404) return { ok: true as const, order: st.orders[orderRef] }; // état inconnu : on surveille
        }
      }
    }
    delete st.orders[orderRef];
    saveStore(st);
    return { ok: false as const, code, message: err.message };
  }
}

function botFailureText(code: string): string {
  switch (code) {
    case 'payment_refused':
      return 'Le paiement a été refusé par l’opérateur (solde insuffisant ou demande non validée).';
    case 'payment_unavailable':
      return 'Le paiement Mobile Money est momentanément indisponible.';
    case 'operator_unavailable':
      return 'Cet opérateur est indisponible pour le moment. Essayez avec l’autre opérateur.';
    case 'invalid_phone':
      return 'Ce numéro n’est pas accepté.';
    case 'invalid_operator':
      return 'Ce numéro ne correspond pas à l’opérateur choisi.';
    case 'vendor_paused':
      return 'Les ventes sont en pause pour le moment. Réessayez plus tard.';
    case 'daily_cap_reached':
      return 'La limite d’achats du jour est atteinte. Réessayez demain.';
    case 'price_out_of_range':
    case 'plan_not_found':
      return 'Ce forfait n’est plus disponible à ce prix.';
    default:
      return 'Le paiement n’a pas pu être lancé.';
  }
}

const BOT_APP_DEFAULT =
  '*Application à jour (obligatoire)* ✅\nInstallez-la pour profiter de votre forfait :\n\nAndroid : https://genyinter.net/api/v1/app/android2.apk\nWindows : https://genyinter.net/api/v1/app/windows2.exe\nLinux : https://genyinter.net/api/v1/app/linux-amd64.deb';
function botAppMessage(): string {
  const m = getStore().botAppMessage;
  return typeof m === 'string' ? m : BOT_APP_DEFAULT;
}

async function botSendCode(line: WaLine | null, o: StoredOrder) {
  if (!o.wa_id || !o.code) return false;
  const seller = resolveBotSeller(o.reseller_login).seller;
  const shop = seller?.name || 'Netpass';
  // Un petit message d'abord, puis le code SEUL dans son propre message : facile à copier
  await waText(line, o.wa_id, `✅ Paiement reçu. Votre code *${o.plan_name}* :`);
  const ok = await waText(line, o.wa_id, String(o.code));
  void shop;
  // Puis les liens de l'application à jour (si l'admin en a mis)
  const app = botAppMessage().trim();
  if (ok && app) await waText(line, o.wa_id, app);
  return ok;
}

// ── Traitement d'un message client ──
const waQueues = new Map<string, Promise<void>>();
function botEnqueue(waId: string, job: () => Promise<void>) {
  const prev = waQueues.get(waId) || Promise.resolve();
  const next = prev.then(job).catch((err) => console.error('[whatsapp] traitement :', err?.message || err));
  waQueues.set(waId, next);
  next.finally(() => {
    if (waQueues.get(waId) === next) waQueues.delete(waId);
  });
}

const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

async function botHandleMessage(line: WaLine, waId: string, profileName: string, input: { text?: string; id?: string }) {
  const store = getStore();
  store.waChats = store.waChats || {};
  const nowSec = Math.floor(Date.now() / 1000);
  const chatKey = line.key ? `${line.key}|${waId}` : waId;
  let chat = store.waChats[chatKey];
  const isNew = !chat;
  if (!chat) chat = store.waChats[chatKey] = { seller: line.seller, step: 'idle', updated_at: nowSec };
  // Numéro propre d'un vendeur : la conversation est toujours la sienne
  if (line.seller) chat.seller = line.seller;
  if (nowSec - chat.updated_at > 1800 && chat.step !== 'waiting') chat.step = 'idle';
  chat.updated_at = nowSec;
  if (profileName) chat.name = profileName.slice(0, 80);
  const save = () => saveStore(getStore());

  const text = String(input.text || '').trim();
  const low = norm(text).replace(/[\s!.?,]+$/, '');
  const id = String(input.id || '');

  // 1) Code vendeur dans le message (lien wa.me) : on rattache le client à ce vendeur
  const m = line.seller ? null : text.match(WA_CODE_RE);
  if (m) {
    const r = resolveBotSeller(m[1]);
    if (r.seller) {
      chat.seller = r.seller.login;
      chat.step = 'idle';
      save();
      return botSendWelcome(line, waId, r.seller, chat.name);
    }
    if (r.reason === 'unknown' && !chat.seller) {
      save();
      return waText(line, waId, 'Ce code vendeur n’existe pas. Vérifiez le lien que votre vendeur vous a donné.');
    }
    if (r.reason === 'off' || r.reason === 'closed') {
      save();
      return waText(line, waId, 'Ce vendeur ne vend pas par WhatsApp pour le moment. Contactez-le directement.');
    }
  }

  if (!chat.seller) {
    save();
    return waText(line, 
      waId,
      'Bonjour 👋 Ici Netpass, votre pass internet en Mobile Money.\n\nPour acheter, ouvrez le lien WhatsApp que votre vendeur vous a donné, ou envoyez son code (par exemple *NP-ali*).'
    );
  }

  const res = resolveBotSeller(chat.seller);
  const s = res.seller;
  if (!s) {
    save();
    return waText(line, waId, 'Votre vendeur ne vend pas par WhatsApp pour le moment. Contactez-le directement.');
  }

  // 2) Commandes valables à tout moment
  if (['codes', 'mes codes', 'code', 'mon code'].includes(low)) {
    const mine = Object.values(getStore().orders)
      .filter((o) => o.wa_id === waId && o.status === 'succeeded' && o.code)
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, 5);
    save();
    if (!mine.length) return waText(line, waId, 'Vous n’avez pas encore de code acheté ici. Tapez *menu* pour voir les forfaits.');
    const lines = mine.map((o) => `• ${o.plan_name} (${new Date((o.created_at + 3600) * 1000).toISOString().slice(0, 10).split('-').reverse().join('/')}) : *${o.code}*`);
    return waText(line, waId, `Vos derniers codes :\n\n${lines.join('\n')}`);
  }
  if (['appli', 'application', 'app', 'applis', 'mise a jour', 'maj', 'telecharger', 'lien'].includes(low)) {
    save();
    return waText(line, waId, botAppMessage().trim() || 'Aucun lien d’application pour le moment.');
  }
  if (['aide', 'help', '?'].includes(low)) {
    save();
    return waText(line, 
      waId,
      `Comment acheter chez *${s.name}* :\n1. Tapez *menu* et choisissez un forfait\n2. Donnez votre numéro MTN MoMo ou Orange Money\n3. Validez le paiement sur votre téléphone\n4. Recevez votre code ici\n\nAutres mots : *codes* (vos codes), *appli* (l’application à jour), *annuler* (arrêter l’achat en cours).`
    );
  }
  if (['annuler', 'stop', 'non merci'].includes(low) || id === 'cancel') {
    chat.step = 'idle';
    chat.plan_id = chat.phone = chat.op = undefined;
    save();
    return waText(line, waId, 'Achat annulé. Tapez *menu* quand vous voulez.');
  }
  const isMenuWord = ['menu', 'forfait', 'forfaits', 'bonjour', 'bonsoir', 'salut', 'hello', 'hi', 'start', 'retour', 'acheter'].includes(low);

  // Réponse au message d'accueil
  if (id === 'w:buy') {
    chat.step = 'idle';
    save();
    return botSendMenu(line, waId, s, `*${s.name}* · forfaits internet`);
  }
  if (id === 'w:app') {
    chat.step = 'idle';
    save();
    const app = botAppMessage().trim();
    if (app) await waText(line, waId, app);
    return botSendMenu(line, waId, s, BOT_APP_STEPS);
  }

  // 3) Choix d'un forfait (liste ou numéro), possible depuis presque toutes les étapes
  let chosenPlanId: string | null = id.startsWith('plan:') ? id.slice(5) : null;
  if (!chosenPlanId && /^\d{1,2}$/.test(low) && (chat.step === 'idle' || chat.step === 'waiting')) {
    try {
      const list = await botPlans(s);
      const x = list.plans[Number(low) - 1];
      if (x) chosenPlanId = x.plan.id;
    } catch {
      // catalogue indisponible : on renverra le menu
    }
  }
  if (chosenPlanId) {
    let x: any = null;
    try {
      x = (await botPlans(s)).plans.find((p: any) => p.plan.id === chosenPlanId);
    } catch {
      // ignoré
    }
    if (!x) {
      save();
      return botSendMenu(line, waId, s, 'Ce forfait n’est plus disponible.');
    }
    chat.plan_id = x.plan.id;
    chat.phone = chat.op = undefined;
    chat.step = 'phone';
    save();
    const wa9 = normalizeCmPhone9(waId);
    const head = `*${x.plan.name}* : *${fmtF(x.price)}*${planDescription(x.plan) ? `\n${planDescription(x.plan)}` : ''}`;
    if (wa9) {
      return waButtons(line, waId, `${head}\n\nAvec quel numéro Mobile Money voulez-vous payer ?`, [
        { id: 'pay:wa', title: `Ce n° ${wa9}` },
        { id: 'pay:other', title: 'Un autre numéro' },
        { id: 'cancel', title: 'Annuler' },
      ]);
    }
    chat.step = 'phone_other';
    save();
    return waText(line, waId, `${head}\n\nEnvoyez le numéro MTN MoMo ou Orange Money qui va payer (9 chiffres, par exemple 677123456).`);
  }

  if (isMenuWord || chat.step === 'idle') {
    chat.step = 'idle';
    save();
    if (isNew || ['bonjour', 'bonsoir', 'salut', 'hello', 'hi', 'start'].includes(low)) {
      return botSendWelcome(line, waId, s, chat.name);
    }
    return botSendMenu(line, waId, s, `*${s.name}* · forfaits internet`);
  }

  const plan = chat.plan_id ? (await botPlans(s).catch(() => ({ plans: [] as any[] }))).plans.find((p: any) => p.plan.id === chat.plan_id) : null;
  if (!plan && ['phone', 'phone_other', 'operator', 'confirm'].includes(chat.step)) {
    chat.step = 'idle';
    save();
    return botSendMenu(line, waId, s, 'Ce forfait n’est plus disponible.');
  }

  const askConfirm = () => {
    chat.step = 'confirm';
    save();
    return waButtons(line, 
      waId,
      `Récapitulatif :\n• Forfait : *${plan.plan.name}*\n• Prix : *${fmtF(plan.price)}*\n• Paiement : ${opLabel(chat.op!)} ${fmtPhone(chat.phone!)}\n\nOn envoie la demande de paiement ?`,
      [
        { id: 'ok', title: 'Oui, payer' },
        { id: 'cancel', title: 'Annuler' },
      ]
    );
  };
  const takePhone = (p9: string) => {
    chat.phone = p9;
    const op = matchesOperatorPrefix(p9, 'mtn') ? 'mtn' : matchesOperatorPrefix(p9, 'orange') ? 'orange' : null;
    if (!op) {
      chat.step = 'operator';
      save();
      return waButtons(line, waId, `Le numéro ${fmtPhone(p9)} est chez quel opérateur ?`, [
        { id: 'op:mtn', title: 'MTN MoMo' },
        { id: 'op:orange', title: 'Orange Money' },
      ]);
    }
    chat.op = op;
    return askConfirm();
  };

  switch (chat.step) {
    case 'phone':
    case 'phone_other': {
      if (id === 'pay:wa') {
        const wa9 = normalizeCmPhone9(waId);
        if (wa9) return takePhone(wa9);
      }
      if (id === 'pay:other') {
        chat.step = 'phone_other';
        save();
        return waText(line, waId, 'Envoyez le numéro MTN MoMo ou Orange Money qui va payer (9 chiffres, par exemple 677123456).');
      }
      const p9 = normalizeCmPhone9(text);
      if (!p9) {
        save();
        return waText(line, waId, 'Numéro non reconnu. Envoyez 9 chiffres commençant par 6 (par exemple 677123456), ou tapez *annuler*.');
      }
      return takePhone(p9);
    }
    case 'operator': {
      const op = id === 'op:mtn' || low === 'mtn' ? 'mtn' : id === 'op:orange' || low === 'orange' ? 'orange' : null;
      if (!op) {
        save();
        return waButtons(line, waId, 'Choisissez l’opérateur du numéro :', [
          { id: 'op:mtn', title: 'MTN MoMo' },
          { id: 'op:orange', title: 'Orange Money' },
        ]);
      }
      chat.op = op;
      return askConfirm();
    }
    case 'confirm': {
      if (!(id === 'ok' || ['oui', 'ok', 'payer', 'oui, payer', 'confirmer', '1'].includes(low))) {
        save();
        return askConfirm();
      }
      // Protection : pas de rafale de demandes de paiement depuis un même WhatsApp
      const recent = Object.values(getStore().orders).filter((o) => o.wa_id === waId && nowSec - o.created_at < 3600);
      const pendingNow = recent.filter((o) => o.status === 'pending' && nowSec - o.created_at < 600);
      if (pendingNow.length >= 2) {
        save();
        return waText(line, waId, 'Vous avez déjà des paiements en attente. Validez-les sur votre téléphone ou attendez 10 minutes.');
      }
      if (recent.length >= 6) {
        save();
        return waText(line, waId, 'Trop de demandes en une heure. Réessayez un peu plus tard.');
      }
      chat.step = 'waiting';
      save();
      const r = await botCreateOrder(s, plan.plan, plan.price, chat.phone!, chat.op!, waId, chat.name, line.key);
      const c = getStore().waChats![chatKey];
      if (!r.ok) {
        c.step = 'idle';
        save();
        const retry = r.code === 'operator_unavailable' || r.code === 'invalid_operator' ? '\n\nEnvoyez un autre numéro, ou tapez *menu*.' : '\n\nTapez *menu* pour réessayer.';
        if (r.code === 'operator_unavailable' || r.code === 'invalid_operator') c.step = 'phone_other';
        save();
        return waText(line, waId, `❌ ${botFailureText(r.code)}${retry}`);
      }
      const o = r.order;
      c.order_ref = o?.order_ref;
      if (o?.status === 'succeeded' && o.code) {
        c.step = 'idle';
        o.wa_sent = 'code';
        save();
        return botSendCode(line, o);
      }
      if (o?.payment?.requires_otp) {
        c.step = 'otp';
        save();
        return waText(line, waId, `📲 ${o.payment.otp_instruction || 'Un code de confirmation vous a été envoyé par SMS.'}\n\nEnvoyez ce code ici pour terminer le paiement.`);
      }
      save();
      return waText(line, 
        waId,
        `📲 Demande de paiement de *${fmtF(plan.price)}* envoyée au ${fmtPhone(chat.phone!)}.\n\nValidez-la sur votre téléphone avec votre code secret ${chat.op === 'orange' ? 'Orange Money' : 'MoMo'}. Votre code arrive ici dès que le paiement est confirmé.`
      );
    }
    case 'otp': {
      const o = chat.order_ref ? getStore().orders[chat.order_ref] : null;
      if (!o || o.final) {
        chat.step = 'idle';
        save();
        return botSendMenu(line, waId, s, 'Cet achat est terminé.');
      }
      const otp = text.replace(/\s+/g, '');
      if (!/^[A-Za-z0-9]{3,12}$/.test(otp)) {
        save();
        return waText(line, waId, 'Envoyez uniquement le code de confirmation reçu par SMS, ou tapez *annuler*.');
      }
      const ctx = ctxForOrder(o);
      if (!ctx) return waText(line, waId, 'Service momentanément indisponible. Réessayez plus tard.');
      try {
        const { data } = await callGenyApi(`/orders/${encodeURIComponent(o.order_ref)}/otp`, 'POST', { otp }, 20_000, ctx.key);
        const rec = getStore().orders[o.order_ref];
        if (rec && data) {
          rec.status = data.status || rec.status;
          rec.final = Boolean(data.final);
          rec.payment = data.payment ?? rec.payment;
          rec.code = data.code ?? rec.code;
          rec.code_kind = data.code_kind ?? rec.code_kind;
          rec.failure = data.status === 'succeeded' ? null : data.failure ?? rec.failure;
          rec.updated_at = Math.floor(Date.now() / 1000);
        }
        chat.step = 'waiting';
        save();
        if (rec?.status === 'succeeded' && rec.code && rec.wa_sent !== 'code') {
          rec.wa_sent = 'code';
          chat.step = 'idle';
          save();
          return botSendCode(line, rec);
        }
        return waText(line, waId, 'Code accepté ✅ Votre paiement est en cours de confirmation, votre code arrive ici.');
      } catch (err: any) {
        save();
        if (err?.code === 'invalid_otp') return waText(line, waId, 'Code incorrect. Vérifiez le SMS et renvoyez le code.');
        if (err?.code === 'order_not_awaiting_otp') {
          chat.step = 'waiting';
          save();
          return waText(line, waId, 'Votre paiement est déjà en cours de confirmation. Votre code arrive ici.');
        }
        return waText(line, waId, 'Le code n’a pas pu être vérifié. Réessayez dans un instant.');
      }
    }
    case 'waiting':
    default:
      save();
      return botWaitingReply(line, waId, chat);
  }
}

function botWaitingReply(line: WaLine | null, waId: string, chat: WaChat) {
  const o = chat.order_ref ? getStore().orders[chat.order_ref] : null;
  if (!o || o.status !== 'pending') {
    chat.step = 'idle';
    saveStore(getStore());
    return waText(line, waId, 'Tapez *menu* pour voir les forfaits, ou *codes* pour revoir vos codes.');
  }
  return waText(line, 
    waId,
    '⏳ Votre paiement est en cours de vérification. Validez la demande sur votre téléphone si ce n’est pas encore fait : votre code arrive ici automatiquement.\n\nTapez *menu* pour un autre forfait.'
  );
}

// ── Suivi des commandes du bot : envoie le code dès qu'il existe ──
let botWatching = false;
async function botWatchOrders() {
  if (botWatching) return;
  botWatching = true;
  try {
    const nowSec = Math.floor(Date.now() / 1000);
    const st = getStore();
    const list = Object.values(st.orders).filter(
      (o) => o.channel === 'whatsapp' && o.wa_id && o.wa_sent !== 'code' && nowSec - o.created_at < 7200
    );
    let polls = 0;
    for (const o of list) {
      const line = lineByKey(o.wa_line);
      if (!line) continue;
      if (o.status === 'succeeded' && o.code) {
        o.wa_sent = 'code';
        saveStore(st);
        const sent = await botSendCode(line, o);
        if (!sent) o.wa_sent = undefined; // on réessaiera au prochain tour
        const chat = st.waChats?.[o.wa_line ? `${o.wa_line}|${o.wa_id}` : o.wa_id!];
        if (sent && chat?.order_ref === o.order_ref) chat.step = 'idle';
        saveStore(st);
        continue;
      }
      if ((o.status === 'failed' || o.status === 'expired') && !o.wa_sent) {
        o.wa_sent = 'failed';
        const chat = st.waChats?.[o.wa_line ? `${o.wa_line}|${o.wa_id}` : o.wa_id!];
        if (chat?.order_ref === o.order_ref) chat.step = 'idle';
        saveStore(st);
        await waText(line, o.wa_id!, `❌ Le paiement de *${o.plan_name}* n’a pas abouti (${o.failure?.message || 'non validé à temps'}).\n\nTapez *menu* pour réessayer.`);
        continue;
      }
      if (o.status === 'pending') {
        const age = nowSec - o.created_at;
        if (age > 1200 && !o.wa_sent) {
          o.wa_sent = 'timeout';
          saveStore(st);
          await waText(line, o.wa_id!, `Nous n’avons pas reçu la confirmation du paiement de *${o.plan_name}*. Si vous avez payé, votre code arrivera ici dès que l’opérateur confirme. Sinon, tapez *menu* pour réessayer.`);
          continue;
        }
        if (polls >= 6 || nowSec - (o.wa_polled || 0) < (age < 300 ? 10 : 30)) continue;
        polls++;
        o.wa_polled = nowSec;
        const ctx = ctxForOrder(o);
        if (!ctx) continue;
        try {
          const { data } = await callGenyApi(`/orders/${encodeURIComponent(o.order_ref)}`, 'GET', undefined, 10_000, ctx.key);
          const rec = getStore().orders[o.order_ref];
          if (rec && data && (rec.status !== 'succeeded' || data.status === 'succeeded')) {
            rec.reference = data.reference || rec.reference;
            rec.status = data.status || rec.status;
            rec.final = Boolean(data.final);
            rec.payment = data.payment ?? rec.payment;
            rec.code = data.code ?? rec.code;
            rec.code_kind = data.code_kind ?? rec.code_kind;
            rec.code_balance = data.code_balance ?? rec.code_balance;
            rec.margin = typeof data.margin === 'number' ? data.margin : rec.margin;
            rec.failure = data.status === 'succeeded' ? null : data.failure ?? rec.failure;
            rec.updated_at = Math.floor(Date.now() / 1000);
            saveStore(getStore());
          }
        } catch {
          // réessai au prochain tour
        }
      }
    }
  } finally {
    botWatching = false;
  }
}

// ── Numéro du vendeur branché par QR code (comme WhatsApp Web) ──
// Le vendeur scanne un QR depuis son espace : sa session WhatsApp est gardée sur le serveur
// (.data/wa-qr/<identifiant>) et le bot répond aux clients sur SON numéro.
// Méthode non officielle : WhatsApp peut bloquer un numéro, d'où le conseil d'un second numéro.
const WA_QR_DIR = path.resolve(DATA_DIR, 'wa-qr');
const WA_QR_MAX = Math.max(1, Number(process.env.WA_QR_MAX || 300));
const WA_QR_LOGIN_RE = /^[a-z0-9][a-z0-9._-]{0,39}$/;
const WA_QR_PAUSE = 3600; // le vendeur répond lui-même : le bot se tait 1 h dans cette conversation

interface QrSession {
  login: string;
  sock: any;
  status: 'starting' | 'qr' | 'open' | 'closed';
  qr?: string;
  qrCount: number;
  phone?: string;
  name?: string;
  reason?: string;
  retries: number;
  stopping?: boolean;
  timer?: NodeJS.Timeout;
  pairPhone?: string; // connexion par code : numéro saisi par le vendeur
  pairCode?: string;
  pairError?: string;
}
const qrSessions = new Map<string, QrSession>();
const qrButtons = new Map<string, string[]>(); // derniers choix proposés en texte (1, 2, 3) par conversation
const qrPaused = new Map<string, number>();
const qrBotSent = new Set<string>();
// Contacts enregistrés dans le téléphone du vendeur (amis, famille) : le bot ne leur répond que sur commande
const qrContacts = new Map<string, Set<string>>();
const qrContactsTimers = new Map<string, NodeJS.Timeout>();
// Commandes : le message entier est le mot (« menu », « codes »…), pas une phrase qui le contient
const QR_CMD_RE = /^(menu|le menu|pass|forfaits?|les forfaits|acheter|achat|codes?|mes codes|mon code|aide|help|prix|tarifs?|catalogue|appli|application|app|maj|mise a jour|telecharger)$/;
const QR_REPONSE_RE = /^(oui|non|ok|okay|d'?accord|annuler|stop|retour|mtn|orange|om|momo|payer|valider|confirmer|ce numero|autre numero|un autre numero)$/;
// Demande d'achat claire (dont le texte du lien wa.me « je veux acheter un forfait internet »)
const QR_TRIGGER_RE = /\b(acheter|achat|je veux|je voudrais|j'aimerais|besoin d'?un)\b.*\b(forfaits?|pass|credit internet|connexion)\b/;
function qrContactsFile(login: string) {
  return path.join(qrDirOf(login), 'netpass-contacts.json');
}
function qrContactsOf(login: string): Set<string> {
  let set = qrContacts.get(login);
  if (!set) {
    set = new Set<string>();
    try {
      const arr = JSON.parse(fs.readFileSync(qrContactsFile(login), 'utf8'));
      if (Array.isArray(arr)) for (const x of arr) set.add(String(x));
    } catch {
      // pas encore de liste
    }
    qrContacts.set(login, set);
  }
  return set;
}
function qrJidKey(jid: unknown): string {
  const j = String(jid || '');
  const d = j.split(/[:@]/)[0].replace(/\D/g, '');
  if (!d) return '';
  if (j.endsWith('@lid')) return `lid${d}`;
  if (j.endsWith('@s.whatsapp.net')) return d;
  return '';
}
function qrOnContacts(login: string, list: any[]) {
  const set = qrContactsOf(login);
  let changed = false;
  for (const c of list || []) {
    if (!c?.name) continue; // seulement les contacts enregistrés par le vendeur
    for (const j of [c.id, c.lid, c.phoneNumber]) {
      const k = qrJidKey(j);
      if (k && !set.has(k)) {
        set.add(k);
        changed = true;
      }
    }
  }
  if (!changed) return;
  clearTimeout(qrContactsTimers.get(login));
  qrContactsTimers.set(
    login,
    setTimeout(() => {
      try {
        fs.writeFileSync(qrContactsFile(login), JSON.stringify([...set]), { mode: 0o600 });
      } catch {
        // ignoré
      }
    }, 2000)
  );
}
let qrLib: any = null;

const qrSilentLogger: any = {
  level: 'silent',
  child() {
    return qrSilentLogger;
  },
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error() {},
  fatal() {},
};

async function loadQrLib() {
  if (qrLib) return qrLib;
  const name = process.env.WA_QR_LIB || '@whiskeysockets/baileys';
  const mod: any = await import(name);
  qrLib = { ...mod, makeWASocket: mod.makeWASocket || mod.default?.makeWASocket || mod.default };
  return qrLib;
}

// WhatsApp refuse les versions trop anciennes (erreur 405) : on demande la version actuelle, gardée 6 h
let qrVersionCache: { v: number[] | null; at: number } = { v: null, at: 0 };
async function qrWaVersion(lib: any): Promise<number[] | null> {
  if (Date.now() - qrVersionCache.at < 6 * 3600_000) return qrVersionCache.v;
  let v: number[] | null = null;
  try {
    const fn = lib.fetchLatestWaWebVersion || lib.fetchLatestBaileysVersion;
    if (fn) {
      const r = await Promise.race([fn({}), new Promise<any>((ok) => setTimeout(() => ok(null), 8000))]);
      if (Array.isArray(r?.version) && r.version.length === 3) v = r.version.map(Number);
    }
  } catch (err: any) {
    console.warn('[whatsapp-qr] version WhatsApp inconnue :', err?.message || err);
  }
  qrVersionCache = { v: v || qrVersionCache.v, at: v ? Date.now() : Date.now() - 5.5 * 3600_000 };
  return qrVersionCache.v;
}

function qrDirOf(login: string) {
  return path.join(WA_QR_DIR, login);
}
function qrRegistered(login: string): { phone?: string; name?: string } | null {
  try {
    const creds = JSON.parse(fs.readFileSync(path.join(qrDirOf(login), 'creds.json'), 'utf8'));
    // Avec le code à 8 caractères, me.id existe avant la validation sur le téléphone : il faut account ou registered
    if (!creds?.me?.id || (!creds?.account && !creds?.registered)) return null;
    return { phone: String(creds.me.id).split(/[:@]/)[0].replace(/\D/g, ''), name: String(creds.me.name || '') };
  } catch {
    return null;
  }
}

function qrJidFor(to: string): string {
  if (to.includes('@')) return to;
  if (to.startsWith('lid')) return `${to.slice(3)}@lid`;
  return `${to.replace(/\D/g, '')}@s.whatsapp.net`;
}

// Les menus et boutons Meta n'existent pas ici : on les écrit en texte numéroté
function qrRender(lineKey: string, to: string, message: any): string | null {
  const convo = `${lineKey}|${to}`;
  if (message?.type === 'text') {
    qrButtons.delete(convo);
    return String(message.text?.body || '');
  }
  if (message?.type === 'interactive' && message.interactive?.type === 'button') {
    const btns = message.interactive.action?.buttons || [];
    qrButtons.set(convo, btns.map((b: any) => String(b.reply?.id || '')));
    const opts = btns.map((b: any, i: number) => `*${i + 1}.* ${b.reply?.title || ''}`).join('\n');
    return `${message.interactive.body?.text || ''}\n\n${opts}\n\nRépondez avec le chiffre (par exemple *1*).`;
  }
  if (message?.type === 'interactive' && message.interactive?.type === 'list') {
    qrButtons.delete(convo);
    const rows = (message.interactive.action?.sections || []).flatMap((sec: any) => sec.rows || []);
    const body = String(message.interactive.body?.text || '').replace(/\n\nChoisissez votre forfait 👇$/, '');
    const lines = rows.map((r: any, i: number) => `*${i + 1}.* ${r.title}${r.description ? ` : ${r.description}` : ''}`);
    return `${body}\n\n${lines.join('\n')}\n\nRépondez avec le numéro du forfait (par exemple *1*).\n_Paiement MTN MoMo ou Orange Money_`;
  }
  return null; // accusés de lecture, etc. : rien à envoyer
}

// Menus « à toucher » : WhatsApp n'affiche pas les boutons sur un numéro branché par QR, mais il affiche
// les sondages. Chaque forfait devient une option du sondage : le client touche, le bot reçoit son choix.
// Le numéro devant chaque option permet aussi de répondre en tapant le chiffre.
type QrPoll = { login: string; convo: string; secret: Buffer; options: { hash: string; id: string; label: string }[]; at: number };
const qrPolls = new Map<string, QrPoll>();
const QR_POLL_MAX = 12; // WhatsApp : 12 options au plus par sondage
function qrPollPlan(lineKey: string, to: string, message: any): { text: string; polls: { name: string; options: { label: string; id: string }[] }[] } | null {
  const convo = `${lineKey}|${to}`;
  if (message?.type !== 'interactive') return null;
  if (message.interactive?.type === 'button') {
    const btns = message.interactive.action?.buttons || [];
    if (!btns.length) return null;
    qrButtons.set(convo, btns.map((b: any) => String(b.reply?.id || '')));
    return {
      text: String(message.interactive.body?.text || ''),
      polls: [{ name: 'Touchez votre choix 👇', options: btns.map((b: any, i: number) => ({ label: cut(`${i + 1}. ${b.reply?.title || ''}`, 100), id: String(b.reply?.id || '') })) }],
    };
  }
  if (message.interactive?.type === 'list') {
    qrButtons.delete(convo);
    const rows = (message.interactive.action?.sections || []).flatMap((sec: any) => sec.rows || []);
    if (!rows.length) return null;
    const body = String(message.interactive.body?.text || '').replace(/\n\nChoisissez votre forfait 👇$/, '');
    const all = rows.map((r: any, i: number) => ({ label: cut(`${i + 1}. ${r.title}${r.description ? ` — ${r.description}` : ''}`, 100), id: String(r.id || '') }));
    const polls: { name: string; options: { label: string; id: string }[] }[] = [];
    for (let i = 0; i < all.length; i += QR_POLL_MAX) {
      polls.push({ name: i === 0 ? 'Touchez votre forfait 👇' : 'Autres forfaits 👇', options: all.slice(i, i + QR_POLL_MAX) });
    }
    return { text: `${body}\n\n_Touchez un forfait dans la liste ci-dessous (ou tapez son numéro). Paiement MTN MoMo ou Orange Money._`, polls };
  }
  return null;
}
async function qrSendPolls(sock: any, login: string, lineKey: string, to: string, plan: NonNullable<ReturnType<typeof qrPollPlan>>) {
  const jid = qrJidFor(to);
  const remember = (sent: any) => {
    const id = sent?.key?.id;
    if (!id) return;
    qrBotSent.add(id);
    if (qrBotSent.size > 5000) qrBotSent.delete(qrBotSent.values().next().value as string);
  };
  if (plan.text.trim()) remember(await sock.sendMessage(jid, { text: cut(plan.text, 4000) }));
  for (const poll of plan.polls) {
    const secret = crypto.randomBytes(32);
    const values = poll.options.map((o) => o.label);
    // Une option seule ne fait pas un sondage : on ajoute « Voir le menu »
    if (values.length === 1) values.push('Voir le menu');
    const sent = await sock.sendMessage(jid, { poll: { name: poll.name, values, selectableCount: 1, messageSecret: secret } });
    remember(sent);
    const id = sent?.key?.id;
    if (!id) continue;
    qrPolls.set(id, {
      login,
      convo: `${lineKey}|${to}`,
      secret,
      options: values.map((label) => ({ hash: crypto.createHash('sha256').update(label).digest('hex'), id: poll.options.find((o) => o.label === label)?.id || 'menu', label })),
      at: Date.now(),
    });
    if (qrPolls.size > 3000) qrPolls.delete(qrPolls.keys().next().value as string);
  }
}
// Menu « Ouvrir le menu » (07/12) : bouton qui ouvre une liste à cocher (message interactif « native flow »),
// comme les autres bots. Si WhatsApp refuse l'envoi, on garde le sondage (qrSendPolls).
async function qrSendListe(sock: any, lib: any, lineKey: string, to: string, plan: NonNullable<ReturnType<typeof qrPollPlan>>) {
  if (!lib?.generateWAMessageFromContent || !lib?.proto || typeof sock?.relayMessage !== 'function') throw new Error('liste non prise en charge');
  const jid = qrJidFor(to);
  const rows = plan.polls.flatMap((p) => p.options);
  if (!rows.length) throw new Error('liste vide');
  const sections: { title: string; rows: { header: string; title: string; description: string; id: string }[] }[] = [];
  for (let i = 0; i < rows.length; i += 10) {
    sections.push({
      title: i === 0 ? 'Choix' : 'Suite',
      rows: rows.slice(i, i + 10).map((o) => ({ header: '', title: cut(o.label.replace(/^(\d+)\. /, '$1 · '), 72), description: '', id: o.id || 'menu' })),
    });
  }
  const body = cut(plan.text.replace(/\n\n_Touchez un forfait[^]*$/, '').trim() || plan.polls[0]?.name || 'Votre choix', 1000);
  const interactive = lib.proto.Message.InteractiveMessage.create({
    body: lib.proto.Message.InteractiveMessage.Body.create({ text: body }),
    footer: lib.proto.Message.InteractiveMessage.Footer.create({ text: 'Touchez « Ouvrir le menu » (ou tapez le numéro)' }),
    header: lib.proto.Message.InteractiveMessage.Header.create({ title: '', hasMediaAttachment: false }),
    nativeFlowMessage: lib.proto.Message.InteractiveMessage.NativeFlowMessage.create({
      buttons: [{ name: 'single_select', buttonParamsJson: JSON.stringify({ title: 'Ouvrir le menu', sections }) }],
      messageParamsJson: '',
    }),
  });
  const msg = lib.generateWAMessageFromContent(
    jid,
    { viewOnceMessage: { message: { messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 }, interactiveMessage: interactive } } },
    { userJid: sock.user?.id },
  );
  await sock.relayMessage(jid, msg.message, {
    messageId: msg.key.id,
    additionalNodes: [{ tag: 'biz', attrs: {}, content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }] }],
  });
  const id = msg?.key?.id;
  if (id) {
    qrBotSent.add(id);
    if (qrBotSent.size > 5000) qrBotSent.delete(qrBotSent.values().next().value as string);
  }
  void lineKey;
}
// Vote reçu sur un de nos sondages : undefined = ce n'est pas un vote ; null = vote illisible ou retiré
function qrPollVote(sess: QrSession, lib: any, msg: any): { id?: string; text?: string } | null | undefined {
  const m = lib.normalizeMessageContent ? lib.normalizeMessageContent(msg.message) : msg.message;
  const upd = m?.pollUpdateMessage;
  if (!upd) return undefined;
  const pid = String(upd.pollCreationMessageKey?.id || '');
  const poll = qrPolls.get(pid);
  if (!poll || poll.login !== sess.login || Date.now() - poll.at > 6 * 3600_000) return null;
  const norm = (j: any) => {
    const v = String(j || '');
    if (!v) return '';
    try {
      return lib.jidNormalizedUser ? lib.jidNormalizedUser(v) : v.replace(/:\d+@/, '@');
    } catch {
      return v;
    }
  };
  const creators = [...new Set([sess.sock?.user?.id, sess.sock?.user?.lid].map(norm).filter(Boolean))];
  const voters = [...new Set([msg.key?.remoteJid, msg.key?.remoteJidAlt, msg.key?.senderPn, msg.key?.participant, msg.key?.participantAlt].map(norm).filter(Boolean))];
  let vote: any = null;
  for (const c of creators) {
    for (const v of voters) {
      try {
        vote = lib.decryptPollVote(upd.vote, { pollEncKey: poll.secret, pollCreatorJid: c, pollMsgId: pid, voterJid: v });
        break;
      } catch {
        // autre combinaison
      }
    }
    if (vote) break;
  }
  if (!vote) {
    console.warn(`[whatsapp-qr] ${sess.login} : vote de sondage illisible`);
    return null;
  }
  const chosen = (vote.selectedOptions || []).map((b: any) => Buffer.from(b).toString('hex'));
  const opt = poll.options.find((o) => chosen.includes(o.hash));
  if (!opt) return null; // vote retiré
  return opt.id === 'menu' ? { text: 'menu' } : { id: opt.id, text: opt.label };
}

function qrLine(login: string): WaLine | null {
  const sess = qrSessions.get(login);
  if (!sess || sess.status !== 'open') return null;
  const key = `qr:${login}`;
  return {
    key,
    seller: login,
    token: () => null,
    secret: () => null,
    send: async (to: string, message: any) => {
      const cur = qrSessions.get(login);
      if (!cur || cur.status !== 'open') return false;
      const poll = qrPollPlan(key, to, message);
      if (poll && process.env.WA_QR_MENU !== 'sondage') {
        try {
          await qrSendListe(cur.sock, qrLib, key, to, poll);
          return true;
        } catch (err: any) {
          console.warn(`[whatsapp-qr] liste impossible (${login}), sondage à la place : ${err?.message || 'erreur'}`);
        }
      }
      if (poll) {
        try {
          await qrSendPolls(cur.sock, login, key, to, poll);
          return true;
        } catch (err: any) {
          console.warn(`[whatsapp-qr] sondage impossible (${login}), menu en texte : ${err?.message || 'erreur'}`);
        }
      }
      const text = qrRender(key, to, message);
      if (text === null) return true;
      try {
        const sent = await cur.sock.sendMessage(qrJidFor(to), { text: cut(text, 4000) });
        const id = sent?.key?.id;
        if (id) {
          qrBotSent.add(id);
          if (qrBotSent.size > 5000) qrBotSent.delete(qrBotSent.values().next().value as string);
        }
        return true;
      } catch (err: any) {
        console.warn(`[whatsapp-qr] envoi impossible (${login}) : ${err?.message || 'erreur'}`);
        return false;
      }
    },
  };
}

function qrTextOf(lib: any, msg: any): { text?: string; id?: string } | null {
  const m = lib.normalizeMessageContent ? lib.normalizeMessageContent(msg.message) : msg.message;
  if (!m) return null;
  if (m.conversation) return { text: String(m.conversation).slice(0, 500) };
  if (m.extendedTextMessage?.text) return { text: String(m.extendedTextMessage.text).slice(0, 500) };
  if (m.buttonsResponseMessage) return { id: String(m.buttonsResponseMessage.selectedButtonId || ''), text: String(m.buttonsResponseMessage.selectedDisplayText || '') };
  if (m.listResponseMessage) return { id: String(m.listResponseMessage.singleSelectReply?.selectedRowId || ''), text: String(m.listResponseMessage.title || '') };
  // Choix touché dans « Ouvrir le menu » (liste native flow)
  if (m.interactiveResponseMessage) {
    let pid = '';
    try {
      pid = String(JSON.parse(m.interactiveResponseMessage.nativeFlowResponseMessage?.paramsJson || '{}')?.id || '');
    } catch {
      pid = '';
    }
    const txt = String(m.interactiveResponseMessage.body?.text || '');
    if (pid === 'menu') return { text: 'menu' };
    return pid ? { id: pid, text: txt } : { text: txt.slice(0, 500) };
  }
  if (m.protocolMessage || m.reactionMessage || m.senderKeyDistributionMessage || m.pollUpdateMessage) return null;
  return {}; // image, audio, autocollant…
}

function qrOnMessages(sess: QrSession, lib: any, upsert: any) {
  if (upsert?.type !== 'notify') return;
  const login = sess.login;
  const key = `qr:${login}`;
  const nowSec = Math.floor(Date.now() / 1000);
  for (const msg of upsert.messages || []) {
    const remote = String(msg?.key?.remoteJid || '');
    if (!remote || lib.isJidGroup?.(remote) || remote === 'status@broadcast' || lib.isJidNewsletter?.(remote) || remote.endsWith('@broadcast')) continue;
    const isLid = remote.endsWith('@lid');
    const pnJid = isLid ? String(msg.key.remoteJidAlt || msg.key.senderPn || '') : remote;
    const waId = pnJid && pnJid.endsWith('@s.whatsapp.net') ? pnJid.split(/[:@]/)[0].replace(/\D/g, '') : isLid ? `lid${remote.split(/[:@]/)[0].replace(/\D/g, '')}` : '';
    if (!waId) continue;
    const convo = `${key}|${waId}`;
    if (msg.key.fromMe) {
      // Message écrit par le vendeur lui-même depuis son téléphone : le bot lui laisse la main
      if (msg.key.id && !qrBotSent.has(msg.key.id)) {
        qrPaused.set(convo, nowSec + WA_QR_PAUSE);
        qrOnContacts(login, [{ id: remote, phoneNumber: msg.key.remoteJidAlt || msg.key.senderPn, name: 'ecrit-par-le-vendeur' }]);
      }
      continue;
    }
    const ts = Number(msg.messageTimestamp?.low ?? msg.messageTimestamp ?? 0);
    if (ts && nowSec - ts > 300) continue;
    if ((qrPaused.get(convo) || 0) > nowSec) continue;
    // Bot coupé ou compte non prêt : on reste muet sur le numéro du vendeur
    const r = resolveBotSeller(login);
    if (!r.seller) continue;
    const vote = qrPollVote(sess, lib, msg);
    const input = vote === undefined ? qrTextOf(lib, msg) : vote;
    if (!input) continue;
    // Le bot ne répond qu'aux commandes (menu, forfait, pass, codes, aide, appli…), au message du lien
    // « je veux acheter un forfait », ou pendant un échange en cours avec lui. Les autres messages
    // (amis, famille, clients qui discutent avec le vendeur) sont laissés au vendeur, sans réponse.
    {
      const st = getStore().waChats?.[convo];
      const low = norm(String(input.text || ''));
      // Pendant un échange avec le bot, seules les vraies réponses comptent : un choix touché, un numéro
      // (forfait, téléphone, code de validation) ou un mot court comme oui / non / annuler. Une phrase
      // normale (« je veux un service », « merci », « on se voit ce soir ») est laissée au vendeur.
      const net = low.replace(/[!.?,\s]+$/, '').replace(/’/g, "'");
      const reponse = /^[\d\s+().-]{1,20}$/.test(net) || QR_REPONSE_RE.test(net);
      const enCours = st && st.step !== 'idle' && nowSec - st.updated_at < 1800;
      const menuOuvert = st && st.step === 'idle' && nowSec - st.updated_at < 600 && /^\d{1,2}$/.test(low);
      const active = Boolean((enCours && reponse) || menuOuvert);
      // Numéro inconnu (pas dans les contacts du vendeur, jamais écrit par lui) : le bot l'accueille tout seul,
      // au plus une fois par jour. Les numéros connus n'ont une réponse que sur commande.
      const inconnu = !qrContactsOf(login).has(waId) && (!st || nowSec - st.updated_at > 24 * 3600);
      const wanted = active || inconnu || Boolean(input.id) || QR_CMD_RE.test(net) || QR_TRIGGER_RE.test(net) || WA_CODE_RE.test(String(input.text || ''));
      if (!wanted) continue;
    }
    const line = qrLine(login);
    if (!line) continue;
    if (!input.text && !input.id) {
      botEnqueue(convo, async () => {
        await waText(line, waId, 'Je lis seulement les messages écrits 🙂 Tapez *menu* pour voir les forfaits.');
      });
      continue;
    }
    const digits = String(input.text || '').trim();
    const opts = qrButtons.get(convo);
    if (!input.id && opts && /^[1-3]$/.test(digits) && opts[Number(digits) - 1]) input.id = opts[Number(digits) - 1];
    try {
      void sess.sock.readMessages?.([msg.key]);
    } catch {
      // ignoré
    }
    botEnqueue(convo, () => botHandleMessage(line, waId, String(msg.pushName || ''), input).then(() => undefined));
  }
}

// Numéro saisi pour la connexion par code : chiffres seulement, indicatif pays compris (237… par défaut)
function qrPairPhone(raw: unknown): string | null {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 9 && d.startsWith('6')) d = `237${d}`; // numéro camerounais sans indicatif
  return /^[1-9]\d{9,14}$/.test(d) ? d : null;
}
function qrBrowserFile(login: string) {
  return path.join(qrDirOf(login), 'netpass-browser.json');
}

async function qrStart(login: string, fresh = false, pairPhone?: string): Promise<QrSession> {
  const existing = qrSessions.get(login);
  if (existing && existing.status !== 'closed') {
    if (!fresh || existing.status === 'open' || qrRegistered(login)) return existing;
    // Le vendeur change de méthode (QR ↔ code) : on repart de zéro
    await qrStop(login, false);
  }
  const openCount = [...qrSessions.values()].filter((x) => x.status !== 'closed').length;
  if (openCount >= WA_QR_MAX) throw Object.assign(new Error('Trop de numéros branchés sur ce serveur.'), { code: 'qr_limit' });
  const lib = await loadQrLib();
  const dir = qrDirOf(login);
  if (fresh && !qrRegistered(login)) fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const { state, saveCreds } = await lib.useMultiFileAuthState(dir);
  const sess: QrSession = existing && !fresh ? existing : { login, sock: null, status: 'starting', qrCount: 0, retries: 0 };
  sess.status = 'starting';
  if (fresh) {
    sess.pairPhone = pairPhone;
    sess.pairCode = sess.pairError = undefined;
  }
  // La connexion par code marche mieux en se présentant comme Chrome ; on garde ce choix pour les reconnexions
  let browser: string[] = lib.Browsers?.ubuntu ? lib.Browsers.ubuntu('Netpass') : ['Netpass', 'Chrome', '1.0'];
  if (pairPhone) {
    browser = lib.Browsers?.ubuntu ? lib.Browsers.ubuntu('Chrome') : ['Ubuntu', 'Chrome', '22.04.4'];
    try {
      fs.writeFileSync(qrBrowserFile(login), JSON.stringify(browser), { mode: 0o600 });
    } catch {
      // ignoré
    }
  } else {
    try {
      const saved = JSON.parse(fs.readFileSync(qrBrowserFile(login), 'utf8'));
      if (Array.isArray(saved) && saved.length === 3) browser = saved.map(String);
    } catch {
      // pas de choix enregistré
    }
  }
  sess.qr = undefined;
  sess.reason = undefined;
  sess.stopping = false;
  const waVersion = await qrWaVersion(lib);
  qrSessions.set(login, sess);
  const sock = lib.makeWASocket({
    auth: state,
    logger: qrSilentLogger,
    printQRInTerminal: false,
    browser,
    ...(waVersion ? { version: waVersion } : {}),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    generateHighQualityLinkPreview: false,
  });
  sess.sock = sock;
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('contacts.upsert', (list: any[]) => qrOnContacts(login, list));
  sock.ev.on('contacts.update', (list: any[]) => qrOnContacts(login, list));
  sock.ev.on('messages.upsert', (u: any) => {
    try {
      qrOnMessages(sess, lib, u);
    } catch (err: any) {
      console.error('[whatsapp-qr] message :', err?.message || err);
    }
  });
  sock.ev.on('connection.update', (u: any) => {
    if (sess.sock !== sock) return;
    if (u.qr) {
      sess.qr = u.qr;
      sess.qrCount++;
      sess.status = 'qr';
      // Connexion par code : on demande le code une seule fois, dès que WhatsApp est prêt
      if (sess.pairPhone && !sess.pairCode && !sess.pairError && !qrRegistered(login)) {
        sess.pairCode = 'pending';
        Promise.resolve()
          .then(() => sock.requestPairingCode(sess.pairPhone))
          .then((code: string) => {
            if (sess.sock === sock) sess.pairCode = String(code || '').toUpperCase();
          })
          .catch((err: any) => {
            if (sess.sock !== sock) return;
            sess.pairCode = undefined;
            sess.pairError = 'pair_failed';
            console.warn(`[whatsapp-qr] code impossible (${login}) : ${err?.message || err}`);
          });
      }
    }
    if (u.connection === 'open') {
      sess.status = 'open';
      sess.qr = undefined;
      sess.retries = 0;
      sess.pairPhone = sess.pairCode = sess.pairError = undefined;
      const me = qrRegistered(login);
      const id = String(sock.user?.id || '');
      sess.phone = id ? id.split(/[:@]/)[0].replace(/\D/g, '') : me?.phone;
      sess.name = String(sock.user?.name || me?.name || '');
      console.log(`[whatsapp-qr] ${login} branché (${sess.phone || '?'})`);
      // Récupère la liste des contacts du téléphone (une fois par jour au plus)
      let age = Infinity;
      try {
        age = Date.now() - fs.statSync(qrContactsFile(login)).mtimeMs;
      } catch {
        // jamais récupérée
      }
      if (age > 24 * 3600_000 && typeof sock.resyncAppState === 'function') {
        setTimeout(() => {
          if (sess.sock !== sock || sess.status !== 'open') return;
          Promise.resolve(sock.resyncAppState(['critical_unblock_low'], true))
            .then(() => {
              const n = qrContactsOf(login).size;
              console.log(`[whatsapp-qr] ${login} : ${n} contact(s) enregistré(s)`);
              if (!n) fs.writeFileSync(qrContactsFile(login), '[]', { mode: 0o600 });
            })
            .catch((err: any) => console.warn(`[whatsapp-qr] contacts ${login} : ${err?.message || err}`));
        }, 15_000);
      }
    }
    if (u.connection === 'close') {
      const code = Number(u.lastDisconnect?.error?.output?.statusCode || 0);
      const DR = lib.DisconnectReason || {};
      const hadQr = Boolean(sess.qr) || sess.qrCount > 0;
      sess.qr = undefined;
      if (!sess.stopping) console.warn(`[whatsapp-qr] ${login} coupé (code ${code || '?'} : ${u.lastDisconnect?.error?.message || ''})`);
      if (sess.stopping) {
        sess.status = 'closed';
        return;
      }
      if (code === DR.loggedOut || code === 401) {
        // Débranché depuis le téléphone (Appareils connectés) : on efface la session
        sess.status = 'closed';
        sess.reason = 'logged_out';
        sess.phone = sess.name = undefined;
        fs.rmSync(dir, { recursive: true, force: true });
        console.log(`[whatsapp-qr] ${login} débranché depuis le téléphone`);
        return;
      }
      const registered = Boolean(qrRegistered(login));
      if (!registered && code !== DR.restartRequired && code !== 515) {
        // QR jamais scanné à temps : on arrête pour ne pas consommer le serveur
        sess.status = 'closed';
        // Jamais reçu de QR : WhatsApp a refusé la connexion du serveur (ce n'est pas un QR expiré)
        sess.reason = !hadQr ? 'connect_failed' : sess.pairPhone ? 'code_expired' : 'qr_expired';
        if (!hadQr) qrVersionCache.at = 0; // on redemandera la version au prochain essai
        sess.pairCode = undefined;
        return;
      }
      sess.status = 'starting';
      const wait = code === 515 || code === DR.restartRequired ? 500 : Math.min(60_000, 2_000 * 2 ** Math.min(sess.retries, 5));
      sess.retries++;
      clearTimeout(sess.timer);
      const reconnect = () => {
        if (sess.stopping || qrSessions.get(login) !== sess) return;
        sess.status = 'closed';
        qrStart(login).catch((err) => {
          sess.status = 'closed';
          sess.reason = 'error';
          console.warn(`[whatsapp-qr] reconnexion ${login} impossible : ${err?.message || err}`);
          // Numéro toujours branché sur le téléphone : on réessaie plus tard au lieu d'abandonner (bot muet jusqu'au redémarrage)
          if (qrRegistered(login) && !sess.stopping) {
            sess.retries++;
            clearTimeout(sess.timer);
            sess.timer = setTimeout(reconnect, Math.min(300_000, 5_000 * 2 ** Math.min(sess.retries, 6)));
          }
        });
      };
      sess.timer = setTimeout(reconnect, wait);
    }
  });
  return sess;
}

async function qrStop(login: string, logout: boolean) {
  const sess = qrSessions.get(login);
  if (sess) {
    sess.stopping = true;
    clearTimeout(sess.timer);
    try {
      if (logout && sess.status === 'open') await sess.sock?.logout?.();
    } catch {
      // ignoré
    }
    try {
      sess.sock?.end?.(undefined);
    } catch {
      // ignoré
    }
    sess.status = 'closed';
    sess.qr = undefined;
    sess.phone = sess.name = undefined;
  }
  if (logout) fs.rmSync(qrDirOf(login), { recursive: true, force: true });
  qrSessions.delete(login);
}

// Au démarrage : on rebranche les numéros déjà scannés
async function qrRestoreAll() {
  let names: string[] = [];
  try {
    names = fs.readdirSync(WA_QR_DIR);
  } catch {
    return;
  }
  for (const login of names) {
    if (!WA_QR_LOGIN_RE.test(login)) continue;
    if (!qrRegistered(login)) {
      fs.rmSync(qrDirOf(login), { recursive: true, force: true });
      continue;
    }
    try {
      await qrStart(login);
      await new Promise((r) => setTimeout(r, 400));
    } catch (err: any) {
      console.warn(`[whatsapp-qr] ${login} non rebranché : ${err?.message || err}`);
      // Nouvel essai dans 1 minute (souvent une coupure réseau au démarrage)
      setTimeout(() => {
        if (qrSessions.get(login)?.status === 'open' || !qrRegistered(login)) return;
        qrStart(login).catch((e: any) => console.warn(`[whatsapp-qr] ${login} toujours non rebranché : ${e?.message || e}`));
      }, 60_000);
    }
  }
}

async function qrStatusOf(login: string) {
  const sess = qrSessions.get(login);
  const reg = qrRegistered(login);
  const out: any = {
    status: sess?.status === 'open' ? 'connected' : sess?.status === 'qr' ? 'qr' : sess?.status === 'starting' ? (reg ? 'reconnecting' : 'starting') : 'disconnected',
    phone: sess?.phone || reg?.phone || '',
    name: sess?.name || reg?.name || '',
    reason: sess?.reason || sess?.pairError || '',
  };
  if (sess?.pairPhone && sess.status !== 'open' && sess.status !== 'closed') {
    // Connexion par code : on montre le code (ou on attend qu'il arrive), jamais le QR
    out.method = 'code';
    out.pair_phone = sess.pairPhone;
    if (sess.pairError) {
      out.status = 'disconnected';
    } else if (sess.pairCode && sess.pairCode !== 'pending') {
      out.status = 'code';
      out.pair_code = `${sess.pairCode.slice(0, 4)}-${sess.pairCode.slice(4)}`;
    } else if (out.status === 'qr') {
      out.status = 'starting';
    }
    return out;
  }
  if (sess?.status === 'qr' && sess.qr) {
    try {
      const qrModule = 'qrcode';
      const mod: any = await import(qrModule);
      const QR = mod.default || mod;
      out.qr_svg = await QR.toString(sess.qr, { type: 'svg', margin: 2, errorCorrectionLevel: 'L', color: { dark: '#041313', light: '#ffffff' } });
    } catch {
      out.qr_text = sess.qr;
    }
  }
  return out;
}

// ── Webhook Meta ──
function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function waLineForRequest(req: express.Request): WaLine | null {
  const hook = String(req.params?.hook_id || '');
  return hook ? lineByHook(hook) : netpassLine();
}

function handleWhatsAppVerify(req: express.Request, res: express.Response) {
  const line = waLineForRequest(req);
  const cfg = line?.cfg;
  const mode = String(req.query['hub.mode'] || '');
  const token = String(req.query['hub.verify_token'] || '');
  if (cfg && cfg.verify_token && mode === 'subscribe' && safeEqual(token, cfg.verify_token)) {
    return res.status(200).type('text/plain').send(String(req.query['hub.challenge'] || '').slice(0, 200));
  }
  return res.sendStatus(403);
}

function handleWhatsAppWebhook(req: express.Request, res: express.Response) {
  const line = waLineForRequest(req);
  if (!line?.cfg) return res.sendStatus(404);
  const cfg = line.cfg;
  const secret = line.secret();
  const raw: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
  const sig = String(req.get('X-Hub-Signature-256') || '');
  const expected = secret ? 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex') : '';
  if (!secret || !safeEqual(sig, expected)) return res.sendStatus(401);
  let payload: any;
  try {
    payload = JSON.parse(raw.toString('utf8'));
  } catch {
    return res.sendStatus(400);
  }
  res.sendStatus(200);

  const store = getStore();
  for (const entry of payload?.entry || []) {
    for (const change of entry?.changes || []) {
      const value = change?.value || {};
      if (String(value?.metadata?.phone_number_id || '') !== cfg.phone_number_id) continue;
      const names: Record<string, string> = {};
      for (const c of value.contacts || []) if (c?.wa_id) names[c.wa_id] = String(c?.profile?.name || '');
      for (const msg of value.messages || []) {
        const waId = String(msg?.from || '').replace(/\D/g, '');
        const msgId = String(msg?.id || '');
        if (!waId || !msgId) continue;
        const dedup = `wa:${msgId}`;
        if (store.processedWebhookEvents[dedup]) continue;
        store.processedWebhookEvents[dedup] = Math.floor(Date.now() / 1000);
        // Message trop ancien (renvoyé par Meta après une panne) : ignoré
        if (Number(msg.timestamp) && Date.now() / 1000 - Number(msg.timestamp) > 3600) continue;
        const input: { text?: string; id?: string } = {};
        if (msg.type === 'text') input.text = String(msg.text?.body || '').slice(0, 500);
        else if (msg.type === 'interactive') {
          input.id = String(msg.interactive?.list_reply?.id || msg.interactive?.button_reply?.id || '').slice(0, 100);
          input.text = String(msg.interactive?.list_reply?.title || msg.interactive?.button_reply?.title || '').slice(0, 100);
        } else if (msg.type === 'button') {
          input.text = String(msg.button?.text || msg.button?.payload || '').slice(0, 100);
        } else {
          botEnqueue(`${line.key}|${waId}`, async () => {
            await waText(line, waId, 'Je lis seulement les messages écrits 🙂 Tapez *menu* pour voir les forfaits.');
          });
          continue;
        }
        void waSend(line, waId, { status: 'read', message_id: msgId }).catch(() => {});
        botEnqueue(`${line.key}|${waId}`, () => botHandleMessage(line, waId, names[waId] || '', input).then(() => undefined));
      }
    }
  }
  saveStore(store);
}

// ── Réglages du numéro Netpass (admin) ──
async function checkWhatsAppCredentials(phoneNumberId: string, token: string) {
  try {
    const resp = await fetch(`${WA_GRAPH_BASE}/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12_000),
    });
    const json: any = await resp.json().catch(() => ({}));
    if (resp.ok) return { check: 'ok', display: String(json.display_phone_number || '').replace(/\D/g, ''), name: String(json.verified_name || '') };
    if (resp.status === 401 || json?.error?.code === 190) return { check: 'token_rejected' };
    if (resp.status === 400 || resp.status === 404) return { check: 'number_not_found' };
    return { check: 'unverified' };
  } catch {
    return { check: 'unverified' };
  }
}

function whatsappAdminView(req: express.Request) {
  const cfg = waConfig();
  const base = publicBaseUrl(req);
  return {
    configured: Boolean(cfg),
    vault_ready: Boolean(NETPASS_MASTER_KEY),
    webhook_url: `${base}/api/webhooks/whatsapp`,
    local_address: isLocalAddress(base),
    ...(cfg
      ? {
          phone_number_id: cfg.phone_number_id,
          display_phone: cfg.display_phone,
          verified_name: cfg.verified_name,
          token_last4: cfg.token_last4,
          secret_set: Boolean(cfg.enc_app_secret),
          verify_token: cfg.verify_token,
          check: cfg.check,
          checked_at: cfg.checked_at,
          configured_at: cfg.configured_at,
        }
      : {}),
    bot_sales: Object.values(getStore().orders).filter((o) => o.channel === 'whatsapp' && o.status === 'succeeded').length,
  };
}

app.get('/api/v1/portal/admin/whatsapp', requireAuth, requireAdmin, (req, res) => res.json(whatsappAdminView(req)));

// Message « application à jour » envoyé par le bot après chaque code et sur la commande *appli*
app.get('/api/v1/portal/admin/bot-app-message', requireAuth, requireAdmin, (_req, res) => {
  res.json({ message: botAppMessage(), default: BOT_APP_DEFAULT });
});
app.put('/api/v1/portal/admin/bot-app-message', requireAuth, requireAdmin, (req, res) => {
  const msg = String(req.body?.message ?? '').replace(/\r/g, '').trim();
  if (msg.length > 1500) return res.status(400).json({ error: 'Message trop long (1500 caractères maximum).' });
  const store = getStore();
  store.botAppMessage = msg;
  saveStore(store, true);
  res.json({ message: botAppMessage(), default: BOT_APP_DEFAULT });
});

// Vérifie et chiffre les identifiants Meta d'un numéro (Netpass ou numéro propre d'un vendeur)
async function buildWaConfig(
  body: any,
  cur: WhatsAppConfig | null,
  vault: { login: string; token: string; secret: string },
  owner: string
): Promise<{ cfg?: WhatsAppConfig; error?: string; param?: string; status?: number }> {
  if (!NETPASS_MASTER_KEY) return { status: 503, error: 'La clé maître du serveur manque (NETPASS_MASTER_KEY).' };
  const phoneNumberId = String(body?.phone_number_id ?? cur?.phone_number_id ?? '').trim();
  const token = String(body?.access_token || '').trim();
  const appSecret = String(body?.app_secret || '').trim();
  const display = String(body?.display_phone ?? cur?.display_phone ?? '').replace(/\D/g, '');
  if (!/^\d{5,30}$/.test(phoneNumberId)) return { error: 'Identifiant du numéro invalide (que des chiffres).', param: 'phone_number_id' };
  if (!cur && !token) return { error: 'Collez le jeton d’accès permanent.', param: 'access_token' };
  if (!cur?.enc_app_secret && !appSecret) return { error: 'Collez la clé secrète de l’application.', param: 'app_secret' };
  if (token && (token.length < 30 || /\s/.test(token))) return { error: 'Ce jeton ne semble pas complet.', param: 'access_token' };
  if (appSecret && !/^[a-f0-9]{32}$/i.test(appSecret)) return { error: 'La clé secrète fait 32 caractères (chiffres et lettres a à f).', param: 'app_secret' };
  // Un numéro ne peut servir qu'à un seul compte
  const store = getStore();
  const used: [string, WhatsAppConfig | null | undefined][] = [
    ['__netpass__', store.whatsapp],
    ...Object.values(store.vendors).map((v) => [v.login, v.wa_own] as [string, WhatsAppConfig | null | undefined]),
    ...Object.values(store.resellers).map((r) => [r.login, r.wa_own] as [string, WhatsAppConfig | null | undefined]),
  ];
  if (used.some(([who, c]) => who !== owner && c?.phone_number_id === phoneNumberId)) {
    return { status: 409, error: 'Ce numéro est déjà branché sur un autre compte Netpass.', param: 'phone_number_id' };
  }
  const plainToken = token || (cur ? decryptVendorKey(vault.login, cur.enc_token, vault.token) : null);
  if (!plainToken) return { error: 'Collez de nouveau le jeton d’accès.', param: 'access_token' };
  const chk = await checkWhatsAppCredentials(phoneNumberId, plainToken);
  if (chk.check === 'token_rejected') return { status: 422, error: 'Meta refuse ce jeton. Vérifiez-le ou créez-en un nouveau.', param: 'access_token' };
  if (chk.check === 'number_not_found') return { status: 422, error: 'Meta ne trouve pas ce numéro avec ce jeton. Vérifiez l’identifiant du numéro.', param: 'phone_number_id' };
  const displayPhone = chk.display || display;
  if (!displayPhone) return { error: 'Indiquez le numéro WhatsApp avec l’indicatif (ex : 237690000000).', param: 'display_phone' };
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    cfg: {
      phone_number_id: phoneNumberId,
      display_phone: displayPhone,
      verified_name: chk.name || cur?.verified_name || '',
      enc_token: token ? encryptVendorKey(vault.login, token, vault.token) : cur!.enc_token,
      token_last4: token ? token.slice(-4) : cur!.token_last4,
      enc_app_secret: appSecret ? encryptVendorKey(vault.login, appSecret, vault.secret) : cur!.enc_app_secret,
      verify_token: cur?.verify_token || crypto.randomBytes(16).toString('hex'),
      configured_at: nowSec,
      check: chk.check,
      checked_at: nowSec,
      ...(owner !== '__netpass__' ? { hook_id: cur?.hook_id || crypto.randomBytes(16).toString('hex') } : {}),
    },
  };
}

app.put('/api/v1/portal/admin/whatsapp', requireAuth, requireAdmin, async (req, res) => {
  const store = getStore();
  const r = await buildWaConfig(req.body, store.whatsapp || null, { login: WA_VAULT_LOGIN, token: 'whatsapp', secret: 'whatsapp-secret' }, '__netpass__');
  if (!r.cfg) return res.status(r.status || 400).json({ error: r.error, param: r.param });
  store.whatsapp = r.cfg;
  saveStore(store, true);
  return res.json(whatsappAdminView(req));
});

app.post('/api/v1/portal/admin/whatsapp/check', requireAuth, requireAdmin, async (req, res) => {
  const store = getStore();
  const cfg = store.whatsapp;
  if (!cfg) return res.status(404).json({ error: 'Aucun numéro configuré.' });
  const token = waToken(cfg);
  if (!token) return res.status(500).json({ error: 'Jeton illisible : enregistrez-le de nouveau.' });
  const chk = await checkWhatsAppCredentials(cfg.phone_number_id, token);
  cfg.check = chk.check;
  cfg.checked_at = Math.floor(Date.now() / 1000);
  if (chk.display) cfg.display_phone = chk.display;
  if (chk.name) cfg.verified_name = chk.name;
  saveStore(store);
  return res.json(whatsappAdminView(req));
});

app.delete('/api/v1/portal/admin/whatsapp', requireAuth, requireAdmin, (req, res) => {
  const store = getStore();
  store.whatsapp = null;
  saveStore(store, true);
  return res.json(whatsappAdminView(req));
});

// ── Mon bot (vendeur, revendeur ou admin) ──
function botLinkFor(login: string): string | null {
  const qr = qrSessions.get(login);
  const qrPhone = qr?.phone || qrRegistered(login)?.phone;
  if (qrPhone && (qr?.status === 'open' || qr?.status === 'starting')) return `https://wa.me/${qrPhone}?text=${encodeURIComponent('Bonjour, je veux acheter un forfait internet.')}`;
  const own = ownWaOf(getStore(), login);
  if (own?.display_phone) return `https://wa.me/${own.display_phone}?text=${encodeURIComponent('Bonjour, je veux acheter un forfait internet.')}`;
  return netpassLinkFor(login);
}
function netpassLinkFor(login: string): string | null {
  const cfg = waConfig();
  if (!cfg?.display_phone) return null;
  return `https://wa.me/${cfg.display_phone}?text=${encodeURIComponent(`Bonjour, je veux acheter un forfait internet. Code vendeur : NP-${login}`)}`;
}

function myBotRecord(store: StoreData, session: SessionRecord): { get: () => BotSettings; set: (b: BotSettings) => void } | null {
  if (session.role === 'admin') return { get: () => store.adminBot || { ...BOT_DEFAULTS }, set: (b) => (store.adminBot = b) };
  const v = session.role === 'vendor' ? store.vendors[session.login] : null;
  if (v) return { get: () => v.bot || { ...BOT_DEFAULTS }, set: (b) => (v.bot = b) };
  const r = session.role === 'reseller' ? store.resellers[session.login] : null;
  if (r) return { get: () => r.bot || { ...BOT_DEFAULTS }, set: (b) => (r.bot = b) };
  return null;
}

app.get('/api/v1/bot/me', requireAuth, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const rec = myBotRecord(store, session);
  if (!rec) return res.status(404).json({ error: 'Compte introuvable.' });
  const settings = rec.get();
  const cfg = waConfig();
  const r = resolveBotSeller(session.login);
  const mine = Object.values(store.orders).filter((o) => o.channel === 'whatsapp' && o.reseller_login === session.login);
  const ok = mine.filter((o) => o.status === 'succeeded');
  const own = session.role === 'admin' ? null : ownWaOf(store, session.login);
  const base = publicBaseUrl(req);
  const qr = await qrStatusOf(session.login);
  const qrOn = qr.status === 'connected' || qr.status === 'reconnecting';
  const out: any = {
    available: Boolean(cfg || own || qrOn),
    qr_allowed: WA_QR_LOGIN_RE.test(session.login),
    qr: { status: qr.status, phone: qr.phone, name: qr.name },
    netpass_available: Boolean(cfg),
    netpass_link: netpassLinkFor(session.login),
    own_allowed: session.role !== 'admin',
    own: own
      ? {
          configured: true,
          display_phone: own.display_phone,
          verified_name: own.verified_name,
          phone_number_id: own.phone_number_id,
          token_last4: own.token_last4,
          check: own.check,
          verify_token: own.verify_token,
          webhook_url: `${base}/api/webhooks/whatsapp/a/${own.hook_id}`,
          local_address: isLocalAddress(base),
        }
      : { configured: false, vault_ready: Boolean(NETPASS_MASTER_KEY) },
    display_phone: (qrOn && qr.phone) || own?.display_phone || cfg?.display_phone || '',
    code: `NP-${session.login}`,
    link: botLinkFor(session.login),
    enabled: settings.enabled,
    can_set_prices: session.role !== 'reseller',
    status: r.seller ? 'ready' : r.reason,
    stats: { sales: ok.length, revenue: ok.reduce((t, o) => t + (Number(o.customer_price) || 0), 0), attempts: mine.length },
    plans: [],
  };
  const seller = r.seller || (r.reason === 'off' ? resolveBotSeller(session.login, true).seller || null : null);
  if (seller) {
    try {
      const list = await botPlans(seller, true);
      out.direct = list.direct;
      out.plans = list.plans.map((x: any) => {
        const { def, minP, maxP } = seller.reseller ? (() => { const b = resellerBotBounds(store, seller.reseller!, x.plan); return { def: b.def, minP: b.min, maxP: b.max }; })() : planBounds(x.plan);
        return { id: x.plan.id, name: x.plan.name, desc: planDescription(x.plan), price: x.price, default: def, min: minP, max: maxP, hidden: x.hidden };
      });
    } catch {
      out.plans_error = true;
    }
  }
  return res.json(out);
});

app.put('/api/v1/bot/me', requireAuth, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const rec = myBotRecord(store, session);
  if (!rec) return res.status(404).json({ error: 'Compte introuvable.' });
  const cur = rec.get();
  const next: BotSettings = { enabled: cur.enabled, hidden: [...cur.hidden], prices: { ...cur.prices } };
  if (typeof req.body?.enabled === 'boolean') next.enabled = req.body.enabled;
  if (Array.isArray(req.body?.hidden)) next.hidden = req.body.hidden.filter((x: any) => typeof x === 'string').map((x: string) => x.slice(0, 64)).slice(0, 200);
  const refuses: { plan_id: string; name: string; min: number; max: number; value: number | null }[] = [];
  if (req.body?.prices && typeof req.body.prices === 'object') {
    const seller = (resolveBotSeller(session.login, true).seller || null);
    if (!seller) return res.status(409).json({ error: 'Branchez d’abord votre clé API pour fixer vos prix.' });
    let plans: any[] = [];
    try {
      plans = (await getLiveGenyPlans(false, seller.ctx))?.data || [];
    } catch {
      return res.status(502).json({ error: 'Catalogue momentanément indisponible, réessayez.' });
    }
    for (const [pid, val] of Object.entries<any>(req.body.prices)) {
      const plan = plans.find((p) => p.id === pid);
      if (!plan) continue;
      if (val === null || val === '') {
        delete next.prices[pid];
        continue;
      }
      // « 1 500 », « 1.500 » ou « 1,500 » : on garde les chiffres
      const n = Math.round(Number(String(val).replace(/[\s.,\u00a0\u202f]/g, '')));
      const { minP, maxP } = seller.reseller ? (() => { const b = resellerBotBounds(store, seller.reseller!, plan); return { minP: b.min, maxP: b.max }; })() : planBounds(plan);
      if (!Number.isFinite(n) || n < minP || n > maxP) {
        // Ce prix-là est refusé, les autres sont quand même enregistrés
        refuses.push({ plan_id: pid, name: plan.name, min: minP, max: maxP, value: Number.isFinite(n) ? n : null });
        continue;
      }
      next.prices[pid] = n;
    }
    if (refuses.length) console.warn(`[bot] prix refusés pour ${session.login} : ${refuses.map((r) => `${r.name}=${r.value} (${r.min}-${r.max})`).join(', ')}`);
  }
  rec.set(next);
  saveStore(store);
  if (refuses.length) {
    const r0 = refuses[0];
    return res.json({
      ok: true,
      refused: refuses,
      error: `Les autres prix sont enregistrés. Prix de « ${r0.name} » refusé : il doit être entre ${fmtF(r0.min)} et ${fmtF(r0.max)}${refuses.length > 1 ? ` (et ${refuses.length - 1} autre${refuses.length > 2 ? 's' : ''}, en rouge)` : ''}.`,
    });
  }
  return res.json({ ok: true });
});

// ── Mon propre numéro WhatsApp (vendeur ou revendeur) ──
function myAccountRecord(store: StoreData, session: SessionRecord): VendorRecord | ResellerRecord | null {
  if (session.role === 'vendor') return store.vendors[session.login] || null;
  if (session.role === 'reseller') return store.resellers[session.login] || null;
  return null;
}

app.put('/api/v1/bot/own-number', requireAuth, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const acc = myAccountRecord(store, session);
  if (!acc) return res.status(403).json({ error: 'Réservé aux vendeurs et revendeurs.' });
  const r = await buildWaConfig(req.body, acc.wa_own || null, { login: acc.login, token: 'wa-own', secret: 'wa-own-secret' }, acc.login);
  if (!r.cfg) return res.status(r.status || 400).json({ error: r.error, param: r.param });
  acc.wa_own = r.cfg;
  saveStore(store, true);
  return res.json({ ok: true });
});

app.post('/api/v1/bot/own-number/check', requireAuth, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const acc = myAccountRecord(store, session);
  const cfg = acc?.wa_own;
  if (!acc || !cfg) return res.status(404).json({ error: 'Aucun numéro branché.' });
  const token = decryptVendorKey(acc.login, cfg.enc_token, 'wa-own');
  if (!token) return res.status(500).json({ error: 'Jeton illisible : enregistrez-le de nouveau.' });
  const chk = await checkWhatsAppCredentials(cfg.phone_number_id, token);
  cfg.check = chk.check;
  cfg.checked_at = Math.floor(Date.now() / 1000);
  if (chk.display) cfg.display_phone = chk.display;
  if (chk.name) cfg.verified_name = chk.name;
  saveStore(store);
  return res.json({ ok: true, check: cfg.check });
});

app.delete('/api/v1/bot/own-number', requireAuth, (req, res) => {
  const session: SessionRecord = (req as any).session;
  const store = getStore();
  const acc = myAccountRecord(store, session);
  if (!acc) return res.status(403).json({ error: 'Réservé aux vendeurs et revendeurs.' });
  acc.wa_own = null;
  saveStore(store, true);
  return res.json({ ok: true });
});

// ── Brancher son WhatsApp par QR code (vendeur, revendeur ou admin) ──
function qrLoginFor(req: express.Request, res: express.Response): string | null {
  const session: SessionRecord = (req as any).session;
  if (!myBotRecord(getStore(), session) || !WA_QR_LOGIN_RE.test(session.login)) {
    res.status(403).json({ error: 'Ce compte ne peut pas brancher de WhatsApp.' });
    return null;
  }
  return session.login;
}
app.get('/api/v1/bot/qr-link', requireAuth, async (req, res) => {
  const login = qrLoginFor(req, res);
  if (!login) return;
  res.setHeader('Cache-Control', 'no-store');
  return res.json(await qrStatusOf(login));
});
app.post('/api/v1/bot/qr-link', requireAuth, async (req, res) => {
  const login = qrLoginFor(req, res);
  if (!login) return;
  let pairPhone: string | undefined;
  if (req.body?.phone !== undefined && req.body?.phone !== '') {
    const ph = qrPairPhone(req.body.phone);
    if (!ph) return res.status(400).json({ error: 'Numéro invalide. Exemple : 237 6XX XX XX XX.' });
    pairPhone = ph;
  }
  try {
    await qrStart(login, true, pairPhone);
  } catch (err: any) {
    if (err?.code === 'qr_limit') return res.status(503).json({ error: err.message });
    console.error('[whatsapp-qr] démarrage :', err?.message || err);
    return res.status(500).json({ error: 'Impossible de préparer le QR code. Réessayez dans un instant.' });
  }
  // Laisse le temps au premier QR (ou au code) d'arriver
  for (let i = 0; i < 32; i++) {
    const cur = qrSessions.get(login);
    const st = cur?.status;
    if (st === 'open' || st === 'closed') break;
    if (st === 'qr' && (!cur?.pairPhone || cur.pairError || (cur.pairCode && cur.pairCode !== 'pending'))) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.json(await qrStatusOf(login));
});
app.delete('/api/v1/bot/qr-link', requireAuth, async (req, res) => {
  const login = qrLoginFor(req, res);
  if (!login) return;
  await qrStop(login, true);
  return res.json({ ok: true });
});

app.get('/api/v1/bot/qr.svg', requireAuth, async (req, res) => {
  const session: SessionRecord = (req as any).session;
  const link = botLinkFor(session.login);
  if (!link) return res.sendStatus(404);
  try {
    const qrModule = 'qrcode';
    const mod: any = await import(qrModule);
    const QR = mod.default || mod;
    const svg: string = await QR.toString(link, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#041313', light: '#ffffff' } });
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'private, max-age=300');
    if (req.query.download === '1') res.setHeader('Content-Disposition', `attachment; filename="netpass-whatsapp-${session.login}.svg"`);
    return res.send(svg);
  } catch {
    return res.sendStatus(404);
  }
});

// Politique de confidentialité (demandée par Meta pour publier l'application WhatsApp)
app.get(['/confidentialite', '/privacy'], (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Netpass · Confidentialité</title>
<style>body{font-family:system-ui,Arial,sans-serif;max-width:720px;margin:0 auto;padding:24px 16px;line-height:1.55;color:#0b2626;background:#fff}h1{color:#137C7C}</style></head><body>
<h1>Politique de confidentialité de Netpass</h1>
<p>Netpass vend des forfaits internet payés par Mobile Money (MTN Mobile Money, Orange Money), sur le site et par WhatsApp.</p>
<h2>Données utilisées</h2>
<p>Quand vous achetez, nous utilisons votre numéro WhatsApp, votre nom de profil WhatsApp, le numéro Mobile Money que vous donnez, le forfait choisi et le code acheté. Ces données servent uniquement à lancer le paiement, à vous envoyer votre code et à tenir les comptes du vendeur qui vous a servi.</p>
<h2>Partage</h2>
<p>Le numéro de paiement est transmis à notre fournisseur de forfaits pour la demande de paiement. Le vendeur qui vous a servi voit la vente (forfait, prix, numéro de paiement, code). Rien n’est vendu ni utilisé pour de la publicité.</p>
<h2>Conservation et suppression</h2>
<p>Les ventes sont gardées pour la comptabilité. Pour toute question ou pour demander la suppression de vos données, contactez votre vendeur, qui transmettra votre demande à Netpass.</p>
</body></html>`);
});

app.all('/api/v1/portal/api/orders/simulate*', (_req, res) => {
  res.status(410).json({ error: 'Simulateur local désactivé en production.', code: 'not_found' });
});
app.all('/api/v1/partner/*', (_req, res) => {
  res.status(410).json({ error: 'Simulateur local désactivé en production.', code: 'not_found' });
});
app.all('/api/v1/payment/*', (_req, res) => {
  res.status(410).json({ error: 'Simulateur local désactivé en production.', code: 'not_found' });
});
app.get('/geny-shop-vps.zip', (_req, res) => {
  res.status(404).send('Not found');
});
app.all('/api/v1/portal/*', (_req, res) => {
  res.status(404).json({ error: 'Route inconnue.', code: 'not_found' });
});

// ── Espace iPhone / NPV Tunnel ─────────────────────────────────────────────
const iphoneNpv = createIphoneNpvModule({
  dataDir: DATA_DIR,
  requireAuth,
  listPortalResellers: () => {
    const store = getStore();
    const rows: Array<{
      login: string;
      name: string;
      enabled: boolean;
      account_kind: 'api_partner' | 'distributor' | 'reseller';
      owner?: string | null;
      tenant_id?: string;
      parent_tenant_id?: string;
      parent_name?: string;
      parent_login?: string;
    }> = [];
    for (const [login, reseller] of Object.entries(store.resellers)) {
      rows.push({
        login,
        name: reseller.name || login,
        enabled: reseller.enabled,
        account_kind: reseller.promoted ? 'distributor' : 'reseller',
        owner: reseller.owner || null,
        tenant_id: reseller.parent || reseller.owner || 'primary',
        parent_tenant_id: reseller.parent || reseller.owner || 'primary',
        parent_name: reseller.parent
          ? store.resellers[reseller.parent]?.name || reseller.parent
          : reseller.owner
            ? store.vendors[reseller.owner]?.name || reseller.owner
            : 'Principal',
        parent_login: reseller.parent || reseller.owner || '',
      });
    }
    for (const [login, vendor] of Object.entries(store.vendors)) {
      if (!login || store.resellers[login]) continue;
      rows.push({
        login,
        name: vendor.name || login,
        enabled: vendor.enabled,
        account_kind: 'api_partner',
        tenant_id: 'primary',
        parent_tenant_id: 'primary',
        parent_name: 'Principal',
        parent_login: '',
      });
    }
    return rows;
  },
});
app.use('/api/iphone', iphoneNpv.router);

// ─────────────────────────────────────────────────────────────────────────────
// 7. STATIC FRONTEND & VITE MIDDLEWARE (Dev vs Production)
// ─────────────────────────────────────────────────────────────────────────────
async function startServer() {
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!IS_PROD && fs.existsSync(path.resolve(process.cwd(), 'vite.config.ts')) && !fs.existsSync(path.resolve(distDir, 'index.html'))) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use('/assets', express.static(path.resolve(distDir, 'assets'), {
      maxAge: '365d',
      immutable: true,
    }));
    app.use(express.static(distDir, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html') || filePath.endsWith('sw.js')) {
          res.setHeader('Cache-Control', 'no-store');
        } else if (/\.(?:png|svg|ico|webmanifest)$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=86400');
        }
      },
    }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  // Hydrate singleton store & warm Geny cache cleanly on boot
  getStore();
  void getLiveGenyAccount().catch(() => {});
  void getLiveGenyPlans().catch(() => {});

  // Background reconciler for pending orders (checks missed webhooks / late operator confirms)
  let reconciling = false;
  const reconcileChecked = new Map<string, number>();
  async function reconcilePendingOrders() {
    if (reconciling) return;
    reconciling = true;
    try {
      const st = getStore();
      const nowSec = Math.floor(Date.now() / 1000);
      // Ventes « en attente » à revérifier chez Geny : jusqu'à 24 h, 15 par tour, la moins récemment vérifiée d'abord
      // (avant : 5 par tour et 2 h seulement, des ventes payées pouvaient rester « en attente » pour toujours)
      const candidates = Object.values(st.orders)
        .filter((o) => {
          if (o.status !== 'pending') return false;
          const age = nowSec - (o.created_at || nowSec);
          if (age < 25 || age > 86400) return false;
          const last = reconcileChecked.get(o.order_ref) || 0;
          return nowSec - last >= (age <= 7200 ? 40 : 600);
        })
        .sort((a, b) => (reconcileChecked.get(a.order_ref) || 0) - (reconcileChecked.get(b.order_ref) || 0) || b.created_at - a.created_at)
        .slice(0, 15);

      for (const rec of candidates) {
        reconcileChecked.set(rec.order_ref, nowSec);
        // Chaque commande est suivie avec la clé du compte qui l'a créée
        const orderCtx = ctxForOrder(rec);
        if (!orderCtx || !orderCtx.key) continue;
        try {
          const { data: authOrder } = await callGenyApi(
            `/orders/${encodeURIComponent(rec.order_ref)}`,
            'GET',
            undefined,
            10_000,
            orderCtx.key
          );
          if (authOrder && (rec.status !== 'succeeded' || authOrder.status === 'succeeded' || authOrder.status === 'refunded')) {
            rec.reference = authOrder.reference || rec.reference;
            rec.status = authOrder.status || rec.status;
            rec.final = Boolean(authOrder.final);
            rec.payment = authOrder.payment ?? rec.payment;
            rec.code = authOrder.code ?? rec.code;
            rec.code_kind = authOrder.code_kind ?? rec.code_kind;
            rec.code_balance = authOrder.code_balance ?? rec.code_balance;
            rec.margin = typeof authOrder.margin === 'number' ? authOrder.margin : rec.margin;
            if (authOrder.status === 'succeeded') {
              rec.failure = null;
              rec.failure_reason = undefined;
            } else {
              rec.failure = authOrder.failure ?? rec.failure;
              rec.failure_reason = authOrder.failure?.message || rec.failure_reason;
            }
            rec.updated_at = Math.floor(Date.now() / 1000);
            saveStore(st);
          }
        } catch (err: any) {
          if (err?.status === 404 && nowSec - (rec.created_at || nowSec) > 120) {
            // Introuvable chez Geny : on garde une trace (« échouée ») au lieu d'effacer la vente
            rec.status = 'failed';
            rec.final = true;
            rec.failure = rec.failure || { code: 'order_not_found', message: 'Vente introuvable chez Geny (jamais créée ou clé API changée).' };
            rec.failure_reason = rec.failure_reason || 'Vente introuvable chez Geny.';
            rec.updated_at = nowSec;
            saveStore(st);
          }
        }
      }
    } finally {
      if (reconcileChecked.size > 5000) reconcileChecked.clear();
      reconciling = false;
    }
  }

  // Une erreur imprévue (souvent une coupure WhatsApp) ne doit jamais arrêter tout le site
  process.on('unhandledRejection', (err: any) => {
    console.error('[serveur] erreur non gérée (le site continue) :', err?.message || err);
  });
  process.on('uncaughtException', (err: any) => {
    console.error('[serveur] exception non gérée (le site continue) :', err?.stack || err?.message || err);
  });

  plusDeSousDistributeurs();
  prixSelonRang();
  bilanGainsSimples();
  setTimeout(() => void controlerTousLesWebhooks('démarrage').catch((e) => console.warn('[webhooks] contrôle :', e?.message || e)), 20_000);
  const webhooksTimer = setInterval(() => void controlerTousLesWebhooks('toutes les 6 h').catch(() => undefined), 6 * 3600_000);
  webhooksTimer.unref?.();
  setTimeout(() => void reconcilePendingOrders(), 5000);
  const reconcileTimer = setInterval(() => void reconcilePendingOrders(), 45_000);
  const payoutTimer = setInterval(() => void reconcilePayouts(), 30_000);
  const retryTimer = setInterval(() => void retryVendorPayouts(), 30 * 60_000);
  retryTimer.unref?.();
  const botTimer = setInterval(() => void botWatchOrders(), 8_000);

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Netpass listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'dev'})`);
  });
  // Rebranche les WhatsApp des vendeurs (QR code) déjà scannés
  setTimeout(() => void qrRestoreAll().catch((err) => console.warn('[whatsapp-qr] restauration :', err?.message || err)), 3_000);

  const shutdown = () => {
    clearInterval(reconcileTimer);
    clearInterval(payoutTimer);
    clearInterval(retryTimer);
    clearInterval(botTimer);
    for (const x of qrSessions.values()) {
      x.stopping = true;
      clearTimeout(x.timer);
      try {
        x.sock?.end?.(undefined);
      } catch {
        // ignoré
      }
    }
    if (memoryStore) saveStore(memoryStore, true);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
