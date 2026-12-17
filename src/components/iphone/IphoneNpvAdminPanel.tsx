import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Check,
  CheckSquare,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  History,
  KeyRound,
  Layers,
  Link2,
  Lock,
  Pause,
  Phone,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Smartphone,
  Square,
  Trash2,
  Upload,
  UserX,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import type { Lang } from '../../types';
import { IphoneUsageMeter } from './IphoneUsageMeter';
import {
  IphoneNpvResellerPanel,
  type IphoneClientItem,
  type IphoneInsights,
  type IphoneLedgerItem,
  type IphonePackagePreset,
  type LockedNpvtMeta,
} from './IphoneNpvResellerPanel';

interface NpvProtocolFields {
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

interface AdminTemplate {
  id: string;
  name: string;
  operator: string;
  description: string;
  panel_method: string;
  enabled: boolean;
  protocol: NpvProtocolFields;
  locked_npvt?: LockedNpvtMeta | null;
  cloudfront_hosts?: string[];
  clients_count?: number;
  created_at: number;
  updated_at: number;
}

interface AdminResellerRow {
  login: string;
  name: string;
  portal_enabled: boolean;
  account_kind?: 'api_partner' | 'distributor' | 'reseller';
  tenant_id?: string;
  parent_tenant_id?: string;
  parent_name?: string;
  parent_login?: string;
  enabled: boolean;
  vendor_panel_enabled?: boolean;
  vendor_panel_configured?: boolean;
  credited_gb: number;
  allocated_gb: number;
  available_gb: number;
  delegated_gb_total?: number;
  consumed_gb: number;
  clients_count: number;
  active_clients_count: number;
  online_sessions: number;
  note: string;
}

interface AdminOverviewData {
  panel: {
    panel_url: string;
    panel_username: string;
    has_password: boolean;
    has_token: boolean;
    configured: boolean;
    default_panel_method: string;
    refund_policy: 'remaining' | 'unused_only' | 'none';
    connected: boolean;
    error: string | null;
    latency_ms?: number | null;
    capabilities?: {
      username: string;
      role: string;
      allowed_protocols: string[];
      allowed_nodes: string[];
      max_subscriptions_limit: number;
    } | null;
  };
  totals: {
    enabled_resellers: number;
    api_partners_enabled?: number;
    distributors_enabled?: number;
    resellers_enabled?: number;
    total_credited_gb: number;
    total_available_gb: number;
    total_clients: number;
    active_clients: number;
    online_sessions: number;
    total_consumed_gb: number;
    remote_accounts_count: number;
    orphan_remote_count?: number;
    expiring_soon_count?: number;
    high_usage_count?: number;
    online_clients_count?: number;
    expired_count?: number;
    suspended_count?: number;
    template_breakdown?: IphoneInsights['template_breakdown'];
  };
  top_resellers?: AdminResellerRow[];
  templates: AdminTemplate[];
  packages?: IphonePackagePreset[];
  resellers: AdminResellerRow[];
  clients: IphoneClientItem[];
  ledger: IphoneLedgerItem[];
}

interface PanelMigrationItem {
  id?: string;
  username: string;
  display_name: string;
  quota_gb: number;
  expire_date: string | null;
  status: string;
  message: string;
}

interface PanelMigrationPreview {
  preview_id: string;
  source_panel: string;
  destination_panel: string;
  source_accounts: number;
  destination_accounts: number;
  status_counts: Record<string, number>;
  usage_warning: string;
  items: PanelMigrationItem[];
}

interface PanelMigrationRun {
  ok: boolean;
  migrated: number;
  skipped: number;
  failed: number;
  done: boolean;
  next_cursor: string | null;
  usage_warning: string;
  items: Array<{ username: string; status: string; message: string }>;
}

interface ClientPurgePreview {
  dry_run: true;
  preview_id: string;
  client_count: number;
  linked_remote_accounts: number;
  vendor_panel_accounts: number;
  missing_remote_ids: number;
  preserves: {
    reseller_and_distributor_accounts: boolean;
    balances: boolean;
    ledger: boolean;
    panel_settings_and_credentials: boolean;
    packages_and_templates: boolean;
  };
}

interface ClientPurgeRun {
  ok: boolean;
  deleted_records: number;
  deleted_remote_accounts: number;
  failed: number;
  remaining_clients: number;
  items: Array<{ username: string; status: 'deleted' | 'failed'; message: string }>;
}

interface ResellerQuotaResetPreview {
  dry_run: true;
  preview_id: string;
  reseller_count: number;
  accounts_to_reset: number;
  already_zero: number;
  inconsistent_accounts: number;
  invalid_accounts: number;
  available_gb_to_reset: number;
  warning: string;
  accounts: Array<{
    login: string;
    account_kind: string;
    credited_gb: number | null;
    allocated_gb: number | null;
    available_gb: number;
    action: 'reset' | 'already_zero' | 'blocked';
    inconsistent: boolean;
  }>;
  rollback_backups: Array<{
    backup_id: string;
    created_at: number;
    accounts_count: number;
    available_gb_before: number;
  }>;
}

interface ResellerQuotaResetRun {
  ok: boolean;
  reset_accounts: number;
  already_zero: number;
  inconsistent_accounts: number;
  invalid_accounts: number;
  available_gb_zeroed: number;
  backup_id: string | null;
  ledger_changed: false;
}

interface Props {
  lang: Lang;
  onNotice?: (text: string, type?: 'ok' | 'err') => void;
  onUnauthorized?: () => void;
}

const EMPTY_PROTOCOL: NpvProtocolFields = {
  sshConfigType: 'SSH-Payload',
  remarks: '',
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

function formatGb(val: number): string {
  const n = Number(val || 0);
  if (Math.abs(n) < 0.01) return '0 Go';
  return `${Number.isInteger(n) ? n : n.toFixed(2).replace(/\.?0+$/, '')} Go`;
}

function formatUsage(usedGb: number, usedMb: number): string {
  if (usedGb < 1 && usedMb > 0) return `${usedMb.toFixed(1).replace(/\.0$/, '')} Mo`;
  return formatGb(usedGb);
}

function formatDateTime(ts: number | string | null | undefined, lang: Lang): string {
  if (!ts) return '—';
  const d = typeof ts === 'number' ? new Date(ts * 1000) : new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDateShort(tsOrIso: number | string | null | undefined, lang: Lang): string {
  if (!tsOrIso) return '—';
  const d = typeof tsOrIso === 'number' ? new Date(tsOrIso * 1000) : new Date(tsOrIso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatBytes(bytes: number): string {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} o`;
  return `${(n / 1024).toFixed(1).replace(/\.0$/, '')} Ko`;
}

export function IphoneNpvAdminPanel({ lang, onNotice, onUnauthorized }: Props) {
  const t = (fr: string, en: string) => (lang === 'fr' ? fr : en);

  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [subTab, setSubTab] = useState<'overview' | 'resellers' | 'templates' | 'clients' | 'ledger' | 'panel'>('overview');
  const [localNotice, setLocalNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Account search, filters, GB modal & note modal
  const [resellerSearch, setResellerSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'api_partner' | 'distributor' | 'reseller'>('all');
  const [accessFilter, setAccessFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [gbModal, setGbModal] = useState<{ login: string; name: string; available: number } | null>(null);
  const [gbForm, setGbForm] = useState({ mode: 'credit' as 'credit' | 'debit', gb: 50, note: '', auto_enable: true });
  const [gbError, setGbError] = useState<string | null>(null);
  const [savingGb, setSavingGb] = useState(false);

  const [noteModal, setNoteModal] = useState<{ login: string; name: string; note: string } | null>(null);
  const [savingNote, setSavingNote] = useState(false);

  // Template modal & actions
  const [tplModal, setTplModal] = useState<{
    id: string | null;
    name: string;
    operator: string;
    description: string;
    panel_method: string;
    enabled: boolean;
    protocol: NpvProtocolFields;
    locked_npvt?: LockedNpvtMeta | null;
    cloudfront_hosts?: string[];
  } | null>(null);
  const [tplError, setTplError] = useState<string | null>(null);
  const [importLink, setImportLink] = useState('');
  const [decodingLink, setDecodingLink] = useState(false);
  const [savingTpl, setSavingTpl] = useState(false);
  const [pendingNpvtFile, setPendingNpvtFile] = useState<File | null>(null);
  const [pendingHideLink, setPendingHideLink] = useState(true);
  const [busyNpvtTplId, setBusyNpvtTplId] = useState<string | null>(null);

  // Package presets modal
  const [pkgModal, setPkgModal] = useState<{
    id: string | null;
    name: string;
    operator: string;
    template_id: string;
    quota_gb: number;
    duration_days: number;
    max_login: number;
    suggested_price_fcfa: number;
    note: string;
    enabled: boolean;
  } | null>(null);
  const [pkgError, setPkgError] = useState<string | null>(null);
  const [savingPkg, setSavingPkg] = useState(false);

  // Panel settings form
  const [panelForm, setPanelForm] = useState({
    panel_url: 'https://abessserveur.pagnol.xyz/jPqnSEF8a5n',
    panel_username: '',
    panel_password: '',
    panel_token: '',
    default_panel_method: 'SSH WS',
    refund_policy: 'remaining' as 'remaining' | 'unused_only' | 'none',
  });
  const [panelError, setPanelError] = useState<string | null>(null);
  const [savingPanel, setSavingPanel] = useState(false);
  const [testingPanel, setTestingPanel] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [migrationPreview, setMigrationPreview] = useState<PanelMigrationPreview | null>(null);
  const [migrationResult, setMigrationResult] = useState<PanelMigrationRun | null>(null);
  const [migrationError, setMigrationError] = useState<string | null>(null);
  const [loadingMigrationPreview, setLoadingMigrationPreview] = useState(false);
  const [runningMigration, setRunningMigration] = useState(false);
  const [clientPurgePreview, setClientPurgePreview] = useState<ClientPurgePreview | null>(null);
  const [clientPurgeResult, setClientPurgeResult] = useState<ClientPurgeRun | null>(null);
  const [clientPurgeError, setClientPurgeError] = useState<string | null>(null);
  const [clientPurgeConfirmation, setClientPurgeConfirmation] = useState('');
  const [loadingClientPurgePreview, setLoadingClientPurgePreview] = useState(false);
  const [runningClientPurge, setRunningClientPurge] = useState(false);
  const [showClientPurgeConfirmation, setShowClientPurgeConfirmation] = useState(false);
  const [resellerQuotaResetPreview, setResellerQuotaResetPreview] = useState<ResellerQuotaResetPreview | null>(null);
  const [resellerQuotaResetResult, setResellerQuotaResetResult] = useState<ResellerQuotaResetRun | null>(null);
  const [resellerQuotaResetError, setResellerQuotaResetError] = useState<string | null>(null);
  const [resellerQuotaResetConfirmation, setResellerQuotaResetConfirmation] = useState('');
  const [resellerQuotaResetDialog, setResellerQuotaResetDialog] = useState<{ mode: 'reset' | 'rollback'; backupId?: string } | null>(null);
  const [loadingResellerQuotaResetPreview, setLoadingResellerQuotaResetPreview] = useState(false);
  const [runningResellerQuotaReset, setRunningResellerQuotaReset] = useState(false);

  // Global clients view filters, batch, pack, edit, transfer
  const [clientSearch, setClientSearch] = useState('');
  const [clientOwnerFilter, setClientOwnerFilter] = useState('all');
  const [clientStatusFilter, setClientStatusFilter] = useState<
    'all' | 'online' | 'active' | 'expiring' | 'high_usage' | 'suspended' | 'expired'
  >('all');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchDeleteConfirm, setBatchDeleteConfirm] = useState(false);
  const [busyClientId, setBusyClientId] = useState<string | null>(null);

  const [packClient, setPackClient] = useState<IphoneClientItem | null>(null);
  const [packQr, setPackQr] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [regenPassBusy, setRegenPassBusy] = useState(false);

  const [editClient, setEditClient] = useState<IphoneClientItem | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editForm, setEditForm] = useState({
    display_name: '',
    phone: '',
    note: '',
    template_id: '',
    add_gb: 0,
    add_days: 0,
    max_login: 1,
    password: '',
  });

  const [transferClientModal, setTransferClientModal] = useState<IphoneClientItem | null>(null);
  const [transferTargetLogin, setTransferTargetLogin] = useState('');
  const [transferAdjustBalances, setTransferAdjustBalances] = useState(false);
  const [transferringOwner, setTransferringOwner] = useState(false);
  const [transferOwnerError, setTransferOwnerError] = useState<string | null>(null);

  const [resetClient, setResetClient] = useState<IphoneClientItem | null>(null);
  const [deleteClient, setDeleteClient] = useState<IphoneClientItem | null>(null);

  // Ledger filters
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState('all');
  const [ledgerOwnerFilter, setLedgerOwnerFilter] = useState('all');

  const [showAdminCreateView, setShowAdminCreateView] = useState(false);

  const notify = useCallback(
    (type: 'ok' | 'err', text: string) => {
      setLocalNotice({ type, text });
      onNotice?.(text, type);
      window.setTimeout(() => {
        setLocalNotice((prev) => (prev?.text === text ? null : prev));
      }, 5000);
    },
    [onNotice]
  );

  const fetchOverview = useCallback(
    async (force = false) => {
      if (force) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await fetch(`/api/iphone/admin/overview${force ? '?refresh=1' : ''}`, {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        });
        if (res.status === 401) {
          onUnauthorized?.();
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json?.error || t('Impossible de charger le module iPhone.', 'Failed to load iPhone module.'));
        const ov = json as AdminOverviewData;
        setData(ov);
        setPanelForm((prev) => ({
          ...prev,
          panel_url: ov.panel.panel_url || prev.panel_url,
          panel_username: ov.panel.panel_username || '',
          default_panel_method: ov.panel.default_panel_method || 'SSH WS',
          refund_policy: ov.panel.refund_policy || 'remaining',
        }));
        setPackClient((prev) => (prev ? ov.clients.find((c) => c.id === prev.id) || prev : null));
      } catch (err: any) {
        notify('err', err?.message || t('Erreur de chargement.', 'Load error.'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [notify, onUnauthorized]
  );

  useEffect(() => {
    void fetchOverview(false);
  }, [fetchOverview]);

  useEffect(() => {
    let active = true;
    if (!packClient?.npvt_link) {
      setPackQr('');
      return;
    }
    QRCode.toDataURL(packClient.npvt_link, {
      width: 240,
      margin: 2,
      color: { dark: '#0A0A0A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setPackQr(url);
      })
      .catch(() => {
        if (active) setPackQr('');
      });
    return () => {
      active = false;
    };
  }, [packClient?.npvt_link]);

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      notify('err', t('Copie impossible.', 'Copy failed.'));
    }
  }

  const roleCounts = useMemo(() => {
    const list = data?.resellers || [];
    return {
      all: list.length,
      api_partner: list.filter((r) => r.account_kind === 'api_partner').length,
      distributor: list.filter((r) => r.account_kind === 'distributor').length,
      reseller: list.filter((r) => !r.account_kind || r.account_kind === 'reseller').length,
    };
  }, [data?.resellers]);

  const filteredResellers = useMemo(() => {
    const q = resellerSearch.trim().toLowerCase();
    const list = data?.resellers || [];
    return list.filter((r) => {
      const kind = r.account_kind || 'reseller';
      if (roleFilter !== 'all' && kind !== roleFilter) return false;
      if (accessFilter === 'enabled' && !r.enabled) return false;
      if (accessFilter === 'disabled' && r.enabled) return false;
      if (!q) return true;
      return (
        r.login.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        (r.parent_name || '').toLowerCase().includes(q) ||
        (r.parent_login || '').toLowerCase().includes(q) ||
        (r.note || '').toLowerCase().includes(q)
      );
    });
  }, [data?.resellers, resellerSearch, roleFilter, accessFilter]);

  const clientOwners = useMemo(() => {
    const set = new Set<string>();
    for (const c of data?.clients || []) {
      if (c.reseller_login) set.add(c.reseller_login);
    }
    return Array.from(set).sort();
  }, [data?.clients]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    const list = data?.clients || [];
    return list.filter((c) => {
      if (clientOwnerFilter !== 'all' && c.reseller_login !== clientOwnerFilter) return false;
      if (clientStatusFilter === 'online' && c.online_sessions <= 0) return false;
      if (clientStatusFilter === 'active' && (!c.enabled || c.is_expired)) return false;
      if (clientStatusFilter === 'expiring' && !c.is_expiring_soon) return false;
      if (clientStatusFilter === 'high_usage' && !c.is_high_usage) return false;
      if (clientStatusFilter === 'suspended' && (c.enabled || c.is_expired)) return false;
      if (clientStatusFilter === 'expired' && !c.is_expired) return false;
      if (!q) return true;
      return (
        c.display_name.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q) ||
        c.reseller_login.toLowerCase().includes(q) ||
        c.template_name.toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.note || '').toLowerCase().includes(q)
      );
    });
  }, [data?.clients, clientSearch, clientOwnerFilter, clientStatusFilter]);

  const filteredLedger = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    const list = data?.ledger || [];
    return list.filter((tx) => {
      if (ledgerTypeFilter !== 'all' && tx.type !== ledgerTypeFilter) return false;
      if (ledgerOwnerFilter !== 'all' && tx.reseller_login !== ledgerOwnerFilter) return false;
      if (!q) return true;
      return (
        tx.reseller_login.toLowerCase().includes(q) ||
        tx.actor.toLowerCase().includes(q) ||
        tx.note.toLowerCase().includes(q) ||
        (tx.client_username || '').toLowerCase().includes(q)
      );
    });
  }, [data?.ledger, ledgerSearch, ledgerTypeFilter, ledgerOwnerFilter]);

  async function handleToggleResellerAccess(row: AdminResellerRow) {
    try {
      const res = await fetch(`/api/iphone/admin/resellers/${encodeURIComponent(row.login)}/access`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ enabled: !row.enabled }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec de mise à jour.', 'Update failed.'));
      notify(
        'ok',
        !row.enabled
          ? t(`Espace iPhone activé pour @${row.login}.`, `iPhone space enabled for @${row.login}.`)
          : t(`Espace iPhone désactivé pour @${row.login}.`, `iPhone space disabled for @${row.login}.`)
      );
      await fetchOverview(false);
    } catch (err: any) {
      notify('err', err?.message || t('Erreur réseau.', 'Network error.'));
    }
  }

  async function handleToggleVendorPanel(row: AdminResellerRow) {
    try {
      const enabled = !row.vendor_panel_enabled;
      const res = await fetch(`/api/iphone/admin/resellers/${encodeURIComponent(row.login)}/vendor-panel`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec de mise à jour.', 'Update failed.'));
      notify(
        'ok',
        enabled
          ? t(`Connexion panel autorisée pour @${row.login}.`, `Panel connection allowed for @${row.login}.`)
          : t(`Connexion panel désactivée pour @${row.login}.`, `Panel connection disabled for @${row.login}.`)
      );
      await fetchOverview(false);
    } catch (err: any) {
      notify('err', err?.message || t('Erreur réseau.', 'Network error.'));
    }
  }

  async function handleSaveResellerNote(e: React.FormEvent) {
    e.preventDefault();
    if (!noteModal) return;
    setSavingNote(true);
    try {
      const res = await fetch(`/api/iphone/admin/resellers/${encodeURIComponent(noteModal.login)}/note`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ note: noteModal.note }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec d’enregistrement.', 'Save failed.'));
      setNoteModal(null);
      notify('ok', t('Note mise à jour.', 'Note updated.'));
      await fetchOverview(false);
    } catch (err: any) {
      notify('err', err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setSavingNote(false);
    }
  }

  async function handleAdjustGb(e: React.FormEvent) {
    e.preventDefault();
    if (!gbModal) return;
    setGbError(null);
    if (!Number.isFinite(gbForm.gb) || gbForm.gb < 0.5 || gbForm.gb > 100000) {
      setGbError(t('Quantité invalide (0.5 à 100 000 Go).', 'Invalid amount (0.5 to 100,000 GB).'));
      return;
    }
    setSavingGb(true);
    try {
      const res = await fetch(`/api/iphone/admin/resellers/${encodeURIComponent(gbModal.login)}/adjust-gb`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(gbForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec d’ajustement.', 'Adjustment failed.'));
      notify(
        'ok',
        gbForm.mode === 'credit'
          ? t(`+${formatGb(gbForm.gb)} ajoutés à @${gbModal.login}.`, `+${formatGb(gbForm.gb)} credited to @${gbModal.login}.`)
          : t(`-${formatGb(gbForm.gb)} retirés à @${gbModal.login}.`, `-${formatGb(gbForm.gb)} debited from @${gbModal.login}.`)
      );
      setGbModal(null);
      setGbForm({ mode: 'credit', gb: 50, note: '', auto_enable: true });
      await fetchOverview(false);
    } catch (err: any) {
      setGbError(err?.message || t('Erreur lors de l’ajustement.', 'Adjustment error.'));
    } finally {
      setSavingGb(false);
    }
  }

  async function handleDecodeLink() {
    if (!importLink.trim() || !tplModal) return;
    setDecodingLink(true);
    try {
      const res = await fetch('/api/iphone/admin/templates/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ link: importLink.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Lien npvt-ssh:// invalide.', 'Invalid npvt-ssh:// link.'));
      const proto = json.protocol as NpvProtocolFields;
      setTplModal((prev) =>
        prev
          ? {
              ...prev,
              name: prev.name || proto.remarks || 'Modèle iPhone',
              protocol: proto,
            }
          : prev
      );
      setImportLink('');
      notify('ok', t('Protocole npvt-ssh:// décodé et pré-rempli.', 'npvt-ssh:// protocol decoded and filled.'));
    } catch (err: any) {
      notify('err', err?.message || t('Impossible de décoder ce lien.', 'Unable to decode link.'));
    } finally {
      setDecodingLink(false);
    }
  }

  function validateNpvtFile(file: File): string | null {
    if (!/\.(npvt|npvs|npv4)$/i.test(file.name.trim())) {
      return t(
        'Format non autorisé. Sélectionnez un fichier .npvt, .npvs ou .npv4.',
        'Unsupported format. Please select a .npvt, .npvs, or .npv4 file.'
      );
    }
    if (file.size < 16) {
      return t('Le fichier .npvt semble vide.', 'The .npvt file appears to be empty.');
    }
    if (file.size > 512 * 1024) {
      return t('Fichier trop volumineux (max 512 Ko).', 'File is too large (max 512 KB).');
    }
    return null;
  }

  async function uploadNpvtFile(templateId: string, file: File, hideLink: boolean) {
    const validationErr = validateNpvtFile(file);
    if (validationErr) throw new Error(validationErr);
    const qs = new URLSearchParams({
      filename: file.name,
      hide_link: hideLink ? '1' : '0',
    });
    const res = await fetch(`/api/iphone/admin/templates/${encodeURIComponent(templateId)}/npvt?${qs.toString()}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        Accept: 'application/json',
      },
      body: file,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json?.error || t('Échec d’upload du fichier .npvt.', 'Failed to upload .npvt file.'));
    }
    return json?.locked_npvt as LockedNpvtMeta | undefined;
  }

  async function handleCardNpvtUpload(tpl: AdminTemplate, file: File | null) {
    if (!file) return;
    setBusyNpvtTplId(tpl.id);
    try {
      const hideLink = tpl.locked_npvt ? tpl.locked_npvt.hide_npvt_link : true;
      await uploadNpvtFile(tpl.id, file, hideLink);
      notify('ok', t(`Fichier verrouillé « ${file.name} » ajouté au modèle.`, `Locked file "${file.name}" attached to template.`));
      await fetchOverview(false);
    } catch (err: any) {
      notify('err', err?.message || t('Erreur lors de l’upload.', 'Upload error.'));
    } finally {
      setBusyNpvtTplId(null);
    }
  }

  async function handleToggleHideNpvtLink(tpl: AdminTemplate) {
    if (!tpl.locked_npvt) return;
    setBusyNpvtTplId(tpl.id);
    try {
      const nextValue = !tpl.locked_npvt.hide_npvt_link;
      const res = await fetch(`/api/iphone/admin/templates/${encodeURIComponent(tpl.id)}/npvt`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ hide_npvt_link: nextValue }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec de mise à jour.', 'Update failed.'));
      notify(
        'ok',
        nextValue
          ? t('Lien npvt-ssh:// en clair masqué pour ce modèle.', 'Raw npvt-ssh:// link hidden for this template.')
          : t('Lien npvt-ssh:// en clair réaffiché pour ce modèle.', 'Raw npvt-ssh:// link shown for this template.')
      );
      await fetchOverview(false);
    } catch (err: any) {
      notify('err', err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setBusyNpvtTplId(null);
    }
  }

  async function handleDeleteNpvt(tpl: AdminTemplate) {
    if (!tpl.locked_npvt) return;
    setBusyNpvtTplId(tpl.id);
    try {
      const res = await fetch(`/api/iphone/admin/templates/${encodeURIComponent(tpl.id)}/npvt`, {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Suppression impossible.', 'Delete failed.'));
      notify('ok', t('Fichier .npvt retiré du modèle.', 'Locked .npvt file removed from template.'));
      await fetchOverview(false);
    } catch (err: any) {
      notify('err', err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setBusyNpvtTplId(null);
    }
  }

  async function handleToggleTemplate(tpl: AdminTemplate) {
    setBusyNpvtTplId(tpl.id);
    try {
      const res = await fetch(`/api/iphone/admin/templates/${encodeURIComponent(tpl.id)}/toggle`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ enabled: !tpl.enabled }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Action impossible.', 'Action failed.'));
      notify('ok', !tpl.enabled ? t('Modèle activé.', 'Template enabled.') : t('Modèle désactivé.', 'Template disabled.'));
      await fetchOverview(false);
    } catch (err: any) {
      notify('err', err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setBusyNpvtTplId(null);
    }
  }

  async function handleDuplicateTemplate(tpl: AdminTemplate) {
    setBusyNpvtTplId(tpl.id);
    try {
      const res = await fetch(`/api/iphone/admin/templates/${encodeURIComponent(tpl.id)}/duplicate`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Duplication impossible.', 'Duplicate failed.'));
      notify('ok', t(`Modèle « ${tpl.name} » dupliqué.`, `Template "${tpl.name}" duplicated.`));
      await fetchOverview(false);
    } catch (err: any) {
      notify('err', err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setBusyNpvtTplId(null);
    }
  }

  async function handleSaveTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!tplModal) return;
    setTplError(null);
    if (!tplModal.name.trim()) {
      setTplError(t('Veuillez saisir un nom pour le modèle.', 'Please enter a template name.'));
      return;
    }
    const hasNpvt = Boolean(pendingNpvtFile || tplModal.locked_npvt);
    if (!hasNpvt && !tplModal.protocol.sshHost.trim()) {
      setTplError(t('Renseignez le SSH Host ou attachez un fichier .npvt verrouillé.', 'Enter SSH Host or attach a locked .npvt file.'));
      return;
    }
    if (pendingNpvtFile) {
      const validationErr = validateNpvtFile(pendingNpvtFile);
      if (validationErr) {
        setTplError(validationErr);
        return;
      }
    }
    setSavingTpl(true);
    try {
      const url = tplModal.id
        ? `/api/iphone/admin/templates/${encodeURIComponent(tplModal.id)}`
        : '/api/iphone/admin/templates';
      const res = await fetch(url, {
        method: tplModal.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: tplModal.name,
          operator: tplModal.operator,
          description: tplModal.description,
          panel_method: tplModal.panel_method,
          enabled: tplModal.enabled,
          protocol: tplModal.protocol,
          cloudfront_hosts: tplModal.cloudfront_hosts || [],
          allow_empty_host: hasNpvt,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec d’enregistrement du modèle.', 'Failed to save template.'));
      const savedId = String(json?.template?.id || tplModal.id || '');
      if (pendingNpvtFile && savedId) {
        await uploadNpvtFile(savedId, pendingNpvtFile, pendingHideLink);
      } else if (tplModal.locked_npvt && savedId && pendingHideLink !== tplModal.locked_npvt.hide_npvt_link) {
        await fetch(`/api/iphone/admin/templates/${encodeURIComponent(savedId)}/npvt`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ hide_npvt_link: pendingHideLink }),
        });
      }
      setTplModal(null);
      setPendingNpvtFile(null);
      notify(
        'ok',
        pendingNpvtFile
          ? t('Modèle NPV et fichier .npvt verrouillé enregistrés.', 'NPV template and locked .npvt file saved.')
          : t('Modèle NPV enregistré.', 'NPV template saved.')
      );
      await fetchOverview(false);
    } catch (err: any) {
      setTplError(err?.message || t('Erreur d’enregistrement.', 'Save error.'));
    } finally {
      setSavingTpl(false);
    }
  }

  async function handleDeleteTemplate(tpl: AdminTemplate) {
    try {
      const res = await fetch(`/api/iphone/admin/templates/${encodeURIComponent(tpl.id)}`, {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Suppression impossible.', 'Delete failed.'));
      notify('ok', t(`Modèle « ${tpl.name} » supprimé.`, `Template "${tpl.name}" deleted.`));
      await fetchOverview(false);
    } catch (err: any) {
      notify('err', err?.message || t('Erreur réseau.', 'Network error.'));
    }
  }

  async function handleSavePackage(e: React.FormEvent) {
    e.preventDefault();
    if (!pkgModal) return;
    setPkgError(null);
    if (!pkgModal.name.trim()) {
      setPkgError(t('Indiquez un nom pour le forfait.', 'Enter an offer name.'));
      return;
    }
    if (!Number.isFinite(pkgModal.quota_gb) || pkgModal.quota_gb < 0.5) {
      setPkgError(t('Quota minimum : 0.5 Go.', 'Minimum quota: 0.5 GB.'));
      return;
    }
    if (!Number.isFinite(pkgModal.duration_days) || pkgModal.duration_days < 1) {
      setPkgError(t('Durée minimum : 1 jour.', 'Minimum duration: 1 day.'));
      return;
    }
    setSavingPkg(true);
    try {
      const url = pkgModal.id
        ? `/api/iphone/admin/packages/${encodeURIComponent(pkgModal.id)}`
        : '/api/iphone/admin/packages';
      const res = await fetch(url, {
        method: pkgModal.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(pkgModal),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec d’enregistrement.', 'Save failed.'));
      setPkgModal(null);
      notify('ok', t('Offre rapide enregistrée.', 'Quick offer saved.'));
      await fetchOverview(false);
    } catch (err: any) {
      setPkgError(err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setSavingPkg(false);
    }
  }

  async function handleDeletePackage(id: string) {
    try {
      const res = await fetch(`/api/iphone/admin/packages/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Suppression impossible.', 'Delete failed.'));
      notify('ok', t('Offre supprimée.', 'Offer deleted.'));
      await fetchOverview(false);
    } catch (err: any) {
      notify('err', err?.message || t('Erreur réseau.', 'Network error.'));
    }
  }

  async function handleSavePanel(e: React.FormEvent) {
    e.preventDefault();
    setPanelError(null);
    if (!panelForm.panel_url.trim()) {
      setPanelError(t('Renseignez l’URL du panel externe.', 'Enter the external panel URL.'));
      return;
    }
    setSavingPanel(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/iphone/admin/panel', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(panelForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Configuration invalide.', 'Invalid configuration.'));
      setPanelForm((p) => ({ ...p, panel_password: '', panel_token: '' }));
      notify('ok', t('Configuration du panel externe enregistrée.', 'External panel config saved.'));
      await fetchOverview(true);
    } catch (err: any) {
      setPanelError(err?.message || t('Erreur de sauvegarde.', 'Save error.'));
    } finally {
      setSavingPanel(false);
    }
  }

  async function handleTestPanel() {
    setTestingPanel(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/iphone/admin/panel/test', {
        method: 'POST',
        headers: { Accept: 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Connexion refusée.', 'Connection failed.'));
      const msg = t(
        `Connecté (${json.panel_user}) · ${json.latency_ms || 0} ms · ${json.remote_ssh_accounts} comptes SSH · ${json.online_sessions} sessions actives`,
        `Connected (${json.panel_user}) · ${json.latency_ms || 0} ms · ${json.remote_ssh_accounts} SSH accounts · ${json.online_sessions} online sessions`
      );
      setTestResult(msg);
      notify('ok', msg);
      await fetchOverview(true);
    } catch (err: any) {
      notify('err', err?.message || t('Échec du test de connexion.', 'Connection test failed.'));
    } finally {
      setTestingPanel(false);
    }
  }

  async function handlePreviewPanelMigration() {
    setLoadingMigrationPreview(true);
    setMigrationError(null);
    setMigrationResult(null);
    try {
      const res = await fetch('/api/iphone/admin/panel/migration/preview', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Impossible de prévisualiser la migration.', 'Could not preview migration.'));
      setMigrationPreview(json as PanelMigrationPreview);
    } catch (err: any) {
      setMigrationPreview(null);
      setMigrationError(err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setLoadingMigrationPreview(false);
    }
  }

  async function handleRunPanelMigration() {
    if (!migrationPreview) return;
    const readyCount = (migrationPreview.status_counts.ready || 0) + (migrationPreview.status_counts.recoverable || 0);
    if (
      readyCount === 0 ||
      !window.confirm(
        t(
          `Migrer ${readyCount} compte(s) depuis ${migrationPreview.source_panel} vers ${migrationPreview.destination_panel} ? Les comptes source ne seront pas supprimés.`,
          `Migrate ${readyCount} account(s) from ${migrationPreview.source_panel} to ${migrationPreview.destination_panel}? Source accounts will not be deleted.`
        )
      )
    ) {
      return;
    }
    setRunningMigration(true);
    setMigrationError(null);
    try {
      let cursor: string | null = null;
      let aggregate: PanelMigrationRun = {
        ok: true,
        migrated: 0,
        skipped: 0,
        failed: 0,
        done: false,
        next_cursor: null,
        usage_warning: '',
        items: [],
      };
      do {
        const res = await fetch('/api/iphone/admin/panel/migration/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ preview_id: migrationPreview.preview_id, ...(cursor ? { cursor } : {}) }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json?.error || t('La migration n’a pas abouti.', 'Migration did not complete.'));
        aggregate = {
          ok: aggregate.ok && Boolean(json.ok),
          migrated: aggregate.migrated + Number(json.migrated || 0),
          skipped: aggregate.skipped + Number(json.skipped || 0),
          failed: aggregate.failed + Number(json.failed || 0),
          done: Boolean(json.done),
          next_cursor: json.next_cursor || null,
          usage_warning: json.usage_warning || '',
          items: [...aggregate.items, ...(Array.isArray(json.items) ? json.items : [])],
        };
        setMigrationResult(aggregate);
        if (!aggregate.done && !aggregate.next_cursor) {
          throw new Error(t('La reprise de migration a été interrompue sans curseur; relancez un aperçu.', 'Migration stopped without a continuation cursor; preview again.'));
        }
        cursor = aggregate.next_cursor;
      } while (!aggregate.done);

      notify(
        aggregate.failed > 0 ? 'err' : 'ok',
        t(
          `${aggregate.migrated} compte(s) migré(s), ${aggregate.failed} à vérifier.`,
          `${aggregate.migrated} account(s) migrated, ${aggregate.failed} need review.`
        )
      );
      await fetchOverview(true);
    } catch (err: any) {
      setMigrationError(err?.message || t('Erreur réseau pendant la migration.', 'Network error during migration.'));
    } finally {
      setRunningMigration(false);
    }
  }

  async function handlePreviewClientPurge() {
    setLoadingClientPurgePreview(true);
    setClientPurgeError(null);
    setClientPurgeResult(null);
    setClientPurgeConfirmation('');
    try {
      const res = await fetch('/api/iphone/admin/clients/purge/preview', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Impossible de prévisualiser la suppression.', 'Could not preview deletion.'));
      setClientPurgePreview(json as ClientPurgePreview);
    } catch (err: any) {
      setClientPurgePreview(null);
      setClientPurgeError(err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setLoadingClientPurgePreview(false);
    }
  }

  async function handleRunClientPurge() {
    if (!clientPurgePreview || clientPurgeConfirmation !== 'SUPPRIMER') return;
    setRunningClientPurge(true);
    setClientPurgeError(null);
    try {
      const res = await fetch('/api/iphone/admin/clients/purge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ preview_id: clientPurgePreview.preview_id, confirmation: clientPurgeConfirmation }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('La suppression n’a pas abouti.', 'Deletion did not complete.'));
      const result = json as ClientPurgeRun;
      setClientPurgeResult(result);
      setClientPurgePreview(null);
      setClientPurgeConfirmation('');
      setShowClientPurgeConfirmation(false);
      notify(
        result.failed > 0 ? 'err' : 'ok',
        t(
          `${result.deleted_records} fiche(s) supprimée(s), ${result.failed} à vérifier. Les soldes et paramètres sont inchangés.`,
          `${result.deleted_records} record(s) deleted, ${result.failed} need review. Balances and settings are unchanged.`
        )
      );
      await fetchOverview(true);
    } catch (err: any) {
      setClientPurgePreview(null);
      setClientPurgeConfirmation('');
      setShowClientPurgeConfirmation(false);
      setClientPurgeError(err?.message || t('Erreur réseau pendant la suppression.', 'Network error during deletion.'));
    } finally {
      setRunningClientPurge(false);
    }
  }

  async function handlePreviewResellerQuotaReset() {
    setLoadingResellerQuotaResetPreview(true);
    setResellerQuotaResetError(null);
    setResellerQuotaResetConfirmation('');
    try {
      const res = await fetch('/api/iphone/admin/resellers/available-quota-reset/preview', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Impossible de prévisualiser les soldes.', 'Could not preview balances.'));
      setResellerQuotaResetPreview(json as ResellerQuotaResetPreview);
    } catch (err: any) {
      setResellerQuotaResetPreview(null);
      setResellerQuotaResetError(err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setLoadingResellerQuotaResetPreview(false);
    }
  }

  async function handleRunResellerQuotaReset() {
    if (!resellerQuotaResetDialog) return;
    const expectedConfirmation = resellerQuotaResetDialog.mode === 'reset' ? 'SUPPRIMER' : 'RESTAURER';
    if (resellerQuotaResetConfirmation !== expectedConfirmation) return;
    setRunningResellerQuotaReset(true);
    setResellerQuotaResetError(null);
    try {
      const rollback = resellerQuotaResetDialog.mode === 'rollback';
      const res = await fetch(
        rollback
          ? '/api/iphone/admin/resellers/available-quota-reset/rollback'
          : '/api/iphone/admin/resellers/available-quota-reset',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(
            rollback
              ? { backup_id: resellerQuotaResetDialog.backupId, confirmation: resellerQuotaResetConfirmation }
              : { preview_id: resellerQuotaResetPreview?.preview_id, confirmation: resellerQuotaResetConfirmation }
          ),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Action impossible.', 'Action failed.'));
      setResellerQuotaResetDialog(null);
      setResellerQuotaResetConfirmation('');
      setResellerQuotaResetPreview(null);
      if (rollback) {
        setResellerQuotaResetResult(null);
        notify('ok', t(`${Number(json?.restored_accounts || 0)} solde(s) restauré(s); aucun mouvement n’a été ajouté au grand livre.`, `${Number(json?.restored_accounts || 0)} balance(s) restored; no ledger entry was added.`));
      } else {
        const result = json as ResellerQuotaResetRun;
        setResellerQuotaResetResult(result);
        notify(
          'ok',
          t(
            `${result.reset_accounts} compte(s) remis à zéro (${formatGb(result.available_gb_zeroed)}). Grand livre inchangé.`,
            `${result.reset_accounts} account(s) reset (${formatGb(result.available_gb_zeroed)}). Ledger unchanged.`
          )
        );
      }
      await fetchOverview(true);
      await handlePreviewResellerQuotaReset();
    } catch (err: any) {
      setResellerQuotaResetPreview(null);
      setResellerQuotaResetDialog(null);
      setResellerQuotaResetConfirmation('');
      setResellerQuotaResetError(err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setRunningResellerQuotaReset(false);
    }
  }

  async function handleAdminClientAction(client: IphoneClientItem, action: 'toggle' | 'kick' | 'reset-traffic' | 'delete') {
    setBusyClientId(client.id);
    try {
      const endpoint =
        action === 'delete'
          ? `/api/iphone/reseller/clients/${encodeURIComponent(client.id)}`
          : `/api/iphone/reseller/clients/${encodeURIComponent(client.id)}/${action}`;
      const res = await fetch(endpoint, {
        method: action === 'delete' ? 'DELETE' : 'POST',
        headers: { Accept: 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Action impossible.', 'Action failed.'));
      setDeleteClient(null);
      setResetClient(null);
      const deleteNotice =
        action === 'delete'
          ? t(
              `Client supprimé. ${Number(json?.refunded_gb || 0)} Go non consommés récupérés pour @${client.reseller_login}.`,
              `Client deleted. ${Number(json?.refunded_gb || 0)} unused GB recovered for @${client.reseller_login}.`
            )
          : t('Action exécutée sur le serveur.', 'Action executed on server.');
      notify('ok', deleteNotice);
      await fetchOverview(true);
    } catch (err: any) {
      notify('err', err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setBusyClientId(null);
    }
  }

  async function handleRegenerateClientPassword(client: IphoneClientItem) {
    setRegenPassBusy(true);
    try {
      const res = await fetch(`/api/iphone/reseller/clients/${encodeURIComponent(client.id)}/password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ regenerate: true }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec.', 'Failed.'));
      if (json?.client) setPackClient(json.client as IphoneClientItem);
      notify('ok', t('Nouveau mot de passe SSH appliqué sur le serveur.', 'New SSH password applied.'));
      await fetchOverview(true);
    } catch (err: any) {
      notify('err', err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setRegenPassBusy(false);
    }
  }

  async function handleSaveClientEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editClient) return;
    setEditError(null);
    if (!editForm.display_name.trim()) {
      setEditError(t('Nom du client requis.', 'Client name required.'));
      return;
    }
    if (editForm.password.trim() && editForm.password.trim().length < 6) {
      setEditError(t('Mot de passe minimum 6 caractères.', 'Minimum 6 chars password.'));
      return;
    }
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/iphone/reseller/clients/${encodeURIComponent(editClient.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(editForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec de mise à jour.', 'Update failed.'));
      setEditClient(null);
      notify('ok', t('Client mis à jour avec succès.', 'Client updated successfully.'));
      await fetchOverview(true);
    } catch (err: any) {
      setEditError(err?.message || t('Erreur.', 'Error.'));
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleTransferClientOwner(e: React.FormEvent) {
    e.preventDefault();
    if (!transferClientModal) return;
    setTransferOwnerError(null);
    if (!transferTargetLogin.trim()) {
      setTransferOwnerError(t('Sélectionnez le compte destinataire.', 'Select target account.'));
      return;
    }
    setTransferringOwner(true);
    try {
      const res = await fetch('/api/iphone/admin/clients/transfer-owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          client_id: transferClientModal.id,
          target_login: transferTargetLogin.trim(),
          adjust_balances: transferAdjustBalances,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Transfert impossible.', 'Transfer failed.'));
      setTransferClientModal(null);
      notify('ok', t(`Client transféré vers @${transferTargetLogin}.`, `Client reassigned to @${transferTargetLogin}.`));
      await fetchOverview(true);
    } catch (err: any) {
      setTransferOwnerError(err?.message || t('Erreur.', 'Error.'));
    } finally {
      setTransferringOwner(false);
    }
  }

  async function handleBatchClients(action: 'enable' | 'disable' | 'kick' | 'extend_days' | 'delete', days = 0) {
    if (!selectedClientIds.length) return;
    setBatchBusy(true);
    setBatchDeleteConfirm(false);
    try {
      const res = await fetch('/api/iphone/reseller/clients/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action, ids: selectedClientIds, days }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Action groupée impossible.', 'Batch failed.'));
      const batchNotice =
        action === 'delete'
          ? t(
              `${json.processed} client(s) supprimé(s) · ${Number(json.refunded_gb || 0)} Go récupérés.`,
              `${json.processed} client(s) deleted · ${Number(json.refunded_gb || 0)} GB recovered.`
            )
          : t(`${json.processed} client(s) traité(s).`, `${json.processed} client(s) processed.`);
      notify('ok', batchNotice);
      setSelectedClientIds([]);
      setSelectMode(false);
      await fetchOverview(true);
    } catch (err: any) {
      notify('err', err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setBatchBusy(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="np-module py-16 flex flex-col items-center justify-center gap-3 text-neutral-500">
        <div className="w-6 h-6 rounded-full border-2 border-neutral-200 border-t-[#0A0A0A] animate-spin" />
        <p className="text-xs">{t('Chargement du module iPhone NPV…', 'Loading iPhone NPV module…')}</p>
      </div>
    );
  }

  const totals = data?.totals;
  const panel = data?.panel;
  const templatesWithoutNpvt = (data?.templates || []).filter((tpl) => tpl.enabled && !tpl.locked_npvt).length;

  return (
    <div className="np-module space-y-6 text-[#0A0A0A]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[#0A0A0A]">
            {t('Espace iPhone · NPV Tunnel (SSH)', 'iPhone Space · NPV Tunnel (SSH)')}
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            {t(
              'Pilotage complet : quotas Go multi-niveaux, fichiers .npvt verrouillés, fiches clients et serveur SSH en direct.',
              'Full control: multi-tier GB quotas, locked .npvt files, interactive client cards, and live SSH server control.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void fetchOverview(true)}
            disabled={refreshing}
            className="h-9 px-3 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{t('Synchroniser', 'Sync')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAdminCreateView((v) => !v)}
            className="h-9 px-3.5 rounded-lg bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>{showAdminCreateView ? t('Retour Console Admin', 'Back to Admin') : t('Mon Espace Client', 'My Client Space')}</span>
          </button>
        </div>
      </div>

      {localNotice && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
            localNotice.type === 'ok'
              ? 'bg-white border-neutral-300 text-[#0A0A0A]'
              : 'bg-red-50 border-red-200 text-[#DC2626]'
          }`}
        >
          <span>{localNotice.text}</span>
          <button type="button" onClick={() => setLocalNotice(null)} className="p-1 text-neutral-500 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {showAdminCreateView ? (
        <IphoneNpvResellerPanel lang={lang} onUnauthorized={onUnauthorized} />
      ) : (
        <>
          {panel && (!panel.configured || panel.error) && (
            <div className="px-4 py-3 rounded-lg border border-amber-300 bg-amber-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950">
              <span>
                {!panel.configured
                  ? t(
                      'Connectez les identifiants API de votre panel externe dans l’onglet « Panel SSH » pour activer la création automatique.',
                      'Configure external panel API credentials in the "SSH Panel" tab.'
                    )
                  : `${t('Connexion panel externe :', 'External panel issue:')} ${panel.error}`}
              </span>
              <button
                type="button"
                onClick={() => setSubTab('panel')}
                className="px-3 py-1.5 rounded-md bg-[#0A0A0A] text-white text-xs font-semibold whitespace-nowrap self-start sm:self-auto cursor-pointer"
              >
                {t('Configurer le panel', 'Configure panel')}
              </button>
            </div>
          )}

          {/* 4-Column Executive KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-neutral-200 border border-neutral-200 rounded-lg bg-white overflow-hidden">
            <div className="p-4">
              <div className="text-xs text-neutral-500">{t('Comptes autorisés', 'Enabled accounts')}</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums">{totals?.enabled_resellers || 0}</div>
              <div className="text-[11px] text-neutral-500 font-mono tabular-nums mt-0.5 truncate">
                {totals?.api_partners_enabled || 0} API · {totals?.distributors_enabled || 0} Dist. · {totals?.resellers_enabled || 0} Rev.
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-neutral-500">{t('Go crédités (net)', 'Net GB credited')}</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums">{formatGb(totals?.total_credited_gb || 0)}</div>
              <div className="text-[11px] text-neutral-500 font-mono tabular-nums mt-0.5 truncate">
                {t('Dispo', 'Avail.')} {formatGb(totals?.total_available_gb || 0)} · {t('Conso', 'Used')} {formatGb(totals?.total_consumed_gb || 0)}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-neutral-500">{t('Parc clients iPhone', 'iPhone clients')}</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums">
                {totals?.active_clients || 0}
                <span className="text-sm font-normal text-neutral-400"> / {totals?.total_clients || 0}</span>
              </div>
              <div className="text-[11px] text-neutral-500 font-mono tabular-nums mt-0.5 truncate">
                <span className="text-[#16A34A] font-semibold">{totals?.online_sessions || 0}</span> {t('en ligne', 'online')} ·{' '}
                {totals?.expiring_soon_count || 0} {t('exp <= 3j', 'exp <= 3d')}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-neutral-500">{t('Panel SSH externe', 'External SSH panel')}</div>
              <div className="mt-1 flex items-center gap-2">
                <span className={`text-sm font-bold ${panel?.connected ? 'text-[#16A34A]' : 'text-[#D97706]'}`}>
                  {panel?.connected ? t('Connecté', 'Connected') : t('Non connecté', 'Disconnected')}
                </span>
                {panel?.latency_ms && (
                  <span className="text-[11px] font-mono tabular-nums text-neutral-500">{panel.latency_ms} ms</span>
                )}
              </div>
              <div className="text-[11px] text-neutral-500 font-mono truncate mt-0.5">
                {totals?.remote_accounts_count || 0} {t('comptes distants', 'remote accounts')}
              </div>
            </div>
          </div>

          {/* Sub-Navigation Bar */}
          <div className="inline-flex items-center p-1 bg-neutral-100 rounded-lg overflow-x-auto max-w-full">
            {(
              [
                ['overview', t('Vue d’ensemble', 'Overview'), BarChart3],
                ['resellers', t('Comptes & Go', 'Accounts & GB'), Users],
                ['templates', t('Modèles & Offres', 'Templates & Offers'), Layers],
                ['clients', `${t('Tous les clients', 'All clients')} (${data?.clients?.length || 0})`, Smartphone],
                ['ledger', t('Grand livre', 'Ledger'), History],
                ['panel', t('Panel SSH', 'SSH Panel'), Server],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-3 py-2 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  subTab === id ? 'npv-tab-active' : 'text-neutral-600 hover:text-[#0A0A0A]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* SUBTAB 0: OVERVIEW */}
          {subTab === 'overview' && (
            <div className="space-y-5">
              {/* Alerts Row */}
              {((totals?.expiring_soon_count || 0) > 0 || (totals?.high_usage_count || 0) > 0 || templatesWithoutNpvt > 0) && (
                <div className="border border-neutral-200 rounded-lg bg-white px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                  <span className="font-semibold text-[#D97706] inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {t('Points d’attention :', 'Attention needed:')}
                  </span>
                  {(totals?.expiring_soon_count || 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSubTab('clients');
                        setClientStatusFilter('expiring');
                      }}
                      className="font-medium text-[#0A0A0A] hover:underline cursor-pointer"
                    >
                      {totals!.expiring_soon_count} {t('client(s) expirent sous 3j', 'client(s) expiring <= 3d')}
                    </button>
                  )}
                  {(totals?.high_usage_count || 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSubTab('clients');
                        setClientStatusFilter('high_usage');
                      }}
                      className="font-medium text-[#0A0A0A] hover:underline cursor-pointer"
                    >
                      {totals!.high_usage_count} {t('client(s) >= 80% quota', 'client(s) >= 80% quota')}
                    </button>
                  )}
                  {templatesWithoutNpvt > 0 && (
                    <button
                      type="button"
                      onClick={() => setSubTab('templates')}
                      className="font-medium text-[#0A0A0A] hover:underline cursor-pointer"
                    >
                      {templatesWithoutNpvt} {t('modèle(s) actif(s) sans fichier .npvt verrouillé', 'active template(s) without locked .npvt')}
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Breakdown by Template */}
                <div className="border border-neutral-200 rounded-lg bg-white p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                      {t('Répartition par modèle', 'Usage by template')}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSubTab('templates')}
                      className="text-xs font-semibold text-[#0A0A0A] hover:underline cursor-pointer"
                    >
                      {t('Gérer les modèles', 'Manage templates')}
                    </button>
                  </div>
                  {(totals?.template_breakdown || []).length === 0 ? (
                    <p className="text-xs text-neutral-500 py-4">{t('Aucune donnée client pour le moment.', 'No client data yet.')}</p>
                  ) : (
                    <div className="space-y-3">
                      {totals!.template_breakdown!.map((row) => {
                        const pct = row.quota_gb > 0 ? Math.min(100, Math.round((row.used_gb / row.quota_gb) * 100)) : 0;
                        return (
                          <div key={row.template_id} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-[#0A0A0A] truncate">
                                {row.template_name}
                                {row.operator ? ` · ${row.operator}` : ''}
                              </span>
                              <span className="font-mono tabular-nums text-neutral-500 shrink-0">
                                {row.active}/{row.clients} {t('actifs', 'active')} · {formatGb(row.used_gb)}
                              </span>
                            </div>
                            <div className="h-1.5 w-full bg-neutral-100 rounded-full overflow-hidden">
                              <div className="h-full bg-[#0A0A0A] rounded-full" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Top Partners & Resellers */}
                <div className="border border-neutral-200 rounded-lg bg-white p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                      {t('Partenaires & revendeurs actifs', 'Top active accounts')}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSubTab('resellers')}
                      className="text-xs font-semibold text-[#0A0A0A] hover:underline cursor-pointer"
                    >
                      {t('Voir tous', 'View all')}
                    </button>
                  </div>
                  {(data?.top_resellers || []).length === 0 ? (
                    <p className="text-xs text-neutral-500 py-4">{t('Aucun compte actif pour le moment.', 'No active accounts yet.')}</p>
                  ) : (
                    <div className="divide-y divide-neutral-100">
                      {data!.top_resellers!.slice(0, 6).map((r) => (
                        <div key={r.login} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="font-semibold text-[#0A0A0A] truncate">
                              {r.name} <span className="font-mono text-neutral-500 font-normal">@{r.login}</span>
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-neutral-500">
                              {r.active_clients_count}/{r.clients_count} {t('clients', 'clients')} · {t('Conso', 'Used')}{' '}
                              {formatGb(r.consumed_gb)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono font-bold tabular-nums">{formatGb(r.available_gb)}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setGbError(null);
                                setGbModal({ login: r.login, name: r.name, available: r.available_gb });
                                setGbForm({ mode: 'credit', gb: 50, note: '', auto_enable: true });
                              }}
                              className="h-7 px-2 rounded border border-neutral-300 hover:bg-neutral-50 text-[11px] font-semibold cursor-pointer"
                            >
                              + Go
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Recent Activity */}
              {(data?.ledger?.length || 0) > 0 && (
                <div className="border border-neutral-200 rounded-lg bg-white overflow-hidden">
                  <div className="px-4 py-3 border-b border-neutral-100 flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                      {t('Derniers mouvements', 'Recent activity')}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSubTab('ledger')}
                      className="text-xs font-semibold text-[#0A0A0A] hover:underline cursor-pointer"
                    >
                      {t('Grand livre complet', 'Full ledger')}
                    </button>
                  </div>
                  <div className="divide-y divide-neutral-100">
                    {data!.ledger.slice(0, 8).map((tx) => (
                      <div key={tx.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="font-medium text-[#0A0A0A] truncate">
                            <span className="font-mono">@{tx.reseller_login}</span> · {tx.note}
                          </div>
                          <div className="text-[11px] text-neutral-500 tabular-nums">
                            {formatDateTime(tx.created_at, lang)} · {t('Par', 'By')} @{tx.actor}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <span className={`font-bold ${tx.delta_gb >= 0 ? 'text-[#16A34A]' : 'text-[#0A0A0A]'}`}>
                            {tx.delta_gb >= 0 ? '+' : ''}
                            {formatGb(tx.delta_gb)}
                          </span>
                          <div className="text-[11px] text-neutral-500">{formatGb(tx.balance_after_gb)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SUBTAB 1: ACCOUNTS & GB QUOTAS */}
          {subTab === 'resellers' && (
            <div className="space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={resellerSearch}
                    onChange={(e) => setResellerSearch(e.target.value)}
                    placeholder={t('Rechercher partenaire, distributeur, revendeur…', 'Search partner, distributor, reseller…')}
                    className="w-full h-10 pl-9 pr-3 rounded-lg border border-neutral-200 bg-white text-xs sm:text-sm focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center p-1 bg-neutral-100 rounded-lg overflow-x-auto max-w-full">
                    {(
                      [
                        ['all', `${t('Tous', 'All')} (${roleCounts.all})`],
                        ['api_partner', `${t('Partenaires API', 'API Partners')} (${roleCounts.api_partner})`],
                        ['distributor', `${t('Distributeurs', 'Distributors')} (${roleCounts.distributor})`],
                        ['reseller', `${t('Revendeurs', 'Resellers')} (${roleCounts.reseller})`],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setRoleFilter(id)}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                          roleFilter === id ? 'npv-tab-active' : 'text-neutral-600 hover:text-[#0A0A0A]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <select
                    value={accessFilter}
                    onChange={(e) => setAccessFilter(e.target.value as any)}
                    className="h-9 px-2.5 rounded-lg border border-neutral-200 bg-white text-xs font-medium focus:outline-none focus:border-[#0A0A0A]"
                  >
                    <option value="all">{t('Tous statuts', 'All access')}</option>
                    <option value="enabled">{t('Accès activé', 'Enabled only')}</option>
                    <option value="disabled">{t('Désactivés', 'Disabled only')}</option>
                  </select>

                  <a
                    href="/api/iphone/admin/export/resellers.csv"
                    download="iphone-comptes-go.csv"
                    className="h-9 px-3 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </a>
                </div>
              </div>

              <div className="border border-neutral-200 rounded-lg bg-white divide-y divide-neutral-200 overflow-hidden">
                {filteredResellers.length === 0 ? (
                  <div className="p-8 text-center text-xs text-neutral-500">
                    {t('Aucun compte trouvé pour ce filtre.', 'No account found for this filter.')}
                  </div>
                ) : (
                  filteredResellers.map((r) => {
                    const kindLabel =
                      r.account_kind === 'api_partner'
                        ? t('Partenaire API', 'API Partner')
                        : r.account_kind === 'distributor'
                        ? t('Distributeur', 'Distributor')
                        : t('Revendeur', 'Reseller');
                    return (
                      <div key={r.login} className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-sm font-semibold text-[#0A0A0A] truncate">{r.name}</span>
                            <span className="text-xs font-mono text-neutral-500">@{r.login}</span>
                            <span className="text-neutral-300" aria-hidden="true">·</span>
                            <span className="text-xs font-semibold text-[#0A0A0A]">{kindLabel}</span>
                            {r.parent_tenant_id && r.parent_tenant_id !== 'primary' && r.parent_name && (
                              <>
                                <span className="text-neutral-300" aria-hidden="true">·</span>
                                <span className="text-xs text-neutral-500 truncate">
                                  {t('Sous', 'Under')} {r.parent_name}
                                </span>
                              </>
                            )}
                            <span className="text-neutral-300" aria-hidden="true">·</span>
                            <span className={`text-xs font-semibold ${r.enabled ? 'text-[#16A34A]' : 'text-neutral-400'}`}>
                              {r.enabled ? t('Accès actif', 'Enabled') : t('Désactivé', 'Disabled')}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-neutral-500 font-mono tabular-nums">
                            <span>
                              {t('Dispo', 'Avail.')}: <strong className="text-[#0A0A0A]">{formatGb(r.available_gb)}</strong>
                            </span>
                            <span>·</span>
                            <span>
                              {t('Crédités', 'Credited')}: {formatGb(r.credited_gb)}
                            </span>
                            {(r.delegated_gb_total || 0) > 0 && (
                              <>
                                <span>·</span>
                                <span>
                                  {t('Transférés', 'Delegated')}: {formatGb(r.delegated_gb_total || 0)}
                                </span>
                              </>
                            )}
                            <span>·</span>
                            <span>
                              {t('Conso', 'Used')}: {formatGb(r.consumed_gb)}
                            </span>
                            <span>·</span>
                            <button
                              type="button"
                              onClick={() => {
                                setClientOwnerFilter(r.login);
                                setSubTab('clients');
                              }}
                              className="text-[#0A0A0A] hover:underline cursor-pointer"
                            >
                              {r.clients_count} {t('client(s)', 'client(s)')}
                            </button>
                          </div>
                          {r.note && <p className="text-[11px] text-neutral-500 mt-1 truncate max-w-xl">{r.note}</p>}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setGbError(null);
                              setGbModal({ login: r.login, name: r.name, available: r.available_gb });
                              setGbForm({ mode: 'credit', gb: 50, note: '', auto_enable: true });
                            }}
                            className="h-8 px-3 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{t('Ajuster Go', 'Adjust GB')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setNoteModal({ login: r.login, name: r.name, note: r.note || '' })}
                            title={t('Modifier la note', 'Edit note')}
                            className="h-8 px-2.5 rounded-md border border-neutral-300 bg-white hover:bg-neutral-100 text-xs font-medium text-[#0A0A0A] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleResellerAccess(r)}
                            className="h-8 px-3 rounded-md border border-neutral-300 bg-white hover:bg-neutral-100 text-xs font-semibold text-[#0A0A0A] cursor-pointer whitespace-nowrap"
                          >
                            {r.enabled ? t('Couper accès', 'Disable') : t('Activer accès', 'Enable')}
                          </button>
                          {r.account_kind === 'api_partner' && (
                            <button
                              type="button"
                              onClick={() => void handleToggleVendorPanel(r)}
                              title={
                                r.vendor_panel_enabled
                                  ? t('Le partenaire peut configurer son panel iPhone', 'Partner can configure their iPhone panel')
                                  : t('Autoriser le partenaire à connecter son panel', 'Allow partner to connect their panel')
                              }
                              className={`h-8 px-3 rounded-md border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                                r.vendor_panel_enabled
                                  ? 'border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100'
                                  : 'border-neutral-300 bg-white hover:bg-neutral-100 text-[#0A0A0A]'
                              }`}
                            >
                              {r.vendor_panel_enabled
                                ? r.vendor_panel_configured
                                  ? t('Panel vendeur configuré', 'Seller panel configured')
                                  : t('Panel autorisé', 'Panel authorized')
                                : t('Autoriser panel', 'Allow panel')}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="border border-amber-300 rounded-lg bg-white p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-amber-900">
                    {t('Réinitialiser les soldes disponibles iPhone', 'Reset available iPhone balances')}
                  </h3>
                  <p className="text-xs text-neutral-600 mt-1">
                    {t(
                      'Action distincte de la suppression des clients. Pour les comptes ayant un solde disponible, le crédit est ramené au montant déjà alloué; les allocations, comptes, équipes, paramètres et grand livre ne changent pas. Une sauvegarde de retour arrière est conservée et peut être restaurée tant qu’aucun nouveau mouvement n’a modifié ces soldes.',
                      'Separate from deleting clients. For accounts with available quota, credited GB is reduced to the amount already allocated; allocations, accounts, teams, settings and ledger are unchanged. A rollback backup is retained and can be restored while no new balance activity has changed those accounts.'
                    )}
                  </p>
                </div>

                {resellerQuotaResetError && (
                  <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-800">
                    {resellerQuotaResetError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={loadingResellerQuotaResetPreview || runningResellerQuotaReset}
                  onClick={() => void handlePreviewResellerQuotaReset()}
                  className="h-10 px-4 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-[#0A0A0A] cursor-pointer disabled:opacity-50"
                >
                  {loadingResellerQuotaResetPreview ? t('Analyse des soldes…', 'Checking balances…') : t('Prévisualiser le reset', 'Preview reset')}
                </button>

                {resellerQuotaResetPreview && (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 space-y-1">
                      <div className="font-semibold">
                        {t('Aperçu sans modification :', 'Read-only preview:')} {resellerQuotaResetPreview.reseller_count}{' '}
                        {t('comptes au total', 'accounts total')} · {resellerQuotaResetPreview.accounts_to_reset}{' '}
                        {t('à remettre à zéro', 'to reset')} · {formatGb(resellerQuotaResetPreview.available_gb_to_reset)}
                      </div>
                      <div>
                        {resellerQuotaResetPreview.already_zero} {t('déjà à zéro', 'already at zero')} ·{' '}
                        {resellerQuotaResetPreview.inconsistent_accounts} {t('lignes crédit/allocation incohérentes, laissées inchangées', 'inconsistent credit/allocation rows, left unchanged')}
                      </div>
                      {resellerQuotaResetPreview.invalid_accounts > 0 && (
                        <div className="font-semibold text-red-800">
                          {resellerQuotaResetPreview.invalid_accounts}{' '}
                          {t('ligne(s) invalide(s) : le reset est bloqué jusqu’à correction.', 'invalid row(s): reset is blocked until corrected.')}
                        </div>
                      )}
                      <div>{resellerQuotaResetPreview.warning}</div>
                    </div>

                    <div className="max-h-56 overflow-auto border border-neutral-200 rounded-lg divide-y divide-neutral-100">
                      {resellerQuotaResetPreview.accounts.map((account) => (
                        <div key={account.login} className="px-3 py-2 text-xs flex items-center justify-between gap-3">
                          <span className="min-w-0 truncate">
                            <span className="font-mono font-semibold">@{account.login}</span>
                            <span className="text-neutral-500"> · {account.account_kind}</span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="font-mono tabular-nums">{formatGb(account.available_gb)}</span>
                            <span className={`ml-2 font-semibold ${account.action === 'blocked' ? 'text-red-700' : account.action === 'reset' ? 'text-amber-800' : 'text-neutral-500'}`}>
                              {account.action === 'reset'
                                ? t('à zéro', 'will reset')
                                : account.action === 'blocked'
                                  ? t('bloqué', 'blocked')
                                  : t('déjà zéro', 'already zero')}
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>

                    {resellerQuotaResetPreview.accounts_to_reset > 0 && resellerQuotaResetPreview.invalid_accounts === 0 && (
                      <button
                        type="button"
                        disabled={runningResellerQuotaReset || loadingResellerQuotaResetPreview}
                        onClick={() => {
                          setResellerQuotaResetConfirmation('');
                          setResellerQuotaResetDialog({ mode: 'reset' });
                        }}
                        className="h-10 px-4 rounded-lg bg-amber-800 hover:bg-amber-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {t('Continuer vers la confirmation du reset', 'Continue to reset confirmation')}
                      </button>
                    )}

                    {resellerQuotaResetPreview.rollback_backups.length > 0 && (
                      <div className="border-t border-neutral-200 pt-3 space-y-2">
                        <div className="text-xs font-semibold text-neutral-700">
                          {t('Sauvegardes restaurables (sans nouveaux mouvements) :', 'Restorable backups (if no new balance movements):')}
                        </div>
                        {resellerQuotaResetPreview.rollback_backups.map((backup) => (
                          <div key={backup.backup_id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-neutral-600">
                              {formatDateTime(backup.created_at, lang)} · {backup.accounts_count} {t('comptes', 'accounts')} ·{' '}
                              {formatGb(backup.available_gb_before)}
                            </span>
                            <button
                              type="button"
                              disabled={runningResellerQuotaReset}
                              onClick={() => {
                                setResellerQuotaResetConfirmation('');
                                setResellerQuotaResetDialog({ mode: 'rollback', backupId: backup.backup_id });
                              }}
                              className="h-8 px-3 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-[#0A0A0A] cursor-pointer disabled:opacity-50"
                            >
                              {t('Préparer restauration', 'Prepare rollback')}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {resellerQuotaResetResult && (
                  <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-700">
                    {resellerQuotaResetResult.reset_accounts} {t('compte(s) remis à zéro', 'account(s) reset')} ·{' '}
                    {formatGb(resellerQuotaResetResult.available_gb_zeroed)} · {t('grand livre inchangé', 'ledger unchanged')}
                    {resellerQuotaResetResult.backup_id && (
                      <span className="block mt-1 font-mono text-neutral-500">
                        {t('Sauvegarde de retour arrière :', 'Rollback backup:')} {resellerQuotaResetResult.backup_id}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUBTAB 2: TEMPLATES, LOCKED .NPVT & QUICK OFFERS */}
          {subTab === 'templates' && (
            <div className="space-y-6">
              {/* Section A: NPV Templates */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#0A0A0A]">{t('Modèles NPV & fichiers .npvt verrouillés', 'NPV templates & locked .npvt files')}</h3>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      {t(
                        'Chaque modèle peut embarquer un fichier .npvt verrouillé sans exposer votre Host/Payload, et/ou un profil npvt-ssh://.',
                        'Each template can host a locked .npvt file without exposing Host/Payload, and/or an npvt-ssh:// profile.'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTplError(null);
                      setImportLink('');
                      setPendingNpvtFile(null);
                      setPendingHideLink(true);
                      setTplModal({
                        id: null,
                        name: '',
                        operator: '',
                        description: '',
                        panel_method: panel?.default_panel_method || 'SSH WS',
                        enabled: true,
                        protocol: { ...EMPTY_PROTOCOL },
                        locked_npvt: null,
                      });
                    }}
                    className="h-9 px-3.5 rounded-lg bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t('Nouveau modèle', 'New template')}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(data?.templates || []).map((tpl) => {
                    const isNpvtBusy = busyNpvtTplId === tpl.id;
                    return (
                      <div key={tpl.id} className="border border-neutral-200 rounded-lg bg-white p-4 flex flex-col justify-between gap-3">
                        <div className="space-y-2.5">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-bold text-[#0A0A0A] truncate">{tpl.name}</span>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[11px] font-mono tabular-nums text-neutral-500">
                                  {tpl.clients_count || 0} {t('clients', 'clients')}
                                </span>
                                <button
                                  type="button"
                                  disabled={isNpvtBusy}
                                  onClick={() => void handleToggleTemplate(tpl)}
                                  className={`text-xs font-semibold cursor-pointer ${tpl.enabled ? 'text-[#16A34A]' : 'text-neutral-400'}`}
                                >
                                  {tpl.enabled ? t('Actif', 'Active') : t('Inactif', 'Inactive')}
                                </button>
                              </div>
                            </div>
                            <div className="text-xs text-neutral-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              {tpl.operator && <span>{tpl.operator}</span>}
                              {tpl.operator && <span aria-hidden="true">·</span>}
                              <span className="font-mono text-[#0A0A0A]">
                                {tpl.protocol.sshHost
                                  ? `${tpl.protocol.sshHost}:${tpl.protocol.sshPort}`
                                  : t('Fichier .npvt verrouillé', 'Locked .npvt file')}
                              </span>
                              {tpl.protocol.sshHost && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{tpl.protocol.sshConfigType}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>UDPGW {tpl.protocol.udpgwPort}</span>
                                </>
                              )}
                            </div>
                            {tpl.description && <p className="text-xs text-neutral-500">{tpl.description}</p>}
                          </div>

                          {/* Locked .npvt file slot */}
                          <div className="p-3 rounded-md border border-neutral-200 bg-neutral-50/80 space-y-2.5">
                            {tpl.locked_npvt ? (
                              <>
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0A0A0A]">
                                      <Lock className="w-3.5 h-3.5 shrink-0" />
                                      <span className="font-mono truncate">{tpl.locked_npvt.filename}</span>
                                    </div>
                                    <div className="text-[11px] text-neutral-500 font-mono tabular-nums mt-0.5">
                                      {formatBytes(tpl.locked_npvt.size_bytes)} ·{' '}
                                      {tpl.locked_npvt.hide_npvt_link
                                        ? t('Lien en clair masqué', 'Raw link hidden')
                                        : t('Lien en clair visible', 'Raw link visible')}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <a
                                      href={tpl.locked_npvt.download_url}
                                      download={tpl.locked_npvt.filename}
                                      title={t('Télécharger le .npvt', 'Download .npvt')}
                                      className="h-7 px-2 rounded border border-neutral-300 bg-white hover:bg-neutral-100 text-[#0A0A0A] inline-flex items-center"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                    </a>
                                    <label
                                      title={t('Remplacer le fichier .npvt', 'Replace .npvt file')}
                                      className={`h-7 px-2 rounded border border-neutral-300 bg-white hover:bg-neutral-100 text-[11px] font-semibold text-[#0A0A0A] inline-flex items-center gap-1 cursor-pointer ${
                                        isNpvtBusy ? 'opacity-50 pointer-events-none' : ''
                                      }`}
                                    >
                                      <Upload className="w-3 h-3" />
                                      <span>{t('Remplacer', 'Replace')}</span>
                                      <input
                                        type="file"
                                        accept=".npvt,.npvs,.npv4"
                                        className="hidden"
                                        disabled={isNpvtBusy}
                                        onChange={(e) => {
                                          const file = e.target.files?.[0] || null;
                                          e.currentTarget.value = '';
                                          void handleCardNpvtUpload(tpl, file);
                                        }}
                                      />
                                    </label>
                                    <button
                                      type="button"
                                      disabled={isNpvtBusy}
                                      onClick={() => void handleDeleteNpvt(tpl)}
                                      title={t('Retirer le fichier .npvt', 'Remove .npvt file')}
                                      className="h-7 px-2 rounded border border-red-200 bg-white hover:bg-red-50 text-[#DC2626] inline-flex items-center cursor-pointer disabled:opacity-40"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>

                                <label className="flex items-center gap-2 text-[11px] text-neutral-700 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={tpl.locked_npvt.hide_npvt_link}
                                    disabled={isNpvtBusy}
                                    onChange={() => void handleToggleHideNpvtLink(tpl)}
                                    className="accent-[#0A0A0A] rounded"
                                  />
                                  <span>
                                    {t(
                                      'Masquer le lien npvt-ssh:// en clair (protège votre Host/Payload)',
                                      'Hide raw npvt-ssh:// link (protects your Host/Payload)'
                                    )}
                                  </span>
                                </label>
                              </>
                            ) : (
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div className="text-[11px] text-neutral-600">
                                  <span className="font-semibold text-[#0A0A0A] block">
                                    {t('Aucun fichier .npvt verrouillé', 'No locked .npvt file')}
                                  </span>
                                  <span>
                                    {t('Uploadez votre fichier exporté bloqué depuis NPV Tunnel.', 'Upload your locked file exported from NPV Tunnel.')}
                                  </span>
                                </div>
                                <label
                                  className={`h-8 px-3 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap self-start sm:self-auto ${
                                    isNpvtBusy ? 'opacity-50 pointer-events-none' : ''
                                  }`}
                                >
                                  <Upload className="w-3.5 h-3.5" />
                                  <span>{isNpvtBusy ? t('Envoi…', 'Uploading…') : t('Uploader .npvt', 'Upload .npvt')}</span>
                                  <input
                                    type="file"
                                    accept=".npvt,.npvs,.npv4"
                                    className="hidden"
                                    disabled={isNpvtBusy}
                                    onChange={(e) => {
                                      const file = e.target.files?.[0] || null;
                                      e.currentTarget.value = '';
                                      void handleCardNpvtUpload(tpl, file);
                                    }}
                                  />
                                </label>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="pt-2 border-t border-neutral-100 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            disabled={isNpvtBusy}
                            onClick={() => void handleDuplicateTemplate(tpl)}
                            className="h-8 px-2.5 rounded-md border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>{t('Dupliquer', 'Duplicate')}</span>
                          </button>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setTplError(null);
                                setImportLink('');
                                setPendingNpvtFile(null);
                                setPendingHideLink(tpl.locked_npvt ? tpl.locked_npvt.hide_npvt_link : true);
                                setTplModal({
                                  id: tpl.id,
                                  name: tpl.name,
                                  operator: tpl.operator,
                                  description: tpl.description,
                                  panel_method: tpl.panel_method,
                                  enabled: tpl.enabled,
                                  protocol: { ...tpl.protocol },
                                  locked_npvt: tpl.locked_npvt || null,
                                });
                              }}
                              className="h-8 px-3 rounded-md border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>{t('Modifier', 'Edit')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteTemplate(tpl)}
                              className="h-8 px-2.5 rounded-md border border-red-200 bg-white hover:bg-red-50 text-xs text-[#DC2626] inline-flex items-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Section B: Standard Quick Offer Presets */}
              <div className="pt-4 border-t border-neutral-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#0A0A0A]">{t('Offres rapides iPhone (préréglages)', 'Quick iPhone offers (presets)')}</h3>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      {t(
                        'Affichées en 1 clic à vos partenaires, distributeurs et revendeurs lors de la création d’un client.',
                        'Displayed as 1-click presets to partners, distributors and resellers when creating clients.'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPkgError(null);
                      setPkgModal({
                        id: null,
                        name: '',
                        operator: '',
                        template_id: '',
                        quota_gb: 20,
                        duration_days: 30,
                        max_login: 1,
                        suggested_price_fcfa: 2000,
                        note: '',
                        enabled: true,
                      });
                    }}
                    className="h-9 px-3.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('Ajouter une offre', 'Add offer')}</span>
                  </button>
                </div>

                <div className="border border-neutral-200 rounded-lg bg-white divide-y divide-neutral-200 overflow-hidden">
                  {(data?.packages || []).length === 0 ? (
                    <div className="p-6 text-center text-xs text-neutral-500">
                      {t('Aucune offre rapide configurée.', 'No quick offers configured.')}
                    </div>
                  ) : (
                    data!.packages!.map((pkg) => (
                      <div key={pkg.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-[#0A0A0A]">{pkg.name}</span>
                            <span className={`text-xs font-semibold ${pkg.enabled ? 'text-[#16A34A]' : 'text-neutral-400'}`}>
                              {pkg.enabled ? t('Active', 'Enabled') : t('Masquée', 'Hidden')}
                            </span>
                          </div>
                          <div className="text-xs font-mono tabular-nums text-neutral-500 mt-0.5">
                            {pkg.quota_gb} Go · {pkg.duration_days}j · {pkg.max_login} {t('session(s)', 'session(s)')}
                            {pkg.suggested_price_fcfa > 0 ? ` · ${pkg.suggested_price_fcfa} FCFA` : ''}
                            {pkg.note ? ` · ${pkg.note}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setPkgError(null);
                              setPkgModal({ ...pkg });
                            }}
                            className="h-8 px-2.5 rounded-md border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{t('Modifier', 'Edit')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeletePackage(pkg.id)}
                            className="h-8 px-2 rounded-md border border-red-200 bg-white hover:bg-red-50 text-xs text-[#DC2626] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SUBTAB 3: ALL CLIENTS */}
          {subTab === 'clients' && (
            <div className="space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative flex-1 min-w-[200px] max-w-xs">
                    <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      placeholder={t('Client, SSH, revendeur, tél…', 'Client, SSH, reseller, phone…')}
                      className="w-full h-10 pl-9 pr-3 rounded-lg border border-neutral-200 bg-white text-xs sm:text-sm focus:outline-none focus:border-[#0A0A0A]"
                    />
                  </div>
                  <select
                    value={clientOwnerFilter}
                    onChange={(e) => setClientOwnerFilter(e.target.value)}
                    className="h-10 px-3 rounded-lg border border-neutral-200 bg-white text-xs font-medium focus:outline-none focus:border-[#0A0A0A]"
                  >
                    <option value="all">{t('Tous les comptes', 'All accounts')}</option>
                    {clientOwners.map((owner) => (
                      <option key={owner} value={owner}>
                        @{owner}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectMode((v) => !v);
                      setSelectedClientIds([]);
                      setBatchDeleteConfirm(false);
                    }}
                    className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      selectMode ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]' : 'bg-white text-[#0A0A0A] border-neutral-300'
                    }`}
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>{selectMode ? t('Quitter sélection', 'Done') : t('Actions groupées', 'Batch')}</span>
                  </button>
                  <a
                    href="/api/iphone/admin/export/clients.csv"
                    download="iphone-clients-admin.csv"
                    className="h-9 px-3 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </a>
                </div>
              </div>

              <div className="inline-flex items-center p-1 bg-neutral-100 rounded-lg overflow-x-auto max-w-full">
                {(
                  [
                    ['all', t('Tous', 'All')],
                    ['online', t('En ligne', 'Online')],
                    ['active', t('Actifs', 'Active')],
                    ['expiring', t('Expire <= 3j', 'Exp <= 3d')],
                    ['high_usage', t('Quota >= 80%', '>= 80%')],
                    ['suspended', t('Suspendus', 'Suspended')],
                    ['expired', t('Expirés', 'Expired')],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setClientStatusFilter(id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                      clientStatusFilter === id ? 'npv-tab-active' : 'text-neutral-600 hover:text-[#0A0A0A]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {selectMode && (
                <div className="border border-neutral-300 rounded-lg bg-white p-3 flex flex-wrap items-center justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const ids = filteredClients.map((c) => c.id);
                      const all = ids.length > 0 && ids.every((id) => selectedClientIds.includes(id));
                      setSelectedClientIds(all ? [] : ids);
                    }}
                    className="text-xs font-semibold text-[#0A0A0A] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {filteredClients.length > 0 && filteredClients.every((c) => selectedClientIds.includes(c.id)) ? (
                      <CheckSquare className="w-4 h-4" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                    <span>
                      {t('Tout sélectionner', 'Select all')} ({selectedClientIds.length}/{filteredClients.length})
                    </span>
                  </button>
                  {selectedClientIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={batchBusy}
                        onClick={() => void handleBatchClients('enable')}
                        className="h-8 px-2.5 rounded border border-neutral-300 text-xs font-medium cursor-pointer"
                      >
                        {t('Activer', 'Enable')}
                      </button>
                      <button
                        type="button"
                        disabled={batchBusy}
                        onClick={() => void handleBatchClients('disable')}
                        className="h-8 px-2.5 rounded border border-neutral-300 text-xs font-medium cursor-pointer"
                      >
                        {t('Suspendre', 'Suspend')}
                      </button>
                      <button
                        type="button"
                        disabled={batchBusy}
                        onClick={() => void handleBatchClients('kick')}
                        className="h-8 px-2.5 rounded border border-neutral-300 text-xs font-medium cursor-pointer"
                      >
                        Kick
                      </button>
                      <button
                        type="button"
                        disabled={batchBusy}
                        onClick={() => void handleBatchClients('extend_days', 7)}
                        className="h-8 px-2.5 rounded border border-neutral-300 text-xs font-mono font-semibold cursor-pointer"
                      >
                        +7j
                      </button>
                      <button
                        type="button"
                        disabled={batchBusy}
                        onClick={() => void handleBatchClients('extend_days', 30)}
                        className="h-8 px-2.5 rounded border border-neutral-300 text-xs font-mono font-semibold cursor-pointer"
                      >
                        +30j
                      </button>
                      {batchDeleteConfirm ? (
                        <button
                          type="button"
                          disabled={batchBusy}
                          onClick={() => void handleBatchClients('delete')}
                          className="h-8 px-3 rounded bg-[#DC2626] text-white text-xs font-semibold cursor-pointer"
                        >
                          {t(`Confirmer (${selectedClientIds.length})`, `Confirm (${selectedClientIds.length})`)}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={batchBusy}
                          onClick={() => setBatchDeleteConfirm(true)}
                          className="h-8 px-2.5 rounded border border-red-200 text-xs font-medium text-[#DC2626] cursor-pointer"
                        >
                          {t('Supprimer', 'Delete')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="border border-neutral-200 rounded-lg bg-white divide-y divide-neutral-200 overflow-hidden">
                {filteredClients.length === 0 ? (
                  <div className="p-8 text-center text-xs text-neutral-500">
                    {t('Aucun client iPhone pour ce filtre.', 'No iPhone clients for this filter.')}
                  </div>
                ) : (
                  filteredClients.map((c) => {
                    const checked = selectedClientIds.includes(c.id);
                    const isBusy = busyClientId === c.id;
                    return (
                      <div key={c.id} className="p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          {selectMode && (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedClientIds((prev) => (prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]))
                              }
                              className="mt-0.5 cursor-pointer shrink-0"
                            >
                              {checked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-neutral-400" />}
                            </button>
                          )}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2 text-sm">
                              <span className="font-semibold text-[#0A0A0A]">{c.display_name}</span>
                              <span className="text-xs font-mono text-neutral-500">@{c.reseller_login}</span>
                              <span className="text-neutral-300">·</span>
                              <span
                                className={`text-xs font-semibold ${
                                  c.is_expired ? 'text-[#DC2626]' : c.enabled ? 'text-[#16A34A]' : 'text-[#D97706]'
                                }`}
                              >
                                {c.is_expired ? t('Expiré', 'Expired') : c.enabled ? t('Actif', 'Active') : t('Suspendu', 'Suspended')}
                              </span>
                              <span className="text-neutral-300">·</span>
                              <span className="text-xs text-neutral-500">{c.template_name}</span>
                              {c.phone && (
                                <>
                                  <span className="text-neutral-300">·</span>
                                  <span className="text-xs font-mono text-neutral-500 inline-flex items-center gap-1">
                                    <Phone className="w-3 h-3" />
                                    {c.phone}
                                  </span>
                                </>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 text-xs text-neutral-500 font-mono tabular-nums">
                              <span className="text-[#0A0A0A]">{c.username}</span>
                              <span>·</span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1">
                                <Wifi className={`w-3 h-3 ${c.online_sessions > 0 ? 'text-[#16A34A]' : 'text-neutral-400'}`} />
                                {c.online_sessions}/{c.max_login}
                              </span>
                              <span>·</span>
                              <span className={c.is_expiring_soon ? 'text-[#D97706] font-semibold' : ''}>
                                {formatDateShort(c.expire_date, lang)}
                                {c.days_remaining !== null && c.days_remaining !== undefined && c.days_remaining >= 0
                                  ? ` (${c.days_remaining}j)`
                                  : ''}
                              </span>
                            </div>
                            <div className="max-w-md">
                              <IphoneUsageMeter
                                label={t('Consommation', 'Usage')}
                                usedLabel={formatUsage(c.used_gb, c.used_mb)}
                                quotaLabel={formatGb(c.quota_gb)}
                                percent={c.usage_pct}
                                remainingLabel={t('Reste', 'Left')}
                                remainingValue={formatGb(c.remaining_gb)}
                                warningLabel={t('À surveiller', 'Monitor usage')}
                                criticalLabel={t('Presque épuisé', 'Almost used')}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPackClient(c)}
                            className="h-8 px-2.5 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            {c.locked_npvt ? <Lock className="w-3.5 h-3.5" /> : <QrCode className="w-3.5 h-3.5" />}
                            <span>{t('Pack', 'Pack')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditError(null);
                              setEditClient(c);
                              setEditForm({
                                display_name: c.display_name,
                                phone: c.phone || '',
                                note: c.note || '',
                                template_id: c.template_id,
                                add_gb: 0,
                                add_days: 0,
                                max_login: c.max_login,
                                password: '',
                              });
                            }}
                            className="h-8 px-2.5 rounded-md border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{t('Gérer', 'Manage')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setTransferOwnerError(null);
                              setTransferClientModal(c);
                              setTransferTargetLogin('');
                              setTransferAdjustBalances(false);
                            }}
                            title={t('Transférer à un autre compte', 'Transfer owner')}
                            className="h-8 px-2 rounded-md border border-neutral-200 bg-white hover:bg-neutral-50 text-xs inline-flex items-center cursor-pointer"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleAdminClientAction(c, 'toggle')}
                            className="h-8 px-2 rounded-md border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-medium inline-flex items-center cursor-pointer disabled:opacity-40"
                            title={c.enabled ? t('Suspendre', 'Suspend') : t('Activer', 'Enable')}
                          >
                            {c.enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleAdminClientAction(c, 'kick')}
                            className="h-8 px-2 rounded-md border border-neutral-200 bg-white hover:bg-neutral-50 text-xs inline-flex items-center cursor-pointer disabled:opacity-40"
                            title="Kick"
                          >
                            <UserX className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setResetClient(c)}
                            className="h-8 px-2 rounded-md border border-neutral-200 bg-white hover:bg-neutral-50 text-xs inline-flex items-center cursor-pointer disabled:opacity-40"
                            title={t('Reset trafic', 'Reset traffic')}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setDeleteClient(c)}
                            className="h-8 px-2 rounded-md border border-red-200 bg-white hover:bg-red-50 text-xs text-[#DC2626] inline-flex items-center cursor-pointer disabled:opacity-40"
                            title={t('Supprimer', 'Delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* SUBTAB 4: FULL AUDIT LEDGER */}
          {subTab === 'ledger' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative flex-1 min-w-[200px] max-w-xs">
                    <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={ledgerSearch}
                      onChange={(e) => setLedgerSearch(e.target.value)}
                      placeholder={t('Rechercher compte, acteur, client SSH, note…', 'Search account, actor, SSH user, note…')}
                      className="w-full h-9 pl-9 pr-3 rounded-lg border border-neutral-200 bg-white text-xs focus:outline-none focus:border-[#0A0A0A]"
                    />
                  </div>
                  <select
                    value={ledgerTypeFilter}
                    onChange={(e) => setLedgerTypeFilter(e.target.value)}
                    className="h-9 px-2.5 rounded-lg border border-neutral-200 bg-white text-xs"
                  >
                    <option value="all">{t('Tous types', 'All types')}</option>
                    <option value="admin_credit">{t('Crédits Admin', 'Admin credits')}</option>
                    <option value="admin_debit">{t('Retraits Admin', 'Admin debits')}</option>
                    <option value="team_transfer_in">{t('Transferts équipe (+)', 'Team credits')}</option>
                    <option value="team_transfer_out">{t('Transferts équipe (-)', 'Team sends')}</option>
                    <option value="client_create">{t('Créations clients', 'Client creations')}</option>
                    <option value="client_add_gb">{t('Ajouts Go client', 'Client +GB')}</option>
                    <option value="client_reset_traffic">{t('Resets trafic', 'Traffic resets')}</option>
                    <option value="client_delete_refund">{t('Recrédits suppression', 'Deletion refunds')}</option>
                    <option value="admin_client_transfer">{t('Transferts propriétaire', 'Owner transfers')}</option>
                  </select>
                  <select
                    value={ledgerOwnerFilter}
                    onChange={(e) => setLedgerOwnerFilter(e.target.value)}
                    className="h-9 px-2.5 rounded-lg border border-neutral-200 bg-white text-xs font-mono"
                  >
                    <option value="all">{t('Tous comptes', 'All accounts')}</option>
                    {(data?.resellers || []).map((r) => (
                      <option key={r.login} value={r.login}>
                        @{r.login}
                      </option>
                    ))}
                  </select>
                </div>

                <a
                  href="/api/iphone/admin/export/ledger.csv"
                  download="iphone-grand-livre.csv"
                  className="h-9 px-3 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 self-start sm:self-auto"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('Exporter CSV', 'Export CSV')}</span>
                </a>
              </div>

              <div className="border border-neutral-200 rounded-lg bg-white divide-y divide-neutral-200 overflow-hidden">
                {filteredLedger.length === 0 ? (
                  <div className="p-8 text-center text-xs text-neutral-500">
                    {t('Aucun mouvement correspondant.', 'No matching ledger entries.')}
                  </div>
                ) : (
                  filteredLedger.map((tx) => (
                    <div key={tx.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium text-[#0A0A0A] truncate">
                          <span className="font-mono font-semibold">@{tx.reseller_login}</span> · {tx.note}
                        </div>
                        <div className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                          {formatDateTime(tx.created_at, lang)} · {t('Par', 'By')} @{tx.actor} · <span className="font-mono">{tx.type}</span>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <span className={`font-bold ${tx.delta_gb >= 0 ? 'text-[#16A34A]' : 'text-[#0A0A0A]'}`}>
                          {tx.delta_gb >= 0 ? '+' : ''}
                          {formatGb(tx.delta_gb)}
                        </span>
                        <div className="text-[11px] text-neutral-500">{formatGb(tx.balance_after_gb)}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* SUBTAB 5: EXTERNAL PANEL SETTINGS & DIAGNOSTICS */}
          {subTab === 'panel' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
              <form noValidate onSubmit={handleSavePanel} className="lg:col-span-2 border border-neutral-200 rounded-lg bg-white p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-[#0A0A0A]">{t('Connexion API du panel SSH externe', 'External SSH panel API connection')}</h3>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    {t(
                      'Aucun protocole n’est installé sur ce site. Les comptes sont pilotés à distance via l’API HTTPS de votre serveur panel.',
                      'No protocol is installed on this website. Accounts are managed remotely via your external panel HTTPS API.'
                    )}
                  </p>
                </div>

                {panelError && (
                  <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-[#DC2626]">
                    {panelError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">{t('URL du panel externe', 'External panel URL')}</label>
                    <input
                      type="url"
                      value={panelForm.panel_url}
                      onChange={(e) => setPanelForm((p) => ({ ...p, panel_url: e.target.value }))}
                      placeholder="https://abessserveur.pagnol.xyz/jPqnSEF8a5n"
                      className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-sm font-mono focus:outline-none focus:border-[#0A0A0A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">{t('Identifiant admin panel', 'Panel admin username')}</label>
                    <input
                      type="text"
                      value={panelForm.panel_username}
                      onChange={(e) => setPanelForm((p) => ({ ...p, panel_username: e.target.value }))}
                      placeholder="admin"
                      className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-sm font-mono focus:outline-none focus:border-[#0A0A0A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                      {t('Mot de passe admin panel', 'Panel admin password')}{' '}
                      {panel?.has_password && <span className="text-[#16A34A] font-normal">({t('enregistré', 'saved')})</span>}
                    </label>
                    <input
                      type="password"
                      value={panelForm.panel_password}
                      onChange={(e) => setPanelForm((p) => ({ ...p, panel_password: e.target.value }))}
                      placeholder={panel?.has_password ? '•••••••• (laisser vide pour conserver)' : t('Mot de passe panel', 'Panel password')}
                      className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-sm focus:outline-none focus:border-[#0A0A0A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">{t('Méthode SSH par défaut', 'Default SSH method')}</label>
                    <input
                      type="text"
                      value={panelForm.default_panel_method}
                      onChange={(e) => setPanelForm((p) => ({ ...p, default_panel_method: e.target.value }))}
                      placeholder="SSH WS"
                      className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-sm font-mono focus:outline-none focus:border-[#0A0A0A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                      {t('Suppression d’un client (recrédit Go)', 'Client deletion GB refund policy')}
                    </label>
                    <select
                      value={panelForm.refund_policy}
                      onChange={(e) => setPanelForm((p) => ({ ...p, refund_policy: e.target.value as any }))}
                      className="w-full h-10 px-3 rounded-lg border border-neutral-300 bg-white text-xs sm:text-sm focus:outline-none focus:border-[#0A0A0A]"
                    >
                      <option value="remaining">{t('Recréditer les Go non consommés', 'Refund remaining unconsumed GB')}</option>
                      <option value="unused_only">{t('Recréditer uniquement si < 50 Mo utilisés', 'Refund only if < 50 MB used')}</option>
                      <option value="none">{t('Aucun recrédit', 'No refund')}</option>
                    </select>
                  </div>
                </div>

                {testResult && (
                  <div className="px-3.5 py-2.5 rounded-lg border border-neutral-200 bg-neutral-50 text-xs font-medium text-[#16A34A] flex items-center gap-2">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>{testResult}</span>
                  </div>
                )}

                <div className="pt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingPanel}
                    className="h-10 px-5 rounded-lg bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {savingPanel ? t('Enregistrement…', 'Saving…') : t('Enregistrer la connexion', 'Save connection')}
                  </button>
                  <button
                    type="button"
                    disabled={testingPanel}
                    onClick={() => void handleTestPanel()}
                    className="h-10 px-4 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-[#0A0A0A] cursor-pointer disabled:opacity-50"
                  >
                    {testingPanel ? t('Test en cours…', 'Testing…') : t('Tester la connexion', 'Test connection')}
                  </button>
                </div>
              </form>

              {/* Capabilities Diagnostics */}
              <div className="border border-neutral-200 rounded-lg bg-white p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[#0A0A0A]">
                  <Activity className="w-4 h-4" />
                  <span>{t('Diagnostic serveur SSH', 'SSH server diagnostics')}</span>
                </div>
                <dl className="space-y-2.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-neutral-500">{t('État', 'Status')}</dt>
                    <dd className={`font-semibold ${panel?.connected ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                      {panel?.connected ? t('Opérationnel', 'Healthy') : t('Hors ligne', 'Offline')}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-neutral-500">{t('Latence API', 'API latency')}</dt>
                    <dd className="font-mono tabular-nums">{panel?.latency_ms ? `${panel.latency_ms} ms` : '—'}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-neutral-500">{t('Rôle compte API', 'API role')}</dt>
                    <dd className="font-mono text-right">{panel?.capabilities?.role || '—'}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-neutral-500">{t('Protocoles autorisés', 'Allowed protocols')}</dt>
                    <dd className="font-mono text-right">{panel?.capabilities?.allowed_protocols?.join(', ') || '—'}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-neutral-500">{t('Nœuds', 'Nodes')}</dt>
                    <dd className="font-mono text-right">{panel?.capabilities?.allowed_nodes?.join(', ') || '—'}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-neutral-500">{t('Limite abonnements', 'Max subs')}</dt>
                    <dd className="font-mono tabular-nums">{panel?.capabilities?.max_subscriptions_limit || '—'}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-neutral-500">{t('Comptes distants non suivis', 'Untracked remote accounts')}</dt>
                    <dd className="font-mono tabular-nums">{totals?.orphan_remote_count ?? 0}</dd>
                  </div>
                </dl>
              </div>

              <div className="lg:col-span-3 border border-neutral-200 rounded-lg bg-white p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-[#0A0A0A]">{t('Migrer les clients du panel précédent', 'Migrate clients from the previous panel')}</h3>
                  <p className="text-xs text-neutral-600 mt-1">
                    {t(
                      'Le panel destination est celui configuré ci-dessus. Configurez la source dans l’environnement serveur (IPHONE_MIGRATION_SOURCE_PANEL_URL, IPHONE_MIGRATION_SOURCE_PANEL_USERNAME et IPHONE_MIGRATION_SOURCE_PANEL_PASSWORD, ou IPHONE_MIGRATION_SOURCE_PANEL_TOKEN). Ces valeurs ne sont jamais renvoyées au navigateur. L’aperçu ne modifie aucun compte.',
                      'The destination is the panel configured above. Configure the source in the server environment (IPHONE_MIGRATION_SOURCE_PANEL_URL, IPHONE_MIGRATION_SOURCE_PANEL_USERNAME and IPHONE_MIGRATION_SOURCE_PANEL_PASSWORD, or IPHONE_MIGRATION_SOURCE_PANEL_TOKEN). These values are never sent to the browser. Preview does not modify accounts.'
                    )}
                  </p>
                </div>

                <div className="px-3.5 py-2.5 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-950">
                  {t(
                    'Les comptes sources ne sont pas supprimés. Les mots de passe absents de l’API source, les collisions, les comptes non suivis et ceux liés à un panel vendeur distinct sont bloqués. L’aperçu vérifie la lecture; il ne teste pas la création. La destination doit accepter l’API SSH de création, sinon la migration s’arrête compte par compte. Les compteurs de consommation ne sont pas transférables; quota, sessions et expiration sont vérifiés.',
                    'Source accounts are not deleted. Missing source passwords, collisions, untracked accounts and accounts tied to a separate vendor panel are blocked. Preview checks read access, not account creation. The destination must accept the SSH account creation API; otherwise migration stops per account. Usage counters cannot be transferred; quota, sessions and expiry are verified.'
                  )}
                </div>

                {migrationError && (
                  <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-[#DC2626]">
                    {migrationError}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={loadingMigrationPreview || runningMigration}
                    onClick={() => void handlePreviewPanelMigration()}
                    className="h-10 px-4 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-[#0A0A0A] cursor-pointer disabled:opacity-50"
                  >
                    {loadingMigrationPreview ? t('Analyse des panels…', 'Checking panels…') : t('Prévisualiser la migration', 'Preview migration')}
                  </button>
                  {migrationPreview && (
                    <button
                      type="button"
                      disabled={runningMigration || loadingMigrationPreview || (migrationPreview.status_counts.ready || 0) + (migrationPreview.status_counts.recoverable || 0) === 0}
                      onClick={() => void handleRunPanelMigration()}
                      className="h-10 px-5 rounded-lg bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {runningMigration ? t('Migration en cours…', 'Migrating…') : t('Migrer les comptes prêts', 'Migrate ready accounts')}
                    </button>
                  )}
                </div>

                {migrationPreview && (
                  <div className="space-y-3">
                    <div className="text-[11px] text-neutral-500">
                      {migrationPreview.source_accounts} {t('comptes source détectés', 'source accounts found')} · {migrationPreview.destination_accounts}{' '}
                      {t('comptes destination', 'destination accounts')} · {t('Prêts :', 'Ready:')}{' '}
                      {(migrationPreview.status_counts.ready || 0) + (migrationPreview.status_counts.recoverable || 0)}
                    </div>
                    <p className="text-[11px] text-amber-800">{migrationPreview.usage_warning}</p>
                    <div className="max-h-80 overflow-auto border border-neutral-200 rounded-lg divide-y divide-neutral-100">
                      {migrationResult
                        ? migrationResult.items.map((item) => (
                            <div key={item.username} className="px-3 py-2 text-xs flex items-start justify-between gap-3">
                              <span className="font-mono font-semibold">{item.username}</span>
                              <span className="text-right">
                                <span className="font-semibold">{item.status}</span>
                                <span className="block text-neutral-500">{item.message}</span>
                              </span>
                            </div>
                          ))
                        : migrationPreview.items.map((item) => (
                            <div key={item.id || item.username} className="px-3 py-2 text-xs grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                              <div className="min-w-0">
                                <div className="font-mono font-semibold truncate">{item.username}</div>
                                <div className="text-neutral-500 truncate">
                                  {item.display_name || '—'} · {formatGb(item.quota_gb)} · {item.expire_date?.slice(0, 10) || '—'}
                                </div>
                              </div>
                              <div className="text-right">
                                <div className={`font-semibold ${item.status === 'ready' || item.status === 'recoverable' ? 'text-[#15803D]' : 'text-amber-800'}`}>
                                  {item.status}
                                </div>
                                <div className="text-[11px] text-neutral-500 max-w-xs">{item.message}</div>
                              </div>
                            </div>
                          ))}
                      {migrationPreview.items.length === 0 && (
                        <div className="p-4 text-center text-xs text-neutral-500">{t('Aucun compte source trouvé.', 'No source accounts found.')}</div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="lg:col-span-3 border border-red-200 rounded-lg bg-white p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-red-800">{t('Zone de danger · supprimer les clients iPhone', 'Danger zone · delete iPhone clients')}</h3>
                  <p className="text-xs text-neutral-600 mt-1">
                    {t(
                      'L’aperçu est sans effet. La confirmation supprime uniquement les fiches client iPhone NPV et leurs comptes SSH explicitement liés. Les comptes revendeurs/distributeurs, soldes, grand livre, paramètres du panel, modèles et forfaits sont conservés. Les comptes SSH non liés aux fiches NPV ne sont jamais recherchés ni supprimés.',
                      'Preview is read-only. Confirmation deletes only iPhone NPV client records and their explicitly linked SSH accounts. Reseller/distributor accounts, balances, ledger, panel settings, templates and packages are preserved. SSH accounts not linked to NPV records are never searched or deleted.'
                    )}
                  </p>
                </div>

                {clientPurgeError && (
                  <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-800">
                    {clientPurgeError}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={loadingClientPurgePreview || runningClientPurge}
                    onClick={() => void handlePreviewClientPurge()}
                    className="h-10 px-4 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-[#0A0A0A] cursor-pointer disabled:opacity-50"
                  >
                    {loadingClientPurgePreview
                      ? t('Préparation de l’aperçu…', 'Preparing preview…')
                      : t('Prévisualiser la suppression', 'Preview deletion')}
                  </button>
                  {clientPurgePreview && clientPurgePreview.client_count > 0 && (
                    <button
                      type="button"
                      disabled={runningClientPurge || loadingClientPurgePreview}
                      onClick={() => setShowClientPurgeConfirmation(true)}
                      className="h-10 px-4 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {t('Continuer vers la confirmation', 'Continue to confirmation')}
                    </button>
                  )}
                </div>

                {clientPurgePreview && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-2 text-xs">
                    <div className="font-semibold text-amber-950">
                      {t('Aperçu sans suppression :', 'Read-only preview:')} {clientPurgePreview.client_count}{' '}
                      {t('fiche(s) client iPhone', 'iPhone client record(s)')}
                    </div>
                    <div className="text-amber-900">
                      {clientPurgePreview.linked_remote_accounts} {t('compte(s) SSH lié(s)', 'linked SSH account(s)')} ·{' '}
                      {clientPurgePreview.vendor_panel_accounts} {t('sur panel vendeur', 'on vendor panels')} ·{' '}
                      {clientPurgePreview.missing_remote_ids} {t('sans identifiant distant', 'without a remote ID')}
                    </div>
                    <div className="text-amber-900">
                      {t(
                        'Aucun autre compte SSH ne sera touché. Les fiches dont la suppression distante échoue seront gardées pour reprise.',
                        'No other SSH accounts will be touched. Records whose remote deletion fails will be kept for retry.'
                      )}
                    </div>
                  </div>
                )}

                {clientPurgeResult && (
                  <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4 space-y-2 text-xs">
                    <div className="font-semibold text-[#0A0A0A]">
                      {clientPurgeResult.deleted_records} {t('fiche(s) supprimée(s)', 'record(s) deleted')} ·{' '}
                      {clientPurgeResult.deleted_remote_accounts} {t('compte(s) distant(s) supprimé(s)', 'remote account(s) deleted')} ·{' '}
                      {clientPurgeResult.failed} {t('échec(s)', 'failure(s)')} · {clientPurgeResult.remaining_clients}{' '}
                      {t('fiche(s) restante(s)', 'record(s) remaining')}
                    </div>
                    {clientPurgeResult.items.filter((item) => item.status === 'failed').map((item) => (
                      <div key={item.username} className="text-red-800">
                        <span className="font-mono font-semibold">{item.username}</span>: {item.message}
                      </div>
                    ))}
                    {clientPurgeResult.failed > 0 && (
                      <button
                        type="button"
                        disabled={loadingClientPurgePreview || runningClientPurge}
                        onClick={() => void handlePreviewClientPurge()}
                        className="h-9 px-3 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-[#0A0A0A] cursor-pointer disabled:opacity-50"
                      >
                        {t('Prévisualiser les fiches restantes', 'Preview remaining records')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* MODAL: ADJUST RESELLER GB */}
      {gbModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-neutral-200 rounded-lg shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#0A0A0A]">
                  {t('Solde Go iPhone', 'iPhone GB balance')} · @{gbModal.login}
                </h3>
                <p className="text-[11px] text-neutral-500 font-mono">
                  {t('Solde actuel :', 'Current balance:')} {formatGb(gbModal.available)}
                </p>
              </div>
              <button type="button" onClick={() => setGbModal(null)} className="p-1 text-neutral-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form noValidate onSubmit={handleAdjustGb} className="p-5 space-y-4">
              {gbError && (
                <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-[#DC2626]">
                  {gbError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5 p-1 bg-neutral-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setGbForm((p) => ({ ...p, mode: 'credit' }))}
                  className={`py-2 rounded-md text-xs font-semibold cursor-pointer ${
                    gbForm.mode === 'credit' ? 'npv-tab-active' : 'text-neutral-600'
                  }`}
                >
                  + {t('Créditer des Go', 'Credit GB')}
                </button>
                <button
                  type="button"
                  onClick={() => setGbForm((p) => ({ ...p, mode: 'debit' }))}
                  className={`py-2 rounded-md text-xs font-semibold cursor-pointer ${
                    gbForm.mode === 'debit' ? 'npv-tab-active' : 'text-neutral-600'
                  }`}
                >
                  − {t('Retirer des Go', 'Debit GB')}
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">{t('Quantité (Go)', 'Amount (GB)')}</label>
                {gbForm.mode === 'credit' && (data?.packages?.length || 0) > 0 && (
                  <div className="mb-2">
                    <div className="text-[11px] font-semibold text-neutral-600 mb-1.5">{t('Créditer sous forme de forfait', 'Credit as a package')}</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {data!.packages!.filter((pkg) => pkg.enabled).map((pkg) => (
                        <button
                          key={pkg.id}
                          type="button"
                          onClick={() => setGbForm((p) => ({
                            ...p,
                            gb: pkg.quota_gb,
                            note: p.note || `${pkg.name} · ${pkg.quota_gb} Go · ${pkg.duration_days}j`,
                          }))}
                          className={`p-2 rounded-lg border text-left cursor-pointer ${
                            gbForm.gb === pkg.quota_gb
                              ? 'border-[#0A0A0A] bg-neutral-50'
                              : 'border-neutral-200 bg-white hover:bg-neutral-50'
                          }`}
                        >
                          <div className="text-xs font-bold text-[#0A0A0A] truncate">{pkg.name}</div>
                          <div className="text-[11px] text-neutral-500 font-mono mt-0.5">
                            {pkg.quota_gb} Go · {pkg.duration_days}j · {pkg.max_login} {t('app.', 'dev.')}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[10, 25, 50, 100, 250, 500].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setGbForm((p) => ({ ...p, gb: v }))}
                      className={`px-2.5 py-1 rounded-md border text-xs font-mono font-semibold cursor-pointer ${
                        gbForm.gb === v
                          ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                          : 'bg-white text-[#0A0A0A] border-neutral-300'
                      }`}
                    >
                      {v} Go
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  step="0.5"
                  value={gbForm.gb}
                  onChange={(e) => setGbForm((p) => ({ ...p, gb: Number(e.target.value) }))}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">{t('Note / Référence commande', 'Order note / reference')}</label>
                <input
                  type="text"
                  value={gbForm.note}
                  onChange={(e) => setGbForm((p) => ({ ...p, note: e.target.value }))}
                  placeholder={t('Ex : Commande 100 Go validée par WhatsApp', 'E.g. 100 GB order validated via WhatsApp')}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-xs sm:text-sm focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              {gbForm.mode === 'credit' && (
                <label className="flex items-center gap-2 text-xs text-neutral-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gbForm.auto_enable}
                    onChange={(e) => setGbForm((p) => ({ ...p, auto_enable: e.target.checked }))}
                    className="rounded border-neutral-300 accent-[#0A0A0A]"
                  />
                  <span>{t('Activer automatiquement l’accès Espace iPhone pour ce compte', 'Automatically enable iPhone Space access')}</span>
                </label>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setGbModal(null)}
                  className="h-10 px-4 rounded-lg border border-neutral-300 text-xs font-semibold cursor-pointer"
                >
                  {t('Annuler', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingGb}
                  className="h-10 px-5 rounded-lg bg-[#0A0A0A] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingGb ? t('Validation…', 'Applying…') : t('Valider', 'Confirm')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT ACCOUNT NOTE */}
      {noteModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-neutral-200 rounded-lg shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0A0A0A]">
                {t('Note admin', 'Admin note')} · @{noteModal.login}
              </h3>
              <button type="button" onClick={() => setNoteModal(null)} className="p-1 text-neutral-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form noValidate onSubmit={handleSaveResellerNote} className="p-5 space-y-4">
              <textarea
                rows={3}
                value={noteModal.note}
                onChange={(e) => setNoteModal((p) => (p ? { ...p, note: e.target.value } : p))}
                placeholder={t('Note interne sur ce compte…', 'Internal note about this account…')}
                className="w-full p-3 rounded-lg border border-neutral-300 text-xs focus:outline-none focus:border-[#0A0A0A]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNoteModal(null)}
                  className="h-9 px-3.5 rounded-lg border border-neutral-300 text-xs font-semibold cursor-pointer"
                >
                  {t('Annuler', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingNote}
                  className="h-9 px-4 rounded-lg bg-[#0A0A0A] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingNote ? t('Sauvegarde…', 'Saving…') : t('Enregistrer', 'Save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATE / EDIT QUICK PACKAGE OFFER */}
      {pkgModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-neutral-200 rounded-lg shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0A0A0A]">
                {pkgModal.id ? t('Modifier l’offre rapide', 'Edit quick offer') : t('Nouvelle offre rapide', 'New quick offer')}
              </h3>
              <button type="button" onClick={() => setPkgModal(null)} className="p-1 text-neutral-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form noValidate onSubmit={handleSavePackage} className="p-5 space-y-4">
              {pkgError && (
                <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-[#DC2626]">
                  {pkgError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1">{t('Nom de l’offre', 'Offer name')}</label>
                <input
                  type="text"
                  value={pkgModal.name}
                  onChange={(e) => setPkgModal((p) => (p ? { ...p, name: e.target.value } : p))}
                  placeholder="Ex : Standard Mois 15 Go"
                  className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs sm:text-sm focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Quota (Go)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={pkgModal.quota_gb}
                    onChange={(e) => setPkgModal((p) => (p ? { ...p, quota_gb: Number(e.target.value) } : p))}
                    className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">{t('Durée (jours)', 'Duration (days)')}</label>
                  <input
                    type="number"
                    value={pkgModal.duration_days}
                    onChange={(e) => setPkgModal((p) => (p ? { ...p, duration_days: Number(e.target.value) } : p))}
                    className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">{t('Sessions max', 'Max sessions')}</label>
                  <input
                    type="number"
                    value={pkgModal.max_login}
                    onChange={(e) => setPkgModal((p) => (p ? { ...p, max_login: Number(e.target.value) } : p))}
                    className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">{t('Prix indicatif (FCFA)', 'Suggested price (FCFA)')}</label>
                  <input
                    type="number"
                    value={pkgModal.suggested_price_fcfa}
                    onChange={(e) => setPkgModal((p) => (p ? { ...p, suggested_price_fcfa: Number(e.target.value) } : p))}
                    className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">{t('Modèle lié (optionnel)', 'Linked template (optional)')}</label>
                <select
                  value={pkgModal.template_id}
                  onChange={(e) => setPkgModal((p) => (p ? { ...p, template_id: e.target.value } : p))}
                  className="w-full h-9 px-3 rounded-md border border-neutral-300 bg-white text-xs"
                >
                  <option value="">{t('Libre (selon choix revendeur)', 'Any (reseller choice)')}</option>
                  {(data?.templates || []).map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={pkgModal.enabled}
                  onChange={(e) => setPkgModal((p) => (p ? { ...p, enabled: e.target.checked } : p))}
                  className="accent-[#0A0A0A]"
                />
                <span>{t('Visible dans les choix rapides des revendeurs', 'Visible in reseller quick presets')}</span>
              </label>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPkgModal(null)}
                  className="h-9 px-3.5 rounded-lg border border-neutral-300 text-xs font-semibold cursor-pointer"
                >
                  {t('Annuler', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingPkg}
                  className="h-9 px-4 rounded-lg bg-[#0A0A0A] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingPkg ? t('Enregistrement…', 'Saving…') : t('Enregistrer', 'Save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATE / EDIT NPV TEMPLATE */}
      {tplModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white border border-neutral-200 rounded-lg shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold text-[#0A0A0A]">
                {tplModal.id ? t('Modifier le modèle NPV', 'Edit NPV template') : t('Nouveau modèle NPV (npvt-ssh://)', 'New NPV template (npvt-ssh://)')}
              </h3>
              <button type="button" onClick={() => setTplModal(null)} className="p-1 text-neutral-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form noValidate onSubmit={handleSaveTemplate} className="p-5 space-y-4 overflow-y-auto">
              {tplError && (
                <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-[#DC2626]">
                  {tplError}
                </div>
              )}

              {/* Locked .npvt File Uploader */}
              <div className="p-3.5 rounded-lg border border-neutral-300 bg-white space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[#0A0A0A] flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5" />
                      <span>{t('Fichier .npvt verrouillé (recommandé)', 'Locked .npvt file (recommended)')}</span>
                    </div>
                    <p className="text-[11px] text-neutral-500 mt-0.5">
                      {t(
                        'Exportez votre configuration verrouillée depuis NPV Tunnel (SSH Username/Password vides) puis importez-la ici.',
                        'Export your locked config from NPV Tunnel (SSH Username/Password blank) and upload it here.'
                      )}
                    </p>
                  </div>
                  <label className="h-8 px-3 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap self-start sm:self-auto shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {pendingNpvtFile || tplModal.locked_npvt ? t('Changer le .npvt', 'Change .npvt') : t('Choisir un .npvt', 'Choose .npvt')}
                    </span>
                    <input
                      type="file"
                      accept=".npvt,.npvs,.npv4"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        e.currentTarget.value = '';
                        if (!file) return;
                        const err = validateNpvtFile(file);
                        if (err) {
                          setTplError(err);
                          return;
                        }
                        setTplError(null);
                        setPendingNpvtFile(file);
                        setTplModal((prev) =>
                          prev && !prev.name ? { ...prev, name: file.name.replace(/\.(npvt|npvs|npv4)$/i, '') } : prev
                        );
                      }}
                    />
                  </label>
                </div>

                {(pendingNpvtFile || tplModal.locked_npvt) && (
                  <div className="pt-2 border-t border-neutral-100 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-[#0A0A0A] truncate">
                        {pendingNpvtFile
                          ? `${pendingNpvtFile.name} (${formatBytes(pendingNpvtFile.size)}) · ${t('prêt à envoyer', 'ready to upload')}`
                          : `${tplModal.locked_npvt!.filename} (${formatBytes(tplModal.locked_npvt!.size_bytes)})`}
                      </span>
                      {pendingNpvtFile && (
                        <button
                          type="button"
                          onClick={() => setPendingNpvtFile(null)}
                          className="text-[11px] text-neutral-500 hover:text-[#DC2626] cursor-pointer shrink-0"
                        >
                          {t('Retirer', 'Clear')}
                        </button>
                      )}
                    </div>
                    <label className="flex items-center gap-2 text-[11px] text-neutral-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pendingHideLink}
                        onChange={(e) => setPendingHideLink(e.target.checked)}
                        className="accent-[#0A0A0A]"
                      />
                      <span>
                        {t(
                          'Masquer le lien npvt-ssh:// en clair aux revendeurs et clients (Host/Payload invisibles)',
                          'Hide raw npvt-ssh:// link from resellers and clients (Host/Payload hidden)'
                        )}
                      </span>
                    </label>
                  </div>
                )}
              </div>

              {/* Quick 1-click npvt-ssh:// importer */}
              <div className="p-3.5 rounded-lg border border-neutral-200 bg-neutral-50 space-y-2">
                <label className="block text-xs font-semibold text-[#0A0A0A]">
                  <KeyRound className="w-3.5 h-3.5 inline mr-1.5" />
                  {t('Importer un lien npvt-ssh:// existant (optionnel)', 'Import an existing npvt-ssh:// link (optional)')}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={importLink}
                    onChange={(e) => setImportLink(e.target.value)}
                    placeholder="npvt-ssh://eyJzc2hDb25maWdUeXBlI..."
                    className="flex-1 h-9 px-3 rounded-md border border-neutral-300 bg-white text-xs font-mono focus:outline-none focus:border-[#0A0A0A]"
                  />
                  <button
                    type="button"
                    disabled={decodingLink || !importLink.trim()}
                    onClick={() => void handleDecodeLink()}
                    className="h-9 px-3.5 rounded-md bg-[#0A0A0A] text-white text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    {decodingLink ? t('Décodage…', 'Decoding…') : t('Décoder & remplir', 'Decode & fill')}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">{t('Nom du modèle', 'Template name')}</label>
                  <input
                    type="text"
                    value={tplModal.name}
                    onChange={(e) => setTplModal((p) => (p ? { ...p, name: e.target.value } : p))}
                    placeholder="Geny Orange iPhone"
                    className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs sm:text-sm focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">{t('Opérateur', 'Operator')}</label>
                  <input
                    type="text"
                    value={tplModal.operator}
                    onChange={(e) => setTplModal((p) => (p ? { ...p, operator: e.target.value } : p))}
                    placeholder="Orange / MTN"
                    className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs sm:text-sm focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">{t('Méthode panel', 'Panel method')}</label>
                  <input
                    type="text"
                    value={tplModal.panel_method}
                    onChange={(e) => setTplModal((p) => (p ? { ...p, panel_method: e.target.value } : p))}
                    placeholder="SSH WS"
                    className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs font-mono focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold mb-1">
                    SSH Host{' '}
                    {(pendingNpvtFile || tplModal.locked_npvt) && (
                      <span className="font-normal text-neutral-400">({t('optionnel avec .npvt', 'optional with .npvt')})</span>
                    )}
                  </label>
                  <input
                    type="text"
                    value={tplModal.protocol.sshHost}
                    onChange={(e) =>
                      setTplModal((p) => (p ? { ...p, protocol: { ...p.protocol, sshHost: e.target.value } } : p))
                    }
                    placeholder="m.batch.com"
                    className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs font-mono focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">SSH Port</label>
                  <input
                    type="number"
                    value={tplModal.protocol.sshPort}
                    onChange={(e) =>
                      setTplModal((p) => (p ? { ...p, protocol: { ...p.protocol, sshPort: Number(e.target.value) } } : p))
                    }
                    className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs font-mono focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">UDPGW Port</label>
                  <input
                    type="number"
                    value={tplModal.protocol.udpgwPort}
                    onChange={(e) =>
                      setTplModal((p) => (p ? { ...p, protocol: { ...p.protocol, udpgwPort: Number(e.target.value) } } : p))
                    }
                    className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs font-mono focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Config Type</label>
                  <select
                    value={tplModal.protocol.sshConfigType}
                    onChange={(e) =>
                      setTplModal((p) => (p ? { ...p, protocol: { ...p.protocol, sshConfigType: e.target.value } } : p))
                    }
                    className="w-full h-9 px-2.5 rounded-md border border-neutral-300 bg-white text-xs font-mono focus:outline-none focus:border-[#0A0A0A]"
                  >
                    <option value="SSH-Payload">SSH-Payload</option>
                    <option value="SSH-Direct">SSH-Direct</option>
                    <option value="SSH-SSL">SSH-SSL</option>
                    <option value="SSH-SSL-Payload">SSH-SSL-Payload</option>
                    <option value="SSH-DNSTT">SSH-DNSTT</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">SNI (optionnel)</label>
                  <input
                    type="text"
                    value={tplModal.protocol.sni}
                    onChange={(e) =>
                      setTplModal((p) => (p ? { ...p, protocol: { ...p.protocol, sni: e.target.value } } : p))
                    }
                    className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs font-mono focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">HTTP Proxy (optionnel)</label>
                  <input
                    type="text"
                    value={tplModal.protocol.httpProxy}
                    onChange={(e) =>
                      setTplModal((p) => (p ? { ...p, protocol: { ...p.protocol, httpProxy: e.target.value } } : p))
                    }
                    className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs font-mono focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Payload WebSocket / HTTP</label>
                <textarea
                  rows={4}
                  value={tplModal.protocol.payload}
                  onChange={(e) =>
                    setTplModal((p) => (p ? { ...p, protocol: { ...p.protocol, payload: e.target.value } } : p))
                  }
                  placeholder="GET / HTTP/1.1[crlf]Host: ..."
                  className="w-full p-2.5 rounded-md border border-neutral-300 text-xs font-mono focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Hosts CloudFront (rotation aléatoire à la création client)
                </label>
                <textarea
                  rows={3}
                  value={(tplModal.cloudfront_hosts || []).join('\n')}
                  onChange={(e) =>
                    setTplModal((p) =>
                      p
                        ? {
                            ...p,
                            cloudfront_hosts: e.target.value
                              .split(/[\r\n,;]+/)
                              .map((s) => s.trim())
                              .filter(Boolean),
                          }
                        : p
                    )
                  }
                  placeholder={'d2mfaimoxmhfp5.cloudfront.net\nd1lyml5b12atm2.cloudfront.net'}
                  className="w-full p-2.5 rounded-md border border-neutral-300 text-xs font-mono focus:outline-none focus:border-[#0A0A0A]"
                />
                <p className="text-[11px] text-neutral-500 mt-1">
                  Un host par ligne (ou séparés par des virgules). À chaque création de client, un host est choisi
                  aléatoirement et injecté dans le payload (remplace <code>[cf_host]</code> ou{' '}
                  <code>*.cloudfront.net</code>).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tplModal.enabled}
                    onChange={(e) => setTplModal((p) => (p ? { ...p, enabled: e.target.checked } : p))}
                    className="accent-[#0A0A0A]"
                  />
                  <span>{t('Modèle actif pour les revendeurs', 'Template visible to resellers')}</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tplModal.protocol.udpgwTransparentDNS}
                    onChange={(e) =>
                      setTplModal((p) =>
                        p ? { ...p, protocol: { ...p.protocol, udpgwTransparentDNS: e.target.checked } } : p
                      )
                    }
                    className="accent-[#0A0A0A]"
                  />
                  <span>UDPGW Transparent DNS</span>
                </label>
              </div>

              <div className="pt-2 border-t border-neutral-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTplModal(null)}
                  className="h-10 px-4 rounded-lg border border-neutral-300 text-xs font-semibold cursor-pointer"
                >
                  {t('Annuler', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingTpl}
                  className="h-10 px-5 rounded-lg bg-[#0A0A0A] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingTpl ? t('Enregistrement…', 'Saving…') : t('Enregistrer le modèle', 'Save template')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CLIENT PACK (ADMIN VIEW) */}
      {packClient && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-white border border-neutral-200 rounded-lg shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#0A0A0A] truncate">
                  {packClient.display_name} · <span className="font-mono text-neutral-500">@{packClient.reseller_login}</span>
                </h3>
                <p className="text-[11px] text-neutral-500">
                  {packClient.template_name} · {formatGb(packClient.quota_gb)} · {packClient.max_login} {t('session(s)', 'session(s)')}
                </p>
              </div>
              <button type="button" onClick={() => setPackClient(null)} className="p-1 text-neutral-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto">
              {packClient.public_card_url && (
                <div className="p-3 rounded-lg border border-neutral-200 bg-neutral-50 space-y-2">
                  <p className="text-[11px] text-neutral-600">
                    {t(
                      'Le client verra uniquement les Go consommés et restants sur cette page.',
                      'The client will only see used and remaining GB on this page.'
                    )}
                  </p>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-mono text-[11px]">{`${window.location.origin}${packClient.public_card_url}`}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void copyText('admin_card', `${window.location.origin}${packClient.public_card_url}`)}
                        className="h-7 px-2 rounded border border-neutral-300 bg-white font-semibold cursor-pointer"
                      >
                        {copiedKey === 'admin_card' ? t('Copié', 'Copied') : t('Copier', 'Copy')}
                      </button>
                      <a
                        href={packClient.public_card_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-7 px-2 rounded border border-neutral-300 bg-white inline-flex items-center"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              )}

              {packClient.locked_npvt && (
                <div className="p-3 rounded-lg border border-neutral-300 bg-neutral-50 flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono truncate inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    {packClient.locked_npvt.filename}
                  </span>
                  <a
                    href={packClient.locked_npvt.download_url}
                    download={packClient.locked_npvt.filename}
                    className="h-8 px-3 rounded bg-[#0A0A0A] text-white font-semibold inline-flex items-center gap-1 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.npvt</span>
                  </a>
                </div>
              )}

              {packQr && packClient.npvt_link && (
                <div className="flex justify-center">
                  <div className="p-2.5 border border-neutral-200 rounded-lg bg-white">
                    <img src={packQr} alt="QR" className="w-36 h-36 block" />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg border border-neutral-200 bg-neutral-50">
                  <div className="text-[11px] text-neutral-500 flex justify-between">
                    <span>SSH User</span>
                    <button type="button" onClick={() => void copyText('au', packClient.username)} className="cursor-pointer">
                      {copiedKey === 'au' ? <Check className="w-3 h-3 text-[#16A34A]" /> : <Copy className="w-3 h-3" />}
                    </button>
                  </div>
                  <div className="font-mono font-semibold truncate mt-0.5">{packClient.username}</div>
                </div>
                <div className="p-2.5 rounded-lg border border-neutral-200 bg-neutral-50">
                  <div className="text-[11px] text-neutral-500 flex justify-between">
                    <span>Password</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={regenPassBusy}
                        onClick={() => void handleRegenerateClientPassword(packClient)}
                        className="cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${regenPassBusy ? 'animate-spin' : ''}`} />
                      </button>
                      <button type="button" onClick={() => void copyText('ap', packClient.password)} className="cursor-pointer">
                        {copiedKey === 'ap' ? <Check className="w-3 h-3 text-[#16A34A]" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                  <div className="font-mono font-semibold truncate mt-0.5">{packClient.password}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADMIN EDIT / +GB / +DAYS / PASSWORD */}
      {editClient && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-white border border-neutral-200 rounded-lg shadow-xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0A0A0A]">
                {t('Gérer', 'Manage')} · {editClient.display_name}
              </h3>
              <button type="button" onClick={() => setEditClient(null)} className="p-1 text-neutral-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form noValidate onSubmit={handleSaveClientEdit} className="p-5 space-y-4">
              {editError && (
                <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-[#DC2626]">
                  {editError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">{t('Nom', 'Name')}</label>
                  <input
                    type="text"
                    value={editForm.display_name}
                    onChange={(e) => setEditForm((p) => ({ ...p, display_name: e.target.value }))}
                    className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">WhatsApp</label>
                  <input
                    type="text"
                    value={editForm.phone}
                    onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t('Modèle', 'Template')}</label>
                <select
                  value={editForm.template_id}
                  onChange={(e) => setEditForm((p) => ({ ...p, template_id: e.target.value }))}
                  className="w-full h-9 px-3 rounded-md border border-neutral-300 bg-white text-xs sm:text-sm"
                >
                  {(data?.templates || []).map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">+ Go</label>
                  <input
                    type="number"
                    step="0.5"
                    value={editForm.add_gb}
                    onChange={(e) => setEditForm((p) => ({ ...p, add_gb: Number(e.target.value) }))}
                    className="w-full h-9 px-2.5 rounded-md border border-neutral-300 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">+ Jours</label>
                  <input
                    type="number"
                    value={editForm.add_days}
                    onChange={(e) => setEditForm((p) => ({ ...p, add_days: Number(e.target.value) }))}
                    className="w-full h-9 px-2.5 rounded-md border border-neutral-300 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Sessions</label>
                  <input
                    type="number"
                    value={editForm.max_login}
                    onChange={(e) => setEditForm((p) => ({ ...p, max_login: Number(e.target.value) }))}
                    className="w-full h-9 px-2.5 rounded-md border border-neutral-300 text-xs font-mono tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t('Nouveau mot de passe SSH (optionnel)', 'New SSH password')}</label>
                <input
                  type="text"
                  value={editForm.password}
                  onChange={(e) => setEditForm((p) => ({ ...p, password: e.target.value }))}
                  placeholder={t('Laisser vide pour conserver', 'Leave blank to keep')}
                  className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t('Note', 'Note')}</label>
                <input
                  type="text"
                  value={editForm.note}
                  onChange={(e) => setEditForm((p) => ({ ...p, note: e.target.value }))}
                  className="w-full h-9 px-3 rounded-md border border-neutral-300 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditClient(null)} className="h-9 px-3.5 rounded-lg border border-neutral-300 text-xs font-semibold cursor-pointer">
                  {t('Annuler', 'Cancel')}
                </button>
                <button type="submit" disabled={savingEdit} className="h-9 px-4 rounded-lg bg-[#0A0A0A] text-white text-xs font-semibold cursor-pointer disabled:opacity-50">
                  {savingEdit ? t('Sauvegarde…', 'Saving…') : t('Enregistrer', 'Save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: TRANSFER CLIENT OWNER */}
      {transferClientModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-neutral-200 rounded-lg shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#0A0A0A]">{t('Transférer la propriété du client', 'Transfer client owner')}</h3>
                <p className="text-[11px] font-mono text-neutral-500">
                  {transferClientModal.display_name} ({transferClientModal.username}) · @{transferClientModal.reseller_login}
                </p>
              </div>
              <button type="button" onClick={() => setTransferClientModal(null)} className="p-1 text-neutral-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form noValidate onSubmit={handleTransferClientOwner} className="p-5 space-y-4">
              {transferOwnerError && (
                <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-[#DC2626]">
                  {transferOwnerError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold mb-1">{t('Nouveau compte gestionnaire', 'Target manager account')}</label>
                <select
                  value={transferTargetLogin}
                  onChange={(e) => setTransferTargetLogin(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-300 bg-white text-xs font-mono"
                >
                  <option value="">{t('Choisir un compte…', 'Select account…')}</option>
                  {(data?.resellers || [])
                    .filter((r) => r.login !== transferClientModal.reseller_login)
                    .map((r) => (
                      <option key={r.login} value={r.login}>
                        @{r.login} ({r.name}) · {formatGb(r.available_gb)}
                      </option>
                    ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={transferAdjustBalances}
                  onChange={(e) => setTransferAdjustBalances(e.target.checked)}
                  className="accent-[#0A0A0A]"
                />
                <span>
                  {t(
                    `Ajuster les soldes alloués (${formatGb(transferClientModal.quota_gb)} recrédités à l’ancien / déduits du nouveau)`,
                    `Adjust allocated GB balances (${formatGb(transferClientModal.quota_gb)} refunded / deducted)`
                  )}
                </span>
              </label>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setTransferClientModal(null)} className="h-9 px-3.5 rounded-lg border border-neutral-300 text-xs font-semibold cursor-pointer">
                  {t('Annuler', 'Cancel')}
                </button>
                <button type="submit" disabled={transferringOwner} className="h-9 px-4 rounded-lg bg-[#0A0A0A] text-white text-xs font-semibold cursor-pointer disabled:opacity-50">
                  {transferringOwner ? t('Transfert…', 'Transferring…') : t('Confirmer le transfert', 'Confirm transfer')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADMIN RESET TRAFFIC CONFIRM */}
      {resetClient && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-neutral-200 rounded-lg p-5 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-[#0A0A0A]">{t('Réinitialiser le trafic ?', 'Reset traffic?')}</h3>
            <p className="text-xs text-neutral-600">
              {t(
                `Le compteur de ${resetClient.display_name} (${resetClient.username}) sera remis à 0 Go sur le panel SSH.`,
                `Traffic counter for ${resetClient.display_name} (${resetClient.username}) will reset to 0 GB.`
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResetClient(null)} className="h-9 px-3.5 rounded-lg border border-neutral-300 text-xs font-semibold cursor-pointer">
                {t('Annuler', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busyClientId === resetClient.id}
                onClick={() => void handleAdminClientAction(resetClient, 'reset-traffic')}
                className="h-9 px-4 rounded-lg bg-[#0A0A0A] text-white text-xs font-semibold cursor-pointer"
              >
                {t('Confirmer', 'Confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {resellerQuotaResetDialog && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4">
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void handleRunResellerQuotaReset();
            }}
            className="w-full max-w-lg bg-white border border-amber-300 rounded-xl p-5 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-amber-900">
              {resellerQuotaResetDialog.mode === 'reset'
                ? t('Confirmer le reset des soldes disponibles', 'Confirm available balance reset')
                : t('Confirmer le retour arrière', 'Confirm rollback')}
            </h3>
            <p className="text-sm text-neutral-700">
              {resellerQuotaResetDialog.mode === 'reset'
                ? t(
                    `Le reset ramènera à zéro le solde disponible de ${resellerQuotaResetPreview?.accounts_to_reset || 0} compte(s), en ajustant uniquement leur crédit au montant alloué. Une sauvegarde réversible sera créée. Aucun solde alloué ni mouvement de grand livre ne sera modifié.`,
                    `This will zero the available balance of ${resellerQuotaResetPreview?.accounts_to_reset || 0} account(s), changing only credited quota to the already allocated amount. A reversible backup will be created. Allocated balances and ledger entries will not change.`
                  )
                : t(
                    'La restauration remettra les anciens crédits uniquement si les soldes crédités et alloués sont encore ceux du reset. Si un compte a reçu un nouveau mouvement, toute la restauration sera refusée afin de ne pas l’écraser.',
                    'Rollback restores the previous credits only if credited and allocated balances still match the reset snapshot. If any account has new balance activity, the entire rollback is refused to avoid overwriting it.'
                  )}
            </p>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-neutral-800">
                {resellerQuotaResetDialog.mode === 'reset'
                  ? t('Tapez exactement SUPPRIMER pour continuer', 'Type exactly SUPPRIMER to continue')
                  : t('Tapez exactement RESTAURER pour continuer', 'Type exactly RESTAURER to continue')}
              </span>
              <input
                autoFocus
                value={resellerQuotaResetConfirmation}
                onChange={(event) => setResellerQuotaResetConfirmation(event.target.value)}
                autoComplete="off"
                spellCheck={false}
                className="w-full h-11 px-3 rounded-lg border border-amber-300 bg-white font-mono text-sm tracking-wider focus:outline-none focus:border-amber-800"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={runningResellerQuotaReset}
                onClick={() => {
                  setResellerQuotaResetDialog(null);
                  setResellerQuotaResetConfirmation('');
                }}
                className="h-10 px-4 rounded-lg border border-neutral-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {t('Annuler', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={
                  runningResellerQuotaReset ||
                  resellerQuotaResetConfirmation !== (resellerQuotaResetDialog.mode === 'reset' ? 'SUPPRIMER' : 'RESTAURER')
                }
                className="h-10 px-4 rounded-lg bg-amber-800 hover:bg-amber-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {runningResellerQuotaReset
                  ? t('Traitement…', 'Working…')
                  : resellerQuotaResetDialog.mode === 'reset'
                    ? t('Confirmer le reset', 'Confirm reset')
                    : t('Restaurer les soldes', 'Restore balances')}
              </button>
            </div>
          </form>
        </div>
      )}

      {showClientPurgeConfirmation && clientPurgePreview && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4">
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void handleRunClientPurge();
            }}
            className="w-full max-w-lg bg-white border border-red-200 rounded-xl p-5 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-red-800">
              {t('Confirmation définitive', 'Permanent deletion confirmation')}
            </h3>
            <p className="text-sm text-neutral-700">
              {t(
                `Cette opération supprimera ${clientPurgePreview.client_count} fiche(s) client iPhone et jusqu’à ${clientPurgePreview.linked_remote_accounts} compte(s) SSH explicitement liés. Les fiches en échec resteront présentes. Les revendeurs, distributeurs, soldes, grand livre, paramètres et forfaits ne seront pas modifiés.`,
                `This will delete ${clientPurgePreview.client_count} iPhone client record(s) and up to ${clientPurgePreview.linked_remote_accounts} explicitly linked SSH account(s). Failed records will remain. Resellers, distributors, balances, ledger, settings and packages will not be changed.`
              )}
            </p>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-neutral-800">
                {t('Tapez exactement SUPPRIMER pour continuer', 'Type exactly SUPPRIMER to continue')}
              </span>
              <input
                autoFocus
                value={clientPurgeConfirmation}
                onChange={(event) => setClientPurgeConfirmation(event.target.value)}
                autoComplete="off"
                spellCheck={false}
                className="w-full h-11 px-3 rounded-lg border border-red-300 bg-white font-mono text-sm tracking-wider focus:outline-none focus:border-red-700"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={runningClientPurge}
                onClick={() => {
                  setShowClientPurgeConfirmation(false);
                  setClientPurgeConfirmation('');
                }}
                className="h-10 px-4 rounded-lg border border-neutral-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {t('Annuler', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={runningClientPurge || clientPurgeConfirmation !== 'SUPPRIMER'}
                className="h-10 px-4 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {runningClientPurge ? t('Suppression…', 'Deleting…') : t('Supprimer les clients', 'Delete clients')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ADMIN DELETE CLIENT CONFIRM */}
      {deleteClient && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-neutral-200 rounded-lg p-5 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-[#0A0A0A]">{t('Supprimer définitivement ?', 'Delete permanently?')}</h3>
            <p className="text-xs text-neutral-600">
              {t(
                `Le compte SSH ${deleteClient.username} (${deleteClient.display_name}) appartenant à @${deleteClient.reseller_login} sera supprimé du serveur. Les Go non consommés seront rendus à son propriétaire.`,
                `SSH account ${deleteClient.username} (${deleteClient.display_name}) under @${deleteClient.reseller_login} will be deleted. Unused GB will be returned to its owner.`
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteClient(null)} className="h-9 px-3.5 rounded-lg border border-neutral-300 text-xs font-semibold cursor-pointer">
                {t('Annuler', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busyClientId === deleteClient.id}
                onClick={() => void handleAdminClientAction(deleteClient, 'delete')}
                className="h-9 px-4 rounded-lg bg-[#DC2626] text-white text-xs font-semibold cursor-pointer"
              >
                {t('Supprimer', 'Delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
