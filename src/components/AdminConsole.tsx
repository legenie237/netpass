import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Ban,
  BarChart3,
  Bell,
  Check,
  ChevronRight,
  Copy,
  Download,
  FlaskConical,
  Globe,
  KeyRound,
  Laptop,
  LayoutDashboard,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Tablet,
  Trash2,
  UserCheck,
  UserX,
  Users,
  Wallet,
  Webhook,
  Wifi,
  X,
  MessageCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { VendorsAdminPanel } from './VendorsAdminPanel';
import { WhatsAppSetupCard } from './WhatsAppSetupCard';
import { WhatsAppBotCard } from './WhatsAppBotCard';
import { WithdrawalsCard } from './WithdrawalsCard';
import { VendorAccountCard } from './VendorAccountCard';
import { GlobalStatsCard } from './GlobalStatsCard';
import { DistributorCheck, DistributorsCard } from './DistributorsCard';
import { BulkPricesPanel } from './BulkPricesPanel';
import { AnnouncePanel } from './AnnouncePanel';
import type {
  AdminAnalytics,
  BlockedDeviceItem,
  CodeLookupResult,
  FinancialAlertItem,
  GenyOrderSummary,
  Lang,
  PortalMe,
  ResellerRecord,
  ResellerSessionItem,
  ShopOrder,
} from '../types';

interface AdminConsoleProps {
  portalInfo: PortalMe;
  lang: Lang;
  onToggleLang: () => void;
  onBackToSale: () => void;
  onLoggedOut: () => void;
}

const EASE = [0.16, 1, 0.3, 1] as const;

function formatRelativeDate(unixSec: number | null | undefined, lang: Lang): string {
  if (!unixSec) return lang === 'en' ? 'Never' : 'Jamais';
  const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  if (diffSec < 60) return lang === 'en' ? 'Just now' : 'À l’instant';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} min`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} h`;
  return new Date(unixSec * 1000).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR', {
    day: '2-digit',
    month: 'short',
  });
}

function formatQuotaBytes(bytes: number | null | undefined, lang: Lang): string {
  if (bytes === null || bytes === undefined) return lang === 'en' ? 'Unlimited*' : 'Illimité*';
  const gb = bytes / 1e9;
  const val = Number.isInteger(gb) ? String(gb) : gb.toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR', { maximumFractionDigits: 1 });
  return `${val} ${lang === 'en' ? 'GB' : 'Go'}`;
}

export function AdminConsole({ portalInfo, lang, onToggleLang, onBackToSale, onLoggedOut }: AdminConsoleProps) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const fullDate = (ts?: number | null) =>
    ts ? new Date(ts * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  const isAdmin = portalInfo.role === 'admin';

  const [tab, setTab] = useState<'overview' | 'resellers' | 'vendors' | 'orders' | 'api' | 'whatsapp'>(isAdmin ? 'overview' : 'orders');
  const [apiSubTab, setApiSubTab] = useState<'plans' | 'orders' | 'earnings' | 'wallet' | 'events'>('plans');
  const [loading, setLoading] = useState(true);
  const [apiData, setApiData] = useState<any>(null);
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [resellers, setResellers] = useState<ResellerRecord[]>([]);
  const [allOrders, setAllOrders] = useState<ShopOrder[]>([]);

  // Paginated Geny API lists & Financial Alerts
  const [apiOrders, setApiOrders] = useState<GenyOrderSummary[]>([]);
  const [apiOrdersHasMore, setApiOrdersHasMore] = useState(false);
  const [apiOrdersStatusFilter, setApiOrdersStatusFilter] = useState('');
  const [apiOrdersModeFilter, setApiOrdersModeFilter] = useState('');
  const [ledgerEarnings, setLedgerEarnings] = useState<any[]>([]);
  const [ledgerEarningsHasMore, setLedgerEarningsHasMore] = useState(false);
  const [ledgerWallet, setLedgerWallet] = useState<any[]>([]);
  const [ledgerWalletHasMore, setLedgerWalletHasMore] = useState(false);
  const [apiEvents, setApiEvents] = useState<any[]>([]);
  const [apiEventsHasMore, setApiEventsHasMore] = useState(false);
  const [loadingMoreResource, setLoadingMoreResource] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<FinancialAlertItem[]>([]);
  const [dismissingAlert, setDismissingAlert] = useState(false);

  // Overview Chart Hover Index
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  // Filters
  const [resellerSearch, setResellerSearch] = useState('');
  const [resellerStatusFilter, setResellerStatusFilter] = useState<'all' | 'active' | 'suspended' | 'pending_phones'>('all');
  const [resellerFilter, setResellerFilter] = useState('');
  const [resellerKind, setResellerKind] = useState<'all' | 'simple' | 'promoted'>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'succeeded' | 'pending' | 'failed'>('all');
  const [orderPeriodFilter, setOrderPeriodFilter] = useState<'all' | 'today' | '7d' | '30d' | 'day'>('all');
  const [orderDay, setOrderDay] = useState('');

  // Create reseller modal/form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newLogin, setNewLogin] = useState('');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [newDistributor, setNewDistributor] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Edit reseller & custom prices modal
  const [editingReseller, setEditingReseller] = useState<ResellerRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editMtnPhone, setEditMtnPhone] = useState('');
  const [editOrangePhone, setEditOrangePhone] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editDirectMode, setEditDirectMode] = useState(true);
  const [editWalletMode, setEditWalletMode] = useState(false);
  const [editCustomPrices, setEditCustomPrices] = useState<Record<string, string>>({});
  const [editBasePrices, setEditBasePrices] = useState<Record<string, string>>({});
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  // Order Detail Drawer
  const [inspectOrder, setInspectOrder] = useState<ShopOrder | null>(null);

  // Connected Devices & Per-Device Suspension Modal
  const [devicesReseller, setDevicesReseller] = useState<ResellerRecord | null>(null);
  const [devicesSessions, setDevicesSessions] = useState<ResellerSessionItem[]>([]);
  const [blockedDevices, setBlockedDevices] = useState<BlockedDeviceItem[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [deviceActionKey, setDeviceActionKey] = useState<string | null>(null);

  // Live Code Inspector inside Admin API Tab
  const [adminLookupInput, setAdminLookupInput] = useState('');
  const [adminLookupLoading, setAdminLookupLoading] = useState(false);
  const [adminLookupRes, setAdminLookupRes] = useState<{ code: string; data?: CodeLookupResult; error?: string } | null>(null);

  // Inline 2-step delete confirmation & row actions
  const [confirmDeleteLogin, setConfirmDeleteLogin] = useState<string | null>(null);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [webhookUrlInput, setWebhookUrlInput] = useState('');
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [confirmDeleteWebhook, setConfirmDeleteWebhook] = useState(false);
  const [revealedWebhookSecret, setRevealedWebhookSecret] = useState<string | null>(null);
  const [copiedWebhookSecret, setCopiedWebhookSecret] = useState(false);
  const [testCreditAmount, setTestCreditAmount] = useState('10000');
  const [creditingTestWallet, setCreditingTestWallet] = useState(false);
  const [simulatingOutcome, setSimulatingOutcome] = useState<string | null>(null);
  const [reconcilingAll, setReconcilingAll] = useState(false);
  const [refreshingOrderRef, setRefreshingOrderRef] = useState<string | null>(null);
  const [copiedOrderCode, setCopiedOrderCode] = useState<string | null>(null);

  // One-time revealed password banner & toast
  const [revealedCreds, setRevealedCreds] = useState<{ login: string; password: string } | null>(null);
  const [toast, setToast] = useState('');
  const [copiedPass, setCopiedPass] = useState(false);

  function showNotice(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast((curr) => (curr === msg ? '' : curr)), 4500);
  }

  async function loadAll() {
    setLoading(true);
    try {
      const apiRes = await fetch('/api/v1/portal/api', { headers: { Accept: 'application/json' } });
      if (apiRes.status === 401) {
        onLoggedOut();
        return;
      }
      if (apiRes.ok) {
        const j = await apiRes.json();
        setApiData(j);
        if (j.role === 'admin') {
          setApiOrders(j.orders || []);
          setApiOrdersHasMore(Boolean(j.orders_has_more));
          setLedgerEarnings(j.ledger_earnings || []);
          setLedgerEarningsHasMore(Boolean(j.ledger_earnings_has_more));
          setLedgerWallet(j.ledger_wallet || []);
          setLedgerWalletHasMore(Boolean(j.ledger_wallet_has_more));
          setApiEvents(j.events || []);
          setApiEventsHasMore(Boolean(j.events_has_more));
          setAlerts(j.alerts || []);
          setWebhookUrlInput(j.webhook?.url || `${window.location.origin}/api/webhooks/geny`);
        } else if (j.orders) {
          setAllOrders(j.orders);
        }
      }
      if (isAdmin) {
        const [rRes, oRes, aRes] = await Promise.all([
          fetch('/api/v1/portal/admin/resellers', { headers: { Accept: 'application/json' } }),
          fetch('/api/v1/portal/admin/orders', { headers: { Accept: 'application/json' } }),
          fetch('/api/v1/portal/admin/analytics', { headers: { Accept: 'application/json' } }),
        ]);
        if (rRes.status === 401 || oRes.status === 401 || aRes.status === 401) {
          onLoggedOut();
          return;
        }
        if (rRes.ok) {
          const rj = await rRes.json();
          setResellers(rj.resellers || []);
        }
        if (oRes.ok) {
          const oj = await oRes.json();
          setAllOrders(oj.orders || []);
        }
        if (aRes.ok) {
          const aj = await aRes.json();
          setAnalytics(aj);
        }
      }
    } catch {
      showNotice(t('Connexion interrompue lors du chargement.', 'Connection interrupted while loading.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (editingReseller) setEditingReseller(null);
      else if (devicesReseller) setDevicesReseller(null);
      else if (inspectOrder) setInspectOrder(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingReseller, devicesReseller, inspectOrder]);

  async function handleCreateReseller(e: React.FormEvent) {
    e.preventDefault();
    if (!newLogin.trim() || creating) return;
    setCreateError('');
    setCreating(true);
    try {
      const res = await fetch('/api/v1/portal/admin/resellers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          login: newLogin.trim(),
          name: newName.trim() || newLogin.trim(),
          phone: newPhone.trim(),
          notes: newNotes.trim(),
          modes: { direct: true, wallet: Boolean(apiData?.modes?.wallet) },
          ...(newDistributor ? { promoted: true } : {}),
        }),
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || t('Erreur lors de la création.', 'Creation failed.');
        setCreateError(msg);
        showNotice(msg);
        return;
      }
      setRevealedCreds({ login: data.reseller.login, password: data.generated_password });
      setNewLogin('');
      setNewName('');
      setNewPhone('');
      setNewNotes('');
      setNewDistributor(false);
      setCreateError('');
      setShowCreateForm(false);
      await loadAll();
    } catch {
      const msg = t('Erreur réseau lors de la création.', 'Network error while creating reseller.');
      setCreateError(msg);
      showNotice(msg);
    } finally {
      setCreating(false);
    }
  }

  function openEditReseller(r: ResellerRecord) {
    setEditingReseller(r);
    setEditName(r.name);
    setEditPhone(r.phone || '');
    setEditMtnPhone(r.payment_phones?.mtn || '');
    setEditOrangePhone(r.payment_phones?.orange || '');
    setEditNotes(r.notes || '');
    setEditDirectMode(r.modes?.direct !== false);
    setEditWalletMode(Boolean(r.modes?.wallet));
    const pricesMap: Record<string, string> = {};
    for (const [k, v] of Object.entries(r.custom_prices || {})) {
      if (typeof v === 'number' && v > 0) pricesMap[k] = String(v);
    }
    setEditCustomPrices(pricesMap);
    const baseMap: Record<string, string> = {};
    for (const [k, v] of Object.entries(r.base_prices || {})) {
      if (typeof v === 'number' && v > 0) baseMap[k] = String(v);
    }
    setEditBasePrices(baseMap);
    setEditError('');
  }

  function copyPricingFromReseller(sourceLogin: string) {
    const src = resellers.find((item) => item.login === sourceLogin);
    if (!src) return;
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(src.custom_prices || {})) {
      if (typeof v === 'number' && v > 0) next[k] = String(v);
    }
    setEditCustomPrices(next);
    showNotice(t(`Tarifs copiés depuis @${src.login}.`, `Pricing copied from @${src.login}.`));
  }

  function applyQuickPriceOffset(deltaFcfa: number) {
    if (!apiData?.plans) return;
    const next: Record<string, string> = {};
    for (const p of apiData.plans as any[]) {
      if (p.free || p.wholesale_price === 0 || !p.customer_price) continue;
      const base = p.customer_price.default ?? p.public_price ?? p.wholesale_price;
      const target = Math.min(p.customer_price.max, Math.max(p.customer_price.min, base + deltaFcfa));
      next[p.id] = String(target);
    }
    setEditCustomPrices(next);
  }

  async function handleSaveResellerEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingReseller) return;
    setEditError('');
    setSavingEdit(true);

    const parsedPrices: Record<string, number> = {};
    for (const [planId, strVal] of Object.entries(editCustomPrices)) {
      const trimmed = strVal.trim();
      if (!trimmed) continue;
      const num = Number(trimmed);
      if (!Number.isFinite(num) || num <= 0) {
        setEditError(t('Les tarifs personnalisés doivent être des montants positifs.', 'Custom prices must be positive amounts.'));
        setSavingEdit(false);
        return;
      }
      parsedPrices[planId] = Math.round(num);
    }
    const parsedBase: Record<string, number> = {};
    for (const [planId, strVal] of Object.entries(editBasePrices)) {
      const num = Number(strVal.trim());
      if (strVal.trim() && Number.isFinite(num) && num > 0) parsedBase[planId] = Math.round(num);
    }

    try {
      const res = await fetch(`/api/v1/portal/admin/resellers/${encodeURIComponent(editingReseller.login)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: editName.trim() || editingReseller.login,
          phone: editPhone.trim(),
          payment_phones: {
            mtn: editMtnPhone.trim(),
            orange: editOrangePhone.trim(),
          },
          notes: editNotes.trim(),
          modes: { direct: editDirectMode, wallet: editWalletMode },
          custom_prices: parsedPrices,
          base_prices: parsedBase,
        }),
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditError(data.error || t('Impossible d’enregistrer les modifications.', 'Failed to save changes.'));
        return;
      }
      showNotice(t(`Profil et tarifs de @${editingReseller.login} mis à jour.`, `Profile & pricing updated for @${editingReseller.login}.`));
      setEditingReseller(null);
      await loadAll();
    } catch {
      setEditError(t('Erreur réseau lors de l’enregistrement.', 'Network error while saving.'));
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleEnabled(r: ResellerRecord) {
    try {
      const res = await fetch(`/api/v1/portal/admin/resellers/${encodeURIComponent(r.login)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ enabled: !r.enabled }),
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showNotice(!r.enabled ? `@${r.login} ${t('activé.', 'activated.')}` : `@${r.login} ${t('suspendu.', 'suspended.')}`);
        await loadAll();
      } else {
        showNotice(data.error || t('Impossible de modifier le statut.', 'Unable to update status.'));
      }
    } catch {
      showNotice(t('Erreur réseau.', 'Network error.'));
    }
  }

  async function handleTogglePromoted(r: ResellerRecord) {
    try {
      const res = await fetch(`/api/v1/portal/admin/resellers/${encodeURIComponent(r.login)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ promoted: !r.promoted }),
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showNotice(
          !r.promoted
            ? `@${r.login} ${t('est maintenant distributeur : il peut créer ses revendeurs.', 'is now a distributor: can create resellers.')}`
            : `@${r.login} ${t('n’est plus distributeur.', 'is no longer a distributor.')}`
        );
        await loadAll();
      } else {
        showNotice(data.error || t('Impossible de changer le statut distributeur.', 'Unable to update distributor status.'));
      }
    } catch {
      showNotice(t('Erreur réseau.', 'Network error.'));
    }
  }

  async function handleResetPassword(r: ResellerRecord) {
    try {
      const res = await fetch(`/api/v1/portal/admin/resellers/${encodeURIComponent(r.login)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ reset_password: true }),
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.generated_password) {
        setRevealedCreds({ login: r.login, password: data.generated_password });
        showNotice(`${t('Nouveau mot de passe généré pour', 'New password generated for')} @${r.login}.`);
        await loadAll();
      } else {
        showNotice(data.error || t('Impossible de réinitialiser le mot de passe.', 'Unable to reset password.'));
      }
    } catch {
      showNotice(t('Erreur réseau.', 'Network error.'));
    }
  }

  async function fetchDevicesForReseller(login: string) {
    setLoadingDevices(true);
    try {
      const res = await fetch(`/api/v1/portal/admin/resellers/${encodeURIComponent(login)}/sessions`, {
        headers: { Accept: 'application/json' },
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setDevicesSessions(data.sessions || []);
        setBlockedDevices(data.blocked_devices || []);
      }
    } catch {
      showNotice(t('Impossible de charger les appareils.', 'Unable to load devices.'));
    } finally {
      setLoadingDevices(false);
    }
  }

  function openDevicesModal(r: ResellerRecord) {
    setDevicesReseller(r);
    setDevicesSessions([]);
    setBlockedDevices([]);
    fetchDevicesForReseller(r.login);
  }

  async function handleRevokeSingleSession(sessionKey: string) {
    if (!devicesReseller || deviceActionKey) return;
    setDeviceActionKey(`kick-${sessionKey}`);
    try {
      const res = await fetch(
        `/api/v1/portal/admin/resellers/${encodeURIComponent(devicesReseller.login)}/sessions/${encodeURIComponent(sessionKey)}/revoke`,
        { method: 'POST' }
      );
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      if (res.ok) {
        showNotice(t('Appareil déconnecté.', 'Device disconnected.'));
        await Promise.all([fetchDevicesForReseller(devicesReseller.login), loadAll()]);
      }
    } catch {
      showNotice(t('Erreur réseau.', 'Network error.'));
    } finally {
      setDeviceActionKey(null);
    }
  }

  async function handleBlockDevice(sess: ResellerSessionItem) {
    if (!devicesReseller || deviceActionKey) return;
    setDeviceActionKey(`block-${sess.session_key}`);
    try {
      const res = await fetch(
        `/api/v1/portal/admin/resellers/${encodeURIComponent(devicesReseller.login)}/devices/block`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            session_key: sess.session_key,
            device_id: sess.device_id,
            label: sess.label,
            ip: sess.ip,
          }),
        }
      );
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showNotice(
          data.blocked
            ? t(`Accès suspendu pour cet appareil (${sess.label}).`, `Device suspended (${sess.label}).`)
            : t('Session déconnectée.', 'Session disconnected.')
        );
        await Promise.all([fetchDevicesForReseller(devicesReseller.login), loadAll()]);
      }
    } catch {
      showNotice(t('Erreur réseau.', 'Network error.'));
    } finally {
      setDeviceActionKey(null);
    }
  }

  async function handleUnblockDevice(deviceId: string) {
    if (!devicesReseller || deviceActionKey) return;
    setDeviceActionKey(`unblock-${deviceId}`);
    try {
      const res = await fetch(
        `/api/v1/portal/admin/resellers/${encodeURIComponent(devicesReseller.login)}/devices/${encodeURIComponent(deviceId)}`,
        { method: 'DELETE' }
      );
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      if (res.ok) {
        showNotice(t('Accès de l’appareil réactivé.', 'Device access restored.'));
        await Promise.all([fetchDevicesForReseller(devicesReseller.login), loadAll()]);
      }
    } catch {
      showNotice(t('Erreur réseau.', 'Network error.'));
    } finally {
      setDeviceActionKey(null);
    }
  }

  async function handleLogoutAllSessions(r: ResellerRecord) {
    try {
      const res = await fetch(`/api/v1/portal/admin/resellers/${encodeURIComponent(r.login)}/logout-all`, {
        method: 'POST',
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showNotice(
          t(
            `${data.revoked_count || 0} session(s) fermée(s) pour @${r.login}.`,
            `${data.revoked_count || 0} session(s) revoked for @${r.login}.`
          )
        );
        if (devicesReseller?.login === r.login) {
          await fetchDevicesForReseller(r.login);
        }
        await loadAll();
      } else {
        showNotice(data.error || t('Action impossible.', 'Action failed.'));
      }
    } catch {
      showNotice(t('Erreur réseau.', 'Network error.'));
    }
  }

  async function handleDeleteReseller(r: ResellerRecord) {
    try {
      const res = await fetch(`/api/v1/portal/admin/resellers/${encodeURIComponent(r.login)}`, {
        method: 'DELETE',
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setConfirmDeleteLogin(null);
        showNotice(`${t('Revendeur supprimé :', 'Deleted reseller:')} @${r.login}`);
        await loadAll();
      } else {
        showNotice(data.error || t('Impossible de supprimer ce revendeur.', 'Unable to delete reseller.'));
      }
    } catch {
      showNotice(t('Erreur réseau.', 'Network error.'));
    }
  }

  async function handleTestWebhook() {
    setTestingWebhook(true);
    try {
      const res = await fetch('/api/v1/portal/admin/webhook/test', { method: 'POST' });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showNotice(`${t('Webhook ping envoyé', 'Webhook ping sent')} (${data.event_id}).`);
        await loadAll();
      } else {
        showNotice(data.error || t('Échec test webhook.', 'Webhook test failed.'));
      }
    } catch {
      showNotice(t('Erreur réseau.', 'Network error.'));
    } finally {
      setTestingWebhook(false);
    }
  }

  async function handleUpdateWebhook(payload: { url?: string; enabled?: boolean; rotate_secret?: boolean }) {
    if (savingWebhook) return;
    setSavingWebhook(true);
    try {
      const res = await fetch('/api/v1/portal/admin/webhook', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showNotice(data.error || t('Impossible de mettre à jour le webhook.', 'Failed to update webhook.'));
        return;
      }
      if (data.secret) {
        setRevealedWebhookSecret(data.secret);
        showNotice(t('Webhook mis à jour et nouveau secret généré.', 'Webhook updated and new secret generated.'));
      } else {
        showNotice(t('Configuration webhook enregistrée.', 'Webhook settings saved.'));
      }
      await loadAll();
    } catch {
      showNotice(t('Erreur réseau.', 'Network error.'));
    } finally {
      setSavingWebhook(false);
    }
  }

  async function handleDeleteWebhook() {
    if (savingWebhook) return;
    setSavingWebhook(true);
    try {
      const res = await fetch('/api/v1/portal/admin/webhook', { method: 'DELETE' });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setConfirmDeleteWebhook(false);
        setRevealedWebhookSecret(null);
        showNotice(t('Webhook supprimé.', 'Webhook deleted.'));
        await loadAll();
      } else {
        showNotice(data.error || t('Impossible de supprimer le webhook.', 'Unable to delete webhook.'));
      }
    } catch {
      showNotice(t('Erreur réseau.', 'Network error.'));
    } finally {
      setSavingWebhook(false);
    }
  }

  async function handleFetchGenyOrders(statusFilter: string, modeFilter: string) {
    setLoadingMoreResource('orders-filter');
    try {
      const params = new URLSearchParams({ resource: 'orders', limit: '50' });
      if (statusFilter) params.set('status', statusFilter);
      if (modeFilter) params.set('mode', modeFilter);
      const res = await fetch(`/api/v1/portal/admin/geny/list?${params.toString()}`, {
        headers: { Accept: 'application/json' },
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setApiOrders(data.data || []);
        setApiOrdersHasMore(Boolean(data.has_more));
      } else {
        showNotice(data.error || t('Erreur lors du filtrage.', 'Filter failed.'));
      }
    } catch {
      showNotice(t('Erreur réseau.', 'Network error.'));
    } finally {
      setLoadingMoreResource(null);
    }
  }

  async function handleLoadMoreGeny(resource: 'orders' | 'ledger_earnings' | 'ledger_wallet' | 'events') {
    if (loadingMoreResource) return;
    let startingAfter = '';
    if (resource === 'orders') {
      startingAfter = apiOrders[apiOrders.length - 1]?.order_ref || '';
    } else if (resource === 'ledger_earnings') {
      startingAfter = String(ledgerEarnings[ledgerEarnings.length - 1]?.id || '');
    } else if (resource === 'ledger_wallet') {
      startingAfter = String(ledgerWallet[ledgerWallet.length - 1]?.id || '');
    } else if (resource === 'events') {
      startingAfter = String(apiEvents[apiEvents.length - 1]?.id || '');
    }
    if (!startingAfter) return;

    setLoadingMoreResource(resource);
    try {
      const params = new URLSearchParams({ resource, limit: '50', starting_after: startingAfter });
      if (resource === 'orders') {
        if (apiOrdersStatusFilter) params.set('status', apiOrdersStatusFilter);
        if (apiOrdersModeFilter) params.set('mode', apiOrdersModeFilter);
      }
      const res = await fetch(`/api/v1/portal/admin/geny/list?${params.toString()}`, {
        headers: { Accept: 'application/json' },
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showNotice(data.error || t('Impossible de charger la suite.', 'Unable to load more.'));
        return;
      }
      const rows = data.data || [];
      if (resource === 'orders') {
        setApiOrders((prev) => {
          const seen = new Set(prev.map((x) => x.order_ref));
          return [...prev, ...rows.filter((x: any) => !seen.has(x.order_ref))];
        });
        setApiOrdersHasMore(Boolean(data.has_more));
      } else if (resource === 'ledger_earnings') {
        setLedgerEarnings((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...rows.filter((x: any) => !seen.has(x.id))];
        });
        setLedgerEarningsHasMore(Boolean(data.has_more));
      } else if (resource === 'ledger_wallet') {
        setLedgerWallet((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...rows.filter((x: any) => !seen.has(x.id))];
        });
        setLedgerWalletHasMore(Boolean(data.has_more));
      } else if (resource === 'events') {
        setApiEvents((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...rows.filter((x: any) => !seen.has(x.id))];
        });
        setApiEventsHasMore(Boolean(data.has_more));
      }
    } catch {
      showNotice(t('Erreur réseau.', 'Network error.'));
    } finally {
      setLoadingMoreResource(null);
    }
  }

  async function handleDismissAlert(id?: string, all = false) {
    if (dismissingAlert) return;
    setDismissingAlert(true);
    try {
      const res = await fetch('/api/v1/portal/admin/alerts/dismiss', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(all ? { all: true } : { id }),
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.alerts)) {
        setAlerts(data.alerts);
      }
    } finally {
      setDismissingAlert(false);
    }
  }

  async function handleTestWalletCredit(e: React.FormEvent) {
    e.preventDefault();
    if (creditingTestWallet) return;
    const amt = Math.round(Number(testCreditAmount));
    if (!Number.isFinite(amt) || amt <= 0) {
      showNotice(t('Indiquez un montant valide.', 'Enter a valid amount.'));
      return;
    }
    setCreditingTestWallet(true);
    try {
      const res = await fetch('/api/v1/portal/admin/test/wallet/credit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ amount: amt, nonce: `adm-${Date.now()}` }),
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showNotice(t(`Wallet test crédité : ${Number(data.balance ?? 0).toLocaleString('fr-FR')} FCFA.`, `Test wallet credited: ${data.balance} XAF.`));
        await loadAll();
      } else {
        showNotice(data.error || t('Action réservée au mode test (gk_test_).', 'Test mode only.'));
      }
    } catch {
      showNotice(t('Erreur réseau.', 'Network error.'));
    } finally {
      setCreditingTestWallet(false);
    }
  }

  async function handleSimulateOrderOutcome(orderRef: string, outcome: 'succeeded' | 'failed' | 'expired') {
    if (simulatingOutcome) return;
    setSimulatingOutcome(outcome);
    try {
      const res = await fetch(`/api/v1/portal/admin/test/orders/${encodeURIComponent(orderRef)}/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ outcome }),
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.order) {
        if (inspectOrder?.order_ref === orderRef) {
          setInspectOrder((prev) => (prev ? { ...prev, ...data.order } : data.order));
        }
        showNotice(`${orderRef} -> ${data.order.status}`);
        await loadAll();
      } else {
        showNotice(data.error || t('Simulation impossible sur cette commande.', 'Cannot simulate this order.'));
      }
    } catch {
      showNotice(t('Erreur réseau.', 'Network error.'));
    } finally {
      setSimulatingOutcome(null);
    }
  }

  async function handleReconcilePending() {
    if (reconcilingAll) return;
    setReconcilingAll(true);
    try {
      const res = await fetch('/api/v1/portal/admin/orders/reconcile', { method: 'POST' });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showNotice(
          t(
            `Synchronisation terminée : ${data.checked} vérifiée(s), ${data.updated} mise(s) à jour, ${data.still_pending} encore en attente.`,
            `Sync done: ${data.checked} checked, ${data.updated} updated, ${data.still_pending} still pending.`
          )
        );
        await loadAll();
      } else {
        showNotice(data.error || t('Échec de la synchronisation.', 'Sync failed.'));
      }
    } catch {
      showNotice(t('Erreur réseau.', 'Network error.'));
    } finally {
      setReconcilingAll(false);
    }
  }

  async function handleSyncOrder(orderRef: string) {
    setRefreshingOrderRef(orderRef);
    try {
      const res = await fetch(`/api/shop/orders/${encodeURIComponent(orderRef)}`, {
        headers: { Accept: 'application/json' },
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      if (res.ok) {
        const updated = await res.json();
        if (inspectOrder?.order_ref === orderRef) {
          setInspectOrder((prev) => (prev ? { ...prev, ...updated } : updated));
        }
        showNotice(`${orderRef} · ${t('Statut :', 'Status:')} ${updated.status}`);
        await loadAll();
      } else {
        const err = await res.json().catch(() => ({}));
        showNotice(err.error || t('Impossible de synchroniser cette commande.', 'Unable to sync this order.'));
      }
    } catch {
      showNotice(t('Erreur réseau lors de la synchronisation.', 'Network error while syncing.'));
    } finally {
      setRefreshingOrderRef(null);
    }
  }

  async function handleAdminCodeLookup(e: React.FormEvent) {
    e.preventDefault();
    const clean = adminLookupInput.trim().replace(/^geny-/i, 'GENY-');
    if (!clean || adminLookupLoading) return;
    setAdminLookupLoading(true);
    setAdminLookupRes(null);
    try {
      const res = await fetch('/api/shop/codes/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ code: clean }),
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAdminLookupRes({ code: clean, error: data.error || t('Code introuvable ou non rechargeable.', 'Code not found or not rechargeable.') });
      } else {
        setAdminLookupRes({ code: clean, data });
      }
    } catch {
      setAdminLookupRes({ code: clean, error: t('Erreur réseau.', 'Network error.') });
    } finally {
      setAdminLookupLoading(false);
    }
  }

  const filteredResellers = useMemo(() => {
    return resellers.filter((r) => {
      if (resellerStatusFilter === 'active' && !r.enabled) return false;
      if (resellerStatusFilter === 'suspended' && r.enabled) return false;
      if (resellerStatusFilter === 'pending_phones' && (r.payment_phones?.mtn || r.payment_phones?.orange)) return false;
      if (resellerKind === 'simple' && r.promoted) return false;
      if (resellerKind === 'promoted' && !r.promoted) return false;

      const q = resellerSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        r.login.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        (r.phone || '').toLowerCase().includes(q) ||
        (r.payment_phones?.mtn || '').includes(q) ||
        (r.payment_phones?.orange || '').includes(q)
      );
    });
  }, [resellers, resellerSearch, resellerStatusFilter, resellerKind]);

  const displayedOrders = useMemo(() => {
    const nowSec = Math.floor(Date.now() / 1000);
    const doualaTodayStart = Math.floor(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()) / 1000) - 3600;
    return allOrders.filter((o) => {
      if (resellerFilter && o.reseller_login !== resellerFilter) return false;
      if (orderPeriodFilter === 'today' && (o.created_at || 0) < doualaTodayStart) return false;
      if (orderPeriodFilter === '7d' && (o.created_at || 0) < nowSec - 7 * 86400) return false;
      if (orderPeriodFilter === '30d' && (o.created_at || 0) < nowSec - 30 * 86400) return false;
      if (orderPeriodFilter === 'day' && orderDay && new Date(((o.created_at || 0) + 3600) * 1000).toISOString().slice(0, 10) !== orderDay) return false;

      if (orderStatusFilter !== 'all') {
        if (orderStatusFilter === 'failed' && o.status !== 'failed' && o.status !== 'expired' && o.status !== 'refunded') {
          return false;
        } else if (orderStatusFilter !== 'failed' && o.status !== orderStatusFilter) {
          return false;
        }
      }
      const q = orderSearch.trim().toLowerCase();
      if (q) {
        return (
          o.order_ref.toLowerCase().includes(q) ||
          (o.plan_name || '').toLowerCase().includes(q) ||
          (o.customer?.phone || '').includes(q) ||
          (o.code || '').toLowerCase().includes(q) ||
          (o.reseller_login || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allOrders, resellerFilter, orderPeriodFilter, orderDay, orderStatusFilter, orderSearch]);

  function exportOrdersCsv() {
    const headers = ['order_ref', 'reseller_login', 'plan_name', 'phone', 'operator', 'customer_price', 'margin', 'status', 'code', 'created_at', 'code_at'];
    const rows = displayedOrders.map((o) => [
      o.order_ref,
      o.reseller_login || '',
      o.plan_name,
      o.customer?.phone || '',
      o.customer?.operator || '',
      String(o.customer_price ?? 0),
      String(o.margin ?? 0),
      o.status,
      o.code || '',
      new Date((o.created_at || 0) * 1000).toISOString(),
      o.code_at ? new Date(o.code_at * 1000).toISOString() : '',
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `netpass-commandes-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleLogout() {
    await fetch('/api/v1/portal/logout', { method: 'POST' }).catch(() => {});
    onLoggedOut();
  }

  const totalActiveResellers = resellers.filter((r) => r.enabled).length;
  const totalActiveSessions = resellers.reduce((sum, r) => sum + (r.active_sessions || 0), 0);
  const totalResellerRevenue = resellers.reduce((sum, r) => sum + (r.stats?.revenue_fcfa || 0), 0);
  const totalResellerMargin = resellers.reduce((sum, r) => sum + (r.stats?.margin_fcfa || 0), 0);
  const pendingOrdersCount = allOrders.filter((o) => o.status === 'pending').length;

  const maxDayRevenue = useMemo(() => {
    if (!analytics?.days?.length) return 1;
    return Math.max(100, ...analytics.days.map((d) => d.revenue_fcfa));
  }, [analytics]);

  const navItems = isAdmin
    ? [
        { id: 'overview' as const, label: t('Vue d’ensemble', 'Overview'), icon: LayoutDashboard },
        { id: 'resellers' as const, label: t('Revendeurs', 'Resellers'), count: resellers.length, icon: Users },
        { id: 'vendors' as const, label: t('Vendeurs', 'Vendors'), icon: ShieldCheck },
        { id: 'orders' as const, label: t('Commandes', 'Orders'), count: allOrders.length, icon: BarChart3 },
        { id: 'api' as const, label: t('API & Finances', 'API & Finances'), icon: Activity },
        { id: 'whatsapp' as const, label: t('Bot WhatsApp', 'WhatsApp bot'), icon: MessageCircle },
      ]
    : [{ id: 'orders' as const, label: t('Commandes', 'Orders'), count: allOrders.length, icon: BarChart3 }];

  const currentTabTitle = navItems.find((n) => n.id === tab)?.label || '';

  return (
    <div className="min-h-screen bg-[#041313] text-[#E9F9F8] font-sans pb-16">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-[#041313]/95 backdrop-blur-md border-b border-[#012929]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Brand + Context Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[10px] bg-white flex items-center justify-center shrink-0 overflow-hidden">
              <img src="/netpass-logo.png" alt="Netpass" referrerPolicy="no-referrer" className="w-[84%] h-[84%] object-contain" />
            </div>
            <div className="flex items-center gap-2 min-w-0 text-sm">
              <span className="font-display font-bold tracking-tight whitespace-nowrap shrink-0">Netpass Admin</span>
              <span className="text-[#1C5252] hidden sm:inline">/</span>
              <span className="text-[#19BDBD] font-medium truncate hidden sm:inline">{currentTabTitle}</span>
            </div>
          </div>

          {/* Zone 2: Secondary controls */}
          <div className="flex items-center gap-2 shrink-0">
            <motion.button
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={onBackToSale}
              className="h-9 px-3.5 rounded-xl bg-[#032020] border border-[#0B3333] hover:border-[#0D9495] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#19C7C8]" />
              <span>{t('Page de vente', 'Storefront')}</span>
            </motion.button>

            <button
              type="button"
              onClick={onToggleLang}
              className="h-9 px-2.5 rounded-xl bg-[#032020] border border-[#0B3333] hover:border-[#0D9495] text-xs font-semibold inline-flex items-center gap-1 text-[#9FC0C0] hover:text-white cursor-pointer transition-colors whitespace-nowrap shrink-0"
              title={t('Changer de langue', 'Switch language')}
            >
              <Globe className="w-3.5 h-3.5 text-[#19C7C8]" />
              <span>{lang.toUpperCase()}</span>
            </button>

            <button
              type="button"
              onClick={loadAll}
              className="w-9 h-9 rounded-xl bg-[#032020] border border-[#0B3333] hover:border-[#0D9495] flex items-center justify-center text-[#9FC0C0] hover:text-white cursor-pointer transition-colors shrink-0"
              title={t('Actualiser', 'Refresh')}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#19C7C8]' : ''}`} />
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="h-9 px-3 rounded-xl bg-[#D92D20]/15 border border-[#FF6B6B]/30 hover:bg-[#D92D20]/25 text-[#FF8A8A] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('Déconnexion', 'Sign out')}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Enterprise Workspace Grid: Desktop Sidebar + Main Canvas */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 grid grid-cols-1 lg:grid-cols-[232px_minmax(0,1fr)] gap-6 items-start">
        {/* Sidebar Navigation (Desktop) & Segmented Bar (Mobile) */}
        <aside className="lg:sticky lg:top-22 space-y-4">
          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`relative px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#137C7C] text-white shadow-lg shadow-[#137C7C]/20'
                      : 'bg-[#061B1B] lg:bg-transparent border border-[#052F2F] lg:border-transparent text-[#9FC0C0] hover:text-white hover:bg-[#061B1B]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? 'text-white/90' : 'text-[#6C9493]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Quiet Account Context Summary (Desktop sidebar footer) */}
          {isAdmin && (
            <div className="hidden lg:block p-4 rounded-2xl bg-[#061B1B] border border-[#052F2F] space-y-2.5 text-xs">
              <div className="font-display font-bold text-white">@{portalInfo.login}</div>
              <div className="text-[#6C9493] leading-relaxed">
                {t('Portail revendeur principal', 'Main Partner Console')} · {window.location.host}
              </div>
              {apiData?.balances && (
                <div className="pt-2 border-t border-[#012929] space-y-1 tabular-nums font-mono text-[11.5px]">
                  <div className="flex justify-between">
                    <span className="text-[#6C9493] font-sans">Direct</span>
                    <span className="text-[#4ADE80] font-semibold">
                      {(apiData.balances.earnings ?? 0).toLocaleString('fr-FR')} F
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#6C9493] font-sans">Wallet</span>
                    <span className="text-white font-semibold">
                      {(apiData.balances.wallet ?? 0).toLocaleString('fr-FR')} F
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>

        {/* Main Content Viewport */}
        <main className="min-w-0 space-y-6">
          <AnimatePresence>
            {toast && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: EASE }}
                className="p-3.5 rounded-2xl bg-[#032020] border border-[#137C7C] text-xs font-semibold text-[#E9F9F8] flex items-center justify-between gap-2"
              >
                <span>{toast}</span>
                <button type="button" onClick={() => setToast('')} className="text-[#9FC0C0] hover:text-white cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* One-time generated reseller credentials banner */}
          <AnimatePresence>
            {revealedCreds && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25, ease: EASE }}
                className="p-5 rounded-2xl bg-[#061B1B] border border-[#4ADE80]/40 space-y-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#4ADE80]">
                    <ShieldCheck className="w-5 h-5" />
                    <span>{t('Identifiants générés (affichés une seule fois)', 'Generated credentials (shown once)')}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRevealedCreds(null)}
                    className="text-xs text-[#9FC0C0] hover:text-white cursor-pointer"
                  >
                    {t('Fermer', 'Close')}
                  </button>
                </div>
                <div className="p-3.5 rounded-xl bg-[#041313] border border-[#012929] font-mono text-xs sm:text-sm space-y-1">
                  <div>URL : <span className="text-[#19C7C8]">{window.location.origin}</span></div>
                  <div>{t('Identifiant', 'Login')} : <span className="text-white font-bold">{revealedCreds.login}</span></div>
                  <div>{t('Mot de passe', 'Password')} : <span className="text-[#4ADE80] font-bold select-all">{revealedCreds.password}</span></div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(
                      `Accès Netpass\nAdresse : ${window.location.origin}\nIdentifiant : ${revealedCreds.login}\nMot de passe : ${revealedCreds.password}`
                    );
                    setCopiedPass(true);
                    setTimeout(() => setCopiedPass(false), 2000);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#4ADE80] text-[#020F0F] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedPass ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedPass ? t('Copié !', 'Copied!') : t('Copier les identifiants', 'Copy credentials')}</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Financial Webhook Alerts (wallet.low_balance, wallet.credited, earnings.paid_out) */}
          {isAdmin && (() => {
            const unreadAlerts = alerts.filter((a) => !a.read);
            if (unreadAlerts.length === 0) return null;
            return (
              <div className="space-y-2">
                {unreadAlerts.slice(0, 3).map((al) => {
                  const isLow = al.type === 'wallet.low_balance';
                  return (
                    <div
                      key={al.id}
                      className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isLow
                          ? 'bg-amber-500/10 border-amber-400/35 text-amber-100'
                          : 'bg-[#237C5D]/15 border-[#4ADE80]/35 text-[#BCECD6]'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0 text-xs">
                        {isLow ? (
                          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                        ) : (
                          <Bell className="w-4 h-4 text-[#4ADE80] shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-bold text-white flex flex-wrap items-center gap-2">
                            <span>{al.title}</span>
                            <span className="font-mono text-[10.5px] opacity-75">
                              {formatRelativeDate(al.created_at, lang)}
                            </span>
                          </div>
                          <p className="leading-relaxed opacity-90">{al.message}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDismissAlert(al.id)}
                        disabled={dismissingAlert}
                        className="h-8 px-3 rounded-lg bg-[#041313]/70 border border-white/10 hover:border-white/30 text-[11px] font-semibold text-white cursor-pointer shrink-0 self-end sm:self-center"
                      >
                        {t('Masquer', 'Dismiss')}
                      </button>
                    </div>
                  );
                })}
                {unreadAlerts.length > 1 && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleDismissAlert(undefined, true)}
                      disabled={dismissingAlert}
                      className="text-[11px] font-semibold text-[#19BDBD] hover:text-white cursor-pointer"
                    >
                      {t(`Tout masquer (${unreadAlerts.length})`, `Dismiss all (${unreadAlerts.length})`)}
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {/* ── TAB 0: OVERVIEW / ANALYTICS ── */}
          {isAdmin && tab === 'overview' && (
            <motion.div
              key="tab-overview"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, ease: EASE }}
              className="space-y-6"
            >
              <GlobalStatsCard lang={lang} />
              <DistributorsCard lang={lang} base="/api/v1/portal/admin/resellers" onOpen={() => setTab('resellers')} />
              <div className="pt-2 border-t border-[#052F2F]">
                <h2 className="font-display text-lg font-bold">{t('Mon réseau en détail', 'My network in detail')}</h2>
                <p className="text-xs text-[#6C9493]">{t('Vos ventes et celles de vos revendeurs, avec votre marge.', 'Your sales and your resellers’, with your margin.')}</p>
              </div>
              {/* 4 KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[
                  {
                    label: t('Ventes aujourd’hui', 'Sales today'),
                    value: `${(analytics?.totals.today_revenue ?? 0).toLocaleString('fr-FR')} FCFA`,
                    sub: `${analytics?.totals.today_succeeded ?? 0} ${t('réussies', 'succeeded')} · +${(analytics?.totals.today_margin ?? 0).toLocaleString('fr-FR')} F ${t('marge', 'margin')}`,
                    accent: false,
                  },
                  {
                    label: t('Volume total encaissé', 'Total gross volume'),
                    value: `${(analytics?.totals.revenue_fcfa ?? totalResellerRevenue).toLocaleString('fr-FR')} FCFA`,
                    sub: `${analytics?.totals.succeeded_orders ?? 0} / ${analytics?.totals.total_orders ?? allOrders.length} ${t('commandes', 'orders')}`,
                    accent: false,
                  },
                  {
                    label: t('Marge nette cumulée', 'Total net margin'),
                    value: `+${(analytics?.totals.margin_fcfa ?? totalResellerMargin).toLocaleString('fr-FR')} FCFA`,
                    sub: `${t('Solde Direct live :', 'Live Direct:')}` + ` ${(apiData?.balances?.earnings ?? 0).toLocaleString('fr-FR')} F`,
                    accent: true,
                  },
                  {
                    label: t('Réseau revendeurs', 'Reseller network'),
                    value: `${totalActiveResellers} / ${resellers.length}`,
                    sub: `${totalActiveSessions} ${t('session(s) active(s)', 'active session(s)')} · ${pendingOrdersCount} ${t('en attente', 'pending')}`,
                    accent: false,
                  },
                ].map((kpi, idx) => (
                  <motion.div
                    key={kpi.label}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25, ease: EASE, delay: idx * 0.04 }}
                    className="p-5 rounded-2xl bg-[#061B1B] border border-[#052F2F] space-y-1.5"
                  >
                    <div className="text-xs text-[#9FC0C0] font-medium">{kpi.label}</div>
                    <div className={`text-xl font-bold font-mono tabular-nums ${kpi.accent ? 'text-[#4ADE80]' : 'text-white'}`}>
                      {kpi.value}
                    </div>
                    <div className="text-[11.5px] text-[#6C9493] font-mono tabular-nums truncate">{kpi.sub}</div>
                  </motion.div>
                ))}
              </div>

              {/* 7-Day Revenue & Margin Interactive Chart + Channel Split */}
              <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-4 items-stretch">
                {/* 7-day interactive bar chart */}
                <div className="p-5 rounded-2xl bg-[#061B1B] border border-[#052F2F] flex flex-col justify-between gap-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-base font-bold">{t('Activité des 7 derniers jours', 'Last 7 days activity')}</h2>
                      <p className="text-xs text-[#6C9493]">
                        {t('Volume encaissé et marge nette générée par jour (heure de Douala)', 'Daily gross revenue and net margin')}
                      </p>
                    </div>
                    <div className="flex items-center gap-4 text-[11.5px] text-[#9FC0C0]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-[#137C7C]" />
                        <span>{t('Encaissé', 'Gross')}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-[#4ADE80]" />
                        <span>{t('Marge', 'Margin')}</span>
                      </span>
                    </div>
                  </div>

                  {loading && !analytics ? (
                    <div className="h-[190px] rounded-xl geny-skeleton" />
                  ) : (
                    <div className="relative pt-8">
                      {/* Hover inspection header */}
                      <div className="min-h-[24px] mb-3 text-xs font-mono tabular-nums text-[#8EE2E1] flex flex-wrap items-center justify-between gap-2">
                        {hoveredDayIdx !== null && analytics?.days[hoveredDayIdx] ? (
                          <>
                            <span className="font-sans font-bold text-white capitalize">
                              {analytics.days[hoveredDayIdx].label}
                            </span>
                            <span>
                              {analytics.days[hoveredDayIdx].succeeded_orders}/{analytics.days[hoveredDayIdx].total_orders}{' '}
                              {t('ventes', 'sales')} ·{' '}
                              <b className="text-white">{analytics.days[hoveredDayIdx].revenue_fcfa.toLocaleString('fr-FR')} F</b> ·{' '}
                              <b className="text-[#4ADE80]">+{analytics.days[hoveredDayIdx].margin_fcfa.toLocaleString('fr-FR')} F</b>
                            </span>
                          </>
                        ) : (
                          <span className="font-sans text-[#6C9493]">
                            {t('Survolez ou touchez une journée pour voir le détail exact.', 'Hover or tap a day for breakdown.')}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-7 gap-2.5 items-end h-[165px] border-b border-[#012929] pb-2">
                        {(analytics?.days || []).map((day, idx) => {
                          const revPct = Math.max(4, Math.round((day.revenue_fcfa / maxDayRevenue) * 100));
                          const marginPct = day.margin_fcfa > 0 ? Math.max(3, Math.round((day.margin_fcfa / maxDayRevenue) * 100)) : 0;
                          const isHovered = hoveredDayIdx === idx;
                          return (
                            <button
                              key={day.date}
                              type="button"
                              onMouseEnter={() => setHoveredDayIdx(idx)}
                              onMouseLeave={() => setHoveredDayIdx(null)}
                              onFocus={() => setHoveredDayIdx(idx)}
                              onClick={() => setHoveredDayIdx(isHovered ? null : idx)}
                              className="h-full flex flex-col items-center justify-end gap-1.5 group cursor-pointer focus:outline-none"
                            >
                              <div className="w-full max-w-[34px] flex-1 flex items-end justify-center gap-1">
                                <motion.div
                                  initial={{ scaleY: 0 }}
                                  animate={{ scaleY: 1 }}
                                  transition={{ duration: 0.45, ease: EASE, delay: idx * 0.04 }}
                                  style={{ height: `${day.revenue_fcfa > 0 ? revPct : 3}%`, transformOrigin: 'bottom' }}
                                  className={`w-1/2 rounded-t-md transition-colors ${
                                    isHovered ? 'bg-[#12ACAC]' : 'bg-[#137C7C]/85'
                                  }`}
                                />
                                <motion.div
                                  initial={{ scaleY: 0 }}
                                  animate={{ scaleY: 1 }}
                                  transition={{ duration: 0.45, ease: EASE, delay: idx * 0.04 + 0.05 }}
                                  style={{ height: `${marginPct}%`, transformOrigin: 'bottom' }}
                                  className={`w-1/2 rounded-t-md transition-colors ${
                                    isHovered ? 'bg-[#6EE7B7]' : 'bg-[#4ADE80]/85'
                                  }`}
                                />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      <div className="grid grid-cols-7 gap-2.5 pt-2 text-center">
                        {(analytics?.days || []).map((day, idx) => (
                          <span
                            key={day.date}
                            className={`text-[11px] font-medium capitalize truncate ${
                              hoveredDayIdx === idx ? 'text-white font-bold' : 'text-[#6C9493]'
                            }`}
                          >
                            {day.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Channel Breakdown */}
                <div className="p-5 rounded-2xl bg-[#061B1B] border border-[#052F2F] flex flex-col justify-between gap-4">
                  <div>
                    <h2 className="font-display text-base font-bold">{t('Répartition par canal', 'Channel breakdown')}</h2>
                    <p className="text-xs text-[#6C9493]">{t('Commandes réussies par opérateur et mode', 'Succeeded orders by operator')}</p>
                  </div>

                  {(() => {
                    const ops = analytics?.operators || {
                      mtn: { count: 0, revenue: 0 },
                      orange: { count: 0, revenue: 0 },
                      free: { count: 0, revenue: 0 },
                      wallet: { count: 0, revenue: 0 },
                    };
                    const totalSucc = Math.max(1, ops.mtn.count + ops.orange.count + ops.free.count + ops.wallet.count);
                    const rows = [
                      { label: 'MTN Mobile Money', count: ops.mtn.count, rev: ops.mtn.revenue, color: 'bg-[#FFCC00]' },
                      { label: 'Orange Money', count: ops.orange.count, rev: ops.orange.revenue, color: 'bg-[#FF6600]' },
                      { label: t('Pass Test (Gratuit)', 'Free Trial'), count: ops.free.count, rev: 0, color: 'bg-[#4ADE80]' },
                      { label: 'Wallet Prépayé', count: ops.wallet.count, rev: ops.wallet.revenue, color: 'bg-[#159595]' },
                    ];
                    return (
                      <div className="space-y-4">
                        {rows.map((r) => {
                          const pct = Math.round((r.count / totalSucc) * 100);
                          return (
                            <div key={r.label} className="space-y-1.5">
                              <div className="flex items-center justify-between text-xs gap-2">
                                <span className="font-medium text-[#C4EFEE] truncate">{r.label}</span>
                                <span className="font-mono tabular-nums text-[#9FC0C0] shrink-0">
                                  {r.count} ({pct}%) · {r.rev.toLocaleString('fr-FR')} F
                                </span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-[#041313] overflow-hidden">
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{ width: `${pct}%` }}
                                  transition={{ duration: 0.5, ease: EASE }}
                                  className={`h-full rounded-full ${r.color}`}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {pendingOrdersCount > 0 && (
                    <button
                      type="button"
                      onClick={handleReconcilePending}
                      disabled={reconcilingAll}
                      className="w-full h-10 rounded-xl bg-[#002929] hover:bg-[#013838] border border-[#004141] text-xs font-bold text-white inline-flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 text-[#19C7C8] ${reconcilingAll ? 'animate-spin' : ''}`} />
                      <span>
                        {t(
                          `Synchroniser ${pendingOrdersCount} commande(s) en attente`,
                          `Sync ${pendingOrdersCount} pending order(s)`
                        )}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Top Resellers & Top Plans Tables */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                {/* Top Resellers */}
                <div className="rounded-2xl bg-[#061B1B] border border-[#052F2F] overflow-hidden flex flex-col">
                  <div className="px-5 py-4 border-b border-[#012929] flex items-center justify-between">
                    <h3 className="font-display font-bold text-sm">{t('Top revendeurs', 'Top resellers')}</h3>
                    <button
                      type="button"
                      onClick={() => setTab('resellers')}
                      className="text-xs font-semibold text-[#19BDBD] hover:text-white cursor-pointer"
                    >
                      {t('Tout voir', 'View all')}
                    </button>
                  </div>
                  <div className="divide-y divide-[#012929] text-xs flex-1">
                    {(analytics?.top_resellers || []).length === 0 ? (
                      <div className="p-6 text-center text-[#6C9493]">{t('Aucune vente enregistrée.', 'No sales yet.')}</div>
                    ) : (
                      (analytics?.top_resellers || []).map((tr) => (
                        <button
                          key={tr.login}
                          type="button"
                          onClick={() => {
                            setResellerFilter(tr.login);
                            setTab('orders');
                          }}
                          className="w-full px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#042121] transition-colors text-left cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">{tr.name}</div>
                            <div className="text-[11px] font-mono text-[#6C9493] tabular-nums">
                              @{tr.login} · {tr.succeeded}/{tr.total} {t('ventes', 'sales')}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="font-bold text-white">{tr.revenue.toLocaleString('fr-FR')} F</div>
                            <div className="text-[11px] text-[#4ADE80]">+{tr.margin.toLocaleString('fr-FR')} F</div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>

                {/* Top Plans */}
                <div className="rounded-2xl bg-[#061B1B] border border-[#052F2F] overflow-hidden flex flex-col">
                  <div className="px-5 py-4 border-b border-[#012929] flex items-center justify-between">
                    <h3 className="font-display font-bold text-sm">{t('Performance par forfait', 'Plan performance')}</h3>
                    <button
                      type="button"
                      onClick={() => setTab('api')}
                      className="text-xs font-semibold text-[#19BDBD] hover:text-white cursor-pointer"
                    >
                      {t('Catalogue', 'Catalog')}
                    </button>
                  </div>
                  <div className="divide-y divide-[#012929] text-xs flex-1">
                    {(analytics?.top_plans || []).length === 0 ? (
                      <div className="p-6 text-center text-[#6C9493]">{t('Aucune donnée disponible.', 'No data yet.')}</div>
                    ) : (
                      (analytics?.top_plans || []).map((tp) => {
                        const conv = tp.total > 0 ? Math.round((tp.succeeded / tp.total) * 100) : 0;
                        return (
                          <div key={tp.plan_id || tp.plan_name} className="px-5 py-3 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="font-semibold text-white truncate">{tp.plan_name}</div>
                              <div className="text-[11px] font-mono text-[#6C9493] tabular-nums">
                                {tp.succeeded} {t('codes livrés', 'delivered')} · {conv}% {t('réussite', 'rate')}
                              </div>
                            </div>
                            <div className="text-right font-mono tabular-nums shrink-0">
                              <div className="font-bold text-white">{tp.revenue.toLocaleString('fr-FR')} F</div>
                              <div className="text-[11px] text-[#4ADE80]">+{tp.margin.toLocaleString('fr-FR')} F</div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* ── VENDEURS INDÉPENDANTS ── */}
          {isAdmin && tab === 'vendors' && <VendorsAdminPanel lang={lang} />}

          {/* ── BOT WHATSAPP ── */}
          {isAdmin && tab === 'whatsapp' && (
            <div className="space-y-4 max-w-3xl">
              <WhatsAppSetupCard lang={lang} />
              <WhatsAppBotCard lang={lang} />
            </div>
          )}

          {/* ── TAB 1: RESELLERS MANAGEMENT ── */}
          {isAdmin && tab === 'resellers' && (
            <motion.div
              key="tab-resellers"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, ease: EASE }}
              className="space-y-4"
            >
              <VendorAccountCard lang={lang} base="/api/v1/portal/admin/account" />
              <WithdrawalsCard lang={lang} base="/api/v1/portal/admin/withdrawals" />
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold">{t('Gestion des revendeurs', 'Reseller management')}</h2>
                  <p className="text-xs text-[#9FC0C0] tabular-nums">
                    {totalActiveResellers} {t('actifs', 'active')} · {totalActiveSessions} {t('session(s) connectée(s)', 'active session(s)')} · +{totalResellerMargin.toLocaleString('fr-FR')} FCFA {t('marge totale', 'total margin')}
                  </p>
                </div>
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={() => {
                    setCreateError('');
                    setShowCreateForm((v) => !v);
                  }}
                  className="h-10 px-4 rounded-xl bg-gradient-to-r from-[#159595] to-[#047272] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap shadow-lg shadow-[#137C7C]/20"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('Créer un revendeur', 'New reseller')}</span>
                </motion.button>
              </div>

              <AnimatePresence>
                {showCreateForm && (
                  <motion.form
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.22, ease: EASE }}
                    onSubmit={handleCreateReseller}
                    className="p-5 rounded-2xl bg-[#061B1B] border border-[#137C7C]/50 space-y-4 overflow-hidden"
                  >
                    <div className="font-display font-bold text-sm">
                      {t('Nouveau compte revendeur (mot de passe généré automatiquement)', 'New reseller account (auto password)')}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-[#9FC0C0] block mb-1">{t('Identifiant de connexion *', 'Login ID *')}</label>
                        <input
                          type="text"
                          value={newLogin}
                          onChange={(e) => {
                            setNewLogin(e.target.value);
                            if (createError) setCreateError('');
                          }}
                          placeholder="ex: paul_douala"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#041313] border border-[#0B3333] text-sm text-white outline-none focus:border-[#137C7C]"
                          required
                        />
                      </div>
                      <div>
                        <label className="text-xs text-[#9FC0C0] block mb-1">{t('Nom affiché', 'Display name')}</label>
                        <input
                          type="text"
                          value={newName}
                          onChange={(e) => {
                            setNewName(e.target.value);
                            if (createError) setCreateError('');
                          }}
                          placeholder="Paul K."
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#041313] border border-[#0B3333] text-sm text-white outline-none focus:border-[#137C7C]"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-[#9FC0C0] block mb-1">{t('Téléphone', 'Phone')}</label>
                        <input
                          type="text"
                          value={newPhone}
                          onChange={(e) => {
                            setNewPhone(e.target.value);
                            if (createError) setCreateError('');
                          }}
                          placeholder="670000000"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#041313] border border-[#0B3333] text-sm text-white outline-none focus:border-[#137C7C]"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-[#9FC0C0] block mb-1">{t('Note', 'Note')}</label>
                        <input
                          type="text"
                          value={newNotes}
                          onChange={(e) => setNewNotes(e.target.value)}
                          placeholder={t('Point de vente / quartier', 'Shop location')}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#041313] border border-[#0B3333] text-sm text-white outline-none focus:border-[#137C7C]"
                        />
                      </div>
                    </div>
                    <DistributorCheck lang={lang} checked={newDistributor} onChange={setNewDistributor} />
                    {createError && (
                      <div className="p-3 rounded-xl bg-[#D92D20]/15 border border-[#FF6B6B]/30 text-xs text-[#FF8A8A]">
                        {createError}
                      </div>
                    )}
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCreateError('');
                          setShowCreateForm(false);
                        }}
                        className="h-10 px-4 rounded-xl bg-[#041313] border border-[#0B3333] text-xs font-bold cursor-pointer"
                      >
                        {t('Annuler', 'Cancel')}
                      </button>
                      <button
                        type="submit"
                        disabled={creating}
                        className="h-10 px-5 rounded-xl bg-[#137C7C] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        {creating ? t('Création…', 'Creating…') : t('Créer et générer le mot de passe', 'Create & generate password')}
                      </button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>

              <BulkPricesPanel lang={lang} base="/api/v1/portal/admin/resellers" onApplied={loadAll} />
              <AnnouncePanel lang={lang} base="/api/v1/portal/admin/resellers" admin />

              {/* Search + Status Filters */}
              {resellers.length > 0 && (
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#9FC0C0] absolute left-3.5 top-3" />
                    <input
                      type="text"
                      value={resellerSearch}
                      onChange={(e) => setResellerSearch(e.target.value)}
                      placeholder={t('Rechercher par nom, @identifiant ou numéro Mobile Money…', 'Search name, @login or MoMo phone…')}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#061B1B] border border-[#0B3333] text-xs text-white outline-none focus:border-[#137C7C]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#061B1B] border border-[#052F2F]" role="group" aria-label={t('Type de revendeur', 'Reseller type')}>
                    {(
                      [
                        ['all', t('Tous types', 'All types')],
                        ['simple', t('Simples', 'Simple')],
                        ['promoted', t('Distributeurs', 'Distributors')],
                      ] as ['all' | 'simple' | 'promoted', string][]
                    ).map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={resellerKind === k}
                        onClick={() => setResellerKind(k)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                          resellerKind === k ? 'bg-[#137C7C] text-white' : 'text-[#9FC0C0] hover:text-white'
                        }`}
                      >
                        {label} <span className="opacity-70">{k === 'all' ? resellers.length : resellers.filter((r) => (k === 'promoted') === Boolean(r.promoted)).length}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#061B1B] border border-[#052F2F]">
                    {[
                      { id: 'all', label: t('Tous', 'All') },
                      { id: 'active', label: t('Actifs', 'Active') },
                      { id: 'suspended', label: t('Suspendus', 'Suspended') },
                      { id: 'pending_phones', label: t('Sans numéros', 'No phones') },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setResellerStatusFilter(f.id as any)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                          resellerStatusFilter === f.id ? 'bg-[#137C7C] text-white' : 'text-[#9FC0C0] hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-2xl bg-[#061B1B] border border-[#052F2F] divide-y divide-[#012929] overflow-hidden">
                {loading && resellers.length === 0 ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <div key={idx} className="h-[88px] geny-skeleton" />
                  ))
                ) : filteredResellers.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#9FC0C0]">
                    {resellers.length === 0
                      ? t('Aucun sous-revendeur créé pour le moment.', 'No resellers yet.')
                      : t('Aucun revendeur ne correspond à votre filtre.', 'No matching reseller found.')}
                  </div>
                ) : (
                  filteredResellers.map((r) => {
                    const customPriceCount = Object.keys(r.custom_prices || {}).length;
                    const sessions = r.active_sessions || 0;
                    const blockedCount = r.blocked_devices_count || 0;
                    return (
                      <div
                        key={r.login}
                        className="p-4 sm:px-5 hover:bg-[#042121]/60 transition-colors flex flex-col xl:flex-row xl:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5 min-w-0">
                          {/* Row 1: Primary Name + quiet metadata separated by middot */}
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                            <span className="font-display font-bold text-[15px] text-white">{r.name}</span>
                            <span className="font-mono text-[#19BDBD]">@{r.login}</span>
                            <span className="text-[#1C5252]">·</span>
                            <span className={`font-semibold ${r.enabled ? 'text-[#4ADE80]' : 'text-[#FF6B6B]'}`}>
                              {r.enabled ? t('Actif', 'Active') : t('Suspendu', 'Suspended')}
                            </span>
                            {r.promoted && (
                              <>
                                <span className="text-[#1C5252]">·</span>
                                <span className="font-semibold text-[#FFD166]">
                                  {t('Distributeur', 'Distributor')}
                                  {r.children_count ? ` (${r.children_count} ${t('revendeur(s)', 'reseller(s)')})` : ''}
                                </span>
                              </>
                            )}
                            {r.parent && (
                              <>
                                <span className="text-[#1C5252]">·</span>
                                <span className="text-[#9FC0C0]">
                                  {t('sous-revendeur de', 'sub-reseller of')} {r.parent_name || r.parent}
                                </span>
                              </>
                            )}
                            {customPriceCount > 0 && (
                              <>
                                <span className="text-[#1C5252]">·</span>
                                <span className="text-[#8EE2E1]">
                                  {customPriceCount} {t('tarif(s) perso', 'custom price(s)')}
                                </span>
                              </>
                            )}
                            {sessions > 0 && (
                              <>
                                <span className="text-[#1C5252]">·</span>
                                <button
                                  type="button"
                                  onClick={() => openDevicesModal(r)}
                                  className="inline-flex items-center gap-1 text-[#4ADE80] hover:text-white font-mono tabular-nums cursor-pointer underline decoration-[#4ADE80]/40 underline-offset-2"
                                  title={t('Voir les appareils connectés', 'Inspect connected devices')}
                                >
                                  <Wifi className="w-3 h-3" />
                                  <span>
                                    {r.devices?.[0]?.label || `${sessions} ${t('connecté(s)', 'online')}`}
                                    {r.devices?.[0] && sessions > 1 ? ` +${sessions - 1}` : ''}
                                  </span>
                                </button>
                              </>
                            )}
                            {blockedCount > 0 && (
                              <>
                                <span className="text-[#1C5252]">·</span>
                                <button
                                  type="button"
                                  onClick={() => openDevicesModal(r)}
                                  className="inline-flex items-center gap-1 text-amber-300 hover:text-white font-mono tabular-nums cursor-pointer underline decoration-amber-400/40 underline-offset-2"
                                >
                                  <Ban className="w-3 h-3" />
                                  <span>
                                    {blockedCount} {t('bloqué(s)', 'blocked')}
                                  </span>
                                </button>
                              </>
                            )}
                            <span className="text-[#1C5252]">·</span>
                            <span className="text-[#6C9493]">
                              {t('Vu :', 'Seen:')} {formatRelativeDate(r.last_login_at, lang)}
                            </span>
                          </div>

                          {/* Row 2: Sales, Gross Volume, Margin & Locked Phones */}
                          <div className="text-xs text-[#9FC0C0] flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                            <span>
                              {t('Ventes :', 'Sales:')} <b className="text-white font-mono">{r.stats?.succeeded_orders || 0}</b>
                            </span>
                            <span className="text-[#1C5252]">·</span>
                            <span>
                              {t('Encaissé :', 'Volume:')}{' '}
                              <b className="text-white font-mono">{(r.stats?.revenue_fcfa || 0).toLocaleString('fr-FR')} F</b>
                            </span>
                            <span className="text-[#1C5252]">·</span>
                            <span>
                              {t('Marge :', 'Margin:')}{' '}
                              <b className="text-[#4ADE80] font-mono">+{(r.stats?.margin_fcfa || 0).toLocaleString('fr-FR')} F</b>
                            </span>
                            {(r.payment_phones?.orange || r.payment_phones?.mtn) ? (
                              <>
                                <span className="text-[#1C5252]">·</span>
                                <span className="font-mono text-[#FFB380]">
                                  {r.payment_phones.orange ? `Orange ${r.payment_phones.orange}` : ''}
                                </span>
                                {r.payment_phones.orange && r.payment_phones.mtn && <span className="text-[#1C5252]">/</span>}
                                <span className="font-mono text-[#FFE580]">
                                  {r.payment_phones.mtn ? `MTN ${r.payment_phones.mtn}` : ''}
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="text-[#1C5252]">·</span>
                                <span className="text-amber-300">
                                  {t('Numéros en attente de 1ʳᵉ connexion', 'Payment numbers pending 1st login')}
                                </span>
                              </>
                            )}
                            {r.notes && (
                              <>
                                <span className="text-[#1C5252]">·</span>
                                <span className="text-[#6C9493] truncate max-w-[220px]">{r.notes}</span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Row Actions */}
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditReseller(r)}
                            className="h-9 px-3 rounded-xl bg-[#002929] hover:bg-[#013838] border border-[#004141] text-xs font-semibold text-[#C4EFEE] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5 text-[#19C7C8]" />
                            <span>{t('Modifier / Tarifs', 'Edit / Pricing')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResellerFilter(r.login);
                              setTab('orders');
                            }}
                            className="h-9 px-3 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#0D9495] text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            {t('Ventes', 'Sales')}
                          </button>
                          {(sessions > 0 || blockedCount > 0) && (
                            <button
                              type="button"
                              onClick={() => openDevicesModal(r)}
                              className="h-9 px-2.5 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#0D9495] text-xs font-semibold text-[#8EE2E1] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                              title={t('Voir et contrôler les appareils', 'Inspect & control devices')}
                            >
                              <Smartphone className="w-3.5 h-3.5 text-[#4ADE80]" />
                              <span>{t('Appareils', 'Devices')}</span>
                              <span className="font-mono tabular-nums text-[11px] text-[#6C9493]">{sessions}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleResetPassword(r)}
                            className="h-9 px-2.5 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#0D9495] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            title={t('Réinitialiser le mot de passe', 'Reset password')}
                          >
                            <KeyRound className="w-3.5 h-3.5 text-[#19C7C8]" />
                            <span>{t('Pass', 'Pass')}</span>
                          </button>
                          {!r.parent && (
                            <button
                              type="button"
                              onClick={() => handleTogglePromoted(r)}
                              className="h-9 px-2.5 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#0D9495] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              title={t('Permettre à ce revendeur de créer ses propres revendeurs', 'Allow this reseller to create resellers')}
                            >
                              <Users className="w-3.5 h-3.5 text-[#FFD166]" />
                              <span>{r.promoted ? t('Retirer distributeur', 'Remove distributor') : t('Faire distributeur', 'Make distributor')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleEnabled(r)}
                            className="h-9 px-2.5 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#0D9495] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            {r.enabled ? (
                              <>
                                <UserX className="w-3.5 h-3.5 text-amber-400" />
                                <span>{t('Suspendre', 'Suspend')}</span>
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5 text-[#4ADE80]" />
                                <span>{t('Activer', 'Activate')}</span>
                              </>
                            )}
                          </button>

                          {confirmDeleteLogin === r.login ? (
                            <div className="inline-flex items-center gap-1 bg-[#D92D20]/15 border border-[#FF6B6B]/40 rounded-xl px-2 h-9">
                              <button
                                type="button"
                                onClick={() => handleDeleteReseller(r)}
                                className="text-[11px] font-bold text-[#FF8A8A] hover:text-white cursor-pointer px-1"
                              >
                                {t('Confirmer', 'Confirm')}
                              </button>
                              <span className="text-[#567777]">|</span>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteLogin(null)}
                                className="text-[11px] font-semibold text-[#9FC0C0] hover:text-white cursor-pointer px-1"
                              >
                                {t('Annuler', 'No')}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteLogin(r.login)}
                              className="h-9 w-9 rounded-xl bg-[#D92D20]/15 border border-[#FF6B6B]/30 text-[#FF8A8A] hover:bg-[#D92D20]/25 flex items-center justify-center cursor-pointer"
                              title={t('Supprimer', 'Delete')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          )}

          {/* ── TAB 2: LIVE GENY PARTNER API DATA & CODE INSPECTOR ── */}
          {isAdmin && tab === 'api' && (
            <motion.div
              key="tab-api"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, ease: EASE }}
              className="space-y-5"
            >
              {loading && !apiData ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="h-[98px] rounded-2xl border border-[#052F2F] geny-skeleton" />
                  ))}
                </div>
              ) : apiData ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    <div className="p-5 rounded-2xl bg-[#061B1B] border border-[#052F2F] space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#9FC0C0]">
                        <span>{t('Solde Wallet (Prépayé)', 'Wallet Balance')}</span>
                        <span
                          className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold ${
                            apiData.livemode
                              ? 'bg-[#237C5D]/20 text-[#4ADE80] border border-[#4ADE80]/30'
                              : 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                          }`}
                        >
                          {apiData.livemode ? 'LIVE' : 'TEST'}
                        </span>
                      </div>
                      <div className="text-2xl font-bold font-mono tabular-nums mt-1">
                        {(apiData.balances?.wallet ?? 0).toLocaleString('fr-FR')} {apiData.balances?.currency || 'XAF'}
                      </div>
                    </div>

                    <div className="p-5 rounded-2xl bg-[#061B1B] border border-[#052F2F] space-y-1">
                      <div className="text-xs text-[#9FC0C0]">{t('Gains Mode Direct (Earnings)', 'Direct Mode Earnings')}</div>
                      <div className="text-2xl font-bold font-mono tabular-nums text-[#4ADE80] mt-1">
                        {(apiData.balances?.earnings ?? 0).toLocaleString('fr-FR')} {apiData.balances?.currency || 'XAF'}
                      </div>
                    </div>

                    {/* Wallet Daily Cap Indicator (Item 5) */}
                    <div className="p-5 rounded-2xl bg-[#061B1B] border border-[#052F2F] space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#9FC0C0]">
                        <span>{t('Plafond Wallet du jour', 'Wallet Daily Cap')}</span>
                        <Wallet className="w-3.5 h-3.5 text-[#19BDBD]" />
                      </div>
                      {(() => {
                        const spent = Number(apiData.limits?.wallet_spent_today ?? 0);
                        const cap = Number(apiData.limits?.wallet_daily_cap ?? 0);
                        const pct = cap > 0 ? Math.min(100, Math.round((spent / cap) * 100)) : 0;
                        return (
                          <>
                            <div className="text-xl font-bold font-mono tabular-nums">
                              {spent.toLocaleString('fr-FR')} F{' '}
                              <span className="text-xs font-normal text-[#6C9493]">
                                / {cap > 0 ? `${cap.toLocaleString('fr-FR')} F` : t('Illimité', 'Unlimited')}
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-[#041313] overflow-hidden">
                              <div
                                className={`h-full rounded-full ${pct >= 90 ? 'bg-amber-400' : 'bg-[#4ADE80]'}`}
                                style={{ width: `${cap > 0 ? pct : 0}%` }}
                              />
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    <div className="p-5 rounded-2xl bg-[#061B1B] border border-[#052F2F] space-y-2">
                      <div className="text-xs text-[#9FC0C0]">{t('Plafond Direct du jour', 'Direct Quota Today')}</div>
                      <div className="text-xl font-bold font-mono tabular-nums">
                        {apiData.limits?.direct_opened_today ?? 0} /{' '}
                        {(apiData.limits?.direct_daily_cap ?? 0) > 0
                          ? apiData.limits.direct_daily_cap
                          : t('Illimité', 'Unlimited')}
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#041313] overflow-hidden">
                        <div
                          className="h-full bg-[#137C7C] rounded-full"
                          style={{
                            width: `${
                              (apiData.limits?.direct_daily_cap ?? 0) > 0
                                ? Math.min(
                                    100,
                                    Math.round(
                                      ((apiData.limits?.direct_opened_today ?? 0) /
                                        Math.max(1, apiData.limits?.direct_daily_cap ?? 1000)) *
                                        100
                                    )
                                  )
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Webhook Management (Item 3) + Live Code Inspector (Item 1) */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                    <div className="p-5 rounded-2xl bg-[#061B1B] border border-[#052F2F] flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 font-display font-bold text-sm">
                            <Webhook className="w-4 h-4 text-[#19C7C8]" />
                            <span>Webhook fournisseur</span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold ${
                              apiData.webhook?.disabled_by_admin
                                ? 'bg-[#D92D20]/20 text-[#FF8A8A]'
                                : apiData.webhook?.url
                                ? apiData.webhook.enabled
                                  ? 'bg-[#237C5D]/20 text-[#4ADE80]'
                                  : 'bg-amber-500/20 text-amber-200'
                                : 'bg-[#002929] text-[#9FC0C0]'
                            }`}
                          >
                            {apiData.webhook?.disabled_by_admin
                              ? t('Bloqué par le fournisseur', 'Blocked by provider')
                              : !apiData.webhook?.url
                              ? t('Non configuré', 'Not configured')
                              : apiData.webhook.enabled
                              ? t('Actif', 'Active')
                              : t('Suspendu', 'Paused')}
                          </span>
                        </div>

                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!webhookUrlInput.trim()) return;
                            void handleUpdateWebhook({ url: webhookUrlInput.trim(), enabled: true });
                          }}
                          className="flex gap-2"
                        >
                          <input
                            type="url"
                            value={webhookUrlInput}
                            onChange={(e) => setWebhookUrlInput(e.target.value)}
                            placeholder={`${window.location.origin}/api/webhooks/geny`}
                            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#041313] border border-[#0B3333] text-xs font-mono text-white outline-none focus:border-[#137C7C]"
                            required
                          />
                          <button
                            type="submit"
                            disabled={savingWebhook || !webhookUrlInput.trim()}
                            className="h-9 px-3.5 rounded-xl bg-[#137C7C] hover:brightness-105 text-white text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            {savingWebhook ? '…' : t('Enregistrer', 'Save')}
                          </button>
                        </form>

                        {revealedWebhookSecret && (
                          <div className="p-3 rounded-xl bg-[#237C5D]/15 border border-[#4ADE80]/35 space-y-1.5 text-xs">
                            <div className="flex items-center justify-between gap-2 text-[#4ADE80] font-bold">
                              <span>{t('Nouveau secret webhook (actif immédiatement)', 'New webhook secret (active now)')}</span>
                              <button
                                type="button"
                                onClick={() => setRevealedWebhookSecret(null)}
                                className="text-[#9FC0C0] hover:text-white cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-white select-all truncate">{revealedWebhookSecret}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(revealedWebhookSecret);
                                  setCopiedWebhookSecret(true);
                                  setTimeout(() => setCopiedWebhookSecret(false), 1800);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#4ADE80] text-[#020D0D] text-[11px] font-bold cursor-pointer shrink-0"
                              >
                                {copiedWebhookSecret ? '✓' : t('Copier', 'Copy')}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleTestWebhook}
                          disabled={testingWebhook || !apiData.webhook?.url}
                          className="h-9 px-3 rounded-xl bg-[#002929] hover:bg-[#013838] border border-[#004141] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {testingWebhook && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                          <span>{t('Ping test', 'Test ping')}</span>
                        </button>

                        {apiData.webhook?.url && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleUpdateWebhook({ enabled: !apiData.webhook.enabled })}
                              disabled={savingWebhook}
                              className="h-9 px-3 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#0D9495] text-xs font-semibold text-[#8EE2E1] cursor-pointer disabled:opacity-50"
                            >
                              {apiData.webhook.enabled ? t('Suspendre', 'Pause') : t('Activer', 'Enable')}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleUpdateWebhook({ rotate_secret: true })}
                              disabled={savingWebhook}
                              className="h-9 px-3 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#0D9495] text-xs font-semibold text-[#9FC0C0] hover:text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{t('Régénérer secret', 'Rotate secret')}</span>
                            </button>

                            {confirmDeleteWebhook ? (
                              <div className="inline-flex items-center gap-1.5 px-2.5 h-9 rounded-xl bg-[#D92D20]/15 border border-[#FF6B6B]/40 text-xs">
                                <button
                                  type="button"
                                  onClick={handleDeleteWebhook}
                                  disabled={savingWebhook}
                                  className="font-bold text-[#FF8A8A] hover:text-white cursor-pointer"
                                >
                                  {t('Confirmer', 'Confirm')}
                                </button>
                                <span className="text-[#567777]">|</span>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteWebhook(false)}
                                  className="text-[#9FC0C0] hover:text-white cursor-pointer"
                                >
                                  {t('Annuler', 'No')}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteWebhook(true)}
                                disabled={savingWebhook}
                                className="h-9 px-2.5 rounded-xl bg-[#D92D20]/12 border border-[#FF6B6B]/25 hover:bg-[#D92D20]/20 text-xs font-semibold text-[#FF8A8A] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{t('Retirer', 'Remove')}</span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Live Admin Code Lookup Tool + Before/After Preview (Item 1) */}
                    <div className="p-5 rounded-2xl bg-[#061B1B] border border-[#052F2F] space-y-3">
                      <div>
                        <div className="font-display font-bold text-sm">{t('Vérificateur de code en direct', 'Live Code Inspector')}</div>
                        <p className="text-xs text-[#6C9493]">
                          {t(
                            'Contrôlez le solde actuel et simulez l’effet exact d’une recharge (cumul, renouvellement, remplacement).',
                            'Check current balance and preview exact top-up effects.'
                          )}
                        </p>
                      </div>
                      <form onSubmit={handleAdminCodeLookup} className="flex gap-2">
                        <input
                          type="text"
                          value={adminLookupInput}
                          onChange={(e) => {
                            setAdminLookupInput(e.target.value);
                            if (adminLookupRes) setAdminLookupRes(null);
                          }}
                          placeholder="Code à vérifier"
                          className="flex-1 min-w-0 px-3.5 py-2 rounded-xl bg-[#041313] border border-[#0B3333] text-xs font-mono font-bold text-white outline-none focus:border-[#137C7C]"
                        />
                        <button
                          type="submit"
                          disabled={adminLookupLoading || !adminLookupInput.trim()}
                          className="h-9 px-4 rounded-xl bg-[#002929] hover:bg-[#013838] border border-[#004141] text-xs font-bold text-white cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          {adminLookupLoading ? '…' : t('Vérifier', 'Check')}
                        </button>
                      </form>
                      {adminLookupRes && (
                        <div className="p-3 rounded-xl bg-[#041313] border border-[#0B3333] text-xs space-y-2.5">
                          {adminLookupRes.error ? (
                            <span className="text-[#FF8A8A]">{adminLookupRes.error}</span>
                          ) : adminLookupRes.data?.balance ? (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
                                <span className="font-sans font-semibold text-white">
                                  {adminLookupRes.data.balance.plan_name} ·{' '}
                                  <span className="text-[#4ADE80]">{adminLookupRes.data.balance.status}</span>
                                </span>
                                <span className="text-[#19C7C8]">
                                  {formatQuotaBytes(adminLookupRes.data.balance.remaining_bytes, lang)}
                                  {adminLookupRes.data.balance.expires_at
                                    ? ` · Exp. ${new Date(adminLookupRes.data.balance.expires_at * 1000).toLocaleDateString('fr-FR')}`
                                    : ''}
                                </span>
                              </div>
                              {adminLookupRes.data.plans && adminLookupRes.data.plans.length > 0 && (
                                <div className="pt-2 border-t border-[#012929] space-y-1 max-h-[140px] overflow-y-auto pr-1">
                                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#6C9493]">
                                    {t('Aperçu après recharge :', 'Top-up effect preview:')}
                                  </div>
                                  {adminLookupRes.data.plans.map((tp) => {
                                    const planObj = (apiData.plans || []).find((p: any) => p.id === tp.id);
                                    const effLabel =
                                      tp.effect === 'stack'
                                        ? t('Cumul', 'Stack')
                                        : tp.effect === 'renew'
                                        ? t('Renouvel.', 'Renew')
                                        : tp.effect === 'replace'
                                        ? t('Rempl.', 'Replace')
                                        : tp.effect;
                                    return (
                                      <div
                                        key={tp.id}
                                        className="flex items-center justify-between gap-2 text-[11px] py-1 border-b border-[#061B1B] last:border-b-0"
                                      >
                                        <span className="text-[#C4EFEE] truncate">{planObj?.name || tp.id}</span>
                                        <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                                          <span
                                            className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-bold ${
                                              tp.effect === 'replace'
                                                ? 'bg-amber-500/20 text-amber-200'
                                                : tp.effect === 'stack'
                                                ? 'bg-[#237C5D]/25 text-[#4ADE80]'
                                                : 'bg-[#137C7C]/25 text-[#8EE2E1]'
                                            }`}
                                          >
                                            {effLabel}
                                          </span>
                                          <span className="text-white">
                                            {formatQuotaBytes(tp.remaining_bytes, lang)}
                                          </span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </>
                          ) : null}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Test Mode Sandbox Tools (Item 6) */}
                  <div className="p-4 rounded-2xl bg-[#061B1B] border border-[#052F2F] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 text-xs">
                      <FlaskConical className={`w-4 h-4 shrink-0 mt-0.5 ${apiData.livemode ? 'text-[#6C9493]' : 'text-amber-300'}`} />
                      <div>
                        <div className="font-display font-bold text-white flex items-center gap-2">
                          <span>{t('Outils Mode Test (Bac à sable fournisseur)', 'Test Mode Tools (Provider Sandbox)')}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                              apiData.livemode ? 'bg-[#002929] text-[#6C9493]' : 'bg-amber-500/20 text-amber-200'
                            }`}
                          >
                            {apiData.livemode ? t('Verrouillé en Production', 'Locked in Live Mode') : t('Actif (gk_test_)', 'Active (gk_test_)')}
                          </span>
                        </div>
                        <p className="text-[#6C9493] mt-0.5">
                          {apiData.livemode
                            ? t(
                                'Votre serveur utilise une clé réelle (gk_live_). Passez sur une clé gk_test_ pour créditer le wallet fictif ou simuler des paiements.',
                                'Server uses a live key (gk_live_). Switch to a gk_test_ key to credit test wallet or simulate order outcomes.'
                              )
                            : t(
                                'Créditez le wallet de test ou simulez une commande directe en attente depuis l’onglet Commandes.',
                                'Credit test wallet or simulate any pending direct order from the Orders view.'
                              )}
                        </p>
                      </div>
                    </div>
                    <form onSubmit={handleTestWalletCredit} className="flex items-center gap-2 shrink-0">
                      <input
                        type="number"
                        min={100}
                        max={1000000}
                        value={testCreditAmount}
                        onChange={(e) => setTestCreditAmount(e.target.value)}
                        disabled={Boolean(apiData.livemode)}
                        className="w-28 px-3 py-2 rounded-xl bg-[#041313] border border-[#0B3333] text-xs font-mono font-bold text-white outline-none focus:border-[#137C7C] disabled:opacity-40"
                      />
                      <button
                        type="submit"
                        disabled={Boolean(apiData.livemode) || creditingTestWallet}
                        className="h-9 px-3.5 rounded-xl bg-[#002929] hover:bg-[#013838] border border-[#004141] text-xs font-bold text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        {creditingTestWallet ? '…' : t('Créditer Wallet Test', 'Credit Test Wallet')}
                      </button>
                    </form>
                  </div>

                  {/* Live API Sub-Tabs */}
                  <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#061B1B] border border-[#052F2F] w-fit">
                    {[
                      { id: 'plans', label: t(`Catalogue & Marges (${(apiData.plans || []).length})`, `Plans & Margins (${(apiData.plans || []).length})`) },
                      { id: 'orders', label: t(`Commandes fournisseur (${apiOrders.length})`, `Provider Orders (${apiOrders.length})`) },
                      { id: 'earnings', label: t(`Relevé Gains (${ledgerEarnings.length})`, `Earnings Ledger (${ledgerEarnings.length})`) },
                      { id: 'wallet', label: t(`Relevé Wallet (${ledgerWallet.length})`, `Wallet Ledger (${ledgerWallet.length})`) },
                      { id: 'events', label: t(`Webhooks (${apiEvents.length})`, `Webhooks (${apiEvents.length})`) },
                    ].map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setApiSubTab(s.id as any)}
                        className={`h-8 px-3.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                          apiSubTab === s.id
                            ? 'bg-[#137C7C] text-white'
                            : 'text-[#9FC0C0] hover:text-white'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>

                  {apiSubTab === 'plans' && (
                    <div className="rounded-2xl bg-[#061B1B] border border-[#052F2F] overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#012929] text-[#9FC0C0]">
                            <th className="p-3.5">{t('Forfait', 'Plan')}</th>
                            <th className="p-3.5 text-right">{t('Prix de gros', 'Wholesale')}</th>
                            <th className="p-3.5 text-right">{t('Plage client', 'Client range')}</th>
                            <th className="p-3.5 text-right">{t('Prix boutique', 'Default price')}</th>
                            <th className="p-3.5 text-right">{t('Marge / code', 'Margin')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#012929] tabular-nums">
                          {(apiData.plans || []).map((p: any) => {
                            const isFree = Boolean(p.free) || p.wholesale_price === 0;
                            const defPrice = isFree ? 0 : (p.customer_price?.default ?? p.public_price ?? p.wholesale_price);
                            const margin = isFree ? 0 : Math.max(0, defPrice - (p.wholesale_price || 0));
                            return (
                              <tr key={p.id} className="hover:bg-[#042121]/60">
                                <td className="p-3.5 font-semibold text-white">
                                  {p.name}
                                  <span className="ml-2 font-mono text-[10px] text-[#567777]">{p.id}</span>
                                </td>
                                <td className="p-3.5 text-right font-mono">{(p.wholesale_price || 0).toLocaleString('fr-FR')} FCFA</td>
                                <td className="p-3.5 text-right font-mono text-[#9FC0C0]">
                                  {isFree ? '0' : p.customer_price ? `${p.customer_price.min}–${p.customer_price.max}` : '—'}
                                </td>
                                <td className="p-3.5 text-right font-mono font-bold text-white">
                                  {isFree ? t('Gratuit', 'Free') : `${defPrice.toLocaleString('fr-FR')} FCFA`}
                                </td>
                                <td className="p-3.5 text-right font-mono font-bold text-[#4ADE80]">
                                  +{margin.toLocaleString('fr-FR')} FCFA
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Global Geny Orders Feed (Item 2 — includes Telegram / geny.payool.net sales + cursor pagination) */}
                  {apiSubTab === 'orders' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={t('Filtrer par statut', 'Filter by status')}
                            value={apiOrdersStatusFilter}
                            onChange={(e) => {
                              const next = e.target.value;
                              setApiOrdersStatusFilter(next);
                              void handleFetchGenyOrders(next, apiOrdersModeFilter);
                            }}
                            className="h-9 px-3 rounded-xl bg-[#061B1B] border border-[#0B3333] text-xs text-white outline-none cursor-pointer"
                          >
                            <option value="">{t('Tous les statuts', 'All statuses')}</option>
                            <option value="succeeded">succeeded</option>
                            <option value="pending">pending</option>
                            <option value="failed">failed</option>
                            <option value="expired">expired</option>
                            <option value="refunded">refunded</option>
                          </select>

                          <select
                            aria-label={t('Filtrer par mode', 'Filter by mode')}
                            value={apiOrdersModeFilter}
                            onChange={(e) => {
                              const next = e.target.value;
                              setApiOrdersModeFilter(next);
                              void handleFetchGenyOrders(apiOrdersStatusFilter, next);
                            }}
                            className="h-9 px-3 rounded-xl bg-[#061B1B] border border-[#0B3333] text-xs text-white outline-none cursor-pointer"
                          >
                            <option value="">{t('Tous les modes', 'All modes')}</option>
                            <option value="direct">direct</option>
                            <option value="wallet">wallet</option>
                          </select>
                        </div>
                        <span className="text-[11px] text-[#6C9493]">
                          {t(
                            'Inclut toutes vos ventes chez le fournisseur (boutique + autres canaux).',
                            'Includes all provider account orders (storefront + other channels).'
                          )}
                        </span>
                      </div>

                      <div className="rounded-2xl bg-[#061B1B] border border-[#052F2F] overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#012929] text-[#9FC0C0]">
                              <th className="p-3.5">{t('Référence', 'Reference')}</th>
                              <th className="p-3.5">{t('Source', 'Source')}</th>
                              <th className="p-3.5">{t('Forfait', 'Plan')}</th>
                              <th className="p-3.5">{t('Client', 'Customer')}</th>
                              <th className="p-3.5 text-right">{t('Prix', 'Price')}</th>
                              <th className="p-3.5 text-right">{t('Marge', 'Margin')}</th>
                              <th className="p-3.5">{t('Statut', 'Status')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#012929] font-mono tabular-nums">
                            {apiOrders.length === 0 ? (
                              <tr>
                                <td colSpan={7} className="p-6 text-center font-sans text-[#9FC0C0]">
                                  {loadingMoreResource === 'orders-filter'
                                    ? t('Chargement…', 'Loading…')
                                    : t('Aucune commande trouvée sur ce compte fournisseur.', 'No provider orders found.')}
                                </td>
                              </tr>
                            ) : (
                              apiOrders.map((o) => (
                                <tr key={o.order_ref} className="hover:bg-[#042121]/60">
                                  <td className="p-3.5 text-[#19C7C8]">
                                    <div className="font-semibold">{o.order_ref}</div>
                                    <div className="font-sans text-[10.5px] text-[#6C9493]">
                                      {new Date((o.created_at || 0) * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR')}
                                    </div>
                                  </td>
                                  <td className="p-3.5 font-sans">
                                    {o.is_local ? (
                                      <span className="px-2 py-0.5 rounded-md bg-[#137C7C]/20 text-[#8EE2E1] text-[10.5px] font-bold">
                                        {o.reseller_login ? `@${o.reseller_login}` : 'Boutique'}
                                      </span>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded-md bg-[#002929] text-[#9FC0C0] text-[10.5px] font-semibold">
                                        {t('Fournisseur / Externe', 'Provider / External')}
                                      </span>
                                    )}
                                  </td>
                                  <td className="p-3.5 font-sans font-semibold text-white">
                                    {o.plan?.name || '—'}
                                    <span className="ml-1.5 text-[10px] font-mono text-[#6C9493]">({o.mode})</span>
                                  </td>
                                  <td className="p-3.5">{o.customer?.phone || '—'}</td>
                                  <td className="p-3.5 text-right">{(o.customer_price ?? 0).toLocaleString('fr-FR')} F</td>
                                  <td className="p-3.5 text-right text-[#4ADE80]">+{(o.margin ?? 0).toLocaleString('fr-FR')} F</td>
                                  <td className="p-3.5 font-sans">
                                    <span
                                      className={`font-semibold ${
                                        o.status === 'succeeded'
                                          ? 'text-[#4ADE80]'
                                          : o.status === 'pending'
                                          ? 'text-amber-300'
                                          : 'text-[#FF6B6B]'
                                      }`}
                                    >
                                      {o.status}
                                    </span>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      {apiOrdersHasMore && (
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() => handleLoadMoreGeny('orders')}
                            disabled={loadingMoreResource === 'orders'}
                            className="h-9 px-4 rounded-xl bg-[#061B1B] border border-[#0B3333] hover:border-[#0D9495] text-xs font-bold text-[#8EE2E1] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            {loadingMoreResource === 'orders' && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                            <span>{t('Charger plus de commandes', 'Load more orders')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {(apiSubTab === 'earnings' || apiSubTab === 'wallet') && (
                    <div className="space-y-3">
                      <div className="rounded-2xl bg-[#061B1B] border border-[#052F2F] overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#012929] text-[#9FC0C0]">
                              <th className="p-3.5">{t('Date', 'Date')}</th>
                              <th className="p-3.5">{t('Type', 'Type')}</th>
                              <th className="p-3.5">{t('Référence', 'Reference')}</th>
                              <th className="p-3.5 text-right">{t('Montant', 'Amount')}</th>
                              <th className="p-3.5 text-right">{t('Solde après', 'Balance after')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#012929] font-mono tabular-nums">
                            {(apiSubTab === 'earnings' ? ledgerEarnings : ledgerWallet).length === 0 ? (
                              <tr>
                                <td colSpan={5} className="p-6 text-center font-sans text-[#9FC0C0]">
                                  {t('Aucun mouvement enregistré sur ce compte.', 'No ledger movements yet.')}
                                </td>
                              </tr>
                            ) : (
                              (apiSubTab === 'earnings' ? ledgerEarnings : ledgerWallet).map((entry: any) => (
                                <tr key={entry.id} className="hover:bg-[#042121]/60">
                                  <td className="p-3.5 text-[#9FC0C0]">
                                    {new Date((entry.created_at || 0) * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR')}
                                  </td>
                                  <td className="p-3.5 font-sans font-semibold text-white">{entry.kind}</td>
                                  <td className="p-3.5 text-[#19C7C8]">{entry.ref || '—'}</td>
                                  <td className={`p-3.5 text-right font-bold ${(entry.amount || 0) >= 0 ? 'text-[#4ADE80]' : 'text-[#FF8A8A]'}`}>
                                    {(entry.amount || 0) >= 0 ? '+' : ''}{(entry.amount || 0).toLocaleString('fr-FR')} FCFA
                                  </td>
                                  <td className="p-3.5 text-right text-white">
                                    {(entry.balance_after ?? 0).toLocaleString('fr-FR')} FCFA
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      {((apiSubTab === 'earnings' && ledgerEarningsHasMore) ||
                        (apiSubTab === 'wallet' && ledgerWalletHasMore)) && (
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() => handleLoadMoreGeny(apiSubTab === 'earnings' ? 'ledger_earnings' : 'ledger_wallet')}
                            disabled={loadingMoreResource === (apiSubTab === 'earnings' ? 'ledger_earnings' : 'ledger_wallet')}
                            className="h-9 px-4 rounded-xl bg-[#061B1B] border border-[#0B3333] hover:border-[#0D9495] text-xs font-bold text-[#8EE2E1] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            {loadingMoreResource && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                            <span>{t('Charger plus de mouvements', 'Load more movements')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {apiSubTab === 'events' && (
                    <div className="space-y-3">
                      <div className="rounded-2xl bg-[#061B1B] border border-[#052F2F] overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#012929] text-[#9FC0C0]">
                              <th className="p-3.5">{t('Date', 'Time')}</th>
                              <th className="p-3.5">{t('Événement', 'Event')}</th>
                              <th className="p-3.5">{t('Livraison', 'Delivery')}</th>
                              <th className="p-3.5 text-right">{t('HTTP', 'HTTP')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#012929] font-mono tabular-nums">
                            {apiEvents.length === 0 ? (
                              <tr>
                                <td colSpan={4} className="p-6 text-center font-sans text-[#9FC0C0]">
                                  {t('Aucun événement webhook récent.', 'No recent webhook events.')}
                                </td>
                              </tr>
                            ) : (
                              apiEvents.map((ev: any) => (
                                <tr key={ev.id} className="hover:bg-[#042121]/60">
                                  <td className="p-3.5 text-[#9FC0C0]">
                                    {new Date((ev.created_at || 0) * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR')}
                                  </td>
                                  <td className="p-3.5 text-white font-semibold">{ev.type}</td>
                                  <td className="p-3.5 font-sans">
                                    <span
                                      className={`font-semibold ${
                                        ev.delivery?.status === 'delivered'
                                          ? 'text-[#4ADE80]'
                                          : ev.delivery?.status === 'failed'
                                          ? 'text-[#FF6B6B]'
                                          : 'text-amber-300'
                                      }`}
                                    >
                                      {ev.delivery?.status || 'pending'} ({ev.delivery?.attempts || 0})
                                    </span>
                                  </td>
                                  <td className="p-3.5 text-right text-[#19C7C8]">
                                    {ev.delivery?.last_status ?? '—'}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      {apiEventsHasMore && (
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() => handleLoadMoreGeny('events')}
                            disabled={loadingMoreResource === 'events'}
                            className="h-9 px-4 rounded-xl bg-[#061B1B] border border-[#0B3333] hover:border-[#0D9495] text-xs font-bold text-[#8EE2E1] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            {loadingMoreResource === 'events' && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                            <span>{t('Charger plus d’événements', 'Load more events')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : null}
            </motion.div>
          )}

          {/* ── TAB 3: ORDERS ── */}
          {tab === 'orders' && (
            <motion.div
              key="tab-orders"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, ease: EASE }}
              className="space-y-4"
            >
              {!isAdmin && apiData?.stats && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="p-4 rounded-2xl bg-[#061B1B] border border-[#052F2F]">
                    <div className="text-xs text-[#9FC0C0]">{t('Mes commandes', 'My orders')}</div>
                    <div className="text-2xl font-bold font-mono tabular-nums mt-1">{apiData.stats.total_orders}</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#061B1B] border border-[#052F2F]">
                    <div className="text-xs text-[#9FC0C0]">{t('Ventes réussies', 'Successful sales')}</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-[#4ADE80] mt-1">{apiData.stats.succeeded_orders}</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#061B1B] border border-[#052F2F]">
                    <div className="text-xs text-[#9FC0C0]">{t('Total encaissé', 'Total collected')}</div>
                    <div className="text-2xl font-bold font-mono tabular-nums mt-1">
                      {(apiData.stats.revenue_fcfa || 0).toLocaleString('fr-FR')} FCFA
                    </div>
                  </div>
                </div>
              )}

              {/* Search + Period + Status Filter + Batch Reconcile + CSV Export */}
              <div className="flex flex-col xl:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#9FC0C0] absolute left-3.5 top-3" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder={t('Rechercher par référence, téléphone, forfait ou code…', 'Search reference, phone, plan or code…')}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#061B1B] border border-[#0B3333] text-xs text-white outline-none focus:border-[#137C7C]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[#061B1B] border border-[#052F2F]">
                    {[
                      { id: 'all', label: t('Tout', 'All') },
                      { id: 'today', label: t('Aujourd’hui', 'Today') },
                      { id: '7d', label: t('7 jours', '7d') },
                      { id: '30d', label: t('30 jours', '30d') },
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setOrderPeriodFilter(p.id as any)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                          orderPeriodFilter === p.id ? 'bg-[#002929] text-white' : 'text-[#6C9493] hover:text-white'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                    <input
                      type="date"
                      value={orderDay}
                      aria-label={t('Choisir un jour', 'Pick a day')}
                      onChange={(e) => {
                        setOrderDay(e.target.value);
                        setOrderPeriodFilter(e.target.value ? 'day' : 'all');
                      }}
                      className={`px-2 py-1 rounded-lg text-xs bg-transparent outline-none cursor-pointer [color-scheme:dark] ${orderPeriodFilter === 'day' ? 'bg-[#002929] text-white' : 'text-[#6C9493]'}`}
                    />
                  </div>

                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[#061B1B] border border-[#052F2F]">
                    {[
                      { id: 'all', label: t('Toutes', 'All') },
                      { id: 'succeeded', label: t('Réussies', 'Succeeded') },
                      { id: 'pending', label: t('Attente', 'Pending') },
                      { id: 'failed', label: t('Échouées', 'Failed') },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setOrderStatusFilter(f.id as any)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                          orderStatusFilter === f.id ? 'bg-[#137C7C] text-white' : 'text-[#9FC0C0] hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {isAdmin && pendingOrdersCount > 0 && (
                    <button
                      type="button"
                      onClick={handleReconcilePending}
                      disabled={reconcilingAll}
                      className="h-9 px-3 rounded-xl bg-[#002929] hover:bg-[#013838] border border-[#004141] text-xs font-bold text-[#C4EFEE] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 text-[#19C7C8] ${reconcilingAll ? 'animate-spin' : ''}`} />
                      <span>{t(`Sync (${pendingOrdersCount})`, `Sync (${pendingOrdersCount})`)}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={exportOrdersCsv}
                    disabled={displayedOrders.length === 0}
                    className="h-9 px-3 rounded-xl bg-[#061B1B] border border-[#0B3333] hover:border-[#0D9495] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-[#19C7C8]" />
                    <span>CSV</span>
                  </button>
                </div>
              </div>

              {isAdmin && resellerFilter && (
                <div className="flex items-center justify-between p-3 rounded-xl bg-[#061B1B] border border-[#052F2F] text-xs">
                  <span>{t('Filtre revendeur :', 'Reseller filter:')} <b className="text-[#19C7C8]">@{resellerFilter}</b></span>
                  <button type="button" onClick={() => setResellerFilter('')} className="underline cursor-pointer">
                    {t('Afficher tout', 'Show all')}
                  </button>
                </div>
              )}

              <div className="rounded-2xl bg-[#061B1B] border border-[#052F2F] overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#012929] text-[#9FC0C0]">
                      <th className="p-3.5">{t('Référence', 'Reference')}</th>
                      {isAdmin && <th className="p-3.5">{t('Revendeur', 'Reseller')}</th>}
                      <th className="p-3.5">{t('Forfait', 'Plan')}</th>
                      <th className="p-3.5">{t('Téléphone', 'Phone')}</th>
                      <th className="p-3.5 text-right">{t('Prix', 'Price')}</th>
                      {isAdmin && <th className="p-3.5 text-right">{t('Marge', 'Margin')}</th>}
                      <th className="p-3.5">{t('Code', 'Code')}</th>
                      <th className="p-3.5">{t('Statut', 'Status')}</th>
                      <th className="p-3.5 text-right">{t('Détails', 'Inspect')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#012929] font-mono tabular-nums">
                    {displayedOrders.length === 0 ? (
                      <tr>
                        <td colSpan={isAdmin ? 9 : 7} className="p-8 text-center font-sans text-[#9FC0C0]">
                          {t('Aucune commande enregistrée.', 'No orders found.')}
                        </td>
                      </tr>
                    ) : (
                      displayedOrders.map((o) => {
                        const isSyncing = refreshingOrderRef === o.order_ref;
                        const isCopied = copiedOrderCode === o.order_ref;
                        return (
                          <tr
                            key={o.order_ref}
                            onClick={() => setInspectOrder(o)}
                            className="hover:bg-[#042121]/70 cursor-pointer transition-colors"
                          >
                            <td className="p-3.5 text-[#19C7C8] font-semibold">
                              <div>{o.order_ref}</div>
                              <div className="font-sans text-[10.5px] text-[#9FC0C0] whitespace-nowrap">
                                {fullDate(o.created_at)}
                              </div>
                              <div className="font-sans text-[10.5px] text-[#6C9493]">
                                {formatRelativeDate(o.created_at, lang)}
                              </div>
                            </td>
                            {isAdmin && <td className="p-3.5">@{o.reseller_login}</td>}
                            <td className="p-3.5 font-sans font-semibold text-white">{o.plan_name}</td>
                            <td className="p-3.5">{o.customer?.phone || '—'}</td>
                            <td className="p-3.5 text-right">{(o.customer_price ?? 0).toLocaleString('fr-FR')} F</td>
                            {isAdmin && <td className="p-3.5 text-right text-[#4ADE80]">+{(o.margin || 0).toLocaleString('fr-FR')} F</td>}
                            <td className="p-3.5" onClick={(e) => e.stopPropagation()}>
                              {o.code ? (
                                <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(o.code!);
                                    setCopiedOrderCode(o.order_ref);
                                    setTimeout(() => setCopiedOrderCode((c) => (c === o.order_ref ? null : c)), 1800);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#041313] border border-[#0B3333] hover:border-[#137C7C] text-[11px] text-[#19C7C8] cursor-pointer"
                                  title={t('Copier le code', 'Copy code')}
                                >
                                  <span>{o.code}</span>
                                  {isCopied ? <Check className="w-3 h-3 text-[#4ADE80]" /> : <Copy className="w-3 h-3" />}
                                </button>
                                {o.code_at ? (
                                  <div className="font-sans text-[10px] text-[#6C9493] mt-1 whitespace-nowrap">
                                    {t('généré le', 'generated')} {fullDate(o.code_at)}
                                  </div>
                                ) : null}
                                </>
                              ) : (
                                <span className="text-[#567777]">—</span>
                              )}
                            </td>
                            <td className="p-3.5 font-sans" onClick={(e) => e.stopPropagation()}>
                              <div className="inline-flex items-center gap-1.5">
                                <span
                                  className={`font-semibold ${
                                    o.status === 'succeeded'
                                      ? 'text-[#4ADE80]'
                                      : o.status === 'pending'
                                      ? 'text-amber-300'
                                      : 'text-[#FF6B6B]'
                                  }`}
                                >
                                  {o.status}
                                </span>
                                {o.status !== 'succeeded' && o.status !== 'refunded' && (
                                  <button
                                    type="button"
                                    onClick={() => handleSyncOrder(o.order_ref)}
                                    disabled={isSyncing}
                                    className="w-6 h-6 rounded-lg bg-[#041313] border border-[#0B3333] hover:border-[#0D9495] flex items-center justify-center text-[#9FC0C0] hover:text-white cursor-pointer"
                                    title={t('Vérifier chez le fournisseur', 'Sync with provider')}
                                  >
                                    <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin text-[#19C7C8]' : ''}`} />
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="p-3.5 text-right text-[#6C9493]">
                              <ChevronRight className="w-4 h-4 inline-block" />
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}
        </main>
      </div>

      {/* ── ORDER DETAIL INSPECTOR MODAL ── */}
      <AnimatePresence>
        {inspectOrder && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setInspectOrder(null)}
            className="fixed inset-0 z-50 bg-[#020D0D]/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.22, ease: EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[480px] bg-[#061B1B] border border-[#0B3333] rounded-2xl p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[#19BDBD]">{t('Détails de la commande', 'Order details')}</div>
                  <h3 className="font-display text-lg font-bold text-white mt-0.5">{inspectOrder.plan_name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectOrder(null)}
                  className="w-9 h-9 rounded-xl bg-[#041313] border border-[#0B3333] text-[#9FC0C0] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl bg-[#041313] border border-[#012929] divide-y divide-[#012929] text-xs">
                {[
                  { k: t('Référence boutique', 'Order Ref'), v: inspectOrder.order_ref, mono: true },
                  { k: t('Référence fournisseur', 'Provider Ref'), v: inspectOrder.reference || '—', mono: true },
                  { k: t('Revendeur', 'Reseller'), v: `@${inspectOrder.reseller_login || portalInfo.login}`, mono: true },
                  { k: t('Statut', 'Status'), v: inspectOrder.status, mono: false },
                  {
                    k: t('Client Mobile Money', 'Customer Phone'),
                    v: `${inspectOrder.customer?.phone || '—'} ${inspectOrder.customer?.operator ? `(${inspectOrder.customer.operator.toUpperCase()})` : ''}`,
                    mono: true,
                  },
                  { k: t('Prix client', 'Customer price'), v: `${(inspectOrder.customer_price ?? 0).toLocaleString('fr-FR')} FCFA`, mono: true },
                  ...(isAdmin
                    ? [
                        { k: t('Prix de gros', 'Wholesale'), v: `${(inspectOrder.wholesale_price ?? 0).toLocaleString('fr-FR')} FCFA`, mono: true },
                        { k: t('Marge nette', 'Net margin'), v: `+${(inspectOrder.margin ?? 0).toLocaleString('fr-FR')} FCFA`, mono: true },
                      ]
                    : []),
                  {
                    k: t('Date création', 'Created at'),
                    v: new Date((inspectOrder.created_at || 0) * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR'),
                    mono: true,
                  },
                  ...(inspectOrder.code_at
                    ? [{ k: t('Code généré le', 'Code generated at'), v: new Date(inspectOrder.code_at * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR'), mono: true }]
                    : []),
                ].map((row) => (
                  <div key={row.k} className="px-4 py-2.5 flex items-center justify-between gap-4">
                    <span className="text-[#6C9493]">{row.k}</span>
                    <span className={`${row.mono ? 'font-mono tabular-nums' : ''} font-semibold text-white text-right break-all`}>
                      {row.v}
                    </span>
                  </div>
                ))}
              </div>

              {(inspectOrder.failure?.message || inspectOrder.failure_reason) && inspectOrder.status !== 'succeeded' && (
                <div className="p-3 rounded-xl bg-[#D92D20]/15 border border-[#FF6B6B]/30 text-xs text-[#FF8A8A]">
                  {inspectOrder.failure?.message || inspectOrder.failure_reason}
                </div>
              )}

              {inspectOrder.code && (
                <div className="p-3.5 rounded-xl bg-[#041313] border border-dashed border-[#137C7C] flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-sm text-[#19C7C8] select-all truncate">{inspectOrder.code}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(inspectOrder.code!);
                      setCopiedOrderCode(inspectOrder.order_ref);
                      setTimeout(() => setCopiedOrderCode(null), 1800);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#137C7C] text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    {copiedOrderCode === inspectOrder.order_ref ? t('Copié !', 'Copied!') : t('Copier', 'Copy')}
                  </button>
                </div>
              )}

              {inspectOrder.status !== 'succeeded' && inspectOrder.status !== 'refunded' && (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => handleSyncOrder(inspectOrder.order_ref)}
                    disabled={refreshingOrderRef === inspectOrder.order_ref}
                    className="w-full h-11 rounded-xl bg-gradient-to-r from-[#159595] to-[#047272] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-4 h-4 ${refreshingOrderRef === inspectOrder.order_ref ? 'animate-spin' : ''}`} />
                    <span>{t('Synchroniser maintenant avec le fournisseur', 'Sync with provider now')}</span>
                  </button>

                  {isAdmin && inspectOrder.mode === 'direct' && (
                    <div className="p-3 rounded-xl bg-[#041313] border border-[#012929] space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-[#9FC0C0]">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <FlaskConical className="w-3.5 h-3.5 text-amber-300" />
                          <span>{t('Simulation (Mode Test uniquement)', 'Test Mode Simulation')}</span>
                        </span>
                        {apiData?.livemode && (
                          <span className="text-[10px] font-mono text-[#6C9493]">gk_live_</span>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {(['succeeded', 'failed', 'expired'] as const).map((out) => (
                          <button
                            key={out}
                            type="button"
                            disabled={Boolean(apiData?.livemode) || Boolean(simulatingOutcome)}
                            onClick={() => handleSimulateOrderOutcome(inspectOrder.order_ref, out)}
                            className="h-8 rounded-lg bg-[#061B1B] border border-[#0B3333] hover:border-[#137C7C] text-[11px] font-semibold text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            {simulatingOutcome === out ? '…' : out}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── EDIT RESELLER & CUSTOM PRICING MODAL ── */}
      <AnimatePresence>
        {editingReseller && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setEditingReseller(null)}
            className="fixed inset-0 z-50 bg-[#020D0D]/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.form
              onSubmit={handleSaveResellerEdit}
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.22, ease: EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[600px] bg-[#061B1B] border border-[#0B3333] rounded-2xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[#19BDBD]">
                    {t('Édition du revendeur', 'Edit reseller & pricing')}
                  </div>
                  <h3 className="font-display text-xl font-bold mt-0.5">
                    {editingReseller.name} <span className="font-mono text-sm text-[#19BDBD]">@{editingReseller.login}</span>
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingReseller(null)}
                  className="w-9 h-9 rounded-xl bg-[#041313] border border-[#0B3333] text-[#9FC0C0] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[#9FC0C0] block mb-1">{t('Nom affiché', 'Display name')}</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#041313] border border-[#0B3333] text-sm text-white outline-none focus:border-[#137C7C]"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs text-[#9FC0C0] block mb-1">{t('Téléphone', 'Phone')}</label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#041313] border border-[#0B3333] text-sm text-white outline-none focus:border-[#137C7C]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs text-[#9FC0C0] block mb-1">{t('Note interne', 'Internal note')}</label>
                  <input
                    type="text"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#041313] border border-[#0B3333] text-sm text-white outline-none focus:border-[#137C7C]"
                  />
                </div>
              </div>

              {/* Locked Payment Phones */}
              <div className="p-4 rounded-xl bg-[#041313] border border-[#012929] space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#C4EFEE]">
                  <Lock className="w-3.5 h-3.5 text-[#19C7C8]" />
                  <span>{t('Numéros de paiement verrouillés sur ce compte', 'Locked payment numbers')}</span>
                </div>
                <p className="text-[11px] text-[#6C9493]">
                  {t(
                    'Exclusifs à ce revendeur. Laissez les deux vides pour réinitialiser et lui demander à sa prochaine connexion.',
                    'Exclusive to this reseller. Leave both empty to unlock and prompt on next login.'
                  )}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-[#9FC0C0] block mb-1">Orange Money</label>
                    <input
                      type="tel"
                      value={editOrangePhone}
                      onChange={(e) => setEditOrangePhone(e.target.value)}
                      placeholder="690000000"
                      className="w-full px-3 py-2 rounded-xl bg-[#061B1B] border border-[#0B3333] text-xs font-mono font-bold text-white outline-none focus:border-[#137C7C]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#9FC0C0] block mb-1">MTN Mobile Money</label>
                    <input
                      type="tel"
                      value={editMtnPhone}
                      onChange={(e) => setEditMtnPhone(e.target.value)}
                      placeholder="670000000"
                      className="w-full px-3 py-2 rounded-xl bg-[#061B1B] border border-[#0B3333] text-xs font-mono font-bold text-white outline-none focus:border-[#137C7C]"
                    />
                  </div>
                </div>
              </div>

              {/* Payment Modes allowed */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-[#9FC0C0]">{t('Modes de paiement autorisés', 'Allowed payment modes')}</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditDirectMode((v) => !v)}
                    className={`h-10 px-3 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      editDirectMode ? 'bg-[#137C7C]/20 border-[#137C7C] text-white' : 'bg-[#041313] border-[#0B3333] text-[#9FC0C0]'
                    }`}
                  >
                    Mobile Money Direct : {editDirectMode ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditWalletMode((v) => !v)}
                    className={`h-10 px-3 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      editWalletMode ? 'bg-[#137C7C]/20 border-[#137C7C] text-white' : 'bg-[#041313] border-[#0B3333] text-[#9FC0C0]'
                    }`}
                  >
                    Wallet Prépayé : {editWalletMode ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              {/* Custom Retail Prices + Quick Actions */}
              {apiData?.plans && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#9FC0C0]">
                      {t('Tarifs personnalisés (laisser vide pour prix par défaut)', 'Custom retail prices')}
                      <div className="font-normal text-[10.5px] text-[#5E8585] mt-0.5">
                        {t(
                          'Prix de base : ce que le revendeur vous laisse. Il garde ce qu’il vend au-dessus et peut changer lui-même son prix de vente.',
                          'Base price: what the reseller leaves you. They keep anything above it and can change their own selling price.'
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {resellers.length > 1 && (
                        <select
                          aria-label={t('Copier depuis un autre revendeur', 'Copy from reseller')}
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) copyPricingFromReseller(e.target.value);
                            e.target.value = '';
                          }}
                          className="h-7 px-2 rounded-lg bg-[#041313] border border-[#0B3333] text-[11px] text-[#8EE2E1] outline-none cursor-pointer"
                        >
                          <option value="">{t('Copier tarifs de…', 'Copy pricing from…')}</option>
                          {resellers
                            .filter((o) => o.login !== editingReseller.login && Object.keys(o.custom_prices || {}).length > 0)
                            .map((o) => (
                              <option key={o.login} value={o.login}>
                                @{o.login} ({Object.keys(o.custom_prices).length})
                              </option>
                            ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => applyQuickPriceOffset(100)}
                        className="h-7 px-2 rounded-lg bg-[#041313] border border-[#0B3333] text-[11px] font-mono text-[#8EE2E1] hover:border-[#137C7C] cursor-pointer"
                      >
                        +100 F
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditCustomPrices({})}
                        className="h-7 px-2 rounded-lg bg-[#041313] border border-[#0B3333] text-[11px] text-[#9FC0C0] hover:text-white cursor-pointer"
                      >
                        {t('Défaut', 'Reset')}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2 max-h-[250px] overflow-y-auto pr-1">
                    {(apiData.plans as any[])
                      .filter((p) => !p.free && p.wholesale_price > 0 && p.customer_price)
                      .map((p) => {
                        const valStr = editCustomPrices[p.id] ?? '';
                        const effectivePrice = valStr ? Number(valStr) : p.customer_price.default;
                        const baseStr = editBasePrices[p.id] ?? '';
                        const baseNum = baseStr ? Number(baseStr) : 0;
                        const margin = Number.isFinite(effectivePrice)
                          ? (baseNum > 0 ? Math.min(baseNum, effectivePrice) : effectivePrice) - p.wholesale_price
                          : 0;
                        const resellerGain = baseNum > 0 && Number.isFinite(effectivePrice) ? Math.max(0, effectivePrice - baseNum) : 0;
                        return (
                          <div
                            key={p.id}
                            className="p-3 rounded-xl bg-[#041313] border border-[#012929] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">{p.name}</div>
                              <div className="text-[10.5px] font-mono text-[#9FC0C0] tabular-nums">
                                Gros: {p.wholesale_price} · Plage: {p.customer_price.min}–{p.customer_price.max} · Marge:{' '}
                                <b className={margin >= 0 ? 'text-[#4ADE80]' : 'text-[#FF6B6B]'}>
                                  {margin >= 0 ? `+${margin}` : margin} FCFA
                                </b>
                                {baseNum > 0 && (
                                  <span className="text-[#7FD8C8]"> · {t('Il gagne', 'They earn')} +{resellerGain} FCFA</span>
                                )}
                              </div>
                            </div>
                            <div className="flex gap-2">
                            <label className="flex flex-col text-[10px] text-[#9FC0C0]">
                              {t('Prix de base', 'Base price')}
                            <input
                              type="number"
                              min={p.customer_price.min}
                              max={p.customer_price.max}
                              placeholder="—"
                              value={baseStr}
                              onChange={(e) =>
                                setEditBasePrices((prev) => ({
                                  ...prev,
                                  [p.id]: e.target.value,
                                }))
                              }
                              className="w-24 sm:w-28 px-3 py-1.5 rounded-lg bg-[#061B1B] border border-[#0B3333] text-xs font-mono font-bold text-white text-right outline-none focus:border-[#137C7C]"
                            />
                            </label>
                            <label className="flex flex-col text-[10px] text-[#9FC0C0]">
                              {t('Prix de vente', 'Selling price')}
                            <input
                              type="number"
                              min={p.customer_price.min}
                              max={p.customer_price.max}
                              placeholder={String(p.customer_price.default)}
                              value={valStr}
                              onChange={(e) =>
                                setEditCustomPrices((prev) => ({
                                  ...prev,
                                  [p.id]: e.target.value,
                                }))
                              }
                              className="w-24 sm:w-28 px-3 py-1.5 rounded-lg bg-[#061B1B] border border-[#0B3333] text-xs font-mono font-bold text-white text-right outline-none focus:border-[#137C7C]"
                            />
                            </label>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {editError && (
                <div className="p-3 rounded-xl bg-[#D92D20]/15 border border-[#FF6B6B]/30 text-xs text-[#FF8A8A]">
                  {editError}
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingReseller(null)}
                  className="h-10 px-4 rounded-xl bg-[#041313] border border-[#0B3333] text-xs font-bold cursor-pointer"
                >
                  {t('Annuler', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="h-10 px-5 rounded-xl bg-gradient-to-r from-[#159595] to-[#047272] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {savingEdit ? t('Enregistrement…', 'Saving…') : t('Enregistrer les modifications', 'Save changes')}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── CONNECTED DEVICES & PER-DEVICE SUSPENSION MODAL ── */}
      <AnimatePresence>
        {devicesReseller && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setDevicesReseller(null)}
            className="fixed inset-0 z-50 bg-[#020D0D]/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.22, ease: EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[560px] bg-[#061B1B] border border-[#0B3333] rounded-2xl p-6 shadow-2xl space-y-5 max-h-[88vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[#19BDBD]">
                    {t('Appareils & Sessions actives', 'Connected Devices & Sessions')}
                  </div>
                  <h3 className="font-display text-lg font-bold text-white mt-0.5">
                    {devicesReseller.name}{' '}
                    <span className="font-mono text-sm text-[#19BDBD]">@{devicesReseller.login}</span>
                  </h3>
                  <p className="text-xs text-[#6C9493] mt-0.5 tabular-nums">
                    {devicesSessions.length} {t('appareil(s) connecté(s)', 'connected device(s)')} ·{' '}
                    {blockedDevices.length} {t('suspendu(s)', 'suspended')}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => fetchDevicesForReseller(devicesReseller.login)}
                    className="w-9 h-9 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#0D9495] text-[#9FC0C0] flex items-center justify-center cursor-pointer"
                    title={t('Actualiser', 'Refresh')}
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingDevices ? 'animate-spin text-[#19C7C8]' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDevicesReseller(null)}
                    className="w-9 h-9 rounded-xl bg-[#041313] border border-[#0B3333] text-[#9FC0C0] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Active Connected Devices */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#C4EFEE]">
                    {t('Appareils actuellement connectés', 'Currently connected devices')}
                  </span>
                  {devicesSessions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleLogoutAllSessions(devicesReseller)}
                      className="text-[11.5px] font-semibold text-amber-300 hover:text-white cursor-pointer"
                    >
                      {t('Tout déconnecter', 'Disconnect all')}
                    </button>
                  )}
                </div>

                {loadingDevices ? (
                  <div className="space-y-2">
                    <div className="h-[74px] rounded-xl geny-skeleton" />
                    <div className="h-[74px] rounded-xl geny-skeleton" />
                  </div>
                ) : devicesSessions.length === 0 ? (
                  <div className="p-5 rounded-xl bg-[#041313] border border-[#012929] text-center text-xs text-[#6C9493]">
                    {t('Aucun appareil connecté actuellement.', 'No active sessions right now.')}
                  </div>
                ) : (
                  <div className="rounded-xl bg-[#041313] border border-[#012929] divide-y divide-[#012929] overflow-hidden">
                    {devicesSessions.map((sess) => {
                      const DevIcon =
                        sess.device_type === 'mobile' ? Smartphone : sess.device_type === 'tablet' ? Tablet : Laptop;
                      const isBusy =
                        deviceActionKey === `kick-${sess.session_key}` ||
                        deviceActionKey === `block-${sess.session_key}`;
                      return (
                        <div
                          key={sess.session_key}
                          className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-[#061B1B] border border-[#0B3333] flex items-center justify-center text-[#4ADE80] shrink-0">
                              <DevIcon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 space-y-0.5 text-xs">
                              <div className="font-semibold text-white truncate">{sess.label}</div>
                              <div className="text-[11px] font-mono text-[#6C9493] tabular-nums flex flex-wrap items-center gap-x-2">
                                <span>IP {sess.ip}</span>
                                <span className="text-[#1C5252]">·</span>
                                <span>
                                  {t('Actif :', 'Active:')} {formatRelativeDate(sess.last_seen_at, lang)}
                                </span>
                                {sess.created_at && (
                                  <>
                                    <span className="text-[#1C5252]">·</span>
                                    <span>
                                      {t('Connexion :', 'Login:')} {formatRelativeDate(sess.created_at, lang)}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={Boolean(deviceActionKey)}
                              onClick={() => handleRevokeSingleSession(sess.session_key)}
                              className="h-8 px-2.5 rounded-lg bg-[#061B1B] border border-[#0B3333] hover:border-[#0D9495] text-[11px] font-semibold text-[#9FC0C0] hover:text-white cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            >
                              {isBusy && deviceActionKey?.startsWith('kick-')
                                ? '…'
                                : t('Déconnecter', 'Disconnect')}
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(deviceActionKey)}
                              onClick={() => handleBlockDevice(sess)}
                              className="h-8 px-2.5 rounded-lg bg-[#D92D20]/15 border border-[#FF6B6B]/30 hover:bg-[#D92D20]/25 text-[11px] font-semibold text-[#FF8A8A] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                              title={t(
                                'Déconnecte et empêche cet appareil de se reconnecter à ce compte',
                                'Disconnects and blocks this device from signing into this account'
                              )}
                            >
                              <Ban className="w-3 h-3" />
                              <span>
                                {isBusy && deviceActionKey?.startsWith('block-')
                                  ? '…'
                                  : t('Suspendre l’accès', 'Suspend device')}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Suspended Devices */}
              {blockedDevices.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  <div className="text-xs font-bold text-amber-300">
                    {t('Appareils suspendus pour ce compte', 'Suspended devices for this account')}
                  </div>
                  <div className="rounded-xl bg-[#041313] border border-amber-400/25 divide-y divide-[#012929] overflow-hidden">
                    {blockedDevices.map((bd) => (
                      <div key={bd.device_id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-semibold text-white truncate">{bd.label}</div>
                          <div className="text-[11px] font-mono text-[#6C9493] tabular-nums">
                            IP {bd.ip} · {t('Suspendu :', 'Blocked:')} {formatRelativeDate(bd.blocked_at, lang)}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(deviceActionKey)}
                          onClick={() => handleUnblockDevice(bd.device_id)}
                          className="h-8 px-3 rounded-lg bg-[#237C5D]/20 border border-[#4ADE80]/30 text-[#4ADE80] hover:bg-[#237C5D]/30 text-[11px] font-bold cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
                        >
                          {deviceActionKey === `unblock-${bd.device_id}` ? '…' : t('Réactiver', 'Unblock')}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
