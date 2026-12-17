import express from 'express';
import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import net from 'net';

const GB_BYTES = 1024 * 1024 * 1024;
const MB_BYTES = 1024 * 1024;

export interface NpvProtocolFields {
  sshConfigType: string;
  remarks: string;
  sshHost: string;
  sshPort: number;
  sshAuthMethod: string;
  sshPrivateKey: string;
  sshPrivateKeyPassphrase: string;
  sni: string;
  tlsVersion: string;
  httpProxy: string;
  authenticateProxy: boolean;
  proxyUsername: string;
  proxyPassword: string;
  payload: string;
  dnsTTMode: string;
  dnsServer: string;
  nameserver: string;
  publicKey: string;
  udpgwPort: number;
  udpgwTransparentDNS: boolean;
}

export interface LockedNpvtFileMeta {
  filename: string;
  stored_file: string;
  size_bytes: number;
  download_token: string;
  hide_npvt_link: boolean;
  uploaded_at: number;
}

export interface IphoneNpvTemplate {
  id: string;
  name: string;
  operator: string;
  description: string;
  panel_method: string;
  enabled: boolean;
  protocol: NpvProtocolFields;
  locked_npvt?: LockedNpvtFileMeta | null;
  cloudfront_hosts?: string[];
  created_at: number;
  updated_at: number;
}

export interface IphonePackagePreset {
  id: string;
  name: string;
  operator: string;
  template_id: string;
  quota_gb: number;
  duration_days: number;
  max_login: number;
  suggested_price_fcfa: number;
  note: string;
  enabled: boolean;
  created_at: number;
  updated_at: number;
}

export interface IphoneResellerAccount {
  login: string;
  enabled: boolean;
  credited_gb: number;
  allocated_gb: number;
  delegated_gb_by_child?: Record<string, number>;
  note: string;
  whatsapp_signature?: string;
  support_phone?: string;
  default_template_id?: string;
  alert_threshold_gb?: number;
  updated_at: number;
  created_at: number;
}

export interface IphoneLedgerEntry {
  id: string;
  reseller_login: string;
  type:
    | 'admin_credit'
    | 'admin_debit'
    | 'client_create'
    | 'client_add_gb'
    | 'client_reset_traffic'
    | 'client_delete_refund'
    | 'team_transfer_out'
    | 'team_transfer_in'
    | 'team_reclaim_in'
    | 'team_reclaim_out'
    | 'admin_client_transfer';
  delta_gb: number;
  balance_after_gb: number;
  note: string;
  actor: string;
  client_id?: string;
  client_username?: string;
  created_at: number;
}

export interface IphoneClientRecord {
  id: string;
  reseller_login: string;
  panel_owner_login?: string | null;
  template_id: string;
  template_name: string;
  display_name: string;
  phone?: string;
  note?: string;
  public_token?: string;
  assigned_cloudfront_host?: string;
  remote_id: string;
  username: string;
  password: string;
  quota_gb: number;
  duration_days: number;
  max_login: number;
  expire_date: string | null;
  enabled: boolean;
  status: string;
  last_used_bytes: number;
  last_online_sessions: number;
  last_connection_at?: string | null;
  ips?: string[];
  last_synced_at: number;
  created_at: number;
  updated_at: number;
}

export type RefundPolicy = 'remaining' | 'unused_only' | 'none';

export interface IphonePanelConfig {
  panel_url: string;
  panel_username: string;
  panel_password: string;
  panel_token: string;
  default_panel_method: string;
  refund_policy: RefundPolicy;
  updated_at: number;
}

export interface IphoneVendorPanelRecord {
  enabled: boolean;
  panel: IphonePanelConfig;
}

interface IphoneNpvStore {
  version: number;
  panel: IphonePanelConfig;
  vendor_panels: Record<string, IphoneVendorPanelRecord>;
  panel_migrations: Record<string, IphonePanelMigrationRecord>;
  quota_reset_backups: Record<string, IphoneQuotaResetBackup>;
  templates: Record<string, IphoneNpvTemplate>;
  packages: Record<string, IphonePackagePreset>;
  resellers: Record<string, IphoneResellerAccount>;
  clients: Record<string, IphoneClientRecord>;
  ledger: IphoneLedgerEntry[];
}

interface IphoneQuotaResetBackup {
  id: string;
  created_at: number;
  entries: Record<
    string,
    {
      credited_gb_before: number;
      credited_gb_after: number;
      allocated_gb: number;
      updated_at_after: number;
      ledger_fingerprint: string;
    }
  >;
  rolled_back_at?: number;
}

interface IphonePanelMigrationRecord {
  state: 'creating' | 'retryable' | 'completed';
  source_panel_key: string;
  destination_panel_key: string;
  source_remote_id: string;
  source_password_fingerprint: string;
  destination_remote_id?: string;
  username: string;
  quota_gb: number;
  max_login: number;
  enabled: boolean;
  expire_date: string | null;
  updated_at: number;
}

type PanelMigrationStatus =
  | 'ready'
  | 'recoverable'
  | 'already_migrated'
  | 'collision'
  | 'uncertain'
  | 'password_unavailable'
  | 'quota_unavailable'
  | 'expiry_unavailable'
  | 'expired'
  | 'other_panel'
  | 'untracked'
  | 'ambiguous';

interface PanelMigrationPlanItem {
  key: string;
  source: RemoteSshAccount;
  client: IphoneClientRecord | null;
  quotaGb: number;
  maxLogin: number;
  enabled: boolean;
  expireDate: string | null;
  status: PanelMigrationStatus;
  message: string;
}

export type PortalAccountKind = 'api_partner' | 'distributor' | 'reseller';

export interface PortalResellerSummary {
  login: string;
  name: string;
  enabled: boolean;
  account_kind?: PortalAccountKind;
  owner?: string | null;
  tenant_id?: string;
  parent_tenant_id?: string;
  parent_name?: string;
  parent_login?: string;
}

export interface IphoneNpvRouterDeps {
  dataDir: string;
  requireAuth: express.RequestHandler;
  listPortalResellers: () => PortalResellerSummary[];
}

// ── npvt-ssh:// Encoder & Decoder ──────────────────────────────────────────

export function encodeNpvs1(value: string): string {
  if (!value) return '';
  return 'npvs1:' + Buffer.from(value, 'utf8').toString('base64');
}

export function decodeNpvs1(value: unknown): string {
  if (typeof value !== 'string') return '';
  if (value.startsWith('npvs1:')) {
    try {
      return Buffer.from(value.slice(6), 'base64').toString('utf8');
    } catch {
      return '';
    }
  }
  return value;
}

export function parseNpvtSshLink(rawLink: string): {
  protocol: NpvProtocolFields;
  sampleUsername: string;
  samplePassword: string;
} {
  const trimmed = String(rawLink || '').trim();
  if (!trimmed) {
    throw new Error('Lien npvt-ssh:// vide.');
  }
  const b64 = trimmed.startsWith('npvt-ssh://') ? trimmed.slice('npvt-ssh://'.length).trim() : trimmed;
  let obj: Record<string, unknown>;
  try {
    const jsonStr = Buffer.from(b64, 'base64').toString('utf8');
    obj = JSON.parse(jsonStr);
  } catch {
    throw new Error('Format npvt-ssh:// invalide (impossible de décoder le contenu).');
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error('Contenu JSON npvt-ssh:// invalide.');
  }
  const sshHost = decodeNpvs1(obj.sshHost).trim();
  if (!sshHost) {
    throw new Error('Le lien npvt-ssh:// ne contient aucun hôte SSH (sshHost).');
  }
  const sshPort = Number(obj.sshPort);
  const udpgwPort = Number(obj.udpgwPort);
  return {
    protocol: {
      sshConfigType: decodeNpvs1(obj.sshConfigType).trim() || 'SSH-Payload',
      remarks: decodeNpvs1(obj.remarks).trim() || 'NPV Tunnel',
      sshHost,
      sshPort: Number.isFinite(sshPort) && sshPort > 0 && sshPort <= 65535 ? Math.round(sshPort) : 80,
      sshAuthMethod: decodeNpvs1(obj.sshAuthMethod).trim() || 'PASSWORD',
      sshPrivateKey: decodeNpvs1(obj.sshPrivateKey),
      sshPrivateKeyPassphrase: decodeNpvs1(obj.sshPrivateKeyPassphrase),
      sni: decodeNpvs1(obj.sni).trim(),
      tlsVersion: decodeNpvs1(obj.tlsVersion).trim() || 'DEFAULT',
      httpProxy: decodeNpvs1(obj.httpProxy).trim(),
      authenticateProxy: Boolean(obj.authenticateProxy),
      proxyUsername: decodeNpvs1(obj.proxyUsername).trim(),
      proxyPassword: decodeNpvs1(obj.proxyPassword),
      payload: decodeNpvs1(obj.payload),
      dnsTTMode: decodeNpvs1(obj.dnsTTMode).trim() || 'UDP',
      dnsServer: decodeNpvs1(obj.dnsServer).trim(),
      nameserver: decodeNpvs1(obj.nameserver).trim(),
      publicKey: decodeNpvs1(obj.publicKey).trim(),
      udpgwPort: Number.isFinite(udpgwPort) && udpgwPort > 0 && udpgwPort <= 65535 ? Math.round(udpgwPort) : 7300,
      udpgwTransparentDNS: obj.udpgwTransparentDNS !== undefined ? Boolean(obj.udpgwTransparentDNS) : true,
    },
    sampleUsername: decodeNpvs1(obj.sshUsername).trim(),
    samplePassword: decodeNpvs1(obj.sshPassword),
  };
}

export function sanitizeCloudfrontHosts(raw: unknown): string[] {
  const items = Array.isArray(raw)
    ? raw.map((x) => String(x || ''))
    : typeof raw === 'string'
      ? raw.split(/[\r\n,;]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const cleaned = item.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].trim();
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out;
}

export function pickRandomCloudfrontHost(hosts?: string[]): string {
  if (!Array.isArray(hosts) || hosts.length === 0) return '';
  const valid = hosts.map((h) => String(h || '').trim()).filter(Boolean);
  if (valid.length === 0) return '';
  return valid[Math.floor(Math.random() * valid.length)];
}

export function applyCloudfrontHostToPayload(payload: string, host?: string): string {
  const target = String(host || '').trim();
  if (!target || !payload) return payload || '';
  if (/\[cf_host\]/i.test(payload)) {
    return payload.replace(/\[cf_host\]/gi, target);
  }
  return payload.replace(/[a-z0-9.-]+\.cloudfront\.net/gi, target);
}

export function buildNpvtSshLink(
  protocol: NpvProtocolFields,
  creds: { username: string; password: string; remarks?: string }
): string {
  const payloadObj = {
    sshConfigType: encodeNpvs1(protocol.sshConfigType || 'SSH-Payload'),
    remarks: encodeNpvs1((creds.remarks || protocol.remarks || 'NPV iPhone').trim()),
    sshHost: encodeNpvs1(protocol.sshHost.trim()),
    sshPort: Number(protocol.sshPort) || 80,
    sshUsername: encodeNpvs1(creds.username),
    sshPassword: encodeNpvs1(creds.password),
    sshAuthMethod: encodeNpvs1(protocol.sshAuthMethod || 'PASSWORD'),
    sshPrivateKey: encodeNpvs1(protocol.sshPrivateKey || ''),
    sshPrivateKeyPassphrase: encodeNpvs1(protocol.sshPrivateKeyPassphrase || ''),
    sni: encodeNpvs1(protocol.sni || ''),
    tlsVersion: encodeNpvs1(protocol.tlsVersion || 'DEFAULT'),
    httpProxy: encodeNpvs1(protocol.httpProxy || ''),
    authenticateProxy: Boolean(protocol.authenticateProxy),
    proxyUsername: encodeNpvs1(protocol.proxyUsername || ''),
    proxyPassword: encodeNpvs1(protocol.proxyPassword || ''),
    payload: encodeNpvs1(protocol.payload || ''),
    dnsTTMode: encodeNpvs1(protocol.dnsTTMode || 'UDP'),
    dnsServer: encodeNpvs1(protocol.dnsServer || ''),
    nameserver: encodeNpvs1(protocol.nameserver || ''),
    publicKey: encodeNpvs1(protocol.publicKey || ''),
    udpgwPort: Number(protocol.udpgwPort) || 7300,
    udpgwTransparentDNS: protocol.udpgwTransparentDNS !== false,
  };
  return 'npvt-ssh://' + Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64');
}

// ── Security & Validation Helpers ──────────────────────────────────────────

function isBlockedPrivateHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower) return true;
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower === '0.0.0.0' ||
    lower === '::1'
  ) {
    return true;
  }
  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  } else if (ipVersion === 6) {
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80') || lower === '::1' || lower === '::') {
      return true;
    }
  }
  return false;
}

function normalizeAndValidatePanelUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('URL du panel invalide (format attendu : https://votre-panel.exemple.com).');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Seuls les protocoles HTTPS ou HTTP sont autorisés pour le panel.');
  }
  if (isBlockedPrivateHost(parsed.hostname)) {
    throw new Error('Adresse locale ou privée interdite pour le panel externe.');
  }
  return `${parsed.protocol}//${parsed.host}${parsed.pathname}`.replace(/\/+$/, '');
}

function roundGb(val: number): number {
  return Math.round(val * 100) / 100;
}

function sanitizeLogin(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toLowerCase();
}

export function getDirectTeamMembers(
  session: { login?: unknown; role?: string; isSuperAdmin?: boolean } | null | undefined,
  allPortal: PortalResellerSummary[]
): PortalResellerSummary[] {
  if (!session) return [];
  const callerLogin = sanitizeLogin(session.login);
  if (!callerLogin) return [];
  if (session.isSuperAdmin) {
    return allPortal.filter((item) => {
      const itemLogin = sanitizeLogin(item.login);
      if (!itemLogin || itemLogin === callerLogin) return false;
      return item.account_kind === 'api_partner'
        || (!item.owner && !item.parent_login);
    });
  }
  if (session.role === 'vendor') {
    return allPortal.filter((item) => {
      const itemLogin = sanitizeLogin(item.login);
      if (!itemLogin || itemLogin === callerLogin) return false;
      return sanitizeLogin(String(item.owner || '')) === callerLogin
        && sanitizeLogin(String(item.parent_login || item.parent_tenant_id || item.tenant_id || '')) === callerLogin;
    });
  }
  if (session.role === 'reseller') {
    return allPortal.filter((item) => {
      const itemLogin = sanitizeLogin(item.login);
      if (!itemLogin || itemLogin === callerLogin) return false;
      return sanitizeLogin(String(item.parent_login || item.parent_tenant_id || '')) === callerLogin;
    });
  }
  return [];
}

export function getVendorPanelOwnerLogin(login: string, accounts: PortalResellerSummary[]): string | null {
  const key = sanitizeLogin(login);
  const account = accounts.find((item) => sanitizeLogin(item.login) === key);
  if (!account || !key) return null;
  if (account.account_kind === 'api_partner') return key;
  const owner = sanitizeLogin(account.owner);
  if (!owner) return null;
  return accounts.some((item) => sanitizeLogin(item.login) === owner && item.account_kind === 'api_partner') ? owner : null;
}

export function isApiPartnerLogin(login: string, accounts: PortalResellerSummary[]): boolean {
  const key = sanitizeLogin(login);
  return Boolean(key && accounts.some((item) => sanitizeLogin(item.login) === key && item.account_kind === 'api_partner'));
}

export function getPanelIsolationKey(config: Pick<IphonePanelConfig, 'panel_url' | 'panel_username' | 'panel_password' | 'panel_token'>): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify([config.panel_url, config.panel_username, config.panel_password, config.panel_token]))
    .digest('hex');
}

function sanitizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 28);
}

function sanitizePhone(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/[^0-9+\s()-]/g, '')
    .slice(0, 24);
}

function generateClientUsername(prefix: string): string {
  const cleanPrefix = sanitizeUsername(prefix).replace(/^[^a-z0-9]+/, '').slice(0, 8) || 'iph';
  const suffix = crypto.randomBytes(4).toString('hex');
  return `${cleanPrefix}${suffix}`;
}

function generateClientPassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = crypto.randomBytes(14);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function generatePublicToken(): string {
  return crypto.randomBytes(16).toString('hex');
}

function csvCell(raw: unknown): string {
  let str = String(raw ?? '').replace(/\r?\n/g, ' ').trim();
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function buildCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

function sanitizeProtocolFields(raw: any, existing?: NpvProtocolFields): NpvProtocolFields {
  const base: NpvProtocolFields = existing || {
    sshConfigType: 'SSH-Payload',
    remarks: 'Geny Orange',
    sshHost: '',
    sshPort: 80,
    sshAuthMethod: 'PASSWORD',
    sshPrivateKey: '',
    sshPrivateKeyPassphrase: '',
    sni: '',
    tlsVersion: 'DEFAULT',
    httpProxy: '',
    authenticateProxy: false,
    proxyUsername: '',
    proxyPassword: '',
    payload: '',
    dnsTTMode: 'UDP',
    dnsServer: '',
    nameserver: '',
    publicKey: '',
    udpgwPort: 7300,
    udpgwTransparentDNS: true,
  };
  const sshPort = Number(raw?.sshPort ?? base.sshPort);
  const udpgwPort = Number(raw?.udpgwPort ?? base.udpgwPort);
  return {
    sshConfigType: String(raw?.sshConfigType ?? base.sshConfigType).trim() || 'SSH-Payload',
    remarks: String(raw?.remarks ?? base.remarks).trim() || 'NPV iPhone',
    sshHost: String(raw?.sshHost ?? base.sshHost).trim(),
    sshPort: Number.isFinite(sshPort) && sshPort > 0 && sshPort <= 65535 ? Math.round(sshPort) : 80,
    sshAuthMethod: String(raw?.sshAuthMethod ?? base.sshAuthMethod).trim() || 'PASSWORD',
    sshPrivateKey: String(raw?.sshPrivateKey ?? base.sshPrivateKey),
    sshPrivateKeyPassphrase: String(raw?.sshPrivateKeyPassphrase ?? base.sshPrivateKeyPassphrase),
    sni: String(raw?.sni ?? base.sni).trim(),
    tlsVersion: String(raw?.tlsVersion ?? base.tlsVersion).trim() || 'DEFAULT',
    httpProxy: String(raw?.httpProxy ?? base.httpProxy).trim(),
    authenticateProxy:
      raw?.authenticateProxy !== undefined ? Boolean(raw.authenticateProxy) : base.authenticateProxy,
    proxyUsername: String(raw?.proxyUsername ?? base.proxyUsername).trim(),
    proxyPassword: String(raw?.proxyPassword ?? base.proxyPassword),
    payload: String(raw?.payload ?? base.payload),
    dnsTTMode: String(raw?.dnsTTMode ?? base.dnsTTMode).trim() || 'UDP',
    dnsServer: String(raw?.dnsServer ?? base.dnsServer).trim(),
    nameserver: String(raw?.nameserver ?? base.nameserver).trim(),
    publicKey: String(raw?.publicKey ?? base.publicKey).trim(),
    udpgwPort: Number.isFinite(udpgwPort) && udpgwPort > 0 && udpgwPort <= 65535 ? Math.round(udpgwPort) : 7300,
    udpgwTransparentDNS:
      raw?.udpgwTransparentDNS !== undefined ? Boolean(raw.udpgwTransparentDNS) : base.udpgwTransparentDNS,
  };
}

// ── Default Initial Store & Starter Packages ───────────────────────────────

const DEFAULT_ORANGE_PAYLOAD =
  'GET / HTTP/1.1[crlf]fonts.gstatic.com;cdn.jsdelivr.net;static.xx.fbcdn.net;clients3.google.com;play.googleapis.com;www.icloud.com;www.tiktok.com;unity3d.com[crlf]Host: m.batch.com[crlf][crlf]X / HTTP/1.1[crlf]www.garena.com;www.tiktok.com;www.samsung.com;cdn.jsdelivr.net;play.googleapis.com;graph.facebook.com;www.icloud.com;static.xx.fbcdn.net[crlf]Host: m.batch.com[crlf][crlf]GET /Vo8naP7uZ4NvluP6IjU64qBFEX_mYG6MlXbjDbxv1QM7JpqGFmgcpwc85CxkwT5amf96cMPkg9HubVcS HTTP/1.1[crlf]Host: d3iwrrkad45w07.cloudfront.net[crlf]Upgrade: websocket[crlf]Connection: Upgrade[crlf]Sec-WebSocket-Key: 9MmySSOLbk5qcfZeu0dwEw==[crlf]Sec-WebSocket-Version: 13[crlf]Referer: https://static.xx.fbcdn.net/[crlf]User-Agent: [ua][crlf][crlf]';

function createDefaultPackages(now: number): Record<string, IphonePackagePreset> {
  return {
    pkg_week_5gb: {
      id: 'pkg_week_5gb',
      name: 'Pass Semaine 5 Go',
      operator: '',
      template_id: '',
      quota_gb: 5,
      duration_days: 7,
      max_login: 1,
      suggested_price_fcfa: 500,
      note: 'Découverte 7 jours · 1 appareil',
      enabled: true,
      created_at: now,
      updated_at: now,
    },
    pkg_month_15gb: {
      id: 'pkg_month_15gb',
      name: 'Standard Mois 15 Go',
      operator: '',
      template_id: '',
      quota_gb: 15,
      duration_days: 30,
      max_login: 1,
      suggested_price_fcfa: 1500,
      note: 'Mensuel standard · 1 appareil',
      enabled: true,
      created_at: now,
      updated_at: now,
    },
    pkg_pro_50gb: {
      id: 'pkg_pro_50gb',
      name: 'Pro Mois 50 Go',
      operator: '',
      template_id: '',
      quota_gb: 50,
      duration_days: 30,
      max_login: 2,
      suggested_price_fcfa: 3500,
      note: 'Usage intensif · 2 appareils',
      enabled: true,
      created_at: now,
      updated_at: now,
    },
    pkg_ultra_150gb: {
      id: 'pkg_ultra_150gb',
      name: 'Ultra Mois 150 Go',
      operator: '',
      template_id: '',
      quota_gb: 150,
      duration_days: 30,
      max_login: 3,
      suggested_price_fcfa: 6000,
      note: 'Multi-appareils · jusqu’à 3 iPhone',
      enabled: true,
      created_at: now,
      updated_at: now,
    },
  };
}

function createInitialStore(): IphoneNpvStore {
  const now = Math.floor(Date.now() / 1000);
  const defaultTemplateId = 'tpl_orange_ssh_ws';
  return {
    version: 2,
    panel: {
      panel_url: process.env.IPHONE_PANEL_URL?.trim() || 'https://abessserveur.pagnol.xyz/jPqnSEF8a5n',
      panel_username: process.env.IPHONE_PANEL_USERNAME?.trim() || '',
      panel_password: '',
      panel_token: '',
      default_panel_method: 'SSH WS',
      refund_policy: 'remaining',
      updated_at: now,
    },
    vendor_panels: {},
    panel_migrations: {},
    quota_reset_backups: {},
    templates: {
      [defaultTemplateId]: {
        id: defaultTemplateId,
        name: 'Geny Orange iPhone',
        operator: 'Orange',
        description: 'SSH WebSocket + CloudFront optimisé pour NPV Tunnel iOS',
        panel_method: 'SSH WS',
        enabled: true,
        protocol: {
          sshConfigType: 'SSH-Payload',
          remarks: 'Geny Orange',
          sshHost: 'm.batch.com',
          sshPort: 80,
          sshAuthMethod: 'PASSWORD',
          sshPrivateKey: '',
          sshPrivateKeyPassphrase: '',
          sni: '',
          tlsVersion: 'DEFAULT',
          httpProxy: '',
          authenticateProxy: false,
          proxyUsername: '',
          proxyPassword: '',
          payload: DEFAULT_ORANGE_PAYLOAD,
          dnsTTMode: 'UDP',
          dnsServer: '',
          nameserver: '',
          publicKey: '',
          udpgwPort: 7300,
          udpgwTransparentDNS: true,
        },
        created_at: now,
        updated_at: now,
      },
    },
    packages: createDefaultPackages(now),
    resellers: {},
    clients: {},
    ledger: [],
  };
}

// ── Remote X-Net Panel API Client ──────────────────────────────────────────

interface RemoteSshAccount {
  id: string;
  username: string;
  password?: string;
  method?: string;
  enabled: boolean;
  status: string;
  trafficLimitBytes: number;
  hasTrafficLimit: boolean;
  trafficUsedBytes: number;
  trafficUploadBytes: number;
  trafficDownloadBytes: number;
  maxLogin: number;
  hasMaxLogin: boolean;
  hasEnabled: boolean;
  onlineSessions: number;
  expireDate: string | null;
  durationDays: number;
  remark: string;
  lastConnectionAt: string | null;
  ips?: string[];
}

interface RemotePanelCapabilities {
  username: string;
  role: string;
  allowed_protocols: string[];
  allowed_nodes: string[];
  max_subscriptions_limit: number;
  latency_ms: number;
  fetched_at: number;
}

function normalizeRemoteAccount(raw: any): RemoteSshAccount {
  return {
    id: String(raw?.id || ''),
    username: String(raw?.username || ''),
    password: raw?.password !== undefined ? String(raw.password) : undefined,
    method: raw?.method ? String(raw.method) : '',
    enabled: Boolean(raw?.enabled),
    hasEnabled: raw?.enabled !== undefined && raw?.enabled !== null,
    status: String(raw?.status || (raw?.enabled ? 'active' : 'disabled')),
    trafficLimitBytes: Number(raw?.trafficLimitBytes ?? raw?.traffic_limit_bytes ?? 0) || 0,
    hasTrafficLimit: (raw?.trafficLimitBytes ?? raw?.traffic_limit_bytes) !== undefined && (raw?.trafficLimitBytes ?? raw?.traffic_limit_bytes) !== null,
    trafficUsedBytes: Number(raw?.trafficUsedBytes ?? raw?.traffic_used_bytes ?? 0) || 0,
    trafficUploadBytes: Number(raw?.trafficUploadBytes ?? raw?.traffic_upload_bytes ?? 0) || 0,
    trafficDownloadBytes: Number(raw?.trafficDownloadBytes ?? raw?.traffic_download_bytes ?? 0) || 0,
    maxLogin: Number(raw?.maxLogin ?? raw?.max_login ?? 1) || 1,
    hasMaxLogin: (raw?.maxLogin ?? raw?.max_login) !== undefined && (raw?.maxLogin ?? raw?.max_login) !== null,
    onlineSessions: Number(raw?.onlineSessions ?? raw?.online_sessions ?? 0) || 0,
    expireDate: raw?.expireDate ?? raw?.expire_date ?? null,
    durationDays: Number(raw?.durationDays ?? raw?.duration_days ?? 0) || 0,
    remark: String(raw?.remark || ''),
    lastConnectionAt: raw?.lastConnectionAt ?? raw?.last_connection_at ?? null,
    ips: Array.isArray(raw?.ips) ? raw.ips.map(String) : [],
  };
}

function computeDaysRemaining(expireDate: string | null): number | null {
  if (!expireDate) return null;
  const ms = Date.parse(expireDate);
  if (Number.isNaN(ms)) return null;
  return Math.ceil((ms - Date.now()) / (24 * 60 * 60 * 1000));
}

// ── Isolated Store + Controller Factory ────────────────────────────────────

export function createIphoneNpvModule(deps: IphoneNpvRouterDeps) {
  const storePath = path.resolve(deps.dataDir, 'iphone-npv-store.json');
  const npvtFilesDir = path.resolve(deps.dataDir, 'iphone-npvt');
  if (!fs.existsSync(npvtFilesDir)) {
    fs.mkdirSync(npvtFilesDir, { recursive: true, mode: 0o700 });
  }
  const MAX_NPVT_BYTES = 512 * 1024;
  let cachedStore: IphoneNpvStore | null = null;
  const cachedJwtTokens = new Map<string, { token: string; fetchedAt: number; panelUrl: string; apiBase: string }>();
  const remoteAccountsCache = new Map<string, { items: RemoteSshAccount[]; latencyMs: number; fetchedAt: number }>();
  const remoteCapabilitiesCache = new Map<string, RemotePanelCapabilities>();
  const panelMigrationPreviews = new Map<
    string,
    {
      created_at: number;
      source_panel_key: string;
      destination_panel_key: string;
      source_plan_fingerprint: string;
      eligible_keys: string[];
    }
  >();
  const panelMigrationsInFlight = new Set<string>();
  const clientPurgePreviews = new Map<
    string,
    {
      created_at: number;
      clients_fingerprint: string;
      client_ids: string[];
      client_count: number;
      linked_remote_accounts: number;
      vendor_panel_accounts: number;
      missing_remote_ids: number;
    }
  >();
  let clientPurgeInFlight = false;
  const resellerQuotaResetPreviews = new Map<
    string,
    {
      created_at: number;
      balances_fingerprint: string;
      reseller_count: number;
      accounts_to_reset: number;
      already_zero: number;
      inconsistent_accounts: number;
      invalid_accounts: number;
      available_gb_to_reset: number;
    }
  >();
  const panelRequestContext = new AsyncLocalStorage<{ ownerLogin: string; panel: IphonePanelConfig }>();
  const PANEL_MIGRATION_PREVIEW_TTL_MS = 60 * 60_000;
  const PANEL_MIGRATION_BATCH_SIZE = 2;
  const CLIENT_PURGE_PREVIEW_TTL_MS = 10 * 60_000;
  const RESELLER_QUOTA_RESET_PREVIEW_TTL_MS = 10 * 60_000;

  function getClientPurgeFingerprint(st: IphoneNpvStore, clientIds: string[]): string {
    const snapshot = [...clientIds]
      .sort()
      .map((id) => [id, st.clients[id] || null]);
    return crypto.createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
  }

  function getResellerBalancesFingerprint(st: IphoneNpvStore): string {
    const snapshot = Object.keys(st.resellers)
      .sort()
      .map((login) => {
        const reseller = st.resellers[login];
        return [login, reseller.credited_gb, reseller.allocated_gb];
      });
    return crypto.createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
  }

  function getResellerLedgerFingerprint(st: IphoneNpvStore, login: string): string {
    const snapshot = st.ledger.filter((entry) => entry.reseller_login === login);
    return crypto.createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
  }

  function resolveSafeNpvtPath(storedFile: string): string | null {
    const clean = path.basename(String(storedFile || '').trim());
    if (!clean || !/^[a-zA-Z0-9._-]+$/.test(clean)) return null;
    const resolved = path.resolve(npvtFilesDir, clean);
    if (!resolved.startsWith(npvtFilesDir + path.sep)) return null;
    return resolved;
  }

  function sanitizeNpvtFilename(rawName: string, fallbackBase = 'config'): string {
    const base = path.basename(String(rawName || '').trim());
    const extMatch = base.match(/\.(npvt|npvs|npv4)$/i);
    const ext = extMatch ? extMatch[0].toLowerCase() : '.npvt';
    const stem = base
      .replace(/\.(npvt|npvs|npv4)$/i, '')
      .replace(/[^a-zA-Z0-9._ -]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 64);
    return `${stem || fallbackBase}${ext}`;
  }

  function removeStoredNpvtFile(meta?: LockedNpvtFileMeta | null) {
    if (!meta?.stored_file) return;
    const fullPath = resolveSafeNpvtPath(meta.stored_file);
    if (fullPath && fs.existsSync(fullPath)) {
      try {
        fs.unlinkSync(fullPath);
      } catch {
        // ignore cleanup error
      }
    }
  }

  function serializeLockedNpvt(tpl: IphoneNpvTemplate) {
    const m = tpl.locked_npvt;
    if (!m || !m.stored_file) return null;
    const p = resolveSafeNpvtPath(m.stored_file);
    if (!p || !fs.existsSync(p)) return null;
    return {
      filename: m.filename,
      size_bytes: m.size_bytes,
      hide_npvt_link: Boolean(m.hide_npvt_link),
      uploaded_at: m.uploaded_at,
      download_url: `/api/iphone/templates/${encodeURIComponent(tpl.id)}/npvt`,
      public_download_url: `/api/iphone/public/npvt/${encodeURIComponent(m.download_token)}`,
    };
  }

  function loadStore(): IphoneNpvStore {
    if (cachedStore) return cachedStore;
    try {
      if (fs.existsSync(storePath)) {
        const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
        const init = createInitialStore();
        const now = Math.floor(Date.now() / 1000);
        const hasPackages = parsed.packages && typeof parsed.packages === 'object';
        const hasPanelMigrations = parsed.panel_migrations && typeof parsed.panel_migrations === 'object' && !Array.isArray(parsed.panel_migrations);
        const hasQuotaResetBackups =
          parsed.quota_reset_backups && typeof parsed.quota_reset_backups === 'object' && !Array.isArray(parsed.quota_reset_backups);
        const vendorPanels: Record<string, IphoneVendorPanelRecord> = {};
        const clients: Record<string, IphoneClientRecord> =
          parsed.clients && typeof parsed.clients === 'object' ? parsed.clients : {};
        let needsMigrationSave = !hasPackages || !hasPanelMigrations || !hasQuotaResetBackups;

        if (parsed.vendor_panels && typeof parsed.vendor_panels === 'object' && !Array.isArray(parsed.vendor_panels)) {
          for (const [rawLogin, rawRecord] of Object.entries(parsed.vendor_panels)) {
            const login = sanitizeLogin(rawLogin);
            if (!login || !rawRecord || typeof rawRecord !== 'object' || Array.isArray(rawRecord)) continue;
            const record = rawRecord as Partial<IphoneVendorPanelRecord>;
            const rawPanel = record.panel && typeof record.panel === 'object' ? record.panel : {};
            vendorPanels[login] = {
              enabled: record.enabled === true,
              panel: { ...init.panel, ...rawPanel },
            };
          }
        }

        for (const c of Object.values(clients)) {
          if (c && !c.public_token) {
            c.public_token = generatePublicToken();
            needsMigrationSave = true;
          }
        }

        cachedStore = {
          version: 2,
          panel: { ...init.panel, ...(parsed.panel || {}) },
          vendor_panels: vendorPanels,
          panel_migrations: hasPanelMigrations ? parsed.panel_migrations : {},
          quota_reset_backups: hasQuotaResetBackups ? parsed.quota_reset_backups : {},
          templates: parsed.templates && typeof parsed.templates === 'object' ? parsed.templates : init.templates,
          packages: hasPackages ? parsed.packages : createDefaultPackages(now),
          resellers: parsed.resellers && typeof parsed.resellers === 'object' ? parsed.resellers : {},
          clients,
          ledger: Array.isArray(parsed.ledger) ? parsed.ledger : [],
        };
        if (needsMigrationSave) {
          saveStore(cachedStore);
        }
        return cachedStore;
      }
    } catch (err) {
      console.error('[iphone-npv] Failed to load store, using fresh default:', err);
    }
    cachedStore = createInitialStore();
    saveStore(cachedStore);
    return cachedStore;
  }

  function saveStore(st: IphoneNpvStore) {
    cachedStore = st;
    if (st.ledger.length > 5000) {
      st.ledger = st.ledger.slice(0, 5000);
    }
    const tmpPath = `${storePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(st, null, 2), { mode: 0o600 });
    fs.renameSync(tmpPath, storePath);
  }

  function ensureClientPublicToken(st: IphoneNpvStore, c: IphoneClientRecord): string {
    if (!c.public_token) {
      c.public_token = generatePublicToken();
      saveStore(st);
    }
    return c.public_token;
  }

  function getCurrentPanelConfig(st: IphoneNpvStore): IphonePanelConfig {
    return panelRequestContext.getStore()?.panel || st.panel;
  }

  function getVendorPanelContext(st: IphoneNpvStore, login: string) {
    const ownerLogin = getVendorPanelOwnerLogin(login, deps.listPortalResellers());
    if (!ownerLogin) return null;
    const record = st.vendor_panels[ownerLogin];
    if (!record?.enabled) return null;
    return { ownerLogin, panel: record.panel };
  }

  function isPanelConfigConfigured(panel: IphonePanelConfig): boolean {
    const url = String(panel.panel_url || '').trim();
    const username = String(panel.panel_username || '').trim();
    const password = String(panel.panel_password || '').trim();
    const token = String(panel.panel_token || '').trim();
    return Boolean(url && (token || (username && password)));
  }

  function getEffectivePanelConfig(st: IphoneNpvStore) {
    const activeContext = panelRequestContext.getStore();
    const panel = getCurrentPanelConfig(st);
    const useEnvironment = !activeContext;
    const url = (useEnvironment ? process.env.IPHONE_PANEL_URL || panel.panel_url : panel.panel_url)
      .trim()
      .replace(/\/+$/, '');
    const username = (useEnvironment ? process.env.IPHONE_PANEL_USERNAME || panel.panel_username : panel.panel_username).trim();
    const password = (useEnvironment ? process.env.IPHONE_PANEL_PASSWORD || panel.panel_password : panel.panel_password).trim();
    const token = (useEnvironment ? process.env.IPHONE_PANEL_TOKEN || panel.panel_token : panel.panel_token).trim();
    const defaultMethod = panel.default_panel_method || 'SSH WS';
    return {
      url,
      username,
      password,
      token,
      defaultMethod,
      configured: Boolean(url && (token || (username && password))),
      fromEnv: {
        url: useEnvironment && Boolean(process.env.IPHONE_PANEL_URL),
        username: useEnvironment && Boolean(process.env.IPHONE_PANEL_USERNAME),
        password: useEnvironment && Boolean(process.env.IPHONE_PANEL_PASSWORD),
        token: useEnvironment && Boolean(process.env.IPHONE_PANEL_TOKEN),
      },
    };
  }

  function resolvePanelApiOrigin(fullUrl: string): { origin: string; full: string } {
    const cleanFull = fullUrl.trim().replace(/\/+$/, '');
    try {
      const u = new URL(cleanFull);
      return { origin: `${u.protocol}//${u.host}`, full: cleanFull };
    } catch {
      return { origin: cleanFull, full: cleanFull };
    }
  }

  function getPanelCacheKey(st: IphoneNpvStore): string {
    const cfg = getEffectivePanelConfig(st);
    return getPanelIsolationKey({
      panel_url: cfg.url,
      panel_username: cfg.username,
      panel_password: cfg.password,
      panel_token: cfg.token,
    });
  }

  async function obtainPanelBearer(st: IphoneNpvStore, forceRefresh = false): Promise<{ url: string; bearer: string }> {
    const cfg = getEffectivePanelConfig(st);
    const cacheKey = getPanelCacheKey(st);
    const cachedJwt = cachedJwtTokens.get(cacheKey);
    if (!cfg.url) {
      throw new Error('URL du serveur panel externe non configurée dans l’admin iPhone.');
    }
    const { origin, full } = resolvePanelApiOrigin(cfg.url);
    const candidateBases = origin !== full ? [origin, full] : [full];

    if (cfg.token && !cfg.password) {
      return { url: origin, bearer: cfg.token };
    }
    if (
      !forceRefresh &&
      cachedJwt &&
      cachedJwt.panelUrl === cfg.url &&
      Date.now() - cachedJwt.fetchedAt < 25 * 60_000
    ) {
      return { url: cachedJwt.apiBase, bearer: cachedJwt.token };
    }
    if (!cfg.username || !cfg.password) {
      if (cfg.token) return { url: origin, bearer: cfg.token };
      throw new Error('Identifiants API du panel externe manquants. Configurez-les dans Admin -> iPhone NPV -> Panel.');
    }
    let lastError: Error | null = null;
    for (const apiBase of candidateBases) {
      const ctrl = new AbortController();
      const timeout = setTimeout(() => ctrl.abort(), 12_000);
      try {
        const loginRes = await fetch(`${apiBase}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ username: cfg.username, password: cfg.password }),
          signal: ctrl.signal,
        });
        if (loginRes.status === 404 && candidateBases.length > 1) {
          lastError = new Error('Endpoint /api/auth/login introuvable (HTTP 404).');
          continue;
        }
        const body: any = await loginRes.json().catch(() => ({}));
        if (!loginRes.ok) {
          throw new Error(body?.error || body?.message || `Échec d'authentification panel (HTTP ${loginRes.status}).`);
        }
        const jwt = String(body?.token || body?.accessToken || body?.access_token || '').trim();
        if (!jwt) {
          throw new Error('Le panel externe n’a renvoyé aucun jeton JWT (vérifiez si la 2FA est désactivée sur ce compte).');
        }
        cachedJwtTokens.set(cacheKey, { token: jwt, fetchedAt: Date.now(), panelUrl: cfg.url, apiBase });
        return { url: apiBase, bearer: jwt };
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          throw new Error('Délai dépassé lors de la connexion au serveur panel externe.');
        }
        lastError = err;
        if (candidateBases.length === 1 || !String(err?.message || '').includes('404')) {
          throw err;
        }
      } finally {
        clearTimeout(timeout);
      }
    }
    throw lastError || new Error('Impossible de s’authentifier sur le panel externe.');
  }

  async function panelRequest<T = any>(
    st: IphoneNpvStore,
    method: string,
    apiPath: string,
    body?: unknown,
    retryOn401 = true
  ): Promise<T> {
    const { url, bearer } = await obtainPanelBearer(st, false);
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 15_000);
    try {
      const res = await fetch(`${url}${apiPath}`, {
        method,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${bearer}`,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
      });
      if (res.status === 401 && retryOn401) {
        cachedJwtTokens.delete(getPanelCacheKey(st));
        return panelRequest<T>(st, method, apiPath, body, false);
      }
      const text = await res.text();
      let parsed: any = {};
      try {
        parsed = text ? JSON.parse(text) : {};
      } catch {
        parsed = { raw: text };
      }
      if (!res.ok) {
        const msg = parsed?.error || parsed?.message || `Erreur panel externe (HTTP ${res.status})`;
        const e: any = new Error(msg);
        e.status = res.status;
        throw e;
      }
      return parsed as T;
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new Error('Le serveur panel externe ne répond pas dans les délais.');
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function fetchRemoteAccounts(st: IphoneNpvStore, force = false): Promise<RemoteSshAccount[]> {
    const cfg = getEffectivePanelConfig(st);
    if (!cfg.configured) return [];
    const cacheKey = getPanelCacheKey(st);
    const cached = remoteAccountsCache.get(cacheKey);
    if (!force && cached && Date.now() - cached.fetchedAt < 10_000) {
      return cached.items;
    }
    const started = Date.now();
    const raw = await panelRequest<any>(st, 'GET', '/api/ssh/accounts');
    const latencyMs = Math.max(1, Date.now() - started);
    const arr = Array.isArray(raw) ? raw : Array.isArray(raw?.accounts) ? raw.accounts : Array.isArray(raw?.data) ? raw.data : [];
    const items = arr.map(normalizeRemoteAccount);
    remoteAccountsCache.set(cacheKey, { items, latencyMs, fetchedAt: Date.now() });
    return items;
  }

  function getMigrationSourcePanelConfig(): IphonePanelConfig | null {
    const rawUrl = process.env.IPHONE_MIGRATION_SOURCE_PANEL_URL?.trim() || '';
    const username = process.env.IPHONE_MIGRATION_SOURCE_PANEL_USERNAME?.trim() || '';
    const password = process.env.IPHONE_MIGRATION_SOURCE_PANEL_PASSWORD?.trim() || '';
    const token = process.env.IPHONE_MIGRATION_SOURCE_PANEL_TOKEN?.trim() || '';
    if (!rawUrl && !username && !password && !token) return null;
    if (!rawUrl || (!token && (!username || !password))) {
      throw new Error('La configuration serveur du panel source est incomplète.');
    }

    const rawParsedUrl = new URL(rawUrl);
    if (rawParsedUrl.username || rawParsedUrl.password || rawParsedUrl.protocol !== 'https:') {
      throw new Error('Le panel source doit utiliser une URL HTTPS sans identifiants intégrés.');
    }
    const panelUrl = normalizeAndValidatePanelUrl(rawUrl);
    return {
      panel_url: panelUrl,
      panel_username: username,
      panel_password: password,
      panel_token: token,
      default_panel_method: 'SSH WS',
      refund_policy: 'none',
      updated_at: 0,
    };
  }

  function getMigrationDestinationPanelConfig(st: IphoneNpvStore): IphonePanelConfig {
    const cfg = getEffectivePanelConfig(st);
    if (!cfg.configured) throw new Error('Le panel destination n’est pas configuré.');
    const panelUrl = normalizeAndValidatePanelUrl(cfg.url);
    const parsedUrl = new URL(panelUrl);
    if (parsedUrl.protocol !== 'https:' || parsedUrl.username || parsedUrl.password) {
      throw new Error('Le panel destination doit utiliser une URL HTTPS sans identifiants intégrés.');
    }
    return {
      panel_url: panelUrl,
      panel_username: cfg.username,
      panel_password: cfg.password,
      panel_token: cfg.token,
      default_panel_method: cfg.defaultMethod,
      refund_policy: st.panel.refund_policy || 'remaining',
      updated_at: st.panel.updated_at,
    };
  }

  function panelConfigKey(panel: IphonePanelConfig): string {
    return getPanelIsolationKey({
      panel_url: panel.panel_url,
      panel_username: panel.panel_username,
      panel_password: panel.panel_password,
      panel_token: panel.panel_token,
    });
  }

  function getMigrationPasswordFingerprint(panel: IphonePanelConfig, password: string): string {
    const serverSecret = panel.panel_password || panel.panel_token;
    return crypto.createHmac('sha256', serverSecret).update(password).digest('hex');
  }

  function migrationKey(sourcePanelKey: string, remote: RemoteSshAccount): string {
    return crypto
      .createHash('sha256')
      .update(`${sourcePanelKey}\n${remote.id || remote.username.toLowerCase()}`)
      .digest('hex');
  }

  function migrationPlanFingerprint(panel: IphonePanelConfig, plan: PanelMigrationPlanItem[]): string {
    const snapshot = plan.map((item) => ({
      id: item.source.id,
      username: item.source.username.toLowerCase(),
      password: item.source.password ? getMigrationPasswordFingerprint(panel, item.source.password) : '',
      method: item.source.method,
      remark: item.source.remark,
      quota_gb: item.quotaGb,
      max_login: item.maxLogin,
      enabled: item.enabled,
      expire_date: item.expireDate,
      reseller_login: item.client?.reseller_login || '',
      display_name: item.client?.display_name || '',
    }));
    return crypto.createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
  }

  function isSameMigrationAccount(left: RemoteSshAccount, right: RemoteSshAccount): boolean {
    if (
      left.trafficLimitBytes <= 0 ||
      !right.hasTrafficLimit ||
      !right.hasMaxLogin ||
      !right.hasEnabled ||
      right.trafficLimitBytes !== left.trafficLimitBytes
    ) return false;
    if (!left.expireDate || !right.expireDate) return false;
    const leftExpiry = Date.parse(left.expireDate);
    const rightExpiry = Date.parse(right.expireDate);
    return (
      Number.isFinite(leftExpiry) &&
      Number.isFinite(rightExpiry) &&
      Math.abs(leftExpiry - rightExpiry) <= 60_000 &&
      left.maxLogin === right.maxLogin &&
      left.enabled === right.enabled
    );
  }

  function buildPanelMigrationPlan(
    st: IphoneNpvStore,
    sourcePanel: IphonePanelConfig,
    destinationPanel: IphonePanelConfig,
    sourceAccounts: RemoteSshAccount[],
    destinationAccounts: RemoteSshAccount[]
  ): PanelMigrationPlanItem[] {
    const sourcePanelKey = panelConfigKey(sourcePanel);
    const destinationPanelKey = panelConfigKey(destinationPanel);
    const managedClients = Object.values(st.clients);
    const sourceUsernameCounts = new Map<string, number>();
    for (const account of sourceAccounts) {
      const username = account.username.toLowerCase();
      sourceUsernameCounts.set(username, (sourceUsernameCounts.get(username) || 0) + 1);
    }
    const destinationByUsername = new Map<string, RemoteSshAccount[]>();
    for (const account of destinationAccounts) {
      const username = account.username.toLowerCase();
      destinationByUsername.set(username, [...(destinationByUsername.get(username) || []), account]);
    }

    return sourceAccounts.map((source) => {
      const matchingById = source.id ? managedClients.filter((client) => client.remote_id === source.id) : [];
      const matchingClients =
        matchingById.length > 0
          ? matchingById
          : managedClients.filter((client) => client.username.toLowerCase() === source.username.toLowerCase());
      const matchedClient = matchingClients.length === 1 ? matchingClients[0] : null;
      const client = matchedClient && !sanitizeLogin(matchedClient.panel_owner_login) ? matchedClient : null;
      const key = migrationKey(sourcePanelKey, source);
      const storedMigration = st.panel_migrations[key];
      const quotaGb = source.trafficLimitBytes > 0 ? roundGb(source.trafficLimitBytes / GB_BYTES) : client?.quota_gb || 0;
      const maxLogin = source.hasMaxLogin ? source.maxLogin : client?.max_login || source.maxLogin;
      const enabled = source.hasEnabled ? source.enabled : client?.enabled ?? source.enabled;
      const expireDate = source.expireDate || client?.expire_date || null;
      const candidates = destinationByUsername.get(source.username.toLowerCase()) || [];

      let status: PanelMigrationStatus = 'ready';
      let message = 'Prêt à migrer.';
      if (matchingClients.length > 1) {
        status = 'ambiguous';
        message = 'Plusieurs clients Netpass correspondent à ce compte source.';
      } else if (matchedClient && !client) {
        status = 'other_panel';
        message = 'Ce client appartient à un panel vendeur distinct et ne sera pas modifié par cette migration.';
      } else if (!client) {
        status = 'untracked';
        message = 'Compte non suivi par Netpass; ses métadonnées ne peuvent pas être rattachées.';
      } else if ((sourceUsernameCounts.get(source.username.toLowerCase()) || 0) > 1) {
        status = 'ambiguous';
        message = 'Le panel source contient plusieurs comptes portant ce nom.';
      } else if (storedMigration?.state === 'completed') {
        const target = candidates.find((candidate) => candidate.id === storedMigration.destination_remote_id);
        status = target ? 'already_migrated' : 'collision';
        message = target ? 'Déjà migré; aucune action supplémentaire.' : 'La migration précédente est terminée, mais le compte destination est introuvable.';
      } else if (storedMigration?.state === 'creating' && candidates.length === 1) {
        const target = candidates[0];
        const unchangedSourcePassword =
          Boolean(source.password) &&
          storedMigration.source_password_fingerprint === getMigrationPasswordFingerprint(sourcePanel, source.password || '');
        if (
          storedMigration.source_panel_key === sourcePanelKey &&
          storedMigration.destination_panel_key === destinationPanelKey &&
          storedMigration.username.toLowerCase() === source.username.toLowerCase() &&
          unchangedSourcePassword &&
          isSameMigrationAccount(
            {
              ...source,
              trafficLimitBytes: Math.round(storedMigration.quota_gb * GB_BYTES),
              maxLogin: storedMigration.max_login,
              enabled: storedMigration.enabled,
              expireDate: storedMigration.expire_date,
            },
            target
          )
        ) {
          status = 'recoverable';
          message = 'Création précédente détectée; la reprise va rattacher le compte existant sans doublon.';
        } else {
          status = 'collision';
          message = 'Un compte destination du même nom existe et ne correspond pas à une création interrompue.';
        }
      } else if (storedMigration?.state === 'creating') {
        status = 'uncertain';
        message = 'Résultat précédent incertain; vérifiez le panel destination avant toute nouvelle tentative.';
      } else if (candidates.length > 0) {
        status = 'collision';
        message = 'Un compte destination portant ce nom existe déjà.';
      } else if (!source.id || !source.username) {
        status = 'ambiguous';
        message = 'Le panel source ne fournit pas d’identifiant ou de nom de compte exploitable.';
      } else if (!Number.isFinite(quotaGb) || quotaGb <= 0) {
        status = 'quota_unavailable';
        message = 'Le quota individuel source est absent; migration bloquée pour éviter de modifier le plafond.';
      } else if (!expireDate || !Number.isFinite(Date.parse(expireDate))) {
        status = 'expiry_unavailable';
        message = 'La date d’expiration source est absente ou invalide.';
      } else if (Date.parse(expireDate) <= Date.now()) {
        status = 'expired';
        message = 'Compte déjà expiré; il doit être traité manuellement.';
      } else if (!source.password) {
        status = 'password_unavailable';
        message = 'Le panel source ne renvoie pas le mot de passe; aucun mot de passe ne sera généré.';
      }

      return { key, source, client, quotaGb, maxLogin, enabled, expireDate, status, message };
    }).sort((left, right) => left.key.localeCompare(right.key));
  }

  async function fetchMigrationPanelAccounts(
    st: IphoneNpvStore,
    panel: IphonePanelConfig,
    label: string
  ): Promise<RemoteSshAccount[]> {
    return panelRequestContext.run({ ownerLogin: `panel-migration-${label}`, panel }, async () => {
      const raw = await panelRequest<any>(st, 'GET', '/api/ssh/accounts');
      const items = Array.isArray(raw) ? raw : Array.isArray(raw?.accounts) ? raw.accounts : Array.isArray(raw?.data) ? raw.data : [];
      return items.map(normalizeRemoteAccount);
    });
  }

  async function fetchPanelCapabilities(st: IphoneNpvStore, force = false): Promise<RemotePanelCapabilities | null> {
    const cfg = getEffectivePanelConfig(st);
    if (!cfg.configured) return null;
    const cacheKey = getPanelCacheKey(st);
    const cached = remoteCapabilitiesCache.get(cacheKey);
    if (!force && cached && Date.now() - cached.fetched_at < 120_000) {
      return cached;
    }
    try {
      const started = Date.now();
      const me = await panelRequest<any>(st, 'GET', '/api/auth/me');
      const latencyMs = Math.max(1, Date.now() - started);
      const userObj = me?.user || me || {};
      const capabilities: RemotePanelCapabilities = {
        username: String(userObj?.username || cfg.username || 'admin'),
        role: String(userObj?.role || 'Admin'),
        allowed_protocols: Array.isArray(userObj?.allowedSshProtocols) ? userObj.allowedSshProtocols.map(String) : [],
        allowed_nodes: Array.isArray(userObj?.allowedNodes) ? userObj.allowedNodes.map(String) : [],
        max_subscriptions_limit: Number(userObj?.maxSubscriptionsLimit || 0) || 0,
        latency_ms: latencyMs,
        fetched_at: Date.now(),
      };
      remoteCapabilitiesCache.set(cacheKey, capabilities);
      return capabilities;
    } catch {
      return remoteCapabilitiesCache.get(cacheKey) || null;
    }
  }

  function invalidateRemoteCache() {
    const cacheKey = getPanelCacheKey(loadStore());
    remoteAccountsCache.delete(cacheKey);
    remoteCapabilitiesCache.delete(cacheKey);
    cachedJwtTokens.delete(cacheKey);
  }

  function invalidateAllPanelCaches() {
    remoteAccountsCache.clear();
    remoteCapabilitiesCache.clear();
    cachedJwtTokens.clear();
  }

  function syncClientsWithRemote(st: IphoneNpvStore, remoteList: RemoteSshAccount[]) {
    if (!remoteList.length) return;
    const activeOwner = panelRequestContext.getStore()?.ownerLogin || null;
    const byId = new Map<string, RemoteSshAccount>();
    const byUser = new Map<string, RemoteSshAccount>();
    for (const r of remoteList) {
      if (r.id) byId.set(r.id, r);
      if (r.username) byUser.set(r.username.toLowerCase(), r);
    }
    const now = Math.floor(Date.now() / 1000);
    let dirty = false;
    for (const client of Object.values(st.clients)) {
      const clientPanelOwner = sanitizeLogin(client.panel_owner_login);
      if (activeOwner ? clientPanelOwner !== activeOwner : Boolean(clientPanelOwner)) continue;
      const match = (client.remote_id && byId.get(client.remote_id)) || byUser.get(client.username.toLowerCase());
      if (!match) continue;
      if (match.id && client.remote_id !== match.id) {
        client.remote_id = match.id;
        dirty = true;
      }
      const nextLastConn = match.lastConnectionAt || client.last_connection_at || null;
      const nextIps = match.ips && match.ips.length ? match.ips : client.ips || [];
      const ipsChanged = JSON.stringify(client.ips || []) !== JSON.stringify(nextIps);
      const quotaChanged =
        match.trafficLimitBytes > 0 && client.quota_gb !== roundGb(match.trafficLimitBytes / GB_BYTES);
      if (
        client.last_used_bytes !== match.trafficUsedBytes ||
        client.last_online_sessions !== match.onlineSessions ||
        client.enabled !== match.enabled ||
        client.status !== match.status ||
        client.expire_date !== match.expireDate ||
        client.max_login !== match.maxLogin ||
        (client.last_connection_at || null) !== nextLastConn ||
        ipsChanged ||
        quotaChanged
      ) {
        client.last_used_bytes = match.trafficUsedBytes;
        client.last_online_sessions = match.onlineSessions;
        client.enabled = match.enabled;
        client.status = match.status;
        client.expire_date = match.expireDate;
        client.max_login = match.maxLogin;
        client.last_connection_at = nextLastConn;
        client.ips = nextIps;
        if (match.trafficLimitBytes > 0) {
          client.quota_gb = roundGb(match.trafficLimitBytes / GB_BYTES);
        }
        client.last_synced_at = now;
        dirty = true;
      }
    }
    if (dirty) saveStore(st);
  }

  function serializeClient(st: IphoneNpvStore, c: IphoneClientRecord, remote?: RemoteSshAccount | null) {
    const tpl = st.templates[c.template_id];
    const usedBytes = remote ? remote.trafficUsedBytes : c.last_used_bytes || 0;
    const limitBytes = remote && remote.trafficLimitBytes > 0 ? remote.trafficLimitBytes : Math.round(c.quota_gb * GB_BYTES);
    const usedGb = roundGb(usedBytes / GB_BYTES);
    const quotaGb = roundGb(limitBytes / GB_BYTES);
    const remainingGb = Math.max(0, roundGb(quotaGb - usedGb));
    const onlineSessions = remote ? remote.onlineSessions : c.last_online_sessions || 0;
    const enabled = remote ? remote.enabled : c.enabled;
    const expireDate = remote ? remote.expireDate : c.expire_date;
    const status = remote ? remote.status : c.status;
    const maxLogin = remote ? remote.maxLogin : c.max_login;
    const usagePct = quotaGb > 0 ? Math.min(100, Math.round((usedGb / quotaGb) * 1000) / 10) : 0;
    const daysRemaining = computeDaysRemaining(expireDate);
    const isExpired = status === 'expired' || (daysRemaining !== null && daysRemaining < 0);
    const publicToken = ensureClientPublicToken(st, c);

    const lockedNpvt = tpl ? serializeLockedNpvt(tpl) : null;
    const shouldHideRawLink = Boolean(lockedNpvt?.hide_npvt_link);
    const protocolForClient = c.assigned_cloudfront_host
      ? {
          ...tpl.protocol,
          payload: applyCloudfrontHostToPayload(tpl.protocol.payload, c.assigned_cloudfront_host),
        }
      : tpl.protocol;
    const npvtLink =
      tpl && !shouldHideRawLink && tpl.protocol.sshHost
        ? buildNpvtSshLink(protocolForClient, {
            username: c.username,
            password: c.password,
            remarks: `${tpl.protocol.remarks || tpl.name} · ${c.display_name}`,
          })
        : '';

    return {
      id: c.id,
      reseller_login: c.reseller_login,
      template_id: c.template_id,
      template_name: tpl?.name || c.template_name,
      operator: tpl?.operator || '',
      display_name: c.display_name,
      phone: c.phone || '',
      note: c.note || '',
      public_token: publicToken,
      public_card_url: `/iphone-card/${encodeURIComponent(publicToken)}`,
      remote_id: c.remote_id,
      username: c.username,
      password: c.password,
      quota_gb: quotaGb,
      used_gb: usedGb,
      used_mb: Math.round((usedBytes / MB_BYTES) * 10) / 10,
      remaining_gb: remainingGb,
      usage_pct: usagePct,
      upload_bytes: remote?.trafficUploadBytes || 0,
      download_bytes: remote?.trafficDownloadBytes || 0,
      max_login: maxLogin,
      online_sessions: onlineSessions,
      duration_days: c.duration_days,
      expire_date: expireDate,
      days_remaining: daysRemaining,
      is_expired: isExpired,
      is_expiring_soon: Boolean(enabled && !isExpired && daysRemaining !== null && daysRemaining <= 3),
      is_high_usage: Boolean(quotaGb > 0 && usagePct >= 80),
      enabled,
      status,
      last_connection_at: remote?.lastConnectionAt || c.last_connection_at || null,
      ips: remote?.ips?.length ? remote.ips : c.ips || [],
      npvt_link: npvtLink,
      locked_npvt: lockedNpvt,
      created_at: c.created_at,
      updated_at: c.updated_at,
    };
  }

  function computeInsights(clients: ReturnType<typeof serializeClient>[]) {
    let expiringSoon = 0;
    let highUsage = 0;
    let onlineClients = 0;
    let expired = 0;
    let suspended = 0;
    const byTpl = new Map<
      string,
      { template_id: string; template_name: string; operator: string; clients: number; active: number; used_gb: number; quota_gb: number }
    >();

    for (const c of clients) {
      if (c.online_sessions > 0) onlineClients += 1;
      if (c.is_expired) expired += 1;
      else if (!c.enabled) suspended += 1;
      if (c.is_expiring_soon) expiringSoon += 1;
      if (c.is_high_usage) highUsage += 1;

      const cur = byTpl.get(c.template_id) || {
        template_id: c.template_id,
        template_name: c.template_name || c.template_id,
        operator: c.operator || '',
        clients: 0,
        active: 0,
        used_gb: 0,
        quota_gb: 0,
      };
      cur.clients += 1;
      if (c.enabled && !c.is_expired) cur.active += 1;
      cur.used_gb = roundGb(cur.used_gb + (c.used_gb || 0));
      cur.quota_gb = roundGb(cur.quota_gb + (c.quota_gb || 0));
      byTpl.set(c.template_id, cur);
    }

    return {
      expiring_soon_count: expiringSoon,
      high_usage_count: highUsage,
      online_clients_count: onlineClients,
      expired_count: expired,
      suspended_count: suspended,
      template_breakdown: Array.from(byTpl.values()).sort((a, b) => b.clients - a.clients || b.used_gb - a.used_gb),
    };
  }

  function getDelegatedTotal(rec?: IphoneResellerAccount | null): number {
    if (!rec?.delegated_gb_by_child || typeof rec.delegated_gb_by_child !== 'object') return 0;
    let total = 0;
    for (const val of Object.values(rec.delegated_gb_by_child)) {
      const n = Number(val);
      if (Number.isFinite(n) && n > 0) total += n;
    }
    return roundGb(total);
  }

  function getResellerStats(st: IphoneNpvStore, login: string) {
    const key = sanitizeLogin(login);
    const rec = st.resellers[key];
    const credited = roundGb(rec?.credited_gb || 0);
    const allocated = roundGb(rec?.allocated_gb || 0);
    const available = Math.max(0, roundGb(credited - allocated));
    const delegatedTotal = getDelegatedTotal(rec);
    const clients = Object.values(st.clients).filter((c) => c.reseller_login === key);
    const activeClients = clients.filter((c) => {
      const d = computeDaysRemaining(c.expire_date);
      const isExp = c.status === 'expired' || (d !== null && d < 0);
      return c.enabled && !isExp;
    }).length;
    const onlineSessions = clients.reduce((sum, c) => sum + (c.last_online_sessions || 0), 0);
    const consumedGb = roundGb(clients.reduce((sum, c) => sum + (c.last_used_bytes || 0), 0) / GB_BYTES);
    return {
      login: key,
      enabled: Boolean(rec?.enabled),
      credited_gb: credited,
      allocated_gb: allocated,
      available_gb: available,
      delegated_gb_total: delegatedTotal,
      consumed_gb: consumedGb,
      clients_count: clients.length,
      active_clients_count: activeClients,
      online_sessions: onlineSessions,
      note: rec?.note || '',
      whatsapp_signature: rec?.whatsapp_signature || '',
      support_phone: rec?.support_phone || '',
      default_template_id: rec?.default_template_id || '',
      alert_threshold_gb: Number.isFinite(Number(rec?.alert_threshold_gb)) ? Number(rec?.alert_threshold_gb) : 10,
      updated_at: rec?.updated_at || 0,
    };
  }

  function appendLedger(st: IphoneNpvStore, entry: Omit<IphoneLedgerEntry, 'id' | 'created_at'>) {
    st.ledger.unshift({
      ...entry,
      id: `iph_tx_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      created_at: Math.floor(Date.now() / 1000),
    });
  }

  function getPortalMeSummary(login: string, isSuperAdmin: boolean, role?: string, _tenantId?: string) {
    const st = loadStore();
    if (isSuperAdmin) {
      return {
        enabled: true,
        is_admin: true,
        can_manage_team: true,
        available_gb: null,
        panel_configured: getEffectivePanelConfig(st).configured,
      };
    }
    const key = sanitizeLogin(login);
    const rec = st.resellers[key];
    if ((role === 'vendor') && rec?.enabled) {
      const vendorPanel = getVendorPanelContext(st, key);
      return {
        enabled: true,
        is_admin: false,
        can_manage_team: true,
        available_gb: Math.max(0, roundGb((rec.credited_gb || 0) - (rec.allocated_gb || 0))),
        panel_configured: vendorPanel ? isPanelConfigConfigured(vendorPanel.panel) : getEffectivePanelConfig(st).configured,
      };
    }
    if (!rec || !rec.enabled) {
      return { enabled: false, is_admin: false, can_manage_team: false, available_gb: 0 };
    }
    const mePortal = deps.listPortalResellers().find((item) => sanitizeLogin(item.login) === key);
    const canManageDistributorTeam = mePortal?.account_kind === 'distributor';
    return {
      enabled: true,
      is_admin: false,
      can_manage_team: role === 'admin' || (role === 'reseller' && canManageDistributorTeam),
      available_gb: Math.max(0, roundGb((rec.credited_gb || 0) - (rec.allocated_gb || 0))),
    };
  }

  // ── Express Router ───────────────────────────────────────────────────────

  const router = express.Router();

  const requireSuperAdmin: express.RequestHandler = (req, res, next) => {
    const session = (req as any).session;
    if (!session || (!session.isSuperAdmin && session.role !== 'admin')) {
      return res.status(403).json({ error: 'Accès réservé à l’administrateur principal.', code: 'forbidden' });
    }
    next();
  };

  const requireIphoneAccess: express.RequestHandler = (req, res, next) => {
    const session = (req as any).session;
    if (!session) {
      return res.status(401).json({ error: 'Authentification requise.', code: 'unauthorized' });
    }
    if (session.isSuperAdmin) {
      return next();
    }
    const st = loadStore();
    if (session.role === 'vendor') {
      const rec = st.resellers[sanitizeLogin(session.login)];
      if (!rec || !rec.enabled) {
        return res.status(403).json({
          error: 'L’Espace iPhone (NPV Tunnel) n’est pas activé sur votre compte vendeur. Demandez à l’administrateur de vous créditer.',
          code: 'iphone_access_disabled',
        });
      }
      return next();
    }
    const rec = st.resellers[sanitizeLogin(session.login)];
    if (!rec || !rec.enabled) {
      return res.status(403).json({
        error: 'L’Espace iPhone (NPV Tunnel) n’est pas activé sur votre compte. Contactez l’administrateur.',
        code: 'iphone_access_disabled',
      });
    }
    next();
  };

  function resolveOwnedClient(st: IphoneNpvStore, clientId: string, session: any): IphoneClientRecord | null {
    const client = st.clients[clientId];
    if (!client) return null;
    if (session.isSuperAdmin) return client;
    if (client.reseller_login !== sanitizeLogin(session.login)) return null;
    return client;
  }

  // ── PUBLIC ENDPOINTS (Token-gated customer downloads & setup cards) ──────

  router.get('/public/npvt/:token', (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{32}$/.test(token)) {
      return res.status(404).send('Not found');
    }
    const st = loadStore();
    const tpl = Object.values(st.templates).find(
      (item) => item.enabled && item.locked_npvt && item.locked_npvt.download_token === token
    );
    if (!tpl || !tpl.locked_npvt) {
      return res.status(404).send('Not found');
    }
    const filePath = resolveSafeNpvtPath(tpl.locked_npvt.stored_file);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).send('Not found');
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${tpl.locked_npvt.filename}"`);
    return res.sendFile(filePath);
  });

  // Token-gated endpoint: only exposes counters needed for the public usage view.
  router.get('/public/card/:token', async (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{32}$/.test(token)) {
      return res.status(404).json({ error: 'Lien de consommation introuvable.' });
    }
    const st = loadStore();
    const client = Object.values(st.clients).find((c) => c.public_token === token);
    if (!client) {
      return res.status(404).json({ error: 'Cette fiche client n’existe plus ou le lien a été révoqué.' });
    }

    const clientPanelOwner = sanitizeLogin(client.panel_owner_login);
    const panelContext = clientPanelOwner ? getVendorPanelContext(st, clientPanelOwner) : null;
    const loadRemoteMatch = async (): Promise<RemoteSshAccount | null> => {
      if (clientPanelOwner && !panelContext) return null;
      const cfg = getEffectivePanelConfig(st);
      if (!cfg.configured) return null;
      try {
        const list = await fetchRemoteAccounts(st, false);
        syncClientsWithRemote(st, list);
        return (
          list.find((r) => (client.remote_id && r.id === client.remote_id) || r.username.toLowerCase() === client.username.toLowerCase()) ||
          null
        );
      } catch {
        return null;
      }
    };
    const remoteMatch = panelContext
      ? await panelRequestContext.run(panelContext, loadRemoteMatch)
      : await loadRemoteMatch();

    const usedBytes = remoteMatch ? remoteMatch.trafficUsedBytes : client.last_used_bytes || 0;
    const limitBytes =
      remoteMatch && remoteMatch.trafficLimitBytes > 0
        ? remoteMatch.trafficLimitBytes
        : Math.round(client.quota_gb * GB_BYTES);
    const quotaGb = roundGb(limitBytes / GB_BYTES);
    const usedGb = roundGb(usedBytes / GB_BYTES);
    const usagePct = quotaGb > 0 ? Math.min(100, Math.round((usedGb / quotaGb) * 1000) / 10) : 0;

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      card: {
        display_name: client.display_name,
        quota_gb: quotaGb,
        used_gb: usedGb,
        used_mb: Math.round((usedBytes / MB_BYTES) * 10) / 10,
        remaining_gb: Math.max(0, roundGb(quotaGb - usedGb)),
        usage_pct: usagePct,
      },
    });
  });

  // ── ADMIN ENDPOINTS ──────────────────────────────────────────────────────

  router.get('/admin/overview', deps.requireAuth, requireSuperAdmin, async (req, res) => {
    const st = loadStore();
    const cfg = getEffectivePanelConfig(st);
    const force = req.query.refresh === '1';
    let remoteAccounts: RemoteSshAccount[] = [];
    let panelError: string | null = null;
    let capabilities: RemotePanelCapabilities | null = null;

    if (cfg.configured) {
      try {
        remoteAccounts = await fetchRemoteAccounts(st, force);
        syncClientsWithRemote(st, remoteAccounts);
        capabilities = await fetchPanelCapabilities(st, force);
      } catch (err: any) {
        panelError = err?.message || 'Impossible de joindre le panel externe.';
      }
    }

    const portalResellers = deps.listPortalResellers();
    const remoteById = new Map(remoteAccounts.map((r) => [r.id, r]));
    const remoteByUser = new Map(remoteAccounts.map((r) => [r.username.toLowerCase(), r]));
    const seen = new Set<string>();
    const resellersList: any[] = [];
    const kindRank: Record<PortalAccountKind, number> = { api_partner: 0, distributor: 1, reseller: 2 };

    for (const pr of portalResellers) {
      const key = sanitizeLogin(pr.login);
      seen.add(key);
      const stats = getResellerStats(st, key);
      resellersList.push({
        ...stats,
        name: pr.name || pr.login,
        portal_enabled: pr.enabled,
        account_kind: pr.account_kind || 'reseller',
        tenant_id: pr.tenant_id || 'primary',
        parent_tenant_id: pr.parent_tenant_id || 'primary',
        parent_name: pr.parent_name || 'Principal',
        parent_login: pr.parent_login || '',
        vendor_panel_enabled: Boolean(st.vendor_panels[key]?.enabled),
        vendor_panel_configured: Boolean(st.vendor_panels[key]?.panel && isPanelConfigConfigured(st.vendor_panels[key].panel)),
      });
    }
    for (const key of Object.keys(st.resellers)) {
      if (seen.has(key)) continue;
      const stats = getResellerStats(st, key);
      resellersList.push({
        ...stats,
        name: key,
        portal_enabled: true,
        account_kind: 'reseller' as PortalAccountKind,
        tenant_id: 'primary',
        parent_tenant_id: 'primary',
        parent_name: 'Principal',
        parent_login: '',
      });
    }
    resellersList.sort(
      (a, b) =>
        Number(b.enabled) - Number(a.enabled) ||
        (kindRank[a.account_kind as PortalAccountKind] ?? 2) - (kindRank[b.account_kind as PortalAccountKind] ?? 2) ||
        b.available_gb - a.available_gb ||
        a.login.localeCompare(b.login)
    );

    const clients = Object.values(st.clients)
      .sort((a, b) => b.created_at - a.created_at)
      .map((c) => {
        const usesVendorPanel = Boolean(sanitizeLogin(c.panel_owner_login));
        const remote = usesVendorPanel ? null : remoteById.get(c.remote_id) || remoteByUser.get(c.username.toLowerCase()) || null;
        return serializeClient(st, c, remote);
      });

    const trackedRemoteKeys = new Set<string>();
    for (const c of Object.values(st.clients)) {
      if (c.remote_id) trackedRemoteKeys.add(c.remote_id);
      trackedRemoteKeys.add(c.username.toLowerCase());
    }
    const orphanRemoteCount = remoteAccounts.filter(
      (r) => !trackedRemoteKeys.has(r.id) && !trackedRemoteKeys.has(r.username.toLowerCase())
    ).length;

    const templates = Object.values(st.templates)
      .sort((a, b) => b.created_at - a.created_at)
      .map((tpl) => ({
        ...tpl,
        locked_npvt: serializeLockedNpvt(tpl),
        clients_count: clients.filter((c) => c.template_id === tpl.id).length,
      }));

    const packages = Object.values(st.packages || {}).sort((a, b) => a.quota_gb - b.quota_gb || a.duration_days - b.duration_days);
    const insights = computeInsights(clients);

    const totals = {
      enabled_resellers: resellersList.filter((r) => r.enabled).length,
      api_partners_enabled: resellersList.filter((r) => r.enabled && r.account_kind === 'api_partner').length,
      distributors_enabled: resellersList.filter((r) => r.enabled && r.account_kind === 'distributor').length,
      resellers_enabled: resellersList.filter((r) => r.enabled && r.account_kind === 'reseller').length,
      total_credited_gb: roundGb(
        resellersList.reduce((s, r) => s + Math.max(0, roundGb(r.credited_gb - (r.delegated_gb_total || 0))), 0)
      ),
      total_available_gb: roundGb(resellersList.reduce((s, r) => s + r.available_gb, 0)),
      total_clients: clients.length,
      active_clients: clients.filter((c) => c.enabled && !c.is_expired).length,
      online_sessions: clients.reduce((s, c) => s + (c.online_sessions || 0), 0),
      total_consumed_gb: roundGb(clients.reduce((s, c) => s + (c.used_gb || 0), 0)),
      remote_accounts_count: remoteAccounts.length,
      orphan_remote_count: orphanRemoteCount,
      ...insights,
    };

    const topResellers = resellersList
      .filter((r) => r.enabled || r.clients_count > 0 || r.credited_gb > 0)
      .slice()
      .sort((a, b) => b.clients_count - a.clients_count || b.consumed_gb - a.consumed_gb || b.credited_gb - a.credited_gb)
      .slice(0, 12);

    return res.json({
      panel: {
        panel_url: cfg.url,
        panel_username: cfg.username,
        has_password: Boolean(cfg.password),
        has_token: Boolean(cfg.token),
        configured: cfg.configured,
        default_panel_method: cfg.defaultMethod,
        refund_policy: st.panel.refund_policy || 'remaining',
        connected: Boolean(cfg.configured && !panelError),
        error: panelError,
        latency_ms: remoteAccountsCache.get(getPanelCacheKey(st))?.latencyMs || capabilities?.latency_ms || null,
        capabilities: capabilities
          ? {
              username: capabilities.username,
              role: capabilities.role,
              allowed_protocols: capabilities.allowed_protocols,
              allowed_nodes: capabilities.allowed_nodes,
              max_subscriptions_limit: capabilities.max_subscriptions_limit,
            }
          : null,
        from_env: cfg.fromEnv,
      },
      totals,
      top_resellers: topResellers,
      templates,
      packages,
      resellers: resellersList,
      clients,
      ledger: st.ledger.slice(0, 250),
    });
  });

  router.put('/admin/panel', deps.requireAuth, requireSuperAdmin, (req, res) => {
    const st = loadStore();
    try {
      const { panel_url, panel_username, panel_password, panel_token, default_panel_method, refund_policy } = req.body || {};
      if (panel_url !== undefined) {
        st.panel.panel_url = normalizeAndValidatePanelUrl(String(panel_url));
      }
      if (panel_username !== undefined) {
        st.panel.panel_username = String(panel_username).trim().slice(0, 120);
      }
      if (typeof panel_password === 'string' && panel_password.trim().length > 0) {
        st.panel.panel_password = panel_password.trim();
      }
      if (typeof panel_token === 'string') {
        if (panel_token.trim().length > 0) {
          st.panel.panel_token = panel_token.trim();
        } else if (req.body?.clear_token === true) {
          st.panel.panel_token = '';
        }
      }
      if (typeof default_panel_method === 'string' && default_panel_method.trim()) {
        st.panel.default_panel_method = default_panel_method.trim().slice(0, 40);
      }
      if (refund_policy === 'remaining' || refund_policy === 'unused_only' || refund_policy === 'none') {
        st.panel.refund_policy = refund_policy;
      }
      st.panel.updated_at = Math.floor(Date.now() / 1000);
      invalidateAllPanelCaches();
      saveStore(st);
      const cfg = getEffectivePanelConfig(st);
      return res.json({
        ok: true,
        panel: {
          panel_url: cfg.url,
          panel_username: cfg.username,
          has_password: Boolean(cfg.password),
          has_token: Boolean(cfg.token),
          configured: cfg.configured,
          default_panel_method: cfg.defaultMethod,
          refund_policy: st.panel.refund_policy,
        },
      });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Configuration panel invalide.' });
    }
  });

  router.post('/admin/panel/test', deps.requireAuth, requireSuperAdmin, async (_req, res) => {
    const st = loadStore();
    try {
      invalidateAllPanelCaches();
      const started = Date.now();
      const me = await panelRequest<any>(st, 'GET', '/api/auth/me');
      const remoteAccounts = await fetchRemoteAccounts(st, true);
      const latencyMs = Math.max(1, Date.now() - started);
      syncClientsWithRemote(st, remoteAccounts);
      const userObj = me?.user || me || {};
      return res.json({
        ok: true,
        latency_ms: latencyMs,
        panel_user: userObj?.username || 'admin',
        panel_role: userObj?.role || 'Admin',
        allowed_protocols: Array.isArray(userObj?.allowedSshProtocols) ? userObj.allowedSshProtocols : [],
        allowed_nodes: Array.isArray(userObj?.allowedNodes) ? userObj.allowedNodes : [],
        remote_ssh_accounts: remoteAccounts.length,
        online_sessions: remoteAccounts.reduce((s, a) => s + a.onlineSessions, 0),
      });
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Échec de connexion au panel externe.' });
    }
  });

  router.get('/admin/panel/migration/preview', deps.requireAuth, requireSuperAdmin, async (_req, res) => {
    const st = loadStore();
    try {
      const sourcePanel = getMigrationSourcePanelConfig();
      if (!sourcePanel) {
        return res.status(503).json({
          error: 'Panel source non configuré côté serveur. Définissez IPHONE_MIGRATION_SOURCE_PANEL_URL et les identifiants source dans l’environnement serveur.',
        });
      }
      const destinationPanel = getMigrationDestinationPanelConfig(st);
      if (new URL(sourcePanel.panel_url).origin === new URL(destinationPanel.panel_url).origin) {
        return res.status(400).json({ error: 'Les panels source et destination doivent être deux serveurs distincts.' });
      }

      const [sourceAccounts, destinationAccounts] = await Promise.all([
        fetchMigrationPanelAccounts(st, sourcePanel, 'source'),
        fetchMigrationPanelAccounts(st, destinationPanel, 'destination'),
      ]);
      const items = buildPanelMigrationPlan(st, sourcePanel, destinationPanel, sourceAccounts, destinationAccounts);
      const now = Date.now();
      for (const [id, preview] of panelMigrationPreviews) {
        if (now - preview.created_at > PANEL_MIGRATION_PREVIEW_TTL_MS) panelMigrationPreviews.delete(id);
      }
      const previewId = crypto.randomBytes(24).toString('hex');
      panelMigrationPreviews.set(previewId, {
        created_at: now,
        source_panel_key: panelConfigKey(sourcePanel),
        destination_panel_key: panelConfigKey(destinationPanel),
        source_plan_fingerprint: migrationPlanFingerprint(sourcePanel, items),
        eligible_keys: items.filter((item) => item.status === 'ready' || item.status === 'recoverable').map((item) => item.key),
      });

      const statusCounts = items.reduce<Record<string, number>>((counts, item) => {
        counts[item.status] = (counts[item.status] || 0) + 1;
        return counts;
      }, {});
      return res.json({
        preview_id: previewId,
        source_panel: new URL(sourcePanel.panel_url).origin,
        destination_panel: new URL(destinationPanel.panel_url).origin,
        source_accounts: sourceAccounts.length,
        destination_accounts: destinationAccounts.length,
        status_counts: statusCounts,
        usage_warning: 'Les compteurs de consommation ne sont pas importés par l’API utilisée; le quota total et la date d’expiration sont conservés.',
        items: items.map((item) => ({
          id: item.source.id,
          username: item.source.username,
          display_name: item.client?.display_name || '',
          quota_gb: item.quotaGb,
          expire_date: item.expireDate,
          status: item.status,
          message: item.message,
        })),
      });
    } catch {
      return res.status(502).json({ error: 'Impossible de lire les deux panels. Vérifiez leur configuration et la compatibilité de leur API SSH.' });
    }
  });

  router.post('/admin/panel/migration/run', deps.requireAuth, requireSuperAdmin, async (req, res) => {
    const previewId = String(req.body?.preview_id || '');
    const preview = panelMigrationPreviews.get(previewId);
    if (!/^[a-f0-9]{48}$/.test(previewId) || !preview || Date.now() - preview.created_at > PANEL_MIGRATION_PREVIEW_TTL_MS) {
      panelMigrationPreviews.delete(previewId);
      return res.status(410).json({ error: 'Aperçu absent ou expiré. Relancez la prévisualisation.' });
    }
    if (panelMigrationsInFlight.size > 0) {
      return res.status(409).json({ error: 'Cette migration est déjà en cours.' });
    }
    if (clientPurgeInFlight) {
      return res.status(409).json({ error: 'La suppression groupée des clients iPhone est en cours.' });
    }

    panelMigrationsInFlight.add('active');
    try {
      const st = loadStore();
      const sourcePanel = getMigrationSourcePanelConfig();
      const destinationPanel = getMigrationDestinationPanelConfig(st);
      if (
        !sourcePanel ||
        panelConfigKey(sourcePanel) !== preview.source_panel_key ||
        panelConfigKey(destinationPanel) !== preview.destination_panel_key
      ) {
        return res.status(409).json({ error: 'La configuration des panels a changé. Relancez la prévisualisation.' });
      }
      if (new URL(sourcePanel.panel_url).origin === new URL(destinationPanel.panel_url).origin) {
        return res.status(400).json({ error: 'Les panels source et destination doivent être deux serveurs distincts.' });
      }

      const [sourceAccounts, initialDestinationAccounts] = await Promise.all([
        fetchMigrationPanelAccounts(st, sourcePanel, 'source'),
        fetchMigrationPanelAccounts(st, destinationPanel, 'destination'),
      ]);
      let destinationAccounts = initialDestinationAccounts;
      const plan = buildPanelMigrationPlan(st, sourcePanel, destinationPanel, sourceAccounts, destinationAccounts);
      if (migrationPlanFingerprint(sourcePanel, plan) !== preview.source_plan_fingerprint) {
        return res.status(409).json({ error: 'Les comptes source ont changé depuis l’aperçu. Relancez la prévisualisation.' });
      }
      const results: Array<{ username: string; status: string; message: string }> = [];
      const sourcePanelKey = panelConfigKey(sourcePanel);
      const destinationPanelKey = panelConfigKey(destinationPanel);
      const cursor = String(req.body?.cursor || '');
      const cursorIndex = cursor ? plan.findIndex((item) => item.key === cursor) : -1;
      if (cursor && cursorIndex < 0) {
        return res.status(409).json({ error: 'La liste source a changé depuis le dernier lot. Relancez la prévisualisation.' });
      }
      const startIndex = cursor ? cursorIndex + 1 : 0;
      const batch = plan.slice(startIndex, startIndex + PANEL_MIGRATION_BATCH_SIZE);

      for (const item of batch) {
        if (!preview.eligible_keys.includes(item.key)) {
          results.push({
            username: item.source.username,
            status: item.status,
            message: item.message,
          });
          continue;
        }
        if (item.status === 'already_migrated') {
          results.push({ username: item.source.username, status: item.status, message: item.message });
          continue;
        }
        if (item.status !== 'ready' && item.status !== 'recoverable') {
          results.push({ username: item.source.username, status: item.status, message: item.message });
          continue;
        }
        if (!item.client || !item.source.password) {
          results.push({
            username: item.source.username,
            status: 'password_unavailable',
            message: 'Mot de passe source absent; aucune création n’a été tentée.',
          });
          continue;
        }

        const client = st.clients[item.client.id];
        if (!client || sanitizeLogin(client.panel_owner_login)) {
          results.push({ username: item.source.username, status: 'untracked', message: 'Le client Netpass correspondant n’est plus migrable.' });
          continue;
        }
        const targetMatches = destinationAccounts.filter(
          (account) => account.username.toLowerCase() === item.source.username.toLowerCase()
        );
        const storedMigration = st.panel_migrations[item.key];
        let destinationAccount: RemoteSshAccount | undefined;

        if (item.status === 'recoverable') {
          destinationAccount = targetMatches[0];
        } else if (targetMatches.length > 0) {
          results.push({
            username: item.source.username,
            status: 'collision',
            message: 'Un compte destination du même nom est apparu après l’aperçu; aucun compte n’a été modifié.',
          });
          continue;
        }

        const remainingDays = item.expireDate ? Math.max(1, Math.ceil((Date.parse(item.expireDate) - Date.now()) / 86_400_000)) : 0;
        if (!destinationAccount) {
          st.panel_migrations[item.key] = {
            state: 'creating',
            source_panel_key: sourcePanelKey,
            destination_panel_key: destinationPanelKey,
            source_remote_id: item.source.id,
            source_password_fingerprint: getMigrationPasswordFingerprint(sourcePanel, item.source.password),
            username: item.source.username,
            quota_gb: item.quotaGb,
            max_login: item.maxLogin,
            enabled: item.enabled,
            expire_date: item.expireDate,
            updated_at: Math.floor(Date.now() / 1000),
          };
          saveStore(st);
          try {
            await panelRequestContext.run({ ownerLogin: 'panel-migration-destination', panel: destinationPanel }, () =>
              panelRequest(st, 'POST', '/api/ssh/accounts', {
                username: item.source.username,
                password: item.source.password,
                method: item.source.method || st.templates[client.template_id]?.panel_method || destinationPanel.default_panel_method || 'SSH WS',
                trafficLimitBytes: Math.round(item.quotaGb * GB_BYTES),
                maxLogin: item.maxLogin,
                durationDays: remainingDays,
                expireDate: item.expireDate,
                enabled: item.enabled,
                remark: item.source.remark || `[${client.reseller_login}] ${client.display_name}`,
              })
            );
            destinationAccounts = await fetchMigrationPanelAccounts(st, destinationPanel, 'destination');
            const refreshedTargets = destinationAccounts.filter(
              (account) => account.username.toLowerCase() === item.source.username.toLowerCase()
            );
            destinationAccount =
              refreshedTargets.length === 1 && isSameMigrationAccount(
                {
                  ...item.source,
                  trafficLimitBytes: Math.round(item.quotaGb * GB_BYTES),
                  maxLogin: item.maxLogin,
                  enabled: item.enabled,
                  expireDate: item.expireDate,
                },
                refreshedTargets[0]
              )
                ? refreshedTargets[0]
                : undefined;
            if (!destinationAccount) {
              results.push({
                username: item.source.username,
                status: 'verification_failed',
                message: 'Le panel destination n’a pas confirmé le quota, les sessions et l’expiration attendus. La reprise reste protégée contre les doublons.',
              });
              continue;
            }
          } catch (error: any) {
            const migration = st.panel_migrations[item.key];
            if (error?.status >= 400 && error.status < 500 && migration) {
              migration.state = 'retryable';
              migration.updated_at = Math.floor(Date.now() / 1000);
              saveStore(st);
            }
            results.push({
              username: item.source.username,
              status: error?.status >= 400 && error.status < 500 ? 'create_rejected' : 'uncertain',
              message:
                error?.status >= 400 && error.status < 500
                  ? 'Le panel destination a refusé la création; vous pouvez corriger puis relancer.'
                  : 'Résultat de création incertain; vérifiez le panel destination avant toute reprise.',
            });
            continue;
          }
        }

        if (!destinationAccount?.id) {
          results.push({
            username: item.source.username,
            status: 'verification_failed',
            message: 'Le panel destination n’a pas fourni d’identifiant distant exploitable.',
          });
          continue;
        }

        const now = Math.floor(Date.now() / 1000);
        client.remote_id = destinationAccount.id;
        client.username = destinationAccount.username || item.source.username;
        client.password = item.source.password;
        client.quota_gb = item.quotaGb;
        client.expire_date = destinationAccount.expireDate || item.expireDate;
        client.max_login = item.maxLogin;
        client.enabled = destinationAccount.enabled;
        client.status = destinationAccount.status;
        client.last_used_bytes = destinationAccount.trafficUsedBytes;
        client.last_online_sessions = destinationAccount.onlineSessions;
        client.panel_owner_login = null;
        client.last_synced_at = now;
        client.updated_at = now;
        st.panel_migrations[item.key] = {
          state: 'completed',
          source_panel_key: sourcePanelKey,
          destination_panel_key: destinationPanelKey,
          source_remote_id: item.source.id,
          source_password_fingerprint: getMigrationPasswordFingerprint(sourcePanel, item.source.password),
          destination_remote_id: destinationAccount.id,
          username: item.source.username,
          quota_gb: item.quotaGb,
          max_login: item.maxLogin,
          enabled: item.enabled,
          expire_date: item.expireDate,
          updated_at: now,
        };
        saveStore(st);
        results.push({
          username: item.source.username,
          status: storedMigration?.state === 'creating' ? 'recovered' : 'migrated',
          message: storedMigration?.state === 'creating' ? 'Compte repris sans doublon et rattaché à Netpass.' : 'Compte migré et rattaché à Netpass.',
        });
      }

      const migrated = results.filter((result) => result.status === 'migrated' || result.status === 'recovered').length;
      const failed = results.filter((result) => ['uncertain', 'verification_failed', 'create_rejected'].includes(result.status)).length;
      const done = startIndex + batch.length >= plan.length;
      return res.json({
        ok: failed === 0,
        migrated,
        skipped: results.length - migrated - failed,
        failed,
        done,
        next_cursor: done ? null : batch[batch.length - 1]?.key || cursor,
        usage_warning: 'Les compteurs de consommation ne sont pas importés; les quotas et dates d’expiration sont conservés.',
        items: results,
      });
    } catch {
      return res.status(502).json({ error: 'Migration interrompue avant confirmation. Relancez un aperçu pour vérifier l’état des comptes.' });
    } finally {
      panelMigrationsInFlight.delete('active');
    }
  });

  router.post('/admin/templates/parse', deps.requireAuth, requireSuperAdmin, (req, res) => {
    try {
      const link = String(req.body?.link || '').trim();
      const parsed = parseNpvtSshLink(link);
      return res.json({ ok: true, protocol: parsed.protocol });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Lien npvt-ssh:// invalide.' });
    }
  });

  router.post('/admin/templates', deps.requireAuth, requireSuperAdmin, (req, res) => {
    const st = loadStore();
    try {
      const body = req.body || {};
      let protocol: NpvProtocolFields;
      if (typeof body.import_link === 'string' && body.import_link.trim()) {
        protocol = parseNpvtSshLink(body.import_link).protocol;
      } else {
        protocol = sanitizeProtocolFields(body.protocol || body);
      }
      if (!protocol.sshHost && !body.allow_empty_host) {
        return res.status(400).json({ error: 'Renseignez l’hôte SSH ou importez un fichier .npvt verrouillé.' });
      }
      const name = String(body.name || protocol.remarks || 'Modèle iPhone').trim().slice(0, 80);
      const operator = String(body.operator || '').trim().slice(0, 40);
      const description = String(body.description || '').trim().slice(0, 200);
      const panelMethod = String(body.panel_method || st.panel.default_panel_method || 'SSH WS').trim().slice(0, 40);
      const now = Math.floor(Date.now() / 1000);
      const id = `tpl_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const tpl: IphoneNpvTemplate = {
        id,
        name,
        operator,
        description,
        panel_method: panelMethod,
        enabled: body.enabled !== false,
        protocol,
        locked_npvt: null,
        cloudfront_hosts: sanitizeCloudfrontHosts(body.cloudfront_hosts),
        created_at: now,
        updated_at: now,
      };
      st.templates[id] = tpl;
      saveStore(st);
      return res.status(201).json({ ok: true, template: { ...tpl, locked_npvt: null } });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Impossible de créer le modèle.' });
    }
  });

  router.put('/admin/templates/:id', deps.requireAuth, requireSuperAdmin, (req, res) => {
    const st = loadStore();
    const id = String(req.params.id || '').trim();
    const existing = st.templates[id];
    if (!existing) {
      return res.status(404).json({ error: 'Modèle introuvable.' });
    }
    try {
      const body = req.body || {};
      if (typeof body.import_link === 'string' && body.import_link.trim()) {
        existing.protocol = parseNpvtSshLink(body.import_link).protocol;
      } else if (body.protocol && typeof body.protocol === 'object') {
        existing.protocol = sanitizeProtocolFields(body.protocol, existing.protocol);
      }
      if (!existing.protocol.sshHost && !existing.locked_npvt && !body.allow_empty_host) {
        return res.status(400).json({ error: 'Renseignez l’hôte SSH ou attachez un fichier .npvt verrouillé.' });
      }
      if (typeof body.name === 'string' && body.name.trim()) existing.name = body.name.trim().slice(0, 80);
      if (typeof body.operator === 'string') existing.operator = body.operator.trim().slice(0, 40);
      if (typeof body.description === 'string') existing.description = body.description.trim().slice(0, 200);
      if (typeof body.panel_method === 'string' && body.panel_method.trim()) {
        existing.panel_method = body.panel_method.trim().slice(0, 40);
      }
      if (typeof body.enabled === 'boolean') existing.enabled = body.enabled;
      if (body.cloudfront_hosts !== undefined) {
        existing.cloudfront_hosts = sanitizeCloudfrontHosts(body.cloudfront_hosts);
      }
      existing.updated_at = Math.floor(Date.now() / 1000);
      saveStore(st);
      return res.json({ ok: true, template: { ...existing, locked_npvt: serializeLockedNpvt(existing) } });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Impossible de mettre à jour le modèle.' });
    }
  });

  router.patch('/admin/templates/:id/toggle', deps.requireAuth, requireSuperAdmin, (req, res) => {
    const st = loadStore();
    const id = String(req.params.id || '').trim();
    const tpl = st.templates[id];
    if (!tpl) return res.status(404).json({ error: 'Modèle introuvable.' });
    tpl.enabled = typeof req.body?.enabled === 'boolean' ? req.body.enabled : !tpl.enabled;
    tpl.updated_at = Math.floor(Date.now() / 1000);
    saveStore(st);
    return res.json({ ok: true, template: { ...tpl, locked_npvt: serializeLockedNpvt(tpl) } });
  });

  router.post('/admin/templates/:id/duplicate', deps.requireAuth, requireSuperAdmin, (req, res) => {
    const st = loadStore();
    const id = String(req.params.id || '').trim();
    const src = st.templates[id];
    if (!src) return res.status(404).json({ error: 'Modèle introuvable.' });
    const now = Math.floor(Date.now() / 1000);
    const newId = `tpl_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    let copiedNpvt: LockedNpvtFileMeta | null = null;
    if (src.locked_npvt?.stored_file) {
      const srcPath = resolveSafeNpvtPath(src.locked_npvt.stored_file);
      if (srcPath && fs.existsSync(srcPath)) {
        const ext = path.extname(src.locked_npvt.filename) || '.npvt';
        const storedFile = `${newId}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}${ext}`;
        const destPath = resolveSafeNpvtPath(storedFile);
        if (destPath) {
          fs.copyFileSync(srcPath, destPath);
          fs.chmodSync(destPath, 0o600);
          copiedNpvt = {
            ...src.locked_npvt,
            stored_file: storedFile,
            download_token: crypto.randomBytes(16).toString('hex'),
            uploaded_at: now,
          };
        }
      }
    }
    const dup: IphoneNpvTemplate = {
      ...src,
      id: newId,
      name: `${src.name} (copie)`.slice(0, 80),
      protocol: { ...src.protocol },
      locked_npvt: copiedNpvt,
      created_at: now,
      updated_at: now,
    };
    st.templates[newId] = dup;
    saveStore(st);
    return res.status(201).json({ ok: true, template: { ...dup, locked_npvt: serializeLockedNpvt(dup) } });
  });

  const rawNpvtUpload = express.raw({ type: 'application/octet-stream', limit: '600kb' });
  router.post('/admin/templates/:id/npvt', deps.requireAuth, requireSuperAdmin, rawNpvtUpload, (req, res) => {
    const st = loadStore();
    const id = String(req.params.id || '').trim();
    const tpl = st.templates[id];
    if (!tpl) {
      return res.status(404).json({ error: 'Modèle introuvable.' });
    }
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (buf.length < 16) {
      return res.status(400).json({ error: 'Fichier .npvt vide ou invalide.' });
    }
    if (buf.length > MAX_NPVT_BYTES) {
      return res.status(400).json({ error: 'Le fichier .npvt dépasse la taille maximale autorisée (512 Ko).' });
    }
    const rawFilename = String(req.headers['x-npvt-filename'] || req.query.filename || `${tpl.name}.npvt`);
    if (!/\.(npvt|npvs|npv4)$/i.test(rawFilename.trim())) {
      return res.status(400).json({ error: 'Format non autorisé. Uploadez un fichier .npvt, .npvs ou .npv4.' });
    }
    const safeDisplayName = sanitizeNpvtFilename(rawFilename, tpl.name.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase() || 'config');
    const ext = path.extname(safeDisplayName) || '.npvt';
    const storedFile = `${id.replace(/[^a-zA-Z0-9_-]/g, '')}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}${ext}`;
    const destPath = resolveSafeNpvtPath(storedFile);
    if (!destPath) {
      return res.status(400).json({ error: 'Nom de fichier invalide.' });
    }
    removeStoredNpvtFile(tpl.locked_npvt);
    fs.writeFileSync(destPath, buf, { mode: 0o600 });

    const hideLinkQuery = String(req.headers['x-npvt-hide-link'] ?? req.query.hide_link ?? '');
    const hideLink =
      hideLinkQuery === '0' || hideLinkQuery === 'false'
        ? false
        : tpl.locked_npvt
        ? Boolean(tpl.locked_npvt.hide_npvt_link)
        : true;

    const now = Math.floor(Date.now() / 1000);
    tpl.locked_npvt = {
      filename: safeDisplayName,
      stored_file: storedFile,
      size_bytes: buf.length,
      download_token: crypto.randomBytes(16).toString('hex'),
      hide_npvt_link: hideLink,
      uploaded_at: now,
    };
    tpl.updated_at = now;
    saveStore(st);
    return res.json({ ok: true, locked_npvt: serializeLockedNpvt(tpl) });
  });

  router.patch('/admin/templates/:id/npvt', deps.requireAuth, requireSuperAdmin, (req, res) => {
    const st = loadStore();
    const id = String(req.params.id || '').trim();
    const tpl = st.templates[id];
    if (!tpl || !tpl.locked_npvt) {
      return res.status(404).json({ error: 'Aucun fichier .npvt attaché à ce modèle.' });
    }
    if (typeof req.body?.hide_npvt_link === 'boolean') {
      tpl.locked_npvt.hide_npvt_link = req.body.hide_npvt_link;
      tpl.updated_at = Math.floor(Date.now() / 1000);
      saveStore(st);
    }
    return res.json({ ok: true, locked_npvt: serializeLockedNpvt(tpl) });
  });

  router.delete('/admin/templates/:id/npvt', deps.requireAuth, requireSuperAdmin, (req, res) => {
    const st = loadStore();
    const id = String(req.params.id || '').trim();
    const tpl = st.templates[id];
    if (!tpl) {
      return res.status(404).json({ error: 'Modèle introuvable.' });
    }
    removeStoredNpvtFile(tpl.locked_npvt);
    tpl.locked_npvt = null;
    tpl.updated_at = Math.floor(Date.now() / 1000);
    saveStore(st);
    return res.json({ ok: true });
  });

  router.get('/templates/:id/npvt', deps.requireAuth, requireIphoneAccess, (req, res) => {
    const st = loadStore();
    const id = String(req.params.id || '').trim();
    const tpl = st.templates[id];
    const session = (req as any).session;
    if (!tpl || (!tpl.enabled && !session?.isSuperAdmin) || !tpl.locked_npvt) {
      return res.status(404).json({ error: 'Fichier .npvt introuvable.' });
    }
    const filePath = resolveSafeNpvtPath(tpl.locked_npvt.stored_file);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Fichier .npvt introuvable sur le serveur.' });
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${tpl.locked_npvt.filename}"`);
    return res.sendFile(filePath);
  });

  router.delete('/admin/templates/:id', deps.requireAuth, requireSuperAdmin, (req, res) => {
    const st = loadStore();
    const id = String(req.params.id || '').trim();
    const tpl = st.templates[id];
    if (!tpl) {
      return res.status(404).json({ error: 'Modèle introuvable.' });
    }
    removeStoredNpvtFile(tpl.locked_npvt);
    delete st.templates[id];
    saveStore(st);
    return res.json({ ok: true });
  });

  // ── ADMIN STANDARD PACKAGES / OFFERS ─────────────────────────────────────

  router.get('/admin/packages', deps.requireAuth, requireSuperAdmin, (_req, res) => {
    const st = loadStore();
    const packages = Object.values(st.packages || {}).sort((a, b) => a.quota_gb - b.quota_gb || a.duration_days - b.duration_days);
    return res.json({ packages });
  });

  router.post('/admin/packages', deps.requireAuth, requireSuperAdmin, (req, res) => {
    const st = loadStore();
    const b = req.body || {};
    const name = String(b.name || '').trim().slice(0, 60);
    if (!name) return res.status(400).json({ error: 'Indiquez un nom pour l’offre.' });
    const quotaGb = roundGb(Number(b.quota_gb));
    const durationDays = Math.round(Number(b.duration_days || 30));
    const maxLogin = Math.round(Number(b.max_login || 1));
    const price = Math.max(0, Math.round(Number(b.suggested_price_fcfa || 0)));
    if (!Number.isFinite(quotaGb) || quotaGb < 0.5 || quotaGb > 5000) {
      return res.status(400).json({ error: 'Quota invalide (0.5 à 5000 Go).' });
    }
    if (!Number.isFinite(durationDays) || durationDays < 1 || durationDays > 365) {
      return res.status(400).json({ error: 'Durée invalide (1 à 365 jours).' });
    }
    if (!Number.isFinite(maxLogin) || maxLogin < 1 || maxLogin > 20) {
      return res.status(400).json({ error: 'Sessions max invalides (1 à 20).' });
    }
    const now = Math.floor(Date.now() / 1000);
    const id = `pkg_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    const pkg: IphonePackagePreset = {
      id,
      name,
      operator: String(b.operator || '').trim().slice(0, 40),
      template_id: String(b.template_id || '').trim(),
      quota_gb: quotaGb,
      duration_days: durationDays,
      max_login: maxLogin,
      suggested_price_fcfa: Number.isFinite(price) ? price : 0,
      note: String(b.note || '').trim().slice(0, 140),
      enabled: b.enabled !== false,
      created_at: now,
      updated_at: now,
    };
    st.packages[id] = pkg;
    saveStore(st);
    return res.status(201).json({ ok: true, package: pkg });
  });

  router.put('/admin/packages/:id', deps.requireAuth, requireSuperAdmin, (req, res) => {
    const st = loadStore();
    const id = String(req.params.id || '').trim();
    const existing = st.packages?.[id];
    if (!existing) return res.status(404).json({ error: 'Offre introuvable.' });
    const b = req.body || {};
    if (typeof b.name === 'string' && b.name.trim()) existing.name = b.name.trim().slice(0, 60);
    if (typeof b.operator === 'string') existing.operator = b.operator.trim().slice(0, 40);
    if (typeof b.template_id === 'string') existing.template_id = b.template_id.trim();
    if (b.quota_gb !== undefined) {
      const q = roundGb(Number(b.quota_gb));
      if (!Number.isFinite(q) || q < 0.5 || q > 5000) return res.status(400).json({ error: 'Quota invalide.' });
      existing.quota_gb = q;
    }
    if (b.duration_days !== undefined) {
      const d = Math.round(Number(b.duration_days));
      if (!Number.isFinite(d) || d < 1 || d > 365) return res.status(400).json({ error: 'Durée invalide.' });
      existing.duration_days = d;
    }
    if (b.max_login !== undefined) {
      const m = Math.round(Number(b.max_login));
      if (!Number.isFinite(m) || m < 1 || m > 20) return res.status(400).json({ error: 'Sessions max invalides.' });
      existing.max_login = m;
    }
    if (b.suggested_price_fcfa !== undefined) {
      const p = Math.max(0, Math.round(Number(b.suggested_price_fcfa)));
      if (Number.isFinite(p)) existing.suggested_price_fcfa = p;
    }
    if (typeof b.note === 'string') existing.note = b.note.trim().slice(0, 140);
    if (typeof b.enabled === 'boolean') existing.enabled = b.enabled;
    existing.updated_at = Math.floor(Date.now() / 1000);
    saveStore(st);
    return res.json({ ok: true, package: existing });
  });

  router.delete('/admin/packages/:id', deps.requireAuth, requireSuperAdmin, (req, res) => {
    const st = loadStore();
    const id = String(req.params.id || '').trim();
    if (!st.packages?.[id]) return res.status(404).json({ error: 'Offre introuvable.' });
    delete st.packages[id];
    saveStore(st);
    return res.json({ ok: true });
  });

  // Enable/disable reseller access to Espace iPhone
  router.put('/admin/resellers/:login/access', deps.requireAuth, requireSuperAdmin, (req, res) => {
    const st = loadStore();
    const login = sanitizeLogin(req.params.login);
    if (!login) return res.status(400).json({ error: 'Identifiant revendeur invalide.' });
    const now = Math.floor(Date.now() / 1000);
    const existing = st.resellers[login] || {
      login,
      enabled: false,
      credited_gb: 0,
      allocated_gb: 0,
      note: '',
      created_at: now,
      updated_at: now,
    };
    existing.enabled = Boolean(req.body?.enabled);
    if (typeof req.body?.note === 'string') {
      existing.note = req.body.note.trim().slice(0, 200);
    }
    existing.updated_at = now;
    st.resellers[login] = existing;
    saveStore(st);
    return res.json({ ok: true, reseller: getResellerStats(st, login) });
  });

  router.put('/admin/resellers/:login/vendor-panel', deps.requireAuth, requireSuperAdmin, (req, res) => {
    const st = loadStore();
    const login = sanitizeLogin(req.params.login);
    const account = deps.listPortalResellers().find((item) => sanitizeLogin(item.login) === login);
    if (!login || !account || !isApiPartnerLogin(login, deps.listPortalResellers()) || getVendorPanelOwnerLogin(login, deps.listPortalResellers()) !== login) {
      return res.status(400).json({ error: 'Seul un partenaire API peut recevoir son propre panel.' });
    }
    const enabled = req.body?.enabled;
    if (typeof enabled !== 'boolean') return res.status(400).json({ error: 'État d’activation invalide.' });
    const record = st.vendor_panels[login] || {
      enabled: false,
      panel: {
        panel_url: '',
        panel_username: '',
        panel_password: '',
        panel_token: '',
        default_panel_method: st.panel.default_panel_method || 'SSH WS',
        refund_policy: 'remaining' as const,
        updated_at: Math.floor(Date.now() / 1000),
      },
    };
    record.enabled = enabled;
    st.vendor_panels[login] = record;
    saveStore(st);
    if (!enabled) {
    panelRequestContext.run({ ownerLogin: login, panel: record.panel }, invalidateRemoteCache);
    }
    return res.json({
      ok: true,
      vendor_panel: { enabled: record.enabled, configured: isPanelConfigConfigured(record.panel) },
    });
  });

  router.put('/admin/resellers/:login/note', deps.requireAuth, requireSuperAdmin, (req, res) => {
    const st = loadStore();
    const login = sanitizeLogin(req.params.login);
    if (!login) return res.status(400).json({ error: 'Identifiant revendeur invalide.' });
    const now = Math.floor(Date.now() / 1000);
    const existing = st.resellers[login] || {
      login,
      enabled: false,
      credited_gb: 0,
      allocated_gb: 0,
      note: '',
      created_at: now,
      updated_at: now,
    };
    existing.note = String(req.body?.note || '').trim().slice(0, 200);
    existing.updated_at = now;
    st.resellers[login] = existing;
    saveStore(st);
    return res.json({ ok: true, reseller: getResellerStats(st, login) });
  });

  router.get('/admin/resellers/available-quota-reset/preview', deps.requireAuth, requireSuperAdmin, (_req, res) => {
    const st = loadStore();
    const now = Date.now();
    for (const [id, preview] of resellerQuotaResetPreviews) {
      if (now - preview.created_at > RESELLER_QUOTA_RESET_PREVIEW_TTL_MS) resellerQuotaResetPreviews.delete(id);
    }

    const portalAccounts = deps.listPortalResellers();
    const accountBreakdown = Object.keys(st.resellers)
      .sort()
      .map((login) => {
        const reseller = st.resellers[login];
        const credited = Number(reseller.credited_gb);
        const allocated = Number(reseller.allocated_gb);
        const invalid = !Number.isFinite(credited) || !Number.isFinite(allocated) || credited < 0 || allocated < 0;
        const available = invalid ? 0 : Math.max(0, roundGb(credited - allocated));
        const inconsistent = !invalid && credited + 0.001 < allocated;
        return {
          login,
          account_kind: portalAccounts.find((account) => sanitizeLogin(account.login) === login)?.account_kind || 'reseller',
          credited_gb: Number.isFinite(credited) ? roundGb(credited) : null,
          allocated_gb: Number.isFinite(allocated) ? roundGb(allocated) : null,
          available_gb: available,
          action: invalid ? 'blocked' : available > 0 ? 'reset' : 'already_zero',
          inconsistent,
        };
      });
    const accountsToReset = accountBreakdown.filter((account) => account.action === 'reset');
    const previewId = crypto.randomBytes(24).toString('hex');
    const preview = {
      created_at: now,
      balances_fingerprint: getResellerBalancesFingerprint(st),
      reseller_count: accountBreakdown.length,
      accounts_to_reset: accountsToReset.length,
      already_zero: accountBreakdown.filter((account) => account.action === 'already_zero').length,
      inconsistent_accounts: accountBreakdown.filter((account) => account.inconsistent).length,
      invalid_accounts: accountBreakdown.filter((account) => account.action === 'blocked').length,
      available_gb_to_reset: roundGb(accountsToReset.reduce((sum, account) => sum + account.available_gb, 0)),
    };
    resellerQuotaResetPreviews.set(previewId, preview);

    const rollbackBackups = Object.values(st.quota_reset_backups)
      .filter((backup) => !backup.rolled_back_at)
      .sort((left, right) => right.created_at - left.created_at)
      .map((backup) => ({
        backup_id: backup.id,
        created_at: backup.created_at,
        accounts_count: Object.keys(backup.entries).length,
        available_gb_before: roundGb(
          Object.values(backup.entries).reduce((sum, entry) => sum + Math.max(0, entry.credited_gb_before - entry.allocated_gb), 0)
        ),
      }));

    return res.json({
      dry_run: true,
      preview_id: previewId,
      reseller_count: preview.reseller_count,
      accounts_to_reset: preview.accounts_to_reset,
      already_zero: preview.already_zero,
      inconsistent_accounts: preview.inconsistent_accounts,
      invalid_accounts: preview.invalid_accounts,
      available_gb_to_reset: preview.available_gb_to_reset,
      accounts: accountBreakdown,
      rollback_backups: rollbackBackups,
      warning: 'Le reset ne modifie que credited_gb des comptes ayant un solde disponible positif. Les allocations et le grand livre restent inchangés. Les lignes incohérentes dont le crédit est inférieur à l’allocation sont déjà à zéro et ne seront pas ajustées.',
    });
  });

  router.post('/admin/resellers/available-quota-reset', deps.requireAuth, requireSuperAdmin, (req, res) => {
    if (req.body?.confirmation !== 'SUPPRIMER') {
      return res.status(400).json({ error: 'Saisissez exactement SUPPRIMER pour confirmer.' });
    }
    const previewId = String(req.body?.preview_id || '');
    const preview = resellerQuotaResetPreviews.get(previewId);
    if (
      !/^[a-f0-9]{48}$/.test(previewId) ||
      !preview ||
      Date.now() - preview.created_at > RESELLER_QUOTA_RESET_PREVIEW_TTL_MS
    ) {
      resellerQuotaResetPreviews.delete(previewId);
      return res.status(410).json({ error: 'Aperçu absent ou expiré. Relancez la prévisualisation.' });
    }

    const st = loadStore();
    if (getResellerBalancesFingerprint(st) !== preview.balances_fingerprint) {
      resellerQuotaResetPreviews.delete(previewId);
      return res.status(409).json({ error: 'Les soldes ont changé depuis l’aperçu. Relancez la prévisualisation.' });
    }
    if (preview.invalid_accounts > 0) {
      resellerQuotaResetPreviews.delete(previewId);
      return res.status(409).json({ error: 'Certaines lignes ont des quotas invalides. Corrigez-les avant le reset; aucun solde n’a été modifié.' });
    }

    resellerQuotaResetPreviews.delete(previewId);
    const entries: IphoneQuotaResetBackup['entries'] = {};
    const resetAt = Math.floor(Date.now() / 1000);
    for (const [login, reseller] of Object.entries(st.resellers)) {
      const credited = Number(reseller.credited_gb);
      const allocated = Number(reseller.allocated_gb);
      const available = Math.max(0, roundGb(credited - allocated));
      if (available > 0) {
        entries[login] = {
          credited_gb_before: credited,
          credited_gb_after: roundGb(allocated),
          allocated_gb: allocated,
          updated_at_after: resetAt,
          ledger_fingerprint: getResellerLedgerFingerprint(st, login),
        };
      }
    }

    let backupId: string | null = null;
    if (Object.keys(entries).length > 0) {
      backupId = crypto.randomBytes(24).toString('hex');
      st.quota_reset_backups[backupId] = {
        id: backupId,
        created_at: Math.floor(Date.now() / 1000),
        entries,
      };
      for (const [login, entry] of Object.entries(entries)) {
        st.resellers[login].credited_gb = entry.credited_gb_after;
        st.resellers[login].updated_at = entry.updated_at_after;
      }
      saveStore(st);
    }

    return res.json({
      ok: true,
      reset_accounts: Object.keys(entries).length,
      already_zero: preview.already_zero,
      inconsistent_accounts: preview.inconsistent_accounts,
      invalid_accounts: preview.invalid_accounts,
      available_gb_zeroed: preview.available_gb_to_reset,
      backup_id: backupId,
      ledger_changed: false,
    });
  });

  router.post('/admin/resellers/available-quota-reset/rollback', deps.requireAuth, requireSuperAdmin, (req, res) => {
    if (req.body?.confirmation !== 'RESTAURER') {
      return res.status(400).json({ error: 'Saisissez exactement RESTAURER pour confirmer.' });
    }
    const backupId = String(req.body?.backup_id || '');
    const st = loadStore();
    const backup = st.quota_reset_backups[backupId];
    if (!/^[a-f0-9]{48}$/.test(backupId) || !backup || backup.rolled_back_at) {
      return res.status(404).json({ error: 'Sauvegarde de reset absente ou déjà restaurée.' });
    }

    for (const [login, entry] of Object.entries(backup.entries)) {
      const reseller = st.resellers[login];
      if (
        !reseller ||
        Math.abs(Number(reseller.credited_gb) - entry.credited_gb_after) > 0.001 ||
        Math.abs(Number(reseller.allocated_gb) - entry.allocated_gb) > 0.001 ||
        reseller.updated_at !== entry.updated_at_after ||
        getResellerLedgerFingerprint(st, login) !== entry.ledger_fingerprint
      ) {
        return res.status(409).json({
          error: `Le compte @${login} a changé depuis le reset. Aucun solde n’a été restauré afin de ne pas écraser de nouveaux mouvements.`,
        });
      }
    }

    for (const [login, entry] of Object.entries(backup.entries)) {
      st.resellers[login].credited_gb = entry.credited_gb_before;
      st.resellers[login].updated_at = Math.floor(Date.now() / 1000);
    }
    backup.rolled_back_at = Math.floor(Date.now() / 1000);
    saveStore(st);
    return res.json({
      ok: true,
      restored_accounts: Object.keys(backup.entries).length,
      ledger_changed: false,
    });
  });

  router.post('/admin/resellers/:login/adjust-gb', deps.requireAuth, requireSuperAdmin, (req, res) => {
    const st = loadStore();
    const session = (req as any).session;
    const login = sanitizeLogin(req.params.login);
    if (!login) return res.status(400).json({ error: 'Identifiant revendeur invalide.' });
    const amount = Number(req.body?.gb);
    const mode = req.body?.mode === 'debit' ? 'debit' : 'credit';
    const note = String(req.body?.note || '').trim().slice(0, 200);
    if (!Number.isFinite(amount) || amount < 0.5 || amount > 100_000) {
      return res.status(400).json({ error: 'Quantité de Go invalide (doit être comprise entre 0.5 et 100 000 Go).' });
    }
    const delta = roundGb(amount);
    const now = Math.floor(Date.now() / 1000);
    const rec = st.resellers[login] || {
      login,
      enabled: true,
      credited_gb: 0,
      allocated_gb: 0,
      note: '',
      created_at: now,
      updated_at: now,
    };
    const currentAvailable = Math.max(0, roundGb(rec.credited_gb - rec.allocated_gb));
    if (mode === 'debit') {
      if (delta > currentAvailable + 0.001) {
        return res.status(400).json({
          error: `Solde disponible insuffisant (${currentAvailable} Go disponibles pour ce compte).`,
        });
      }
      rec.credited_gb = Math.max(rec.allocated_gb, roundGb(rec.credited_gb - delta));
    } else {
      rec.credited_gb = roundGb(rec.credited_gb + delta);
      if (req.body?.auto_enable !== false) {
        rec.enabled = true;
      }
    }
    rec.updated_at = now;
    st.resellers[login] = rec;

    const newAvailable = Math.max(0, roundGb(rec.credited_gb - rec.allocated_gb));
    appendLedger(st, {
      reseller_login: login,
      type: mode === 'credit' ? 'admin_credit' : 'admin_debit',
      delta_gb: mode === 'credit' ? delta : -delta,
      balance_after_gb: newAvailable,
      note: note || (mode === 'credit' ? 'Recharge manuelle validée' : 'Retrait manuel admin'),
      actor: session.login,
    });
    saveStore(st);
    return res.json({ ok: true, reseller: getResellerStats(st, login) });
  });

  router.get('/admin/clients/purge/preview', deps.requireAuth, requireSuperAdmin, (_req, res) => {
    const st = loadStore();
    const now = Date.now();
    for (const [id, preview] of clientPurgePreviews) {
      if (now - preview.created_at > CLIENT_PURGE_PREVIEW_TTL_MS) clientPurgePreviews.delete(id);
    }

    const clientIds = Object.keys(st.clients).sort();
    const clients = clientIds.map((id) => st.clients[id]);
    const previewId = crypto.randomBytes(24).toString('hex');
    const preview = {
      created_at: now,
      clients_fingerprint: getClientPurgeFingerprint(st, clientIds),
      client_ids: clientIds,
      client_count: clients.length,
      linked_remote_accounts: clients.filter((client) => Boolean(client.remote_id)).length,
      vendor_panel_accounts: clients.filter((client) => Boolean(sanitizeLogin(client.panel_owner_login) && client.remote_id)).length,
      missing_remote_ids: clients.filter((client) => !client.remote_id).length,
    };
    clientPurgePreviews.set(previewId, preview);

    return res.json({
      dry_run: true,
      preview_id: previewId,
      client_count: preview.client_count,
      linked_remote_accounts: preview.linked_remote_accounts,
      vendor_panel_accounts: preview.vendor_panel_accounts,
      missing_remote_ids: preview.missing_remote_ids,
      preserves: {
        reseller_and_distributor_accounts: true,
        balances: true,
        ledger: true,
        panel_settings_and_credentials: true,
        packages_and_templates: true,
      },
    });
  });

  router.post('/admin/clients/purge', deps.requireAuth, requireSuperAdmin, async (req, res) => {
    if (req.body?.confirmation !== 'SUPPRIMER') {
      return res.status(400).json({ error: 'Saisissez exactement SUPPRIMER pour confirmer.' });
    }
    const previewId = String(req.body?.preview_id || '');
    const preview = clientPurgePreviews.get(previewId);
    if (
      !/^[a-f0-9]{48}$/.test(previewId) ||
      !preview ||
      Date.now() - preview.created_at > CLIENT_PURGE_PREVIEW_TTL_MS
    ) {
      clientPurgePreviews.delete(previewId);
      return res.status(410).json({ error: 'Aperçu absent ou expiré. Relancez la prévisualisation.' });
    }
    if (clientPurgeInFlight || panelMigrationsInFlight.size > 0) {
      return res.status(409).json({ error: 'Une suppression des clients iPhone est déjà en cours.' });
    }

    clientPurgeInFlight = true;
    clientPurgePreviews.delete(previewId);
    try {
      const initialStore = loadStore();
      if (
        getClientPurgeFingerprint(initialStore, preview.client_ids) !== preview.clients_fingerprint ||
        Object.keys(initialStore.clients).length !== preview.client_count
      ) {
        return res.status(409).json({ error: 'La liste des clients a changé depuis l’aperçu. Relancez la prévisualisation.' });
      }

      const items: Array<{ username: string; status: 'deleted' | 'failed'; message: string }> = [];
      const clientFingerprints = new Map(
        preview.client_ids.map((clientId) => [clientId, getClientPurgeFingerprint(initialStore, [clientId])])
      );
      let deletedRecords = 0;
      let deletedRemoteAccounts = 0;

      for (const clientId of preview.client_ids) {
        const client = initialStore.clients[clientId];
        if (!client) continue;

        try {
          let remoteDeleted = false;
          if (client.remote_id) {
            const currentStore = loadStore();
            const currentClient = currentStore.clients[clientId];
            if (
              !currentClient ||
              getClientPurgeFingerprint(currentStore, [clientId]) !== clientFingerprints.get(clientId)
            ) {
              items.push({
                username: client.username,
                status: 'failed',
                message: 'La fiche a changé pendant l’opération; elle a été conservée.',
              });
              continue;
            }

            const deleteRemoteAccount = async () => {
              try {
                await panelRequest(currentStore, 'DELETE', `/api/ssh/accounts/${encodeURIComponent(client.remote_id!)}`);
              } catch (error: any) {
                if (error?.status !== 404) throw error;
              }
              invalidateRemoteCache();
            };
            const panelOwner = sanitizeLogin(client.panel_owner_login);
            if (panelOwner) {
              const vendorPanel = currentStore.vendor_panels[panelOwner];
              if (!vendorPanel?.enabled) throw new Error('Vendor panel unavailable');
              await panelRequestContext.run(
                { ownerLogin: panelOwner, panel: vendorPanel.panel },
                deleteRemoteAccount
              );
            } else {
              await deleteRemoteAccount();
            }
            remoteDeleted = true;
          }

          const currentStore = loadStore();
          if (
            !currentStore.clients[clientId] ||
            getClientPurgeFingerprint(currentStore, [clientId]) !== clientFingerprints.get(clientId)
          ) {
            items.push({
              username: client.username,
              status: 'failed',
              message: 'La suppression distante a été confirmée, mais la fiche a changé; vérifiez-la manuellement.',
            });
            continue;
          }

          delete currentStore.clients[clientId];
          saveStore(currentStore);
          deletedRecords += 1;
          if (remoteDeleted) deletedRemoteAccounts += 1;
          items.push({
            username: client.username,
            status: 'deleted',
            message: remoteDeleted ? 'Compte distant supprimé ou déjà absent; fiche NPV supprimée.' : 'Fiche NPV supprimée; aucun identifiant distant enregistré.',
          });
        } catch {
          items.push({
            username: client.username,
            status: 'failed',
            message: 'Suppression distante non confirmée; la fiche a été conservée pour vérification ou nouvelle tentative.',
          });
        }
      }

      const failed = items.filter((item) => item.status === 'failed').length;
      return res.json({
        ok: failed === 0,
        deleted_records: deletedRecords,
        deleted_remote_accounts: deletedRemoteAccounts,
        failed,
        remaining_clients: Object.keys(loadStore().clients).length,
        items,
      });
    } finally {
      clientPurgeInFlight = false;
    }
  });

  // Reassign client owner (Admin tool)
  router.post('/admin/clients/transfer-owner', deps.requireAuth, requireSuperAdmin, async (req, res) => {
    const st = loadStore();
    const session = (req as any).session;
    const clientId = String(req.body?.client_id || '').trim();
    const targetLogin = sanitizeLogin(req.body?.target_login);
    const adjustBalances = Boolean(req.body?.adjust_balances);
    const client = st.clients[clientId];
    if (!client) return res.status(404).json({ error: 'Client introuvable.' });
    if (!targetLogin) return res.status(400).json({ error: 'Indiquez le compte cible.' });
    if (client.reseller_login === targetLogin) {
      return res.status(400).json({ error: 'Ce client appartient déjà à ce compte.' });
    }

    const now = Math.floor(Date.now() / 1000);
    const prevLogin = client.reseller_login;
    const isTargetSuperAdmin = targetLogin === sanitizeLogin(session.login);
    const portalAccounts = deps.listPortalResellers();
    const previousPanelOwner = sanitizeLogin(client.panel_owner_login) || null;
    const targetPanelOwner = getVendorPanelOwnerLogin(targetLogin, portalAccounts);
    if (client.remote_id && previousPanelOwner !== targetPanelOwner) {
      return res.status(409).json({
        error: 'Le client ne peut pas être transféré entre des panels différents sans migration de son compte distant.',
      });
    }

    if (adjustBalances && !isTargetSuperAdmin) {
      const targetStats = getResellerStats(st, targetLogin);
      if (targetStats.available_gb + 0.001 < client.quota_gb) {
        return res.status(400).json({
          error: `Solde insuffisant chez @${targetLogin} (${targetStats.available_gb} Go disponibles pour ${client.quota_gb} Go requis).`,
        });
      }
    }
    client.panel_owner_login = targetPanelOwner;

    if (client.remote_id) {
      try {
        const updateRemote = () =>
          panelRequest(st, 'PUT', `/api/ssh/accounts/${encodeURIComponent(client.remote_id!)}`, {
          username: client.username,
          trafficLimitBytes: Math.round(client.quota_gb * GB_BYTES),
          maxLogin: client.max_login,
          remark: `[${targetLogin}] ${client.display_name}`,
        });
        const context = previousPanelOwner ? getVendorPanelContext(st, prevLogin) : null;
        if (context) await panelRequestContext.run(context, updateRemote);
        else if (!previousPanelOwner) await updateRemote();
      } catch {
        // non-blocking if remote unreachable
      }
    }

    if (adjustBalances) {
      if (st.resellers[prevLogin]) {
        st.resellers[prevLogin].allocated_gb = Math.max(0, roundGb((st.resellers[prevLogin].allocated_gb || 0) - client.quota_gb));
        st.resellers[prevLogin].updated_at = now;
        const prevAvail = Math.max(0, roundGb(st.resellers[prevLogin].credited_gb - st.resellers[prevLogin].allocated_gb));
        appendLedger(st, {
          reseller_login: prevLogin,
          type: 'admin_client_transfer',
          delta_gb: client.quota_gb,
          balance_after_gb: prevAvail,
          note: `Transfert client ${client.display_name} (${client.username}) vers @${targetLogin}`,
          actor: session.login,
          client_id: client.id,
          client_username: client.username,
        });
      }
      if (!isTargetSuperAdmin) {
        const targetRec = st.resellers[targetLogin] || {
          login: targetLogin,
          enabled: true,
          credited_gb: 0,
          allocated_gb: 0,
          note: '',
          created_at: now,
          updated_at: now,
        };
        targetRec.allocated_gb = roundGb((targetRec.allocated_gb || 0) + client.quota_gb);
        targetRec.updated_at = now;
        st.resellers[targetLogin] = targetRec;
        const tAvail = Math.max(0, roundGb(targetRec.credited_gb - targetRec.allocated_gb));
        appendLedger(st, {
          reseller_login: targetLogin,
          type: 'admin_client_transfer',
          delta_gb: -client.quota_gb,
          balance_after_gb: tAvail,
          note: `Réception client ${client.display_name} (${client.username}) depuis @${prevLogin}`,
          actor: session.login,
          client_id: client.id,
          client_username: client.username,
        });
      }
    }

    client.reseller_login = targetLogin;
    client.updated_at = now;
    saveStore(st);
    return res.json({ ok: true, client: serializeClient(st, client) });
  });

  router.get('/admin/ledger', deps.requireAuth, requireSuperAdmin, (req, res) => {
    const st = loadStore();
    const q = String(req.query.q || '').trim().toLowerCase();
    const type = String(req.query.type || '').trim();
    const reseller = sanitizeLogin(req.query.reseller_login);
    const limit = Math.min(500, Math.max(10, Number(req.query.limit || 250) || 250));
    const rows = st.ledger.filter((tx) => {
      if (type && tx.type !== type) return false;
      if (reseller && tx.reseller_login !== reseller) return false;
      if (!q) return true;
      return (
        tx.reseller_login.toLowerCase().includes(q) ||
        tx.actor.toLowerCase().includes(q) ||
        tx.note.toLowerCase().includes(q) ||
        (tx.client_username || '').toLowerCase().includes(q)
      );
    });
    return res.json({ total: rows.length, ledger: rows.slice(0, limit) });
  });

  // Admin CSV Exports
  router.get('/admin/export/clients.csv', deps.requireAuth, requireSuperAdmin, (_req, res) => {
    const st = loadStore();
    const clients = Object.values(st.clients)
      .sort((a, b) => b.created_at - a.created_at)
      .map((c) => serializeClient(st, c));
    const csv = buildCsv(
      [
        'Nom client',
        'Téléphone',
        'Compte gestionnaire',
        'Modèle',
        'Opérateur',
        'Utilisateur SSH',
        'Mot de passe SSH',
        'Statut',
        'Quota (Go)',
        'Utilisé (Go)',
        'Restant (Go)',
        'Sessions actives',
        'Sessions max',
        'Expiration',
        'Dernière connexion',
        'Note',
      ],
      clients.map((c) => [
        c.display_name,
        c.phone,
        c.reseller_login,
        c.template_name,
        c.operator,
        c.username,
        c.password,
        c.is_expired ? 'Expiré' : c.enabled ? 'Actif' : 'Suspendu',
        c.quota_gb,
        c.used_gb,
        c.remaining_gb,
        c.online_sessions,
        c.max_login,
        c.expire_date ? c.expire_date.slice(0, 10) : '',
        c.last_connection_at || '',
        c.note,
      ])
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="iphone-clients-admin.csv"');
    return res.send(csv);
  });

  router.get('/admin/export/resellers.csv', deps.requireAuth, requireSuperAdmin, (_req, res) => {
    const st = loadStore();
    const portalResellers = deps.listPortalResellers();
    const rows = portalResellers.map((pr) => {
      const s = getResellerStats(st, pr.login);
      return [
        pr.name || pr.login,
        s.login,
        pr.account_kind || 'reseller',
        pr.parent_name || 'Principal',
        s.enabled ? 'Activé' : 'Désactivé',
        s.credited_gb,
        s.allocated_gb,
        s.delegated_gb_total,
        s.available_gb,
        s.consumed_gb,
        s.clients_count,
        s.active_clients_count,
        s.note,
      ];
    });
    const csv = buildCsv(
      [
        'Nom',
        'Identifiant',
        'Rôle',
        'Parent',
        'Accès iPhone',
        'Go crédités',
        'Go alloués',
        'Go transférés équipe',
        'Go disponibles',
        'Go consommés',
        'Clients total',
        'Clients actifs',
        'Note',
      ],
      rows
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="iphone-comptes-go.csv"');
    return res.send(csv);
  });

  router.get('/admin/export/ledger.csv', deps.requireAuth, requireSuperAdmin, (_req, res) => {
    const st = loadStore();
    const csv = buildCsv(
      ['Date UTC', 'Compte', 'Type', 'Variation (Go)', 'Solde après (Go)', 'Acteur', 'Client SSH', 'Note'],
      st.ledger.map((tx) => [
        new Date(tx.created_at * 1000).toISOString(),
        tx.reseller_login,
        tx.type,
        tx.delta_gb,
        tx.balance_after_gb,
        tx.actor,
        tx.client_username || '',
        tx.note,
      ])
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="iphone-grand-livre.csv"');
    return res.send(csv);
  });

  // ── RESELLER (AND PARTNER / DISTRIBUTOR / ADMIN) ENDPOINTS ───────────────

  router.use('/reseller', (req, _res, next) => {
    const session = (req as any).session;
    if (!session?.login) return next();
    const st = loadStore();
    const login = sanitizeLogin(String(session.login));
    let targetClients: IphoneClientRecord[] = [];
    const batchRequest = req.path === '/clients/batch' && req.method === 'POST';
    const clientPathMatch = req.path.match(/^\/clients\/([^/]+)(?:\/|$)/);
    if (batchRequest) {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).slice(0, 50) : [];
      targetClients = ids
        .map((id: string) => st.clients[id])
        .filter((client: IphoneClientRecord | undefined): client is IphoneClientRecord =>
          Boolean(client && (session.isSuperAdmin || client.reseller_login === login))
        );
    } else if (clientPathMatch && clientPathMatch[1] !== 'batch') {
      let id = clientPathMatch[1];
      try {
        id = decodeURIComponent(id);
      } catch {
        return _res.status(400).json({ error: 'Identifiant client invalide.' });
      }
      const client = st.clients[id];
      if (client && (session.isSuperAdmin || client.reseller_login === login)) targetClients = [client];
    }

    if (targetClients.length) {
      const ownerLogins = new Set(targetClients.map((client) => sanitizeLogin(client.panel_owner_login)));
      if (batchRequest && ownerLogins.size > 1) {
        return _res.status(409).json({
          error: 'Sélectionnez des clients rattachés au même panel pour effectuer une action groupée.',
          code: 'mixed_panels',
        });
      }
      const ownerLogin = [...ownerLogins][0];
      if (ownerLogin) {
        const context = getVendorPanelContext(st, ownerLogin);
        if (!context) {
          return _res.status(403).json({
            error: 'Le panel vendeur du client est désactivé par l’administrateur.',
            code: 'vendor_panel_disabled',
          });
        }
        return panelRequestContext.run(context, () => next());
      }
      return next();
    }

    const vendorOwner = getVendorPanelOwnerLogin(login, deps.listPortalResellers());
    const context = getVendorPanelContext(st, login);
    if (vendorOwner && !context && (req.path === '/dashboard' || (req.path === '/clients' && req.method === 'POST'))) {
      return _res.status(403).json({
        error: 'Votre connexion au panel vendeur doit être activée par l’administrateur.',
        code: 'vendor_panel_disabled',
      });
    }
    if (!context) return next();
    return panelRequestContext.run(context, () => next());
  });

  function getAuthorizedVendorPanel(st: IphoneNpvStore, req: express.Request) {
    const login = sanitizeLogin((req as any).session?.login);
    const accounts = deps.listPortalResellers();
    const vendor = accounts.find((item) => sanitizeLogin(item.login) === login);
    const context = getVendorPanelContext(st, login);
    return vendor?.account_kind === 'api_partner' && context?.ownerLogin === login ? context : null;
  }

  router.get('/reseller/panel', deps.requireAuth, requireIphoneAccess, (req, res) => {
    const st = loadStore();
    const context = getAuthorizedVendorPanel(st, req);
    if (!context) return res.status(403).json({
      error: 'Connexion à votre panel désactivée par l’administrateur.',
      code: 'vendor_panel_disabled',
    });
    const cfg = getEffectivePanelConfig(st);
    return res.json({
      panel: {
        enabled: true,
        panel_url: cfg.url,
        panel_username: cfg.username,
        has_password: Boolean(cfg.password),
        has_token: Boolean(cfg.token),
        configured: cfg.configured,
        default_panel_method: cfg.defaultMethod,
      },
    });
  });

  router.put('/reseller/panel', deps.requireAuth, requireIphoneAccess, (req, res) => {
    const st = loadStore();
    const context = getAuthorizedVendorPanel(st, req);
    if (!context) return res.status(403).json({
      error: 'Connexion à votre panel désactivée par l’administrateur.',
      code: 'vendor_panel_disabled',
    });
    try {
      const { panel_url, panel_username, panel_password, panel_token, default_panel_method } = req.body || {};
      if (panel_url !== undefined) {
        const url = normalizeAndValidatePanelUrl(String(panel_url));
        if (url && new URL(url).protocol !== 'https:') {
          return res.status(400).json({ error: 'Le panel doit utiliser une adresse HTTPS.' });
        }
        context.panel.panel_url = url;
      }
      if (panel_username !== undefined) context.panel.panel_username = String(panel_username).trim().slice(0, 120);
      if (typeof panel_password === 'string' && panel_password.trim()) context.panel.panel_password = panel_password.trim();
      if (typeof panel_token === 'string') {
        if (panel_token.trim()) context.panel.panel_token = panel_token.trim();
        else if (req.body?.clear_token === true) context.panel.panel_token = '';
      }
      if (typeof default_panel_method === 'string' && default_panel_method.trim()) {
        context.panel.default_panel_method = default_panel_method.trim().slice(0, 40);
      }
      context.panel.updated_at = Math.floor(Date.now() / 1000);
      saveStore(st);
      invalidateAllPanelCaches();
      const cfg = getEffectivePanelConfig(st);
      return res.json({
        ok: true,
        panel: {
          enabled: true,
          panel_url: cfg.url,
          panel_username: cfg.username,
          has_password: Boolean(cfg.password),
          has_token: Boolean(cfg.token),
          configured: cfg.configured,
          default_panel_method: cfg.defaultMethod,
        },
      });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Configuration panel invalide.' });
    }
  });

  router.post('/reseller/panel/test', deps.requireAuth, requireIphoneAccess, async (req, res) => {
    const st = loadStore();
    const context = getAuthorizedVendorPanel(st, req);
    if (!context) return res.status(403).json({
      error: 'Connexion à votre panel désactivée par l’administrateur.',
      code: 'vendor_panel_disabled',
    });
    try {
      return await panelRequestContext.run(context, async () => {
        invalidateRemoteCache();
        const started = Date.now();
        const me = await panelRequest<any>(st, 'GET', '/api/auth/me');
        const accounts = await fetchRemoteAccounts(st, true);
        syncClientsWithRemote(st, accounts);
        const user = me?.user || me || {};
        return res.json({
          ok: true,
          latency_ms: Math.max(1, Date.now() - started),
          panel_user: user?.username || 'admin',
          panel_role: user?.role || 'Admin',
          remote_ssh_accounts: accounts.length,
        });
      });
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Échec de connexion au panel externe.' });
    }
  });

  router.get('/reseller/dashboard', deps.requireAuth, requireIphoneAccess, async (req, res) => {
    const st = loadStore();
    const session = (req as any).session;
    const force = req.query.refresh === '1';
    const login = sanitizeLogin(session.login);
    const cfg = getEffectivePanelConfig(st);

    let remoteAccounts: RemoteSshAccount[] = [];
    let syncWarning: string | null = null;
    if (cfg.configured) {
      try {
        remoteAccounts = await fetchRemoteAccounts(st, force);
        syncClientsWithRemote(st, remoteAccounts);
      } catch (err: any) {
        syncWarning = err?.message || 'Synchronisation temps réel temporairement indisponible.';
      }
    } else {
      syncWarning = 'Serveur panel externe non encore connecté par l’administrateur.';
    }

    const remoteById = new Map(remoteAccounts.map((r) => [r.id, r]));
    const remoteByUser = new Map(remoteAccounts.map((r) => [r.username.toLowerCase(), r]));

    const myClients = Object.values(st.clients)
      .filter((c) => (session.isSuperAdmin && req.query.scope === 'all' ? true : c.reseller_login === login))
      .sort((a, b) => b.created_at - a.created_at)
      .map((c) => serializeClient(st, c, remoteById.get(c.remote_id) || remoteByUser.get(c.username.toLowerCase()) || null));

    const enabledTemplates = Object.values(st.templates)
      .filter((t) => t.enabled)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((t) => {
        const lockedNpvt = serializeLockedNpvt(t);
        return {
          id: t.id,
          name: t.name,
          operator: t.operator,
          description: t.description,
          ssh_host: lockedNpvt?.hide_npvt_link ? '' : t.protocol.sshHost,
          ssh_port: t.protocol.sshPort,
          config_type: t.protocol.sshConfigType,
          locked_npvt: lockedNpvt,
        };
      });

    const enabledPackages = Object.values(st.packages || {})
      .filter((p) => p.enabled)
      .sort((a, b) => a.quota_gb - b.quota_gb || a.duration_days - b.duration_days);

    const insights = computeInsights(myClients);

    const callerRec = st.resellers[login];
    const stats = session.isSuperAdmin
      ? {
          login,
          enabled: true,
          unlimited: true,
          credited_gb: 0,
          allocated_gb: roundGb(myClients.reduce((s, c) => s + c.quota_gb, 0)),
          available_gb: 999999,
          consumed_gb: roundGb(myClients.reduce((s, c) => s + c.used_gb, 0)),
          clients_count: myClients.length,
          active_clients_count: myClients.filter((c) => c.enabled && !c.is_expired).length,
          online_sessions: myClients.reduce((s, c) => s + c.online_sessions, 0),
          whatsapp_signature: callerRec?.whatsapp_signature || '',
          support_phone: callerRec?.support_phone || '',
          default_template_id: callerRec?.default_template_id || '',
          alert_threshold_gb: Number.isFinite(Number(callerRec?.alert_threshold_gb)) ? Number(callerRec?.alert_threshold_gb) : 10,
        }
      : { ...getResellerStats(st, login), unlimited: false };

    const myLedger = st.ledger.filter((l) => l.reseller_login === login).slice(0, 200);

    const mePortal = deps.listPortalResellers().find((item) => sanitizeLogin(item.login) === login);
    const canManageTeam = Boolean(
      session.isSuperAdmin
      || session.role === 'vendor'
      || (session.role === 'reseller' && mePortal?.account_kind === 'distributor')
    );
    const teamMembers = canManageTeam
      ? getDirectTeamMembers(session, deps.listPortalResellers())
          .map((member) => {
            const memberKey = sanitizeLogin(member.login);
            const memberStats = getResellerStats(st, memberKey);
            const delegatedFromMe = roundGb(Number(callerRec?.delegated_gb_by_child?.[memberKey] || 0));
            return {
              ...memberStats,
              name: member.name || memberKey,
              portal_enabled: member.enabled,
              account_kind: (member.account_kind || 'reseller') as PortalAccountKind,
              delegated_from_me_gb: delegatedFromMe,
            };
          })
          .sort(
            (a, b) =>
              Number(b.enabled) - Number(a.enabled) ||
              (a.account_kind === 'distributor' ? 0 : 1) - (b.account_kind === 'distributor' ? 0 : 1) ||
              b.available_gb - a.available_gb ||
              a.login.localeCompare(b.login)
          )
      : [];

    return res.json({
      account: stats,
      insights,
      can_manage_team: canManageTeam,
      can_manage_own_panel:
        isApiPartnerLogin(login, deps.listPortalResellers()) && Boolean(st.vendor_panels[login]?.enabled),
      team_members: teamMembers,
      panel_configured: cfg.configured,
      refund_policy: getCurrentPanelConfig(st).refund_policy || 'remaining',
      sync_warning: syncWarning,
      templates: enabledTemplates,
      packages: enabledPackages,
      clients: myClients,
      ledger: myLedger,
    });
  });

  // Reseller / Partner personal Espace iPhone preferences
  router.put('/reseller/settings', deps.requireAuth, requireIphoneAccess, (req, res) => {
    const st = loadStore();
    const session = (req as any).session;
    const login = sanitizeLogin(session.login);
    const now = Math.floor(Date.now() / 1000);
    const existing = st.resellers[login] || {
      login,
      enabled: true,
      credited_gb: 0,
      allocated_gb: 0,
      note: '',
      created_at: now,
      updated_at: now,
    };
    const b = req.body || {};
    if (typeof b.whatsapp_signature === 'string') {
      existing.whatsapp_signature = b.whatsapp_signature.trim().slice(0, 280);
    }
    if (typeof b.support_phone === 'string') {
      existing.support_phone = sanitizePhone(b.support_phone);
    }
    if (typeof b.default_template_id === 'string') {
      const tid = b.default_template_id.trim();
      if (!tid || st.templates[tid]) {
        existing.default_template_id = tid;
      }
    }
    if (b.alert_threshold_gb !== undefined) {
      const th = Number(b.alert_threshold_gb);
      if (!Number.isFinite(th) || th < 0 || th > 10000) {
        return res.status(400).json({ error: 'Seuil d’alerte invalide (0 à 10 000 Go).' });
      }
      existing.alert_threshold_gb = roundGb(th);
    }
    existing.updated_at = now;
    st.resellers[login] = existing;
    saveStore(st);
    return res.json({
      ok: true,
      settings: {
        whatsapp_signature: existing.whatsapp_signature || '',
        support_phone: existing.support_phone || '',
        default_template_id: existing.default_template_id || '',
        alert_threshold_gb: existing.alert_threshold_gb ?? 10,
      },
    });
  });

  // Enable / disable Espace iPhone for a direct team member
  router.put('/reseller/team/:login/access', deps.requireAuth, requireIphoneAccess, (req, res) => {
    const session = (req as any).session;
    const mePortal = deps.listPortalResellers().find((item) => sanitizeLogin(item.login) === sanitizeLogin(session?.login));
    const canManageTeam = Boolean(
      session?.isSuperAdmin
      || session?.role === 'vendor'
      || (session?.role === 'reseller' && mePortal?.account_kind === 'distributor')
    );
    if (!session || !canManageTeam) {
      return res.status(403).json({
        error: 'Seuls les partenaires API et distributeurs autorisés peuvent gérer les accès de leur équipe.',
        code: 'forbidden',
      });
    }
    const targetLogin = sanitizeLogin(req.params.login);
    const callerLogin = sanitizeLogin(session.login);
    if (!targetLogin || targetLogin === callerLogin) {
      return res.status(400).json({ error: 'Identifiant du membre invalide.' });
    }
    const directMembers = getDirectTeamMembers(session, deps.listPortalResellers());
    const matched = directMembers.find((m) => sanitizeLogin(m.login) === targetLogin);
    if (!matched) {
      return res.status(403).json({
        error: 'Ce compte ne fait pas partie de votre équipe directe.',
        code: 'forbidden_target',
      });
    }

    const st = loadStore();
    const now = Math.floor(Date.now() / 1000);
    const existing = st.resellers[targetLogin] || {
      login: targetLogin,
      enabled: false,
      credited_gb: 0,
      allocated_gb: 0,
      note: '',
      created_at: now,
      updated_at: now,
    };
    existing.enabled = Boolean(req.body?.enabled);
    if (typeof req.body?.note === 'string') {
      existing.note = req.body.note.trim().slice(0, 200);
    }
    existing.updated_at = now;
    st.resellers[targetLogin] = existing;
    saveStore(st);

    const callerRec = st.resellers[callerLogin];
    return res.json({
      ok: true,
      member: {
        ...getResellerStats(st, targetLogin),
        name: matched.name || targetLogin,
        portal_enabled: matched.enabled,
        account_kind: (matched.account_kind || 'reseller') as PortalAccountKind,
        delegated_from_me_gb: roundGb(Number(callerRec?.delegated_gb_by_child?.[targetLogin] || 0)),
      },
    });
  });

  // Transfer or reclaim GB with a direct team member
  router.post('/reseller/team/:login/transfer-gb', deps.requireAuth, requireIphoneAccess, (req, res) => {
    const session = (req as any).session;
    const mePortal = deps.listPortalResellers().find((item) => sanitizeLogin(item.login) === sanitizeLogin(session?.login));
    const canManageTeam = Boolean(
      session?.isSuperAdmin
      || session?.role === 'vendor'
      || (session?.role === 'reseller' && mePortal?.account_kind === 'distributor')
    );
    if (!session || !canManageTeam) {
      return res.status(403).json({
        error: 'Seuls les partenaires API et distributeurs autorisés peuvent transférer des Go à leur équipe.',
        code: 'forbidden',
      });
    }
    const targetLogin = sanitizeLogin(req.params.login);
    const callerLogin = sanitizeLogin(session.login);
    if (!targetLogin || targetLogin === callerLogin) {
      return res.status(400).json({ error: 'Identifiant du membre invalide.' });
    }
    const directMembers = getDirectTeamMembers(session, deps.listPortalResellers());
    const matched = directMembers.find((m) => sanitizeLogin(m.login) === targetLogin);
    if (!matched) {
      return res.status(403).json({
        error: 'Ce compte ne fait pas partie de votre équipe directe.',
        code: 'forbidden_target',
      });
    }

    const amount = Number(req.body?.gb);
    const mode = req.body?.mode === 'debit' ? 'debit' : 'credit';
    const note = String(req.body?.note || '').trim().slice(0, 200);
    if (!Number.isFinite(amount) || amount < 0.5 || amount > 100_000) {
      return res.status(400).json({ error: 'Quantité de Go invalide (doit être comprise entre 0.5 et 100 000 Go).' });
    }
    const delta = roundGb(amount);

    const st = loadStore();
    const now = Math.floor(Date.now() / 1000);
    const parentRec = st.resellers[callerLogin];
    if (!session.isSuperAdmin && (!parentRec || !parentRec.enabled)) {
      return res.status(403).json({ error: 'Votre Espace iPhone est désactivé.' });
    }

    const targetRec = st.resellers[targetLogin] || {
      login: targetLogin,
      enabled: false,
      credited_gb: 0,
      allocated_gb: 0,
      note: '',
      created_at: now,
      updated_at: now,
    };

    const parentAvailable = session.isSuperAdmin
      ? 999_999
      : Math.max(0, roundGb((parentRec?.credited_gb || 0) - (parentRec?.allocated_gb || 0)));
    const targetAvailable = Math.max(0, roundGb((targetRec.credited_gb || 0) - (targetRec.allocated_gb || 0)));
    const delegatedFromMe = roundGb(Number(parentRec?.delegated_gb_by_child?.[targetLogin] || 0));

    if (mode === 'credit') {
      if (!session.isSuperAdmin && delta > parentAvailable + 0.001) {
        return res.status(400).json({
          error: `Solde disponible insuffisant : vous disposez de ${parentAvailable} Go pour transférer ${delta} Go.`,
        });
      }
      if (!session.isSuperAdmin && parentRec) {
        parentRec.allocated_gb = roundGb((parentRec.allocated_gb || 0) + delta);
        if (!parentRec.delegated_gb_by_child || typeof parentRec.delegated_gb_by_child !== 'object') {
          parentRec.delegated_gb_by_child = {};
        }
        parentRec.delegated_gb_by_child[targetLogin] = roundGb(delegatedFromMe + delta);
        parentRec.updated_at = now;
        st.resellers[callerLogin] = parentRec;
      }
      targetRec.credited_gb = roundGb((targetRec.credited_gb || 0) + delta);
      if (req.body?.auto_enable !== false) {
        targetRec.enabled = true;
      }
      targetRec.updated_at = now;
      st.resellers[targetLogin] = targetRec;

      const parentAvailAfter = session.isSuperAdmin
        ? 999_999
        : Math.max(0, roundGb((parentRec?.credited_gb || 0) - (parentRec?.allocated_gb || 0)));
      const targetAvailAfter = Math.max(0, roundGb(targetRec.credited_gb - targetRec.allocated_gb));

      if (!session.isSuperAdmin) {
        appendLedger(st, {
          reseller_login: callerLogin,
          type: 'team_transfer_out',
          delta_gb: -delta,
          balance_after_gb: parentAvailAfter,
          note: note || `Transfert vers @${targetLogin} (${matched.name || targetLogin})`,
          actor: callerLogin,
        });
      }
      appendLedger(st, {
        reseller_login: targetLogin,
        type: 'team_transfer_in',
        delta_gb: delta,
        balance_after_gb: targetAvailAfter,
        note: note || `Recharge reçue de @${callerLogin}`,
        actor: callerLogin,
      });
    } else {
      if (delta > targetAvailable + 0.001) {
        return res.status(400).json({
          error: `Solde récupérable insuffisant : @${targetLogin} n’a que ${targetAvailable} Go disponibles non alloués.`,
        });
      }
      if (!session.isSuperAdmin && delta > delegatedFromMe + 0.001) {
        return res.status(400).json({
          error: `Vous ne pouvez récupérer que les Go que vous avez transférés à @${targetLogin} (max ${delegatedFromMe} Go).`,
        });
      }
      targetRec.credited_gb = Math.max(targetRec.allocated_gb, roundGb(targetRec.credited_gb - delta));
      targetRec.updated_at = now;
      st.resellers[targetLogin] = targetRec;

      if (!session.isSuperAdmin && parentRec) {
        if (!parentRec.delegated_gb_by_child || typeof parentRec.delegated_gb_by_child !== 'object') {
          parentRec.delegated_gb_by_child = {};
        }
        parentRec.delegated_gb_by_child[targetLogin] = Math.max(0, roundGb(delegatedFromMe - delta));
        parentRec.allocated_gb = Math.max(0, roundGb((parentRec.allocated_gb || 0) - delta));
        parentRec.updated_at = now;
        st.resellers[callerLogin] = parentRec;
      }

      const parentAvailAfter = session.isSuperAdmin
        ? 999_999
        : Math.max(0, roundGb((parentRec?.credited_gb || 0) - (parentRec?.allocated_gb || 0)));
      const targetAvailAfter = Math.max(0, roundGb(targetRec.credited_gb - targetRec.allocated_gb));

      if (!session.isSuperAdmin) {
        appendLedger(st, {
          reseller_login: callerLogin,
          type: 'team_reclaim_in',
          delta_gb: delta,
          balance_after_gb: parentAvailAfter,
          note: note || `Récupération Go depuis @${targetLogin} (${matched.name || targetLogin})`,
          actor: callerLogin,
        });
      }
      appendLedger(st, {
        reseller_login: targetLogin,
        type: 'team_reclaim_out',
        delta_gb: -delta,
        balance_after_gb: targetAvailAfter,
        note: note || `Retrait Go par @${callerLogin}`,
        actor: callerLogin,
      });
    }

    saveStore(st);
    const updatedParentRec = st.resellers[callerLogin];
    return res.json({
      ok: true,
      account: session.isSuperAdmin ? null : { ...getResellerStats(st, callerLogin), unlimited: false },
      member: {
        ...getResellerStats(st, targetLogin),
        name: matched.name || targetLogin,
        portal_enabled: matched.enabled,
        account_kind: (matched.account_kind || 'reseller') as PortalAccountKind,
        delegated_from_me_gb: roundGb(Number(updatedParentRec?.delegated_gb_by_child?.[targetLogin] || 0)),
      },
    });
  });

  // Create SSH iPhone client
  router.post('/reseller/clients', deps.requireAuth, requireIphoneAccess, async (req, res) => {
    const st = loadStore();
    const session = (req as any).session;
    const login = sanitizeLogin(session.login);
    const cfg = getEffectivePanelConfig(st);
    if (!cfg.configured) {
      return res.status(503).json({ error: 'Le serveur panel externe n’est pas encore configuré par l’administrateur.' });
    }

    const body = req.body || {};
    const templateId = String(body.template_id || '').trim();
    const tpl = st.templates[templateId];
    if (!tpl || !tpl.enabled) {
      return res.status(400).json({ error: 'Veuillez sélectionner un modèle de configuration iPhone valide.' });
    }

    const displayName = String(body.display_name || body.name || '').trim().slice(0, 60);
    if (!displayName) {
      return res.status(400).json({ error: 'Veuillez saisir le nom du client.' });
    }
    const phone = sanitizePhone(body.phone);
    const note = String(body.note || '').trim().slice(0, 240);

    const quotaGb = roundGb(Number(body.quota_gb));
    if (!Number.isFinite(quotaGb) || quotaGb < 0.5 || quotaGb > 5000) {
      return res.status(400).json({ error: 'Le quota doit être compris entre 0.5 Go et 5000 Go.' });
    }

    const durationDays = Math.round(Number(body.duration_days || 30));
    if (!Number.isFinite(durationDays) || durationDays < 1 || durationDays > 365) {
      return res.status(400).json({ error: 'La durée doit être comprise entre 1 et 365 jours.' });
    }

    const maxLogin = Math.round(Number(body.max_login || 1));
    if (!Number.isFinite(maxLogin) || maxLogin < 1 || maxLogin > 20) {
      return res.status(400).json({ error: 'Le nombre de sessions simultanées doit être compris entre 1 et 20.' });
    }

    if (!session.isSuperAdmin) {
      const stats = getResellerStats(st, login);
      if (stats.available_gb + 0.001 < quotaGb) {
        return res.status(400).json({
          error: `Solde insuffisant : vous disposez de ${stats.available_gb} Go et ce client nécessite ${quotaGb} Go.`,
        });
      }
    }

    const requestedUser = typeof body.username === 'string' && body.username.trim() ? sanitizeUsername(body.username) : '';
    const username = requestedUser.length >= 3 ? requestedUser : generateClientUsername(displayName);
    if (!/^[a-z0-9][a-z0-9._-]{2,27}$/.test(username)) {
      return res.status(400).json({ error: 'Nom d’utilisateur SSH invalide (3 à 28 caractères alphanumériques).' });
    }

    const password =
      typeof body.password === 'string' && body.password.trim().length >= 6
        ? body.password.trim().slice(0, 48)
        : generateClientPassword();

    const expireDateIso = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString();
    let expireDate = expireDateIso;
    const trafficLimitBytes = Math.round(quotaGb * GB_BYTES);

    try {
      const created: any = await panelRequest(st, 'POST', '/api/ssh/accounts', {
        username,
        password,
        method: tpl.panel_method || cfg.defaultMethod || 'SSH WS',
        trafficLimitBytes,
        maxLogin,
        durationDays,
        expireDate: expireDateIso,
        remark: `[${login}] ${displayName}`,
      });
      invalidateRemoteCache();

      let remoteNorm = normalizeRemoteAccount(created?.account || created?.data || created);
      const requestedExpiry = Date.parse(expireDateIso);
      const returnedExpiry = remoteNorm.expireDate ? Date.parse(remoteNorm.expireDate) : NaN;
      if (!Number.isFinite(returnedExpiry) || Math.abs(returnedExpiry - requestedExpiry) > 60_000) {
        if (!remoteNorm.id) {
          throw new Error(`Le panel n’a pas confirmé la durée de ${durationDays} jours et n’a fourni aucun identifiant pour la corriger.`);
        }
        try {
          const renewed: any = await panelRequest(
            st,
            'POST',
            `/api/ssh/accounts/${encodeURIComponent(remoteNorm.id)}/renew`,
            {
              addDurationDays: durationDays,
              expireDate: expireDateIso,
              status: 'active',
              enabled: true,
              resetTraffic: false,
            }
          );
          const renewedData = renewed?.account || renewed?.data || renewed;
          expireDate = renewedData?.expireDate || expireDateIso;
          remoteNorm = {
            ...remoteNorm,
            expireDate,
            durationDays: Number(renewedData?.durationDays) || durationDays,
          };
          const correctedExpiry = Date.parse(expireDate);
          if (!Number.isFinite(correctedExpiry) || Math.abs(correctedExpiry - requestedExpiry) > 60_000) {
            throw new Error('La date d’expiration renvoyée par le panel ne correspond toujours pas à la durée demandée.');
          }
        } catch (durationError: any) {
          try {
            await panelRequest(st, 'DELETE', `/api/ssh/accounts/${encodeURIComponent(remoteNorm.id)}`);
          } catch (cleanupError) {
            console.error('[iphone-npv] Failed to remove client with incorrect duration:', cleanupError);
          }
          throw new Error(
            `Le panel n’a pas appliqué les ${durationDays} jours demandés. La création a été annulée : ${durationError?.message || 'durée non confirmée'}.`
          );
        }
      } else {
        expireDate = remoteNorm.expireDate || expireDateIso;
      }

      const now = Math.floor(Date.now() / 1000);
      const clientId = `iph_c_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;

      const clientRec: IphoneClientRecord = {
        id: clientId,
        reseller_login: login,
        panel_owner_login: panelRequestContext.getStore()?.ownerLogin || null,
        template_id: tpl.id,
        template_name: tpl.name,
        display_name: displayName,
        phone,
        note,
        public_token: generatePublicToken(),
        assigned_cloudfront_host: pickRandomCloudfrontHost(tpl.cloudfront_hosts),
        remote_id: remoteNorm.id || '',
        username: remoteNorm.username || username,
        password,
        quota_gb: quotaGb,
        duration_days: durationDays,
        max_login: maxLogin,
        expire_date: expireDate,
        enabled: remoteNorm.enabled !== false,
        status: remoteNorm.status || 'active',
        last_used_bytes: 0,
        last_online_sessions: 0,
        last_connection_at: null,
        ips: [],
        last_synced_at: now,
        created_at: now,
        updated_at: now,
      };
      st.clients[clientId] = clientRec;

      if (!session.isSuperAdmin && st.resellers[login]) {
        st.resellers[login].allocated_gb = roundGb((st.resellers[login].allocated_gb || 0) + quotaGb);
        st.resellers[login].updated_at = now;
        const availAfter = Math.max(0, roundGb(st.resellers[login].credited_gb - st.resellers[login].allocated_gb));
        appendLedger(st, {
          reseller_login: login,
          type: 'client_create',
          delta_gb: -quotaGb,
          balance_after_gb: availAfter,
          note: `Création client ${displayName} (${username}) · ${durationDays}j · ${maxLogin} session(s)`,
          actor: login,
          client_id: clientId,
          client_username: username,
        });
      }
      saveStore(st);

      return res.status(201).json({
        ok: true,
        client: serializeClient(st, clientRec, remoteNorm),
      });
    } catch (err: any) {
      return res.status(err?.status && err.status >= 400 && err.status < 500 ? err.status : 502).json({
        error: err?.message || 'Erreur lors de la création du compte SSH sur le panel externe.',
      });
    }
  });

  router.post('/reseller/clients/:id/toggle', deps.requireAuth, requireIphoneAccess, async (req, res) => {
    const st = loadStore();
    const session = (req as any).session;
    const client = resolveOwnedClient(st, String(req.params.id || ''), session);
    if (!client) return res.status(404).json({ error: 'Client iPhone introuvable.' });
    if (!client.remote_id) return res.status(400).json({ error: 'Identifiant distant introuvable sur le panel.' });

    try {
      const resp: any = await panelRequest(st, 'PUT', `/api/ssh/accounts/${encodeURIComponent(client.remote_id)}/toggle`);
      invalidateRemoteCache();
      client.enabled = typeof resp?.enabled === 'boolean' ? resp.enabled : !client.enabled;
      client.status = client.enabled ? 'active' : 'disabled';
      client.updated_at = Math.floor(Date.now() / 1000);
      saveStore(st);
      return res.json({ ok: true, client: serializeClient(st, client) });
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Impossible de modifier le statut sur le panel.' });
    }
  });

  router.post('/reseller/clients/:id/kick', deps.requireAuth, requireIphoneAccess, async (req, res) => {
    const st = loadStore();
    const session = (req as any).session;
    const client = resolveOwnedClient(st, String(req.params.id || ''), session);
    if (!client) return res.status(404).json({ error: 'Client iPhone introuvable.' });
    if (!client.remote_id) return res.status(400).json({ error: 'Identifiant distant introuvable sur le panel.' });

    try {
      const resp: any = await panelRequest(st, 'POST', `/api/ssh/accounts/${encodeURIComponent(client.remote_id)}/kick`);
      invalidateRemoteCache();
      client.last_online_sessions = 0;
      client.updated_at = Math.floor(Date.now() / 1000);
      saveStore(st);
      return res.json({ ok: true, killed: Number(resp?.killed || 0) });
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Impossible de déconnecter les sessions.' });
    }
  });

  router.post('/reseller/clients/:id/password', deps.requireAuth, requireIphoneAccess, async (req, res) => {
    const st = loadStore();
    const session = (req as any).session;
    const client = resolveOwnedClient(st, String(req.params.id || ''), session);
    if (!client) return res.status(404).json({ error: 'Client iPhone introuvable.' });
    if (!client.remote_id) return res.status(400).json({ error: 'Identifiant distant introuvable sur le panel.' });

    const regenerate = Boolean(req.body?.regenerate);
    const nextPassword = regenerate
      ? generateClientPassword()
      : String(req.body?.password || '').trim().slice(0, 48);

    if (!regenerate && nextPassword.length < 6) {
      return res.status(400).json({ error: 'Le mot de passe SSH doit contenir au moins 6 caractères.' });
    }

    try {
      await panelRequest(st, 'PUT', `/api/ssh/accounts/${encodeURIComponent(client.remote_id)}`, {
        username: client.username,
        password: nextPassword,
        trafficLimitBytes: Math.round(client.quota_gb * GB_BYTES),
        maxLogin: client.max_login,
        remark: `[${client.reseller_login}] ${client.display_name}`,
      });
      invalidateRemoteCache();
      client.password = nextPassword;
      client.updated_at = Math.floor(Date.now() / 1000);
      saveStore(st);
      return res.json({ ok: true, client: serializeClient(st, client) });
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Impossible de modifier le mot de passe sur le serveur.' });
    }
  });

  router.post('/reseller/clients/:id/regenerate-token', deps.requireAuth, requireIphoneAccess, (req, res) => {
    const st = loadStore();
    const session = (req as any).session;
    const client = resolveOwnedClient(st, String(req.params.id || ''), session);
    if (!client) return res.status(404).json({ error: 'Client iPhone introuvable.' });
    client.public_token = generatePublicToken();
    client.updated_at = Math.floor(Date.now() / 1000);
    saveStore(st);
    return res.json({ ok: true, client: serializeClient(st, client) });
  });

  router.put('/reseller/clients/:id', deps.requireAuth, requireIphoneAccess, async (req, res) => {
    const st = loadStore();
    const session = (req as any).session;
    const client = resolveOwnedClient(st, String(req.params.id || ''), session);
    if (!client) return res.status(404).json({ error: 'Client iPhone introuvable.' });
    if (!client.remote_id) return res.status(400).json({ error: 'Identifiant distant introuvable sur le panel.' });

    const body = req.body || {};
    const addGb = body.add_gb !== undefined ? roundGb(Number(body.add_gb)) : 0;
    const addDays = body.add_days !== undefined ? Math.round(Number(body.add_days)) : 0;
    const nextMaxLogin = body.max_login !== undefined ? Math.round(Number(body.max_login)) : client.max_login;
    const nextDisplayName =
      typeof body.display_name === 'string' && body.display_name.trim()
        ? body.display_name.trim().slice(0, 60)
        : client.display_name;
    const nextTemplateId = typeof body.template_id === 'string' && body.template_id.trim() ? body.template_id.trim() : client.template_id;
    const nextPhone = body.phone !== undefined ? sanitizePhone(body.phone) : client.phone || '';
    const nextNote = body.note !== undefined ? String(body.note || '').trim().slice(0, 240) : client.note || '';
    const requestedPassword =
      typeof body.password === 'string' && body.password.trim().length > 0 ? body.password.trim().slice(0, 48) : null;

    if (!Number.isFinite(addGb) || addGb < 0 || addGb > 5000) {
      return res.status(400).json({ error: 'Quantité de Go à ajouter invalide.' });
    }
    if (!Number.isFinite(addDays) || addDays < 0 || addDays > 365) {
      return res.status(400).json({ error: 'Durée à ajouter invalide (0 à 365 jours).' });
    }
    if (!Number.isFinite(nextMaxLogin) || nextMaxLogin < 1 || nextMaxLogin > 20) {
      return res.status(400).json({ error: 'Nombre de sessions simultanées invalide (1 à 20).' });
    }
    if (nextTemplateId !== client.template_id && (!st.templates[nextTemplateId] || !st.templates[nextTemplateId].enabled)) {
      return res.status(400).json({ error: 'Modèle sélectionné invalide.' });
    }
    if (requestedPassword !== null && requestedPassword.length < 6) {
      return res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 6 caractères.' });
    }

    const ownerLogin = client.reseller_login;
    if (addGb > 0 && !session.isSuperAdmin) {
      const stats = getResellerStats(st, ownerLogin);
      if (stats.available_gb + 0.001 < addGb) {
        return res.status(400).json({
          error: `Solde insuffisant : ${stats.available_gb} Go disponibles pour ajouter ${addGb} Go.`,
        });
      }
    }

    const nextQuotaGb = roundGb(client.quota_gb + addGb);
    try {
      const remoteUpdatePayload: any = {
        username: client.username,
        trafficLimitBytes: Math.round(nextQuotaGb * GB_BYTES),
        maxLogin: nextMaxLogin,
        remark: `[${ownerLogin}] ${nextDisplayName}`,
      };
      if (requestedPassword !== null) {
        remoteUpdatePayload.password = requestedPassword;
      }
      await panelRequest(st, 'PUT', `/api/ssh/accounts/${encodeURIComponent(client.remote_id)}`, remoteUpdatePayload);

      let nextExpireDate = client.expire_date;
      if (addDays > 0) {
        const baseMs = client.expire_date && Date.parse(client.expire_date) > Date.now() ? Date.parse(client.expire_date) : Date.now();
        const computedExpire = new Date(baseMs + addDays * 24 * 60 * 60 * 1000).toISOString();
        const renewResp: any = await panelRequest(st, 'POST', `/api/ssh/accounts/${encodeURIComponent(client.remote_id)}/renew`, {
          addDurationDays: addDays,
          expireDate: computedExpire,
          status: 'active',
          enabled: true,
          resetTraffic: false,
        });
        nextExpireDate = renewResp?.expireDate || computedExpire;
        client.enabled = true;
        client.status = 'active';
      }

      invalidateRemoteCache();
      const now = Math.floor(Date.now() / 1000);
      client.quota_gb = nextQuotaGb;
      client.max_login = nextMaxLogin;
      client.display_name = nextDisplayName;
      client.phone = nextPhone;
      client.note = nextNote;
      if (requestedPassword !== null) client.password = requestedPassword;
      client.template_id = nextTemplateId;
      client.template_name = st.templates[nextTemplateId]?.name || client.template_name;
      client.expire_date = nextExpireDate;
      client.duration_days = client.duration_days + addDays;
      client.updated_at = now;

      if (addGb > 0 && !session.isSuperAdmin && st.resellers[ownerLogin]) {
        st.resellers[ownerLogin].allocated_gb = roundGb((st.resellers[ownerLogin].allocated_gb || 0) + addGb);
        st.resellers[ownerLogin].updated_at = now;
        const availAfter = Math.max(0, roundGb(st.resellers[ownerLogin].credited_gb - st.resellers[ownerLogin].allocated_gb));
        appendLedger(st, {
          reseller_login: ownerLogin,
          type: 'client_add_gb',
          delta_gb: -addGb,
          balance_after_gb: availAfter,
          note: `Ajout +${addGb} Go au client ${client.display_name} (${client.username})`,
          actor: session.login,
          client_id: client.id,
          client_username: client.username,
        });
      }
      saveStore(st);
      return res.json({ ok: true, client: serializeClient(st, client) });
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Erreur lors de la mise à jour du client sur le panel.' });
    }
  });

  router.post('/reseller/clients/:id/reset-traffic', deps.requireAuth, requireIphoneAccess, async (req, res) => {
    const st = loadStore();
    const session = (req as any).session;
    const client = resolveOwnedClient(st, String(req.params.id || ''), session);
    if (!client) return res.status(404).json({ error: 'Client iPhone introuvable.' });
    if (!client.remote_id) return res.status(400).json({ error: 'Identifiant distant introuvable sur le panel.' });

    let usedGb = roundGb((client.last_used_bytes || 0) / GB_BYTES);
    try {
      const remotes = await fetchRemoteAccounts(st, true);
      const match = remotes.find((r) => r.id === client.remote_id || r.username.toLowerCase() === client.username.toLowerCase());
      if (match) {
        usedGb = roundGb(match.trafficUsedBytes / GB_BYTES);
      }
    } catch {
      // fallback
    }

    const ownerLogin = client.reseller_login;
    if (usedGb > 0 && !session.isSuperAdmin) {
      const stats = getResellerStats(st, ownerLogin);
      if (stats.available_gb + 0.001 < usedGb) {
        return res.status(400).json({
          error: `Solde insuffisant pour réinitialiser (${usedGb} Go déjà consommés à couvrir, ${stats.available_gb} Go disponibles).`,
        });
      }
    }

    try {
      await panelRequest(st, 'POST', `/api/ssh/accounts/${encodeURIComponent(client.remote_id)}/reset-traffic`);
      invalidateRemoteCache();
      const now = Math.floor(Date.now() / 1000);
      client.last_used_bytes = 0;
      client.updated_at = now;

      if (usedGb > 0 && !session.isSuperAdmin && st.resellers[ownerLogin]) {
        st.resellers[ownerLogin].allocated_gb = roundGb((st.resellers[ownerLogin].allocated_gb || 0) + usedGb);
        st.resellers[ownerLogin].updated_at = now;
        const availAfter = Math.max(0, roundGb(st.resellers[ownerLogin].credited_gb - st.resellers[ownerLogin].allocated_gb));
        appendLedger(st, {
          reseller_login: ownerLogin,
          type: 'client_reset_traffic',
          delta_gb: -usedGb,
          balance_after_gb: availAfter,
          note: `Remise à zéro trafic (${usedGb} Go consommés) · ${client.display_name}`,
          actor: session.login,
          client_id: client.id,
          client_username: client.username,
        });
      }
      saveStore(st);
      return res.json({ ok: true, client: serializeClient(st, client) });
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Impossible de réinitialiser le trafic sur le panel.' });
    }
  });

  // Delete single client
  router.delete('/reseller/clients/:id', deps.requireAuth, requireIphoneAccess, async (req, res) => {
    const st = loadStore();
    const session = (req as any).session;
    const client = resolveOwnedClient(st, String(req.params.id || ''), session);
    if (!client) return res.status(404).json({ error: 'Client iPhone introuvable.' });

    let usedBytes = client.last_used_bytes || 0;
    if (client.remote_id) {
      try {
        const remotes = await fetchRemoteAccounts(st, true);
        const match = remotes.find((r) => r.id === client.remote_id || r.username.toLowerCase() === client.username.toLowerCase());
        if (match) usedBytes = match.trafficUsedBytes;
      } catch {
        // fallback
      }
      try {
        await panelRequest(st, 'DELETE', `/api/ssh/accounts/${encodeURIComponent(client.remote_id)}`);
      } catch (err: any) {
        if (err?.status !== 404) {
          return res.status(502).json({ error: err?.message || 'Impossible de supprimer le compte sur le panel externe.' });
        }
      }
      invalidateRemoteCache();
    }

    const ownerLogin = client.reseller_login;
    const usedGb = roundGb(usedBytes / GB_BYTES);
    const remainingGb = Math.max(0, roundGb(client.quota_gb - usedGb));
    const policy: RefundPolicy = getCurrentPanelConfig(st).refund_policy || 'remaining';
    let refundedGb = 0;

    if (st.resellers[ownerLogin]) {
      if (session.isSuperAdmin || policy === 'remaining') {
        refundedGb = remainingGb;
      } else if (policy === 'unused_only' && usedBytes < 50 * MB_BYTES) {
        refundedGb = client.quota_gb;
      }
      if (refundedGb > 0) {
        const now = Math.floor(Date.now() / 1000);
        st.resellers[ownerLogin].allocated_gb = Math.max(0, roundGb((st.resellers[ownerLogin].allocated_gb || 0) - refundedGb));
        st.resellers[ownerLogin].updated_at = now;
        const availAfter = Math.max(0, roundGb(st.resellers[ownerLogin].credited_gb - st.resellers[ownerLogin].allocated_gb));
        appendLedger(st, {
          reseller_login: ownerLogin,
          type: 'client_delete_refund',
          delta_gb: refundedGb,
          balance_after_gb: availAfter,
          note: `${session.isSuperAdmin ? 'Récupération admin' : 'Recrédit'} de ${refundedGb} Go non consommés après suppression de ${client.display_name} (${client.username})`,
          actor: session.login,
          client_id: client.id,
          client_username: client.username,
        });
      }
    }

    delete st.clients[client.id];
    saveStore(st);
    return res.json({ ok: true, refunded_gb: refundedGb });
  });

  // Batch client actions (enable | disable | kick | extend_days | delete)
  router.post('/reseller/clients/batch', deps.requireAuth, requireIphoneAccess, async (req, res) => {
    const st = loadStore();
    const session = (req as any).session;
    const action = String(req.body?.action || '').trim();
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).slice(0, 50) : [];
    const extendDays = Math.round(Number(req.body?.days || 0));

    if (!['enable', 'disable', 'kick', 'extend_days', 'delete'].includes(action)) {
      return res.status(400).json({ error: 'Action groupée invalide.' });
    }
    if (!ids.length) {
      return res.status(400).json({ error: 'Sélectionnez au moins un client.' });
    }
    if (action === 'extend_days' && (!Number.isFinite(extendDays) || extendDays < 1 || extendDays > 365)) {
      return res.status(400).json({ error: 'Durée d’extension invalide (1 à 365 jours).' });
    }

    let remotes: RemoteSshAccount[] = [];
    if (action === 'delete') {
      try {
        remotes = await fetchRemoteAccounts(st, true);
      } catch {
        // fallback to synced data
      }
    }
    const remoteById = new Map(remotes.map((r) => [r.id, r]));
    const remoteByUser = new Map(remotes.map((r) => [r.username.toLowerCase(), r]));

    let processed = 0;
    let failed = 0;
    let totalRefundedGb = 0;
    const now = Math.floor(Date.now() / 1000);
    const policy: RefundPolicy = getCurrentPanelConfig(st).refund_policy || 'remaining';

    for (const id of ids) {
      const client = resolveOwnedClient(st, id, session);
      if (!client) {
        failed += 1;
        continue;
      }
      try {
        if (action === 'enable' || action === 'disable') {
          if (!client.remote_id) throw new Error('No remote_id');
          const desired = action === 'enable';
          if (client.enabled !== desired) {
            await panelRequest(st, 'PUT', `/api/ssh/accounts/${encodeURIComponent(client.remote_id)}/toggle`);
            client.enabled = desired;
            client.status = desired ? 'active' : 'disabled';
            client.updated_at = now;
          }
          processed += 1;
        } else if (action === 'kick') {
          if (!client.remote_id) throw new Error('No remote_id');
          await panelRequest(st, 'POST', `/api/ssh/accounts/${encodeURIComponent(client.remote_id)}/kick`);
          client.last_online_sessions = 0;
          client.updated_at = now;
          processed += 1;
        } else if (action === 'extend_days') {
          if (!client.remote_id) throw new Error('No remote_id');
          const baseMs =
            client.expire_date && Date.parse(client.expire_date) > Date.now() ? Date.parse(client.expire_date) : Date.now();
          const computedExpire = new Date(baseMs + extendDays * 24 * 60 * 60 * 1000).toISOString();
          const renewResp: any = await panelRequest(st, 'POST', `/api/ssh/accounts/${encodeURIComponent(client.remote_id)}/renew`, {
            addDurationDays: extendDays,
            expireDate: computedExpire,
            status: 'active',
            enabled: true,
            resetTraffic: false,
          });
          client.expire_date = renewResp?.expireDate || computedExpire;
          client.duration_days += extendDays;
          client.enabled = true;
          client.status = 'active';
          client.updated_at = now;
          processed += 1;
        } else if (action === 'delete') {
          const match = remoteById.get(client.remote_id) || remoteByUser.get(client.username.toLowerCase());
          const usedBytes = match ? match.trafficUsedBytes : client.last_used_bytes || 0;
          if (client.remote_id) {
            try {
              await panelRequest(st, 'DELETE', `/api/ssh/accounts/${encodeURIComponent(client.remote_id)}`);
            } catch (err: any) {
              if (err?.status !== 404) throw err;
            }
          }
          const ownerLogin = client.reseller_login;
          const usedGb = roundGb(usedBytes / GB_BYTES);
          const remainingGb = Math.max(0, roundGb(client.quota_gb - usedGb));
          let refundedGb = 0;
          if (st.resellers[ownerLogin]) {
            if (session.isSuperAdmin || policy === 'remaining') refundedGb = remainingGb;
            else if (policy === 'unused_only' && usedBytes < 50 * MB_BYTES) refundedGb = client.quota_gb;
            if (refundedGb > 0) {
              totalRefundedGb = roundGb(totalRefundedGb + refundedGb);
              st.resellers[ownerLogin].allocated_gb = Math.max(0, roundGb((st.resellers[ownerLogin].allocated_gb || 0) - refundedGb));
              st.resellers[ownerLogin].updated_at = now;
              const availAfter = Math.max(0, roundGb(st.resellers[ownerLogin].credited_gb - st.resellers[ownerLogin].allocated_gb));
              appendLedger(st, {
                reseller_login: ownerLogin,
                type: 'client_delete_refund',
                delta_gb: refundedGb,
                balance_after_gb: availAfter,
                note: `Suppression groupée · ${session.isSuperAdmin ? 'récupération admin' : 'recrédit'} de ${refundedGb} Go pour ${client.display_name} (${client.username})`,
                actor: session.login,
                client_id: client.id,
                client_username: client.username,
              });
            }
          }
          delete st.clients[client.id];
          processed += 1;
        }
      } catch {
        failed += 1;
      }
    }

    invalidateRemoteCache();
    saveStore(st);
    return res.json({
      ok: true,
      processed,
      failed,
      refunded_gb: totalRefundedGb,
    });
  });

  // Reseller CSV exports
  router.get('/reseller/export/clients.csv', deps.requireAuth, requireIphoneAccess, (req, res) => {
    const st = loadStore();
    const session = (req as any).session;
    const login = sanitizeLogin(session.login);
    const list = Object.values(st.clients)
      .filter((c) => c.reseller_login === login)
      .sort((a, b) => b.created_at - a.created_at)
      .map((c) => serializeClient(st, c));

    const csv = buildCsv(
      [
        'Nom client',
        'Téléphone',
        'Modèle',
        'Opérateur',
        'Utilisateur SSH',
        'Mot de passe SSH',
        'Statut',
        'Quota (Go)',
        'Utilisé (Go)',
        'Restant (Go)',
        'Sessions max',
        'Expiration',
        'Note',
      ],
      list.map((c) => [
        c.display_name,
        c.phone,
        c.template_name,
        c.operator,
        c.username,
        c.password,
        c.is_expired ? 'Expiré' : c.enabled ? 'Actif' : 'Suspendu',
        c.quota_gb,
        c.used_gb,
        c.remaining_gb,
        c.max_login,
        c.expire_date ? c.expire_date.slice(0, 10) : '',
        c.note,
      ])
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="iphone-clients-${login}.csv"`);
    return res.send(csv);
  });

  router.get('/reseller/export/ledger.csv', deps.requireAuth, requireIphoneAccess, (req, res) => {
    const st = loadStore();
    const session = (req as any).session;
    const login = sanitizeLogin(session.login);
    const list = st.ledger.filter((tx) => tx.reseller_login === login);
    const csv = buildCsv(
      ['Date UTC', 'Type', 'Variation (Go)', 'Solde après (Go)', 'Acteur', 'Client SSH', 'Note'],
      list.map((tx) => [
        new Date(tx.created_at * 1000).toISOString(),
        tx.type,
        tx.delta_gb,
        tx.balance_after_gb,
        tx.actor,
        tx.client_username || '',
        tx.note,
      ])
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="iphone-historique-${login}.csv"`);
    return res.send(csv);
  });

  return {
    router,
    getPortalMeSummary,
  };
}
