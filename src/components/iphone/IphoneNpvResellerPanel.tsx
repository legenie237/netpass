import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  CheckSquare,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  History,
  KeyRound,
  Lock,
  Pause,
  Phone,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Share2,
  Smartphone,
  Square,
  Trash2,
  UserX,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import type { Lang } from '../../types';
import { IphoneUsageMeter } from './IphoneUsageMeter';

export interface LockedNpvtMeta {
  filename: string;
  size_bytes: number;
  hide_npvt_link: boolean;
  uploaded_at: number;
  download_url: string;
  public_download_url: string;
}

export interface IphoneTemplateOption {
  id: string;
  name: string;
  operator: string;
  description: string;
  ssh_host: string;
  ssh_port: number;
  config_type: string;
  locked_npvt?: LockedNpvtMeta | null;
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
}

export interface IphoneClientItem {
  id: string;
  reseller_login: string;
  template_id: string;
  template_name: string;
  operator: string;
  display_name: string;
  phone?: string;
  note?: string;
  public_token?: string;
  public_card_url?: string;
  remote_id: string;
  username: string;
  password: string;
  quota_gb: number;
  used_gb: number;
  used_mb: number;
  remaining_gb: number;
  usage_pct: number;
  max_login: number;
  online_sessions: number;
  duration_days: number;
  expire_date: string | null;
  days_remaining?: number | null;
  is_expired?: boolean;
  is_expiring_soon?: boolean;
  is_high_usage?: boolean;
  enabled: boolean;
  status: string;
  last_connection_at: string | null;
  ips?: string[];
  npvt_link: string;
  locked_npvt?: LockedNpvtMeta | null;
  created_at: number;
  updated_at: number;
}

export interface IphoneLedgerItem {
  id: string;
  reseller_login: string;
  type: string;
  delta_gb: number;
  balance_after_gb: number;
  note: string;
  actor: string;
  client_username?: string;
  created_at: number;
}

export interface IphoneTeamMember {
  login: string;
  name: string;
  portal_enabled: boolean;
  account_kind: 'api_partner' | 'distributor' | 'reseller';
  enabled: boolean;
  credited_gb: number;
  allocated_gb: number;
  available_gb: number;
  delegated_gb_total?: number;
  delegated_from_me_gb: number;
  consumed_gb: number;
  clients_count: number;
  active_clients_count: number;
  online_sessions: number;
  note: string;
}

export interface IphoneInsights {
  expiring_soon_count: number;
  high_usage_count: number;
  online_clients_count: number;
  expired_count: number;
  suspended_count: number;
  template_breakdown: {
    template_id: string;
    template_name: string;
    operator: string;
    clients: number;
    active: number;
    used_gb: number;
    quota_gb: number;
  }[];
}

interface ResellerDashboardData {
  account: {
    login: string;
    enabled: boolean;
    unlimited?: boolean;
    credited_gb: number;
    allocated_gb: number;
    available_gb: number;
    delegated_gb_total?: number;
    consumed_gb: number;
    clients_count: number;
    active_clients_count: number;
    online_sessions: number;
    whatsapp_signature?: string;
    support_phone?: string;
    default_template_id?: string;
    alert_threshold_gb?: number;
  };
  insights?: IphoneInsights;
  can_manage_team?: boolean;
  can_manage_own_panel?: boolean;
  team_members?: IphoneTeamMember[];
  panel_configured: boolean;
  refund_policy: 'remaining' | 'unused_only' | 'none';
  sync_warning: string | null;
  templates: IphoneTemplateOption[];
  packages?: IphonePackagePreset[];
  clients: IphoneClientItem[];
  ledger: IphoneLedgerItem[];
}

interface Props {
  lang: Lang;
  onUnauthorized?: () => void;
}

interface VendorPanelResponse {
  enabled: boolean;
  panel_url: string;
  panel_username: string;
  has_password: boolean;
  has_token: boolean;
  configured: boolean;
  default_panel_method: string;
}

function formatGb(val: number): string {
  const n = Number(val || 0);
  if (Math.abs(n) < 0.01) return '0 Go';
  return `${Number.isInteger(n) ? n : n.toFixed(2).replace(/\.?0+$/, '')} Go`;
}

function formatUsage(usedGb: number, usedMb: number): string {
  if (usedGb < 1 && usedMb > 0) {
    return `${usedMb.toFixed(1).replace(/\.0$/, '')} Mo`;
  }
  return formatGb(usedGb);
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

function formatDateTime(tsOrIso: number | string | null | undefined, lang: Lang): string {
  if (!tsOrIso) return '—';
  const d = typeof tsOrIso === 'number' ? new Date(tsOrIso * 1000) : new Date(tsOrIso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getDaysRemaining(expireDate: string | null): number | null {
  if (!expireDate) return null;
  const ms = Date.parse(expireDate);
  if (Number.isNaN(ms)) return null;
  return Math.ceil((ms - Date.now()) / (24 * 60 * 60 * 1000));
}

function formatBytes(bytes: number): string {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} o`;
  return `${(n / 1024).toFixed(1).replace(/\.0$/, '')} Ko`;
}

export function IphoneNpvResellerPanel({ lang, onUnauthorized }: Props) {
  const t = (fr: string, en: string) => (lang === 'fr' ? fr : en);

  const [data, setData] = useState<ResellerDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [view, setView] = useState<'clients' | 'team' | 'ledger' | 'settings' | 'panel'>('clients');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'online' | 'active' | 'expiring' | 'high_usage' | 'suspended' | 'expired'
  >('all');

  // Batch selection mode
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchDeleteConfirm, setBatchDeleteConfirm] = useState(false);

  // Team delegation state (for API Partners & Distributors)
  const [teamSearch, setTeamSearch] = useState('');
  const [teamRoleFilter, setTeamRoleFilter] = useState<'all' | 'distributor' | 'reseller'>('all');
  const [busyTeamLogin, setBusyTeamLogin] = useState<string | null>(null);
  const [transferModal, setTransferModal] = useState<IphoneTeamMember | null>(null);
  const [transferForm, setTransferForm] = useState({
    mode: 'credit' as 'credit' | 'debit',
    gb: 25,
    note: '',
    auto_enable: true,
  });
  const [transferError, setTransferError] = useState<string | null>(null);
  const [savingTransfer, setSavingTransfer] = useState(false);

  // Create client modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createForm, setCreateForm] = useState({
    template_id: '',
    display_name: '',
    phone: '',
    note: '',
    username: '',
    password: '',
    quota_gb: 10,
    duration_days: 30,
    max_login: 1,
  });

  // Config / QR / Customer Card modal state
  const [configClient, setConfigClient] = useState<IphoneClientItem | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [rotatingToken, setRotatingToken] = useState(false);
  const [regenPassBusy, setRegenPassBusy] = useState(false);

  // Edit / Top-up modal state
  const [editClient, setEditClient] = useState<IphoneClientItem | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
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

  // Ledger filters
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState('all');

  // Preferences state
  const [settingsForm, setSettingsForm] = useState({
    default_template_id: '',
    support_phone: '',
    whatsapp_signature: '',
    alert_threshold_gb: 10,
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [vendorPanelForm, setVendorPanelForm] = useState({
    panel_url: '',
    panel_username: '',
    panel_password: '',
    panel_token: '',
    default_panel_method: 'SSH WS',
  });
  const [vendorPanelConfigured, setVendorPanelConfigured] = useState(false);
  const [vendorPanelCredentials, setVendorPanelCredentials] = useState({ password: false, token: false });
  const [vendorPanelError, setVendorPanelError] = useState<string | null>(null);
  const [vendorPanelMessage, setVendorPanelMessage] = useState<string | null>(null);
  const [savingVendorPanel, setSavingVendorPanel] = useState(false);
  const [testingVendorPanel, setTestingVendorPanel] = useState(false);

  // Confirm delete / reset modal state
  const [deleteClient, setDeleteClient] = useState<IphoneClientItem | null>(null);
  const [resetClient, setResetClient] = useState<IphoneClientItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const flash = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const fetchDashboard = useCallback(
    async (force = false) => {
      if (force) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/iphone/reseller/dashboard${force ? '?refresh=1' : ''}`, {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        });
        if (res.status === 401) {
          onUnauthorized?.();
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json?.error || t('Impossible de charger l’Espace iPhone.', 'Failed to load iPhone space.'));
        }
        const ov = json as ResellerDashboardData;
        setData(ov);
        setCreateForm((prev) => ({
          ...prev,
          template_id: prev.template_id || ov.account.default_template_id || ov.templates?.[0]?.id || '',
        }));
        setSettingsForm({
          default_template_id: ov.account.default_template_id || '',
          support_phone: ov.account.support_phone || '',
          whatsapp_signature: ov.account.whatsapp_signature || '',
          alert_threshold_gb: ov.account.alert_threshold_gb ?? 10,
        });
        setConfigClient((prev) => (prev ? ov.clients.find((c) => c.id === prev.id) || prev : null));
      } catch (err: any) {
        setError(err?.message || t('Erreur de chargement.', 'Load error.'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onUnauthorized]
  );

  useEffect(() => {
    void fetchDashboard(false);
  }, [fetchDashboard]);

  useEffect(() => {
    let active = true;
    if (!data?.can_manage_own_panel) return;
    void fetch('/api/iphone/reseller/panel', { headers: { Accept: 'application/json' } })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json?.error || 'Failed to load panel settings.');
        if (!active) return;
        const panel = json?.panel as VendorPanelResponse;
        setVendorPanelForm((prev) => ({
          ...prev,
          panel_url: panel.panel_url || '',
          panel_username: panel.panel_username || '',
          default_panel_method: panel.default_panel_method || 'SSH WS',
          panel_password: '',
          panel_token: '',
        }));
        setVendorPanelConfigured(Boolean(panel.configured));
        setVendorPanelCredentials({ password: Boolean(panel.has_password), token: Boolean(panel.has_token) });
        setVendorPanelError(null);
      })
      .catch((err) => {
        if (active) setVendorPanelError(err?.message || 'Network error.');
      });
    return () => {
      active = false;
    };
  }, [data?.can_manage_own_panel]);

  useEffect(() => {
    let active = true;
    if (!configClient?.npvt_link) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(configClient.npvt_link, {
      width: 240,
      margin: 2,
      color: { dark: '#0A0A0A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [configClient?.npvt_link]);

  const filteredClients = useMemo(() => {
    if (!data?.clients) return [];
    const q = search.trim().toLowerCase();
    return data.clients.filter((c) => {
      const daysLeft = getDaysRemaining(c.expire_date);
      const isExpired = Boolean(c.is_expired || c.status === 'expired' || (daysLeft !== null && daysLeft < 0));
      if (statusFilter === 'online' && c.online_sessions <= 0) return false;
      if (statusFilter === 'active' && (!c.enabled || isExpired)) return false;
      if (statusFilter === 'expiring' && !c.is_expiring_soon) return false;
      if (statusFilter === 'high_usage' && !c.is_high_usage) return false;
      if (statusFilter === 'suspended' && (c.enabled || isExpired)) return false;
      if (statusFilter === 'expired' && !isExpired) return false;
      if (!q) return true;
      return (
        c.display_name.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q) ||
        c.template_name.toLowerCase().includes(q) ||
        c.operator.toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.note || '').toLowerCase().includes(q)
      );
    });
  }, [data?.clients, search, statusFilter]);

  const teamRoleCounts = useMemo(() => {
    const list = data?.team_members || [];
    return {
      all: list.length,
      distributor: list.filter((m) => m.account_kind === 'distributor').length,
      reseller: list.filter((m) => m.account_kind !== 'distributor').length,
    };
  }, [data?.team_members]);

  const filteredTeam = useMemo(() => {
    const list = data?.team_members || [];
    const q = teamSearch.trim().toLowerCase();
    return list.filter((m) => {
      if (teamRoleFilter === 'distributor' && m.account_kind !== 'distributor') return false;
      if (teamRoleFilter === 'reseller' && m.account_kind === 'distributor') return false;
      if (!q) return true;
      return m.name.toLowerCase().includes(q) || m.login.toLowerCase().includes(q);
    });
  }, [data?.team_members, teamSearch, teamRoleFilter]);

  const filteredLedger = useMemo(() => {
    const list = data?.ledger || [];
    const q = ledgerSearch.trim().toLowerCase();
    return list.filter((tx) => {
      if (ledgerTypeFilter !== 'all' && tx.type !== ledgerTypeFilter) return false;
      if (!q) return true;
      return (
        tx.note.toLowerCase().includes(q) ||
        tx.actor.toLowerCase().includes(q) ||
        (tx.client_username || '').toLowerCase().includes(q)
      );
    });
  }, [data?.ledger, ledgerSearch, ledgerTypeFilter]);

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      flash('err', t('Copie impossible sur cet appareil.', 'Clipboard copy failed.'));
    }
  }

  function buildWhatsAppMessage(client: IphoneClientItem): string {
    const publicNpvtUrl = client.locked_npvt ? `${window.location.origin}${client.locked_npvt.public_download_url}` : '';
    const cardUrl = client.public_card_url ? `${window.location.origin}${client.public_card_url}` : '';
    const signature = (data?.account?.whatsapp_signature || '').trim();
    const lines: string[] = [
      ...(signature ? [signature, ''] : []),
      `*${t('Configuration iPhone (NPV Tunnel)', 'iPhone Configuration (NPV Tunnel)')}*`,
      `${t('Client', 'Client')} : ${client.display_name}`,
      `${t('Forfait', 'Plan')} : ${formatGb(client.quota_gb)} · ${client.max_login} ${t('appareil(s)', 'device(s)')}`,
      client.expire_date ? `${t('Valide jusqu’au', 'Valid until')} : ${formatDateShort(client.expire_date, lang)}` : '',
    ];
    if (cardUrl) {
      lines.push('', `*${t('Fiche interactive (statut & téléchargement) :', 'Interactive setup card:')}*`, cardUrl);
    }
    if (client.locked_npvt) {
      lines.push(
        '',
        `*${t('1. Téléchargez le fichier .npvt verrouillé', '1. Download the locked .npvt file')}*`,
        publicNpvtUrl,
        '',
        `*${t('2. Ouvrez-le dans NPV Tunnel sur iPhone', '2. Open it in NPV Tunnel on iPhone')}*`,
        t('Dans NPV Tunnel -> Configs -> + -> Import from Files', 'In NPV Tunnel -> Configs -> + -> Import from Files'),
        '',
        `*${t('3. Saisissez vos identifiants SSH', '3. Enter your SSH credentials')}*`,
        `${t('Utilisateur', 'Username')} : ${client.username}`,
        `${t('Mot de passe', 'Password')} : ${client.password}`
      );
      if (client.npvt_link) {
        lines.push('', t('Ou importez via lien direct :', 'Or import via direct link:'), client.npvt_link);
      }
    } else if (client.npvt_link) {
      lines.push(
        '',
        t('1. Copiez le lien ci-dessous', '1. Copy the link below'),
        t('2. Ouvrez NPV Tunnel sur iPhone -> Configs -> + -> Import from Clipboard', '2. Open NPV Tunnel on iPhone -> Configs -> + -> Import from Clipboard'),
        '',
        client.npvt_link
      );
    } else {
      lines.push(
        '',
        `${t('Utilisateur SSH', 'SSH username')} : ${client.username}`,
        `${t('Mot de passe', 'Password')} : ${client.password}`
      );
    }
    return lines.filter((l) => l !== undefined && l !== null).join('\n').trim();
  }

  function shareOnWhatsApp(client: IphoneClientItem) {
    const msg = buildWhatsAppMessage(client);
    const digits = (client.phone || '').replace(/[^0-9]/g, '');
    const base = digits.length >= 6 ? `https://wa.me/${digits}` : 'https://wa.me/';
    window.location.href = `${base}?text=${encodeURIComponent(msg)}`;
  }

  async function handleCreateClient(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    if (!createForm.template_id) {
      setCreateError(t('Choisissez un modèle de configuration.', 'Select a config template.'));
      return;
    }
    if (!createForm.display_name.trim()) {
      setCreateError(t('Veuillez saisir le nom du client.', 'Please enter the client name.'));
      return;
    }
    if (!Number.isFinite(createForm.quota_gb) || createForm.quota_gb < 0.5 || createForm.quota_gb > 5000) {
      setCreateError(t('Quota invalide (0.5 à 5000 Go).', 'Invalid quota (0.5 to 5000 GB).'));
      return;
    }
    if (!Number.isFinite(createForm.duration_days) || createForm.duration_days < 1 || createForm.duration_days > 365) {
      setCreateError(t('Durée invalide (1 à 365 jours).', 'Invalid duration (1 to 365 days).'));
      return;
    }
    if (createForm.password.trim() && createForm.password.trim().length < 6) {
      setCreateError(t('Le mot de passe personnalisé doit contenir au moins 6 caractères.', 'Custom password must be at least 6 characters.'));
      return;
    }

    setCreating(true);
    try {
      const res = await fetch('/api/iphone/reseller/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(createForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || t('Échec de création du client.', 'Failed to create client.'));
      }
      setCreateOpen(false);
      setCreateForm((prev) => ({
        ...prev,
        display_name: '',
        phone: '',
        note: '',
        username: '',
        password: '',
        quota_gb: 10,
        duration_days: 30,
        max_login: 1,
      }));
      const createdClient = json?.client as IphoneClientItem | undefined;
      if (createdClient) {
        setConfigClient(createdClient);
      }
      flash(
        'ok',
        createdClient?.locked_npvt
          ? t('Client iPhone créé · fichier .npvt verrouillé et accès SSH prêts.', 'iPhone client created · locked .npvt file and SSH credentials ready.')
          : t('Client iPhone créé et fiche prête.', 'iPhone client created and ready.')
      );
      await fetchDashboard(true);
    } catch (err: any) {
      setCreateError(err?.message || t('Erreur de création.', 'Creation failed.'));
    } finally {
      setCreating(false);
    }
  }

  async function handleToggle(client: IphoneClientItem) {
    setBusyId(client.id);
    try {
      const res = await fetch(`/api/iphone/reseller/clients/${encodeURIComponent(client.id)}/toggle`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Erreur de statut.', 'Status update failed.'));
      flash(
        'ok',
        json?.client?.enabled
          ? t(`${client.display_name} réactivé.`, `${client.display_name} reactivated.`)
          : t(`${client.display_name} suspendu.`, `${client.display_name} suspended.`)
      );
      await fetchDashboard(true);
    } catch (err: any) {
      flash('err', err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleKick(client: IphoneClientItem) {
    setBusyId(client.id);
    try {
      const res = await fetch(`/api/iphone/reseller/clients/${encodeURIComponent(client.id)}/kick`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec d’expulsion.', 'Kick failed.'));
      flash(
        'ok',
        t(
          `Sessions déconnectées pour ${client.display_name} (${json?.killed ?? 0}).`,
          `Disconnected sessions for ${client.display_name} (${json?.killed ?? 0}).`
        )
      );
      await fetchDashboard(true);
    } catch (err: any) {
      flash('err', err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleRegeneratePassword(client: IphoneClientItem) {
    setRegenPassBusy(true);
    try {
      const res = await fetch(`/api/iphone/reseller/clients/${encodeURIComponent(client.id)}/password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ regenerate: true }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec de modification du mot de passe.', 'Password update failed.'));
      if (json?.client) setConfigClient(json.client as IphoneClientItem);
      flash('ok', t('Nouveau mot de passe SSH appliqué sur le serveur.', 'New SSH password applied on server.'));
      await fetchDashboard(true);
    } catch (err: any) {
      flash('err', err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setRegenPassBusy(false);
    }
  }

  async function handleRegenerateCardToken(client: IphoneClientItem) {
    setRotatingToken(true);
    try {
      const res = await fetch(`/api/iphone/reseller/clients/${encodeURIComponent(client.id)}/regenerate-token`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Rotation impossible.', 'Token rotation failed.'));
      if (json?.client) setConfigClient(json.client as IphoneClientItem);
      flash('ok', t('Lien de fiche client renouvelé (l’ancien lien ne fonctionne plus).', 'Customer card link regenerated.'));
      await fetchDashboard(false);
    } catch (err: any) {
      flash('err', err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setRotatingToken(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editClient) return;
    setEditError(null);
    if (!editForm.display_name.trim()) {
      setEditError(t('Le nom du client est requis.', 'Client name is required.'));
      return;
    }
    if (editForm.password.trim() && editForm.password.trim().length < 6) {
      setEditError(t('Le nouveau mot de passe doit contenir au moins 6 caractères.', 'New password must be at least 6 characters.'));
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
      flash('ok', t('Client mis à jour avec succès.', 'Client updated successfully.'));
      await fetchDashboard(true);
    } catch (err: any) {
      setEditError(err?.message || t('Erreur lors de la mise à jour.', 'Update error.'));
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmResetTraffic() {
    if (!resetClient) return;
    setBusyId(resetClient.id);
    try {
      const res = await fetch(`/api/iphone/reseller/clients/${encodeURIComponent(resetClient.id)}/reset-traffic`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec de réinitialisation.', 'Reset failed.'));
      setResetClient(null);
      flash('ok', t('Compteur de trafic remis à zéro.', 'Traffic counter reset to zero.'));
      await fetchDashboard(true);
    } catch (err: any) {
      flash('err', err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteClient) return;
    setBusyId(deleteClient.id);
    try {
      const res = await fetch(`/api/iphone/reseller/clients/${encodeURIComponent(deleteClient.id)}`, {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec de suppression.', 'Delete failed.'));
      const refunded = Number(json?.refunded_gb || 0);
      setDeleteClient(null);
      flash(
        'ok',
        refunded > 0
          ? t(`Client supprimé (+${formatGb(refunded)} recrédités).`, `Client deleted (+${formatGb(refunded)} refunded).`)
          : t('Client supprimé définitivement du serveur.', 'Client permanently deleted from server.')
      );
      await fetchDashboard(true);
    } catch (err: any) {
      flash('err', err?.message || t('Erreur de suppression.', 'Delete error.'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleBatchAction(action: 'enable' | 'disable' | 'kick' | 'extend_days' | 'delete', days = 0) {
    if (!selectedIds.length) return;
    setBatchBusy(true);
    setBatchDeleteConfirm(false);
    try {
      const res = await fetch('/api/iphone/reseller/clients/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action, ids: selectedIds, days }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Action groupée impossible.', 'Batch action failed.'));
      const refunded = Number(json?.refunded_gb || 0);
      flash(
        'ok',
        refunded > 0
          ? t(
              `${json.processed} client(s) traité(s) · +${formatGb(refunded)} recrédités.`,
              `${json.processed} client(s) processed · +${formatGb(refunded)} refunded.`
            )
          : t(`${json.processed} client(s) traité(s).`, `${json.processed} client(s) processed.`)
      );
      setSelectedIds([]);
      setSelectMode(false);
      await fetchDashboard(true);
    } catch (err: any) {
      flash('err', err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setBatchBusy(false);
    }
  }

  async function handleToggleTeamAccess(member: IphoneTeamMember) {
    setBusyTeamLogin(member.login);
    try {
      const res = await fetch(`/api/iphone/reseller/team/${encodeURIComponent(member.login)}/access`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ enabled: !member.enabled }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec de mise à jour.', 'Update failed.'));
      flash(
        'ok',
        !member.enabled
          ? t(`Espace iPhone activé pour @${member.login}.`, `iPhone space enabled for @${member.login}.`)
          : t(`Espace iPhone coupé pour @${member.login}.`, `iPhone space disabled for @${member.login}.`)
      );
      await fetchDashboard(false);
    } catch (err: any) {
      flash('err', err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setBusyTeamLogin(null);
    }
  }

  async function handleTransferGb(e: React.FormEvent) {
    e.preventDefault();
    if (!transferModal) return;
    setTransferError(null);
    if (!Number.isFinite(transferForm.gb) || transferForm.gb < 0.5 || transferForm.gb > 100000) {
      setTransferError(t('Indiquez un volume compris entre 0.5 et 100 000 Go.', 'Enter an amount between 0.5 and 100,000 GB.'));
      return;
    }
    setSavingTransfer(true);
    try {
      const res = await fetch(`/api/iphone/reseller/team/${encodeURIComponent(transferModal.login)}/transfer-gb`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(transferForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Transfert impossible.', 'Transfer failed.'));
      flash(
        'ok',
        transferForm.mode === 'credit'
          ? t(`+${formatGb(transferForm.gb)} envoyés à @${transferModal.login}.`, `+${formatGb(transferForm.gb)} sent to @${transferModal.login}.`)
          : t(`${formatGb(transferForm.gb)} récupérés depuis @${transferModal.login}.`, `${formatGb(transferForm.gb)} reclaimed from @${transferModal.login}.`)
      );
      setTransferModal(null);
      setTransferForm({ mode: 'credit', gb: 25, note: '', auto_enable: true });
      await fetchDashboard(false);
    } catch (err: any) {
      setTransferError(err?.message || t('Erreur lors du transfert.', 'Transfer error.'));
    } finally {
      setSavingTransfer(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSettingsError(null);
    if (!Number.isFinite(settingsForm.alert_threshold_gb) || settingsForm.alert_threshold_gb < 0) {
      setSettingsError(t('Seuil d’alerte invalide.', 'Invalid alert threshold.'));
      return;
    }
    setSavingSettings(true);
    try {
      const res = await fetch('/api/iphone/reseller/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(settingsForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec de sauvegarde.', 'Save failed.'));
      flash('ok', t('Préférences Espace iPhone enregistrées.', 'iPhone Space preferences saved.'));
      await fetchDashboard(false);
    } catch (err: any) {
      setSettingsError(err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleSaveVendorPanel(e: React.FormEvent) {
    e.preventDefault();
    setVendorPanelError(null);
    setVendorPanelMessage(null);
    setSavingVendorPanel(true);
    try {
      const res = await fetch('/api/iphone/reseller/panel', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(vendorPanelForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec de sauvegarde.', 'Save failed.'));
      const panel = json.panel as VendorPanelResponse;
      setVendorPanelConfigured(Boolean(panel.configured));
      setVendorPanelCredentials({ password: Boolean(panel.has_password), token: Boolean(panel.has_token) });
      setVendorPanelForm((prev) => ({ ...prev, panel_password: '', panel_token: '' }));
      setVendorPanelMessage(t('Configuration du panel enregistrée.', 'Panel settings saved.'));
    } catch (err: any) {
      setVendorPanelError(err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setSavingVendorPanel(false);
    }
  }

  async function handleTestVendorPanel() {
    setVendorPanelError(null);
    setVendorPanelMessage(null);
    setTestingVendorPanel(true);
    try {
      const res = await fetch('/api/iphone/reseller/panel/test', { method: 'POST', headers: { Accept: 'application/json' } });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || t('Échec de connexion au panel.', 'Panel connection failed.'));
      setVendorPanelMessage(
        t(
          `Connexion réussie · ${json.remote_ssh_accounts} compte(s) distant(s) · ${json.latency_ms} ms`,
          `Connected · ${json.remote_ssh_accounts} remote account(s) · ${json.latency_ms} ms`
        )
      );
    } catch (err: any) {
      setVendorPanelError(err?.message || t('Erreur réseau.', 'Network error.'));
    } finally {
      setTestingVendorPanel(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="np-module py-16 flex flex-col items-center justify-center gap-3 text-neutral-500">
        <div className="w-6 h-6 rounded-full border-2 border-neutral-200 border-t-[#0A0A0A] animate-spin" />
        <p className="text-xs">{t('Synchronisation avec le serveur iPhone…', 'Syncing with iPhone server…')}</p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="np-module p-6 border border-neutral-200 rounded-lg bg-white text-center space-y-3">
        <p className="text-sm font-medium text-[#DC2626]">{error}</p>
        <button
          type="button"
          onClick={() => void fetchDashboard(true)}
          className="px-4 py-2 rounded-md bg-[#0A0A0A] text-white text-xs font-semibold cursor-pointer"
        >
          {t('Réessayer', 'Retry')}
        </button>
      </div>
    );
  }

  const acc = data?.account;
  const insights = data?.insights;
  const lowBalanceAlert = Boolean(
    acc && !acc.unlimited && (acc.alert_threshold_gb ?? 10) > 0 && acc.available_gb <= (acc.alert_threshold_gb ?? 10)
  );
  const refundText =
    data?.refund_policy === 'remaining'
      ? t('Les Go non consommés seront automatiquement recrédités sur votre solde.', 'Unconsumed GB will be automatically refunded to your balance.')
      : data?.refund_policy === 'unused_only'
      ? t('Recrédit complet uniquement si moins de 50 Mo ont été consommés.', 'Full refund only if less than 50 MB has been used.')
      : t('Aucun recrédit de Go après suppression.', 'No GB refund after deletion.');

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectAllVisible = () => {
    const visibleIds = filteredClients.map((c) => c.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : visibleIds);
  };

  return (
    <div className="np-module space-y-5 text-[#0A0A0A]">
      {/* Notice Banner */}
      {notice && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
            notice.type === 'ok'
              ? 'bg-white border-neutral-300 text-[#0A0A0A]'
              : 'bg-red-50 border-red-200 text-[#DC2626]'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="p-1 text-neutral-500 hover:text-[#0A0A0A] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {data?.sync_warning && (
        <div className="px-4 py-2.5 rounded-lg border border-amber-200 bg-amber-50/70 text-xs text-amber-900">
          {data.sync_warning}
        </div>
      )}

      {/* Actionable Real-time Alerts Strip (shown only when needed) */}
      {(lowBalanceAlert || (insights?.expiring_soon_count || 0) > 0 || (insights?.high_usage_count || 0) > 0) && (
        <div className="border border-neutral-200 rounded-lg bg-white px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <span className="font-semibold text-[#D97706] inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            {t('Alertes :', 'Alerts:')}
          </span>
          {lowBalanceAlert && (
            <span className="text-neutral-700 font-mono tabular-nums">
              {t('Solde faible :', 'Low balance:')} <strong className="text-[#DC2626]">{formatGb(acc?.available_gb || 0)}</strong>
            </span>
          )}
          {(insights?.expiring_soon_count || 0) > 0 && (
            <button
              type="button"
              onClick={() => {
                setView('clients');
                setStatusFilter('expiring');
              }}
              className="text-left font-medium text-[#0A0A0A] hover:underline cursor-pointer"
            >
              {insights!.expiring_soon_count} {t('client(s) expirent sous 3j', 'client(s) expire in <= 3d')}
            </button>
          )}
          {(insights?.high_usage_count || 0) > 0 && (
            <button
              type="button"
              onClick={() => {
                setView('clients');
                setStatusFilter('high_usage');
              }}
              className="text-left font-medium text-[#0A0A0A] hover:underline cursor-pointer"
            >
              {insights!.high_usage_count} {t('client(s) >= 80% quota', 'client(s) >= 80% quota')}
            </button>
          )}
        </div>
      )}

      {/* 4-Column KPI Strip — Single elevation, tabular figures */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-neutral-200 border border-neutral-200 rounded-lg bg-white overflow-hidden">
        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs text-neutral-500">{t('Solde disponible', 'Available balance')}</div>
          <div className="mt-1 text-lg sm:text-2xl font-bold font-mono tabular-nums tracking-tight text-[#0A0A0A]">
            {acc?.unlimited ? t('Illimité', 'Unlimited') : formatGb(acc?.available_gb || 0)}
          </div>
          {!acc?.unlimited && (
            <div className="mt-1 text-[11px] text-neutral-500 font-mono tabular-nums truncate">
              {t('Crédités', 'Credited')} {formatGb(acc?.credited_gb || 0)} · {t('Alloués', 'Allocated')} {formatGb(acc?.allocated_gb || 0)}
            </div>
          )}
        </div>
        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs text-neutral-500">{t('Clients iPhone', 'iPhone clients')}</div>
          <div className="mt-1 text-lg sm:text-2xl font-bold font-mono tabular-nums tracking-tight text-[#0A0A0A]">
            {acc?.active_clients_count || 0}
            <span className="text-xs sm:text-sm font-normal text-neutral-400"> / {acc?.clients_count || 0}</span>
          </div>
          <div className="mt-1 text-[11px] text-neutral-500 font-mono tabular-nums truncate">
            {insights?.expiring_soon_count || 0} {t('expirent <= 3j', 'expiring <= 3d')} · {insights?.expired_count || 0} {t('expirés', 'expired')}
          </div>
        </div>
        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs text-neutral-500">{t('En ligne (direct)', 'Online (live)')}</div>
          <div className="mt-1 text-lg sm:text-2xl font-bold font-mono tabular-nums tracking-tight text-[#16A34A]">
            {acc?.online_sessions || 0}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500 font-mono tabular-nums truncate">
            {insights?.online_clients_count || 0} {t('client(s) connecté(s)', 'connected client(s)')}
          </div>
        </div>
        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs text-neutral-500">{t('Trafic réel', 'Real traffic')}</div>
          <div className="mt-1 text-lg sm:text-2xl font-bold font-mono tabular-nums tracking-tight text-[#0A0A0A]">
            {formatGb(acc?.consumed_gb || 0)}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500 truncate">
            {t('Mesuré sur le serveur', 'Server-measured')}
          </div>
        </div>
      </div>

      {/* Toolbar: Segmented tabs + Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-neutral-100 rounded-lg self-start overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setView('clients')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              view === 'clients' ? 'npv-tab-active' : 'text-neutral-600 hover:text-[#0A0A0A]'
            }`}
          >
            {t('Clients', 'Clients')} ({data?.clients?.length || 0})
          </button>
          {data?.can_manage_team && (
            <button
              type="button"
              onClick={() => setView('team')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                view === 'team' ? 'npv-tab-active' : 'text-neutral-600 hover:text-[#0A0A0A]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>
                {t('Mon équipe', 'My team')} ({data?.team_members?.length || 0})
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setView('ledger')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
              view === 'ledger' ? 'npv-tab-active' : 'text-neutral-600 hover:text-[#0A0A0A]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>{t('Historique Go', 'GB Ledger')}</span>
          </button>
          <button
            type="button"
            onClick={() => setView('settings')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
              view === 'settings' ? 'npv-tab-active' : 'text-neutral-600 hover:text-[#0A0A0A]'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>{t('Préférences', 'Preferences')}</span>
          </button>
          {data?.can_manage_own_panel && (
            <button
              type="button"
              onClick={() => setView('panel')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                view === 'panel' ? 'npv-tab-active' : 'text-neutral-600 hover:text-[#0A0A0A]'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{t('Mon panel', 'My panel')}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void fetchDashboard(true)}
            disabled={refreshing}
            className="min-h-[38px] px-3 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{t('Actualiser', 'Refresh')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setCreateForm((prev) => ({
                ...prev,
                template_id: prev.template_id || data?.account?.default_template_id || data?.templates?.[0]?.id || '',
              }));
              setCreateOpen(true);
            }}
            disabled={!data?.panel_configured || !data?.templates?.length}
            className="min-h-[38px] px-4 rounded-lg bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-40"
          >
            <Plus className="w-4 h-4" />
            <span>{t('Nouveau client iPhone', 'New iPhone client')}</span>
          </button>
        </div>
      </div>

      {/* CLIENTS VIEW */}
      {view === 'clients' && (
        <div className="space-y-3.5">
          {/* Search, Status Filters, Batch & Export */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('Rechercher client, SSH, téléphone, note…', 'Search client, SSH, phone, note…')}
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-neutral-200 bg-white text-xs sm:text-sm text-[#0A0A0A] placeholder:text-neutral-400 focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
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
                    onClick={() => setStatusFilter(id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                      statusFilter === id ? 'npv-tab-active' : 'text-neutral-600 hover:text-[#0A0A0A]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {(data?.clients?.length || 0) > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectMode((v) => !v);
                      setSelectedIds([]);
                      setBatchDeleteConfirm(false);
                    }}
                    className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      selectMode
                        ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                        : 'bg-white text-[#0A0A0A] border-neutral-300 hover:bg-neutral-50'
                    }`}
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>{selectMode ? t('Quitter sélection', 'Done') : t('Sélection groupée', 'Batch select')}</span>
                  </button>
                  <a
                    href="/api/iphone/reseller/export/clients.csv"
                    download="iphone-clients.csv"
                    className="h-9 px-3 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </a>
                </>
              )}
            </div>
          </div>

          {/* Batch Action Bar */}
          {selectMode && (
            <div className="border border-neutral-300 rounded-lg bg-white p-3 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={selectAllVisible}
                  className="font-semibold text-[#0A0A0A] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {filteredClients.length > 0 && filteredClients.every((c) => selectedIds.includes(c.id)) ? (
                    <CheckSquare className="w-4 h-4" />
                  ) : (
                    <Square className="w-4 h-4" />
                  )}
                  <span>{t('Tout sélectionner', 'Select all')} ({filteredClients.length})</span>
                </button>
                <span className="text-neutral-500 font-mono tabular-nums">
                  {selectedIds.length} {t('sélectionné(s)', 'selected')}
                </span>
              </div>

              {selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={batchBusy}
                    onClick={() => void handleBatchAction('enable')}
                    className="h-8 px-2.5 rounded border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-medium cursor-pointer disabled:opacity-40"
                  >
                    {t('Activer', 'Enable')}
                  </button>
                  <button
                    type="button"
                    disabled={batchBusy}
                    onClick={() => void handleBatchAction('disable')}
                    className="h-8 px-2.5 rounded border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-medium cursor-pointer disabled:opacity-40"
                  >
                    {t('Suspendre', 'Suspend')}
                  </button>
                  <button
                    type="button"
                    disabled={batchBusy}
                    onClick={() => void handleBatchAction('kick')}
                    className="h-8 px-2.5 rounded border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-medium cursor-pointer disabled:opacity-40"
                  >
                    Kick
                  </button>
                  <button
                    type="button"
                    disabled={batchBusy}
                    onClick={() => void handleBatchAction('extend_days', 7)}
                    className="h-8 px-2.5 rounded border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-mono font-semibold cursor-pointer disabled:opacity-40"
                  >
                    +7j
                  </button>
                  <button
                    type="button"
                    disabled={batchBusy}
                    onClick={() => void handleBatchAction('extend_days', 30)}
                    className="h-8 px-2.5 rounded border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-mono font-semibold cursor-pointer disabled:opacity-40"
                  >
                    +30j
                  </button>
                  {batchDeleteConfirm ? (
                    <button
                      type="button"
                      disabled={batchBusy}
                      onClick={() => void handleBatchAction('delete')}
                      className="h-8 px-3 rounded bg-[#DC2626] text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
                    >
                      {t(`Confirmer suppression (${selectedIds.length})`, `Confirm delete (${selectedIds.length})`)}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={batchBusy}
                      onClick={() => setBatchDeleteConfirm(true)}
                      className="h-8 px-2.5 rounded border border-red-200 bg-white hover:bg-red-50 text-xs font-medium text-[#DC2626] cursor-pointer disabled:opacity-40"
                    >
                      {t('Supprimer', 'Delete')}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Empty State */}
          {filteredClients.length === 0 ? (
            <div className="border border-neutral-200 rounded-lg bg-white p-8 sm:p-10 text-center space-y-3">
              <div className="w-10 h-10 rounded-lg border border-neutral-200 bg-neutral-50 mx-auto flex items-center justify-center">
                <Smartphone className="w-5 h-5 text-[#0A0A0A]" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#0A0A0A]">
                  {data?.clients?.length
                    ? t('Aucun client ne correspond à ce filtre.', 'No client matches this filter.')
                    : t('Aucun client iPhone créé pour le moment', 'No iPhone clients created yet')}
                </p>
                <p className="text-xs text-neutral-500 max-w-md mx-auto">
                  {t(
                    'Créez un client pour générer instantanément son compte SSH actif, son fichier .npvt et sa fiche client prête à partager sur WhatsApp.',
                    'Create a client to instantly provision their active SSH account, .npvt file, and shareable client setup card.'
                  )}
                </p>
              </div>
              {!data?.clients?.length && data?.panel_configured && (data?.templates?.length || 0) > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCreateError(null);
                    setCreateOpen(true);
                  }}
                  className="mt-2 px-4 py-2 rounded-lg bg-[#0A0A0A] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('Créer mon premier client', 'Create first client')}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="border border-neutral-200 rounded-lg bg-white divide-y divide-neutral-200 overflow-hidden">
              {filteredClients.map((client) => {
                const daysLeft = getDaysRemaining(client.expire_date);
                const isExpired = Boolean(client.is_expired || client.status === 'expired' || (daysLeft !== null && daysLeft < 0));
                const isBusy = busyId === client.id;
                const isChecked = selectedIds.includes(client.id);
                const statusLabel = isExpired
                  ? t('Expiré', 'Expired')
                  : client.enabled
                  ? t('Actif', 'Active')
                  : t('Suspendu', 'Suspended');
                const statusColor = isExpired
                  ? 'text-[#DC2626]'
                  : client.enabled
                  ? 'text-[#16A34A]'
                  : 'text-[#D97706]';

                return (
                  <div key={client.id} className="p-3.5 sm:p-4 hover:bg-neutral-50/70 transition-colors">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        {selectMode && (
                          <button
                            type="button"
                            onClick={() => toggleSelect(client.id)}
                            className="mt-0.5 text-[#0A0A0A] cursor-pointer shrink-0"
                            aria-label="Select client"
                          >
                            {isChecked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-neutral-400" />}
                          </button>
                        )}
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                            <span className="text-sm font-semibold text-[#0A0A0A] truncate">{client.display_name}</span>
                            <span className="text-neutral-300" aria-hidden="true">·</span>
                            <span className={`text-xs font-semibold ${statusColor}`}>{statusLabel}</span>
                            {client.online_sessions > 0 && (
                              <>
                                <span className="text-neutral-300" aria-hidden="true">·</span>
                                <span className="text-xs font-semibold text-[#16A34A]">
                                  {t('En ligne', 'Online')}
                                </span>
                              </>
                            )}
                            <span className="text-neutral-300" aria-hidden="true">·</span>
                            <span className="text-xs text-neutral-500 truncate">{client.template_name}</span>
                            {client.phone && (
                              <>
                                <span className="text-neutral-300" aria-hidden="true">·</span>
                                <span className="text-xs font-mono text-neutral-500 inline-flex items-center gap-1">
                                  <Phone className="w-3 h-3" />
                                  {client.phone}
                                </span>
                              </>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
                            <span className="font-mono text-[#0A0A0A]">{client.username}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums inline-flex items-center gap-1">
                              <Wifi className={`w-3 h-3 ${client.online_sessions > 0 ? 'text-[#16A34A]' : 'text-neutral-400'}`} />
                              {client.online_sessions}/{client.max_login} {t('sessions', 'sessions')}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`tabular-nums ${
                                client.is_expiring_soon ? 'text-[#D97706] font-semibold' : ''
                              }`}
                            >
                              {t('Exp.', 'Exp.')} {formatDateShort(client.expire_date, lang)}
                              {daysLeft !== null && daysLeft >= 0 ? ` (${daysLeft}j)` : ''}
                            </span>
                            {client.last_connection_at && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums text-[11px]">
                                  {t('Vu', 'Seen')} {formatDateTime(client.last_connection_at, lang)}
                                </span>
                              </>
                            )}
                          </div>

                          {client.note && <p className="text-[11px] text-neutral-500 truncate max-w-xl">{client.note}</p>}

                          <div className="pt-0.5 max-w-md">
                            <IphoneUsageMeter
                              label={t('Consommation', 'Usage')}
                              usedLabel={formatUsage(client.used_gb, client.used_mb)}
                              quotaLabel={formatGb(client.quota_gb)}
                              percent={client.usage_pct}
                              remainingLabel={t('Reste', 'Left')}
                              remainingValue={formatGb(client.remaining_gb)}
                              warningLabel={t('À surveiller', 'Monitor usage')}
                              criticalLabel={t('Presque épuisé', 'Almost used')}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfigClient(client)}
                          className="h-8 px-2.5 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          {client.locked_npvt ? <Lock className="w-3.5 h-3.5" /> : <QrCode className="w-3.5 h-3.5" />}
                          <span>{t('Pack client', 'Client pack')}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setEditError(null);
                            setEditClient(client);
                            setEditForm({
                              display_name: client.display_name,
                              phone: client.phone || '',
                              note: client.note || '',
                              template_id: client.template_id,
                              add_gb: 0,
                              add_days: 0,
                              max_login: client.max_login,
                              password: '',
                            });
                          }}
                          className="h-8 px-2.5 rounded-md border border-neutral-300 bg-white hover:bg-neutral-100 text-xs font-medium text-[#0A0A0A] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{t('Gérer / +Go', 'Manage / +GB')}</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggle(client)}
                          title={client.enabled ? t('Suspendre', 'Suspend') : t('Réactiver', 'Reactivate')}
                          className="h-8 px-2.5 rounded-md border border-neutral-300 bg-white hover:bg-neutral-100 text-xs font-medium text-[#0A0A0A] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-40"
                        >
                          {client.enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                          <span>{client.enabled ? t('Suspendre', 'Suspend') : t('Activer', 'Enable')}</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleKick(client)}
                          title={t('Expulser les sessions actives', 'Kick active sessions')}
                          className="h-8 px-2 rounded-md border border-neutral-200 bg-white hover:bg-neutral-100 text-xs text-neutral-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                        >
                          <UserX className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setResetClient(client)}
                          title={t('Réinitialiser le trafic', 'Reset traffic')}
                          className="h-8 px-2 rounded-md border border-neutral-200 bg-white hover:bg-neutral-100 text-xs text-neutral-700 inline-flex items-center cursor-pointer disabled:opacity-40"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setDeleteClient(client)}
                          title={t('Supprimer définitivement', 'Delete permanently')}
                          className="h-8 px-2 rounded-md border border-red-200 bg-white hover:bg-red-50 text-xs text-[#DC2626] inline-flex items-center cursor-pointer disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TEAM DELEGATION VIEW (API PARTNERS & DISTRIBUTORS) */}
      {view === 'team' && data?.can_manage_team && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={teamSearch}
                onChange={(e) => setTeamSearch(e.target.value)}
                placeholder={t('Rechercher un distributeur ou revendeur…', 'Search distributor or reseller…')}
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-neutral-200 bg-white text-xs sm:text-sm text-[#0A0A0A] placeholder:text-neutral-400 focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>
            {teamRoleCounts.distributor > 0 && teamRoleCounts.reseller > 0 && (
              <div className="inline-flex items-center p-1 bg-neutral-100 rounded-lg self-start overflow-x-auto max-w-full">
                {(
                  [
                    ['all', `${t('Tous', 'All')} (${teamRoleCounts.all})`],
                    ['distributor', `${t('Distributeurs', 'Distributors')} (${teamRoleCounts.distributor})`],
                    ['reseller', `${t('Revendeurs', 'Resellers')} (${teamRoleCounts.reseller})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTeamRoleFilter(id)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      teamRoleFilter === id ? 'npv-tab-active' : 'text-neutral-600 hover:text-[#0A0A0A]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <p className="text-xs text-neutral-500">
            {t(
              'Activez l’Espace iPhone pour vos distributeurs et revendeurs, et transférez-leur des Go directement depuis votre solde disponible. Vos distributeurs activés pourront à leur tour activer et recharger leurs propres revendeurs.',
              'Enable iPhone Space for your distributors and resellers, and transfer GB directly from your available balance. Enabled distributors can in turn enable and credit their own resellers.'
            )}
          </p>

          {filteredTeam.length === 0 ? (
            <div className="border border-neutral-200 rounded-lg bg-white p-8 text-center space-y-2">
              <div className="w-10 h-10 rounded-lg border border-neutral-200 bg-neutral-50 mx-auto flex items-center justify-center">
                <Users className="w-5 h-5 text-[#0A0A0A]" />
              </div>
              <p className="text-sm font-semibold text-[#0A0A0A]">
                {data?.team_members?.length
                  ? t('Aucun membre ne correspond à cette recherche.', 'No team member matches this search.')
                  : t('Aucun distributeur ni revendeur dans votre espace', 'No distributors or resellers in your space yet')}
              </p>
              <p className="text-xs text-neutral-500 max-w-md mx-auto">
                {t(
                  'Dès que vous créez des revendeurs ou distributeurs dans votre console, ils apparaissent ici automatiquement pour activer leur Espace iPhone.',
                  'Once you create resellers or distributors in your console, they appear here automatically so you can enable their iPhone Space.'
                )}
              </p>
            </div>
          ) : (
            <div className="border border-neutral-200 rounded-lg bg-white divide-y divide-neutral-200 overflow-hidden">
              {filteredTeam.map((member) => {
                const isMemberBusy = busyTeamLogin === member.login;
                const roleLabel =
                  member.account_kind === 'distributor' ? t('Distributeur', 'Distributor') : t('Revendeur', 'Reseller');
                return (
                  <div key={member.login} className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-[#0A0A0A] truncate">{member.name}</span>
                        <span className="text-xs font-mono text-neutral-500">@{member.login}</span>
                        <span className="text-neutral-300" aria-hidden="true">·</span>
                        <span className="text-xs font-semibold text-[#0A0A0A]">{roleLabel}</span>
                        <span className="text-neutral-300" aria-hidden="true">·</span>
                        <span className={`text-xs font-semibold ${member.enabled ? 'text-[#16A34A]' : 'text-neutral-400'}`}>
                          {member.enabled ? t('Accès actif', 'Enabled') : t('Désactivé', 'Disabled')}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-neutral-500 font-mono tabular-nums">
                        <span>
                          {t('Dispo', 'Avail.')}: <strong className="text-[#0A0A0A]">{formatGb(member.available_gb)}</strong>
                        </span>
                        <span>·</span>
                        <span>
                          {t('Crédités', 'Credited')}: {formatGb(member.credited_gb)}
                        </span>
                        {member.delegated_from_me_gb > 0 && (
                          <>
                            <span>·</span>
                            <span>
                              {t('Envoyés par vous', 'Sent by you')}: {formatGb(member.delegated_from_me_gb)}
                            </span>
                          </>
                        )}
                        <span>·</span>
                        <span>
                          {member.clients_count} {t('client(s)', 'client(s)')}
                        </span>
                        {member.consumed_gb > 0 && (
                          <>
                            <span>·</span>
                            <span>
                              {t('Conso', 'Used')}: {formatGb(member.consumed_gb)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isMemberBusy}
                        onClick={() => {
                          setTransferError(null);
                          setTransferModal(member);
                          setTransferForm({ mode: 'credit', gb: 25, note: '', auto_enable: true });
                        }}
                        className="h-8 px-3 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t('Transférer / Retirer Go', 'Transfer / Reclaim GB')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isMemberBusy}
                        onClick={() => void handleToggleTeamAccess(member)}
                        className="h-8 px-3 rounded-md border border-neutral-300 bg-white hover:bg-neutral-100 text-xs font-semibold text-[#0A0A0A] cursor-pointer whitespace-nowrap disabled:opacity-40"
                      >
                        {member.enabled ? t('Couper accès', 'Disable') : t('Activer accès', 'Enable')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* LEDGER VIEW */}
      {view === 'ledger' && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder={t('Filtrer par note, client SSH, acteur…', 'Filter by note, SSH user, actor…')}
                  className="w-full h-9 pl-9 pr-3 rounded-lg border border-neutral-200 bg-white text-xs focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>
              <select
                value={ledgerTypeFilter}
                onChange={(e) => setLedgerTypeFilter(e.target.value)}
                className="h-9 px-3 rounded-lg border border-neutral-200 bg-white text-xs focus:outline-none focus:border-[#0A0A0A]"
              >
                <option value="all">{t('Tous les types', 'All types')}</option>
                <option value="admin_credit">{t('Recharges Admin', 'Admin credits')}</option>
                <option value="team_transfer_in">{t('Reçus équipe', 'Team received')}</option>
                <option value="team_transfer_out">{t('Envoyés équipe', 'Team sent')}</option>
                <option value="client_create">{t('Créations clients', 'Client creations')}</option>
                <option value="client_add_gb">{t('Ajouts Go', 'GB top-ups')}</option>
                <option value="client_reset_traffic">{t('Resets trafic', 'Traffic resets')}</option>
                <option value="client_delete_refund">{t('Recrédits suppression', 'Deletion refunds')}</option>
              </select>
            </div>
            <a
              href="/api/iphone/reseller/export/ledger.csv"
              download="iphone-historique.csv"
              className="h-9 px-3 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 self-start sm:self-auto"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('Exporter CSV', 'Export CSV')}</span>
            </a>
          </div>

          <div className="border border-neutral-200 rounded-lg bg-white divide-y divide-neutral-200 overflow-hidden">
            {filteredLedger.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500">
                {t('Aucun mouvement de Go enregistré pour ce filtre.', 'No GB transactions recorded for this filter.')}
              </div>
            ) : (
              filteredLedger.map((tx) => (
                <div key={tx.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-[#0A0A0A] truncate">{tx.note}</div>
                    <div className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                      {formatDateTime(tx.created_at, lang)} · {t('Par', 'By')} @{tx.actor}
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <div className={`font-bold ${tx.delta_gb >= 0 ? 'text-[#16A34A]' : 'text-[#0A0A0A]'}`}>
                      {tx.delta_gb >= 0 ? '+' : ''}
                      {formatGb(tx.delta_gb)}
                    </div>
                    <div className="text-[11px] text-neutral-500">
                      {t('Solde', 'Bal.')} {formatGb(tx.balance_after_gb)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* PREFERENCES VIEW */}
      {view === 'settings' && (
        <form noValidate onSubmit={handleSaveSettings} className="border border-neutral-200 rounded-lg bg-white p-5 space-y-4 max-w-2xl">
          <div>
            <h3 className="text-sm font-bold text-[#0A0A0A]">{t('Préférences de livraison & alertes', 'Delivery & alert preferences')}</h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              {t(
                'Personnalisez les messages WhatsApp envoyés à vos clients iPhone, votre contact support sur les fiches clients et votre seuil d’alerte.',
                'Customize WhatsApp messages sent to clients, your support contact on client cards, and your low-GB alert threshold.'
              )}
            </p>
          </div>

          {settingsError && (
            <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-[#DC2626]">
              {settingsError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                {t('Modèle par défaut à la création', 'Default template on create')}
              </label>
              <select
                value={settingsForm.default_template_id}
                onChange={(e) => setSettingsForm((p) => ({ ...p, default_template_id: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg border border-neutral-300 bg-white text-xs sm:text-sm focus:outline-none focus:border-[#0A0A0A]"
              >
                <option value="">{t('Premier modèle disponible', 'First available template')}</option>
                {(data?.templates || []).map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                {t('Téléphone support WhatsApp (sur fiche client)', 'WhatsApp support number (on client card)')}
              </label>
              <input
                type="text"
                value={settingsForm.support_phone}
                onChange={(e) => setSettingsForm((p) => ({ ...p, support_phone: e.target.value }))}
                placeholder="Ex : +237 6XX XX XX XX"
                className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-xs sm:text-sm font-mono focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>

            {!acc?.unlimited && (
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  {t('Seuil d’alerte solde faible (Go)', 'Low balance alert threshold (GB)')}
                </label>
                <input
                  type="number"
                  min="0"
                  max="10000"
                  step="1"
                  value={settingsForm.alert_threshold_gb}
                  onChange={(e) => setSettingsForm((p) => ({ ...p, alert_threshold_gb: Number(e.target.value) }))}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
              {t('En-tête / Signature WhatsApp (optionnel)', 'WhatsApp header / signature (optional)')}
            </label>
            <textarea
              rows={3}
              value={settingsForm.whatsapp_signature}
              onChange={(e) => setSettingsForm((p) => ({ ...p, whatsapp_signature: e.target.value }))}
              placeholder={t('Ex : *Boutique iPhone Pro* · Merci pour votre confiance !', 'E.g. *Pro iPhone Store* · Thank you!')}
              className="w-full p-3 rounded-lg border border-neutral-300 text-xs sm:text-sm focus:outline-none focus:border-[#0A0A0A]"
            />
          </div>

          <div className="pt-1 flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="h-10 px-5 rounded-lg bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {savingSettings ? t('Enregistrement…', 'Saving…') : t('Enregistrer les préférences', 'Save preferences')}
            </button>
          </div>
        </form>
      )}

      {view === 'panel' && data?.can_manage_own_panel && (
        <form noValidate onSubmit={handleSaveVendorPanel} className="border border-neutral-200 rounded-lg bg-white p-5 space-y-4 max-w-2xl">
          <div>
            <h3 className="text-sm font-bold text-[#0A0A0A]">{t('Connexion à votre panel iPhone', 'Connect your iPhone panel')}</h3>
            <p className="text-xs text-neutral-500 mt-1">
              {t(
                'Votre équipe utilisera ce panel pour gérer ses comptes. L’administrateur peut toujours gérer les accès iPhone.',
                'Your team will use this panel for its accounts. The administrator can still manage iPhone access.'
              )}
            </p>
            <p className={`mt-2 text-xs font-semibold ${vendorPanelConfigured ? 'text-[#16A34A]' : 'text-neutral-500'}`}>
              {vendorPanelConfigured
                ? t('Panel configuré', 'Panel configured')
                : t('Panel non configuré', 'Panel not configured')}
            </p>
          </div>

          {vendorPanelError && (
            <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-[#DC2626]">{vendorPanelError}</div>
          )}
          {vendorPanelMessage && (
            <div className="px-3.5 py-2.5 rounded-lg border border-teal-200 bg-teal-50 text-xs font-medium text-teal-800">{vendorPanelMessage}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">{t('URL HTTPS du panel', 'Panel HTTPS URL')}</label>
              <input
                type="url"
                value={vendorPanelForm.panel_url}
                onChange={(e) => setVendorPanelForm((prev) => ({ ...prev, panel_url: e.target.value }))}
                placeholder="https://votre-panel.exemple.com"
                className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-xs sm:text-sm font-mono focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">{t('Utilisateur API', 'API username')}</label>
              <input
                type="text"
                autoComplete="username"
                value={vendorPanelForm.panel_username}
                onChange={(e) => setVendorPanelForm((prev) => ({ ...prev, panel_username: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-xs sm:text-sm focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">{t('Mot de passe API', 'API password')}</label>
              <input
                type="password"
                autoComplete="new-password"
                value={vendorPanelForm.panel_password}
                onChange={(e) => setVendorPanelForm((prev) => ({ ...prev, panel_password: e.target.value }))}
                placeholder={vendorPanelCredentials.password ? t('Enregistré · laisser vide pour conserver', 'Saved · leave blank to keep') : ''}
                className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-xs sm:text-sm focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">{t('Jeton API (facultatif)', 'API token (optional)')}</label>
              <input
                type="password"
                autoComplete="new-password"
                value={vendorPanelForm.panel_token}
                onChange={(e) => setVendorPanelForm((prev) => ({ ...prev, panel_token: e.target.value }))}
                placeholder={vendorPanelCredentials.token ? t('Enregistré · laisser vide pour conserver', 'Saved · leave blank to keep') : ''}
                className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-xs sm:text-sm focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleTestVendorPanel()}
              disabled={testingVendorPanel || !vendorPanelConfigured}
              className="h-10 px-4 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-[#0A0A0A] cursor-pointer disabled:opacity-50"
            >
              {testingVendorPanel ? t('Test en cours…', 'Testing…') : t('Tester la connexion', 'Test connection')}
            </button>
            <button
              type="submit"
              disabled={savingVendorPanel}
              className="h-10 px-5 rounded-lg bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {savingVendorPanel ? t('Enregistrement…', 'Saving…') : t('Enregistrer le panel', 'Save panel')}
            </button>
          </div>
        </form>
      )}

      {/* MODAL: CREATE CLIENT */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white border border-neutral-200 rounded-lg shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold text-[#0A0A0A]">{t('Nouveau client iPhone (NPV)', 'New iPhone client (NPV)')}</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="p-1 text-neutral-500 hover:text-[#0A0A0A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form noValidate onSubmit={handleCreateClient} className="p-5 space-y-4 overflow-y-auto">
              {createError && (
                <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-[#DC2626]">
                  {createError}
                </div>
              )}

              {/* Quick Package Presets from Admin */}
              {(data?.packages?.length || 0) > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                    {t('Forfaits rapides', 'Quick offers')}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {data!.packages!.map((pkg) => {
                      const active =
                        createForm.quota_gb === pkg.quota_gb &&
                        createForm.duration_days === pkg.duration_days &&
                        createForm.max_login === pkg.max_login;
                      return (
                        <button
                          key={pkg.id}
                          type="button"
                          onClick={() =>
                            setCreateForm((p) => ({
                              ...p,
                              quota_gb: pkg.quota_gb,
                              duration_days: pkg.duration_days,
                              max_login: pkg.max_login,
                              template_id: pkg.template_id && data!.templates.some((tpl) => tpl.id === pkg.template_id) ? pkg.template_id : p.template_id,
                            }))
                          }
                          className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                            active ? 'border-[#0A0A0A] bg-neutral-50' : 'border-neutral-200 bg-white hover:bg-neutral-50'
                          }`}
                        >
                          <div className="text-xs font-bold text-[#0A0A0A] truncate">{pkg.name}</div>
                          <div className="text-[11px] text-neutral-500 font-mono tabular-nums mt-0.5">
                            {pkg.quota_gb} Go · {pkg.duration_days}j · {pkg.max_login} {t('app.', 'dev.')}
                            {pkg.suggested_price_fcfa > 0 ? ` · ${pkg.suggested_price_fcfa} F` : ''}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                  {t('Modèle / Opérateur', 'Template / Operator')}
                </label>
                <select
                  value={createForm.template_id}
                  onChange={(e) => setCreateForm((p) => ({ ...p, template_id: e.target.value }))}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-300 bg-white text-xs sm:text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                >
                  {(data?.templates || []).map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name}
                      {tpl.operator ? ` (${tpl.operator})` : ''}
                      {tpl.locked_npvt ? ` · ${t('.npvt verrouillé', 'locked .npvt')}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">{t('Nom du client', 'Client name')}</label>
                  <input
                    type="text"
                    value={createForm.display_name}
                    onChange={(e) => setCreateForm((p) => ({ ...p, display_name: e.target.value }))}
                    placeholder={t('Ex : Paul iPhone 14', 'E.g. Paul iPhone 14')}
                    className="w-full h-10 px-3 rounded-lg border border-neutral-300 bg-white text-xs sm:text-sm focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                    {t('WhatsApp client (optionnel)', 'Client WhatsApp (optional)')}
                  </label>
                  <input
                    type="text"
                    value={createForm.phone}
                    onChange={(e) => setCreateForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="Ex : +237 6XX XX XX XX"
                    className="w-full h-10 px-3 rounded-lg border border-neutral-300 bg-white text-xs font-mono focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                    {t('Identifiant SSH (optionnel)', 'SSH username (optional)')}
                  </label>
                  <input
                    type="text"
                    value={createForm.username}
                    onChange={(e) => setCreateForm((p) => ({ ...p, username: e.target.value }))}
                    placeholder={t('Auto-généré si vide', 'Auto if blank')}
                    className="w-full h-10 px-3 rounded-lg border border-neutral-300 bg-white text-xs font-mono focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                    {t('Mot de passe SSH (optionnel)', 'SSH password (optional)')}
                  </label>
                  <input
                    type="text"
                    value={createForm.password}
                    onChange={(e) => setCreateForm((p) => ({ ...p, password: e.target.value }))}
                    placeholder={t('Auto-généré si vide', 'Auto if blank')}
                    className="w-full h-10 px-3 rounded-lg border border-neutral-300 bg-white text-xs font-mono focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-[#0A0A0A]">{t('Quota en Go', 'Quota (GB)')}</label>
                  {!acc?.unlimited && (
                    <span className="text-[11px] font-mono text-neutral-500 tabular-nums">
                      {t('Dispo :', 'Avail:')} {formatGb(acc?.available_gb || 0)}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[5, 10, 15, 25, 50, 100, 150].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setCreateForm((p) => ({ ...p, quota_gb: v }))}
                      className={`px-2.5 py-1 rounded-md border text-xs font-mono font-semibold cursor-pointer ${
                        createForm.quota_gb === v
                          ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                          : 'bg-white text-[#0A0A0A] border-neutral-300 hover:bg-neutral-50'
                      }`}
                    >
                      {v} Go
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  step="0.5"
                  value={createForm.quota_gb}
                  onChange={(e) => setCreateForm((p) => ({ ...p, quota_gb: Number(e.target.value) }))}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-300 bg-white text-sm font-mono tabular-nums focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">{t('Durée (jours)', 'Duration (days)')}</label>
                  <div className="flex gap-1 mb-1.5">
                    {[7, 14, 30].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setCreateForm((p) => ({ ...p, duration_days: d }))}
                        className={`flex-1 py-1 rounded border text-[11px] font-mono font-semibold cursor-pointer ${
                          createForm.duration_days === d
                            ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                            : 'bg-white text-[#0A0A0A] border-neutral-300'
                        }`}
                      >
                        {d}j
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={createForm.duration_days}
                    onChange={(e) => setCreateForm((p) => ({ ...p, duration_days: Math.max(1, Number(e.target.value) || 1) }))}
                    className="w-full h-9 px-3 rounded-lg border border-neutral-300 bg-white text-sm font-mono tabular-nums focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                    {t('Sessions max', 'Max sessions')}
                  </label>
                  <div className="flex gap-1 mb-1.5">
                    {[1, 2, 3, 5].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setCreateForm((p) => ({ ...p, max_login: s }))}
                        className={`flex-1 py-1 rounded border text-[11px] font-mono font-semibold cursor-pointer ${
                          createForm.max_login === s
                            ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                            : 'bg-white text-[#0A0A0A] border-neutral-300'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={createForm.max_login}
                    onChange={(e) => setCreateForm((p) => ({ ...p, max_login: Math.max(1, Number(e.target.value) || 1) }))}
                    className="w-full h-9 px-3 rounded-lg border border-neutral-300 bg-white text-sm font-mono tabular-nums focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  {t('Note interne (optionnel)', 'Internal note (optional)')}
                </label>
                <input
                  type="text"
                  value={createForm.note}
                  onChange={(e) => setCreateForm((p) => ({ ...p, note: e.target.value }))}
                  placeholder={t('Ex : Payé OM · iPhone 15 Pro', 'E.g. Paid OM · iPhone 15 Pro')}
                  className="w-full h-9 px-3 rounded-lg border border-neutral-300 bg-white text-xs focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="h-10 px-4 rounded-lg border border-neutral-300 bg-white text-xs font-semibold text-[#0A0A0A] cursor-pointer"
                >
                  {t('Annuler', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="h-10 px-5 rounded-lg bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {creating ? t('Création…', 'Creating…') : t('Créer et générer le pack', 'Create & generate pack')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: PACK CLIENT (.npvt, Fiche publique, QR, SSH, WhatsApp) */}
      {configClient && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-white border border-neutral-200 rounded-lg shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#0A0A0A] truncate">{configClient.display_name}</h3>
                <p className="text-[11px] text-neutral-500">
                  {configClient.template_name} · {formatGb(configClient.quota_gb)} · {configClient.max_login}{' '}
                  {t('session(s)', 'session(s)')}
                </p>
              </div>
              <button type="button" onClick={() => setConfigClient(null)} className="p-1 text-neutral-500 hover:text-[#0A0A0A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {/* Public interactive customer card */}
              {configClient.public_card_url && (
                <div className="p-3.5 rounded-lg border border-neutral-200 bg-white space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#0A0A0A]">{t('Fiche client interactive', 'Interactive client card')}</div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={rotatingToken}
                        onClick={() => void handleRegenerateCardToken(configClient)}
                        className="text-[11px] text-neutral-500 hover:text-[#0A0A0A] cursor-pointer disabled:opacity-40"
                      >
                        {rotatingToken ? t('Rotation…', 'Rotating…') : t('Régénérer lien', 'Rotate link')}
                      </button>
                      <a
                        href={configClient.public_card_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-semibold text-[#0A0A0A] hover:underline inline-flex items-center gap-1"
                      >
                        <span>{t('Ouvrir', 'Open')}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={`${window.location.origin}${configClient.public_card_url}`}
                      onFocus={(e) => e.currentTarget.select()}
                      className="flex-1 h-8 px-2.5 rounded border border-neutral-200 bg-neutral-50 text-[11px] font-mono text-neutral-700"
                    />
                    <button
                      type="button"
                      onClick={() => void copyText('card_url', `${window.location.origin}${configClient.public_card_url}`)}
                      className="h-8 px-2.5 rounded border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copiedField === 'card_url' ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedField === 'card_url' ? t('Copié', 'Copied') : t('Copier', 'Copy')}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-neutral-500">
                    {t(
                      'Votre client peut suivre les Go consommés et restants, télécharger le .npvt et copier ses accès sur cette page.',
                      'Your client can track used and remaining GB, download the .npvt file, and copy SSH credentials on this page.'
                    )}
                  </p>
                </div>
              )}

              {configClient.locked_npvt && (
                <div className="p-3.5 rounded-lg border border-neutral-300 bg-neutral-50 space-y-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#0A0A0A]">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('Fichier .npvt verrouillé', 'Locked .npvt file')}</span>
                    </div>
                    <div className="text-[11px] font-mono text-neutral-600 truncate mt-0.5">
                      {configClient.locked_npvt.filename} · {formatBytes(configClient.locked_npvt.size_bytes)}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={configClient.locked_npvt.download_url}
                      download={configClient.locked_npvt.filename}
                      className="h-9 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t('Télécharger .npvt', 'Download .npvt')}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          'npvt_public',
                          `${window.location.origin}${configClient.locked_npvt!.public_download_url}`
                        )
                      }
                      className="h-9 rounded-md border border-neutral-300 bg-white hover:bg-neutral-100 text-[#0A0A0A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {copiedField === 'npvt_public' ? (
                        <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedField === 'npvt_public' ? t('Lien copié', 'Link copied') : t('Copier lien .npvt', 'Copy .npvt URL')}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {qrDataUrl && configClient.npvt_link && (
                <div className="flex flex-col items-center gap-2 py-1">
                  <div className="p-3 bg-white border border-neutral-200 rounded-lg">
                    <img src={qrDataUrl} alt="QR NPV Tunnel" className="w-40 h-40 block" />
                  </div>
                  <p className="text-[11px] text-neutral-500 text-center">
                    {t(
                      'Scannez directement dans NPV Tunnel (iPhone) ou copiez le lien ci-dessous.',
                      'Scan directly inside NPV Tunnel (iPhone) or copy the link below.'
                    )}
                  </p>
                </div>
              )}

              {configClient.npvt_link && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-[#0A0A0A]">{t('Lien npvt-ssh://', 'npvt-ssh:// link')}</span>
                    <button
                      type="button"
                      onClick={() => void copyText('npvt', configClient.npvt_link)}
                      className="text-xs font-semibold text-[#0A0A0A] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedField === 'npvt' ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedField === 'npvt' ? t('Copié', 'Copied') : t('Copier', 'Copy')}</span>
                    </button>
                  </div>
                  <textarea
                    readOnly
                    rows={3}
                    value={configClient.npvt_link}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full p-2.5 rounded-lg border border-neutral-200 bg-neutral-50 text-[11px] font-mono text-[#0A0A0A] break-all resize-none focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg border border-neutral-200 bg-neutral-50">
                  <div className="text-[11px] text-neutral-500 flex items-center justify-between">
                    <span>{t('Utilisateur SSH', 'SSH user')}</span>
                    <button
                      type="button"
                      onClick={() => void copyText('user', configClient.username)}
                      className="text-[#0A0A0A] cursor-pointer"
                    >
                      {copiedField === 'user' ? <Check className="w-3 h-3 text-[#16A34A]" /> : <Copy className="w-3 h-3" />}
                    </button>
                  </div>
                  <div className="font-mono font-semibold text-[#0A0A0A] truncate mt-0.5">{configClient.username}</div>
                </div>
                <div className="p-2.5 rounded-lg border border-neutral-200 bg-neutral-50">
                  <div className="text-[11px] text-neutral-500 flex items-center justify-between">
                    <span>{t('Mot de passe', 'Password')}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={regenPassBusy}
                        onClick={() => void handleRegeneratePassword(configClient)}
                        title={t('Régénérer le mot de passe', 'Regenerate password')}
                        className="text-neutral-500 hover:text-[#0A0A0A] cursor-pointer disabled:opacity-40"
                      >
                        <RefreshCw className={`w-3 h-3 ${regenPassBusy ? 'animate-spin' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyText('pass', configClient.password)}
                        className="text-[#0A0A0A] cursor-pointer"
                      >
                        {copiedField === 'pass' ? <Check className="w-3 h-3 text-[#16A34A]" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                  <div className="font-mono font-semibold text-[#0A0A0A] truncate mt-0.5">{configClient.password}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void copyText('full_pack', buildWhatsAppMessage(configClient))}
                  className="h-10 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-[#0A0A0A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedField === 'full_pack' ? <Check className="w-4 h-4 text-[#16A34A]" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedField === 'full_pack' ? t('Message copié !', 'Message copied!') : t('Copier tout le pack', 'Copy full pack')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => shareOnWhatsApp(configClient)}
                  className="h-10 rounded-lg bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>{t('Envoyer WhatsApp', 'Send WhatsApp')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDIT / TOP-UP / PASSWORD */}
      {editClient && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-white border border-neutral-200 rounded-lg shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#0A0A0A] truncate">
                  {t('Gérer', 'Manage')} · {editClient.display_name}
                </h3>
                <p className="text-[11px] font-mono text-neutral-500">{editClient.username}</p>
              </div>
              <button type="button" onClick={() => setEditClient(null)} className="p-1 text-neutral-500 hover:text-[#0A0A0A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form noValidate onSubmit={handleSaveEdit} className="p-5 space-y-4 overflow-y-auto">
              {editError && (
                <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-[#DC2626]">
                  {editError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">{t('Nom affiché', 'Display name')}</label>
                  <input
                    type="text"
                    value={editForm.display_name}
                    onChange={(e) => setEditForm((p) => ({ ...p, display_name: e.target.value }))}
                    className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-sm focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">{t('WhatsApp client', 'Client WhatsApp')}</label>
                  <input
                    type="text"
                    value={editForm.phone}
                    onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="+237..."
                    className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-xs font-mono focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">{t('Modèle de protocole', 'Protocol template')}</label>
                <select
                  value={editForm.template_id}
                  onChange={(e) => setEditForm((p) => ({ ...p, template_id: e.target.value }))}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-300 bg-white text-sm focus:outline-none focus:border-[#0A0A0A]"
                >
                  {(data?.templates || []).map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name}
                      {tpl.locked_npvt ? ` · ${t('.npvt verrouillé', 'locked .npvt')}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">{t('Ajouter Go', 'Add GB')}</label>
                  <input
                    type="number"
                    step="0.5"
                    value={editForm.add_gb}
                    onChange={(e) => setEditForm((p) => ({ ...p, add_gb: Number(e.target.value) }))}
                    className="w-full h-10 px-2.5 rounded-lg border border-neutral-300 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">{t('+ Jours', '+ Days')}</label>
                  <input
                    type="number"
                    value={editForm.add_days}
                    onChange={(e) => setEditForm((p) => ({ ...p, add_days: Number(e.target.value) }))}
                    className="w-full h-10 px-2.5 rounded-lg border border-neutral-300 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">{t('Sessions', 'Sessions')}</label>
                  <input
                    type="number"
                    value={editForm.max_login}
                    onChange={(e) => setEditForm((p) => ({ ...p, max_login: Number(e.target.value) }))}
                    className="w-full h-10 px-2.5 rounded-lg border border-neutral-300 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  {t('Nouveau mot de passe SSH (optionnel)', 'New SSH password (optional)')}
                </label>
                <input
                  type="text"
                  value={editForm.password}
                  onChange={(e) => setEditForm((p) => ({ ...p, password: e.target.value }))}
                  placeholder={t('Laisser vide pour conserver l’actuel', 'Leave blank to keep current')}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-xs font-mono focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">{t('Note interne', 'Internal note')}</label>
                <input
                  type="text"
                  value={editForm.note}
                  onChange={(e) => setEditForm((p) => ({ ...p, note: e.target.value }))}
                  placeholder={t('Note visible uniquement par vous…', 'Note visible only to you…')}
                  className="w-full h-9 px-3 rounded-lg border border-neutral-300 text-xs focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <p className="text-[11px] text-neutral-500 font-mono tabular-nums">
                {t('Quota actuel :', 'Current quota:')} {formatGb(editClient.quota_gb)} →{' '}
                <strong className="text-[#0A0A0A]">{formatGb(editClient.quota_gb + (editForm.add_gb || 0))}</strong>
              </p>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditClient(null)}
                  className="h-10 px-4 rounded-lg border border-neutral-300 bg-white text-xs font-semibold cursor-pointer"
                >
                  {t('Annuler', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="h-10 px-5 rounded-lg bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingEdit ? t('Enregistrement…', 'Saving…') : t('Enregistrer', 'Save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRM RESET TRAFFIC */}
      {resetClient && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-neutral-200 rounded-lg p-5 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-[#0A0A0A]">{t('Réinitialiser le trafic ?', 'Reset traffic counter?')}</h3>
            <p className="text-xs text-neutral-600 leading-relaxed">
              {t(
                `Le compteur de ${resetClient.display_name} (${formatUsage(resetClient.used_gb, resetClient.used_mb)} consommés) sera remis à 0 Go. Les Go déjà consommés seront déduits de votre solde.`,
                `${resetClient.display_name}'s counter (${formatUsage(resetClient.used_gb, resetClient.used_mb)} used) will reset to 0 GB. Consumed GB will be deducted from your balance.`
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetClient(null)}
                className="h-9 px-3.5 rounded-lg border border-neutral-300 text-xs font-semibold cursor-pointer"
              >
                {t('Annuler', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busyId === resetClient.id}
                onClick={() => void handleConfirmResetTraffic()}
                className="h-9 px-4 rounded-lg bg-[#0A0A0A] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {t('Confirmer', 'Confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: TRANSFER / RECLAIM GB FOR TEAM MEMBER */}
      {transferModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-neutral-200 rounded-lg shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#0A0A0A] truncate">
                  {t('Transfert Go iPhone', 'iPhone GB transfer')} · @{transferModal.login}
                </h3>
                <p className="text-[11px] text-neutral-500 font-mono tabular-nums mt-0.5">
                  {t('Votre solde :', 'Your balance:')} {acc?.unlimited ? t('Illimité', 'Unlimited') : formatGb(acc?.available_gb || 0)} ·{' '}
                  {t('Solde membre :', 'Member balance:')} {formatGb(transferModal.available_gb)}
                </p>
              </div>
              <button type="button" onClick={() => setTransferModal(null)} className="p-1 text-neutral-500 hover:text-[#0A0A0A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form noValidate onSubmit={handleTransferGb} className="p-5 space-y-4">
              {transferError && (
                <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-[#DC2626]">
                  {transferError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5 p-1 bg-neutral-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTransferForm((p) => ({ ...p, mode: 'credit' }))}
                  className={`py-2 rounded-md text-xs font-semibold cursor-pointer ${
                    transferForm.mode === 'credit' ? 'npv-tab-active' : 'text-neutral-600'
                  }`}
                >
                  {t('Envoyer des Go (+)', 'Send GB (+)')}
                </button>
                <button
                  type="button"
                  onClick={() => setTransferForm((p) => ({ ...p, mode: 'debit' }))}
                  className={`py-2 rounded-md text-xs font-semibold cursor-pointer ${
                    transferForm.mode === 'debit' ? 'npv-tab-active' : 'text-neutral-600'
                  }`}
                >
                  {t('Récupérer des Go (−)', 'Reclaim GB (−)')}
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-[#0A0A0A]">{t('Quantité en Go', 'Amount (GB)')}</label>
                  <span className="text-[11px] font-mono text-neutral-500 tabular-nums">
                    {transferForm.mode === 'credit'
                      ? `${t('Max :', 'Max:')} ${acc?.unlimited ? '∞' : formatGb(acc?.available_gb || 0)}`
                      : `${t('Récupérable :', 'Reclaimable:')} ${formatGb(
                          Math.min(transferModal.available_gb, transferModal.delegated_from_me_gb)
                        )}`}
                  </span>
                </div>
                {transferForm.mode === 'credit' && (data?.packages?.length || 0) > 0 && (
                  <div className="mb-2">
                    <div className="text-[11px] font-semibold text-neutral-600 mb-1.5">{t('Choisir un forfait', 'Choose a package')}</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {data!.packages!.filter((pkg) => pkg.enabled).map((pkg) => (
                        <button
                          key={pkg.id}
                          type="button"
                          onClick={() => setTransferForm((p) => ({
                            ...p,
                            gb: pkg.quota_gb,
                            note: p.note || `${pkg.name} · ${pkg.quota_gb} Go · ${pkg.duration_days}j`,
                          }))}
                          className={`p-2 rounded-lg border text-left cursor-pointer ${
                            transferForm.gb === pkg.quota_gb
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
                  {[5, 10, 25, 50, 100].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setTransferForm((p) => ({ ...p, gb: v }))}
                      className={`px-2.5 py-1 rounded-md border text-xs font-mono font-semibold cursor-pointer ${
                        transferForm.gb === v
                          ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                          : 'bg-white text-[#0A0A0A] border-neutral-300 hover:bg-neutral-50'
                      }`}
                    >
                      {v} Go
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  step="0.5"
                  value={transferForm.gb}
                  onChange={(e) => setTransferForm((p) => ({ ...p, gb: Number(e.target.value) }))}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  {t('Note (optionnel)', 'Note (optional)')}
                </label>
                <input
                  type="text"
                  value={transferForm.note}
                  onChange={(e) => setTransferForm((p) => ({ ...p, note: e.target.value }))}
                  placeholder={t('Ex : Recharge validée', 'E.g. Approved top-up')}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-300 text-xs sm:text-sm focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              {transferForm.mode === 'credit' && (
                <label className="flex items-center gap-2 text-xs text-neutral-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={transferForm.auto_enable}
                    onChange={(e) => setTransferForm((p) => ({ ...p, auto_enable: e.target.checked }))}
                    className="rounded border-neutral-300 accent-[#0A0A0A]"
                  />
                  <span>
                    {t(
                      'Activer automatiquement l’onglet Espace iPhone pour ce compte',
                      'Automatically enable iPhone Space tab for this account'
                    )}
                  </span>
                </label>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTransferModal(null)}
                  className="h-10 px-4 rounded-lg border border-neutral-300 text-xs font-semibold cursor-pointer"
                >
                  {t('Annuler', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingTransfer}
                  className="h-10 px-5 rounded-lg bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingTransfer
                    ? t('Validation…', 'Applying…')
                    : transferForm.mode === 'credit'
                    ? t('Transférer les Go', 'Transfer GB')
                    : t('Récupérer les Go', 'Reclaim GB')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRM DELETE */}
      {deleteClient && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-neutral-200 rounded-lg p-5 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-[#0A0A0A]">{t('Supprimer ce client ?', 'Delete this client?')}</h3>
            <p className="text-xs text-neutral-600 leading-relaxed">
              {t(
                `Le compte SSH ${deleteClient.username} (${deleteClient.display_name}) sera définitivement supprimé du serveur. ${refundText}`,
                `SSH account ${deleteClient.username} (${deleteClient.display_name}) will be permanently deleted from the server. ${refundText}`
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteClient(null)}
                className="h-9 px-3.5 rounded-lg border border-neutral-300 text-xs font-semibold cursor-pointer"
              >
                {t('Annuler', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busyId === deleteClient.id}
                onClick={() => void handleConfirmDelete()}
                className="h-9 px-4 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {t('Supprimer définitivement', 'Delete permanently')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
