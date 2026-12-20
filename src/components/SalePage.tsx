import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Calendar,
  Check,
  Clock,
  Copy,
  Download,
  Globe,
  Lock,
  LogOut,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  User,
  UserCog,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AccountSettingsModal } from './AccountSettingsModal';
import { VendorResellersCard } from './VendorResellersCard';
import { AnnouncementBanner } from './AnnouncementBanner';
import { NetworkSalesCard } from './NetworkSalesCard';
import { EarningsModal, MoneyChip } from './EarningsModal';
import { WhatsAppBotCard } from './WhatsAppBotCard';
import type {
  CodeLookupResult,
  Lang,
  Plan,
  PortalMe,
  ShopCatalog,
  ShopOrder,
} from '../types';

interface SalePageProps {
  portalInfo: PortalMe;
  lang: Lang;
  onToggleLang: () => void;
  onOpenAdmin: () => void;
  onPhonesSaved: () => Promise<void> | void;
  onLoggedOut: () => void;
}

interface ChatMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  plans?: Plan[];
  codes?: ShopOrder[];
  lookup?: { code: string; res: CodeLookupResult };
  whatsappUrl?: string;
}

const EASE = [0.16, 1, 0.3, 1] as const;
const ETA_MS = 5 * 60 * 1000;

function formatQuota(bytes: number | null, lang: Lang): string {
  if (bytes === null || bytes === undefined) return lang === 'en' ? 'Unlimited*' : 'Illimité*';
  const gb = bytes / 1e9;
  const formatted = Number.isInteger(gb)
    ? String(gb)
    : gb.toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR', { maximumFractionDigits: 1 });
  return `${formatted} ${lang === 'en' ? 'GB' : 'Go'}`;
}

function formatDuration(val: number, unit: string, lang: Lang): string {
  if (unit === 'hours') {
    return `${val} ${lang === 'en' ? (val > 1 ? 'hours' : 'hour') : val > 1 ? 'heures' : 'heure'}`;
  }
  return `${val} ${lang === 'en' ? (val > 1 ? 'days' : 'day') : val > 1 ? 'jours' : 'jour'}`;
}

function formatSizeMb(bytes: number, lang: Lang): string {
  const num = Number((bytes / 1e6).toFixed(1)).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR');
  return `${num} ${lang === 'en' ? 'MB' : 'Mo'}`;
}

function formatPrice(fcfa: number): string {
  return fcfa.toLocaleString('fr-FR');
}

function normalizeCameroonPhone(raw: string): string {
  return raw.replace(/\s+/g, '').replace(/^\+/, '');
}

function isValidCameroonPhone(raw: string): boolean {
  const digits = normalizeCameroonPhone(raw);
  return /^(?:(?:00)?237)?6\d{8}$/.test(digits);
}

function translateCodeStatus(status: string | undefined, lang: Lang): string {
  switch (status) {
    case 'active':
      return lang === 'en' ? 'Active' : 'Actif';
    case 'unused':
      return lang === 'en' ? 'Unused' : 'Non utilisé';
    case 'expired':
      return lang === 'en' ? 'Expired' : 'Expiré';
    case 'used_up':
      return lang === 'en' ? 'Used up' : 'Épuisé';
    default:
      return status || '';
  }
}

function getTopupEffectMeta(effect: string | undefined, lang: Lang): {
  label: string;
  desc: string;
  tone: 'emerald' | 'purple' | 'amber' | 'sky';
} {
  switch (effect) {
    case 'stack':
      return {
        label: lang === 'en' ? 'Stack (added)' : 'Cumul (ajouté)',
        desc: lang === 'en' ? 'Adds volume and extends validity from current expiry.' : 'Le volume s’ajoute et la durée prolonge la date actuelle.',
        tone: 'emerald',
      };
    case 'renew':
      return {
        label: lang === 'en' ? 'Renewal' : 'Renouvellement',
        desc: lang === 'en' ? 'Starts a fresh period from today.' : 'Démarre une nouvelle période dès aujourd’hui.',
        tone: 'purple',
      };
    case 'replace':
      return {
        label: lang === 'en' ? 'Replace (Warning)' : 'Remplacement (Attention)',
        desc: lang === 'en'
          ? 'Different plan type: current remaining balance will be replaced.'
          : 'Forfait d’une autre nature : le solde restant actuel sera remplacé.',
        tone: 'amber',
      };
    case 'start':
      return {
        label: lang === 'en' ? 'Start on activation' : 'Activation différée',
        desc: lang === 'en' ? 'Period starts when activated in the app.' : 'Le forfait démarrera lors de la première connexion.',
        tone: 'sky',
      };
    default:
      return {
        label: effect || (lang === 'en' ? 'Recharge' : 'Recharge'),
        desc: '',
        tone: 'purple',
      };
  }
}

function fmtClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function formatCmPhoneDisplay(phone9: string): string {
  const clean = phone9.replace(/\D/g, '');
  if (clean.length !== 9) return phone9;
  return `${clean.slice(0, 3)} ${clean.slice(3, 5)} ${clean.slice(5, 7)} ${clean.slice(7, 9)}`;
}

function detectOperatorFromPhone(raw: string): 'mtn' | 'orange' | null {
  const digits = raw.replace(/\D/g, '').replace(/^(?:00)?237/, '');
  if (/^6(?:5[0-4]|7|8[0-4])/.test(digits)) return 'mtn';
  if (/^6(?:40|5[5-9]|8[5-9]|9)/.test(digits)) return 'orange';
  return null;
}

export function SalePage({ portalInfo, lang, onToggleLang, onOpenAdmin, onPhonesSaved, onLoggedOut }: SalePageProps) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const isAdmin = portalInfo.role === 'admin';
  const isVendor = portalInfo.role === 'vendor';
  const isReseller = portalInfo.role === 'reseller';
  const [showAccountSettings, setShowAccountSettings] = useState(false);
  const [showMyNetwork, setShowMyNetwork] = useState(false);
  const [showBot, setShowBot] = useState(false);
  const [showEarnings, setShowEarnings] = useState(false);
  const hasGains = isReseller && Boolean(portalInfo.gains_enabled);
  const isPromoted = isReseller && Boolean(portalInfo.promoted);
  const needsPhoneSetup = isReseller && Boolean(portalInfo.phones_required);

  const registeredPhones: Array<{ operator: 'mtn' | 'orange'; phone: string; label: string }> = [];
  if (portalInfo.phones?.mtn) {
    registeredPhones.push({ operator: 'mtn', phone: portalInfo.phones.mtn, label: 'MTN Mobile Money' });
  }
  if (portalInfo.phones?.orange) {
    registeredPhones.push({ operator: 'orange', phone: portalInfo.phones.orange, label: 'Orange Money' });
  }

  // First-login payment phone onboarding state (strictly one-time & locked for sub-resellers)
  const [setupMtn, setSetupMtn] = useState('');
  const [setupOrange, setSetupOrange] = useState('');
  const [setupError, setSetupError] = useState('');
  const [savingSetupPhones, setSavingSetupPhones] = useState(false);

  const [catalog, setCatalog] = useState<ShopCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [catalogError, setCatalogError] = useState('');

  // Orders saved for "Mes codes"
  const [orders, setOrders] = useState<ShopOrder[]>([]);
  const [planCategory, setPlanCategory] = useState<'all' | 'unlimited' | 'short' | 'monthly'>('all');

  // Quick top-up flow from "Mes codes" or Assistant Geny
  const [pendingTopupCode, setPendingTopupCode] = useState<string>('');

  // Checkout Modal State
  const [checkoutPlan, setCheckoutPlan] = useState<Plan | null>(null);
  const [purchaseIntent, setPurchaseIntent] = useState<'new' | 'topup'>('new');
  const [paymentMode, setPaymentMode] = useState<'direct' | 'wallet'>('direct');
  const [topupCodeInput, setTopupCodeInput] = useState('');
  const [topupLookup, setTopupLookup] = useState<CodeLookupResult | null>(null);
  const [topupLookupError, setTopupLookupError] = useState('');
  const [checkingTopup, setCheckingTopup] = useState(false);

  const [phone, setPhone] = useState('');
  const [operator, setOperator] = useState<'mtn' | 'orange'>('mtn');
  const [detectedOp, setDetectedOp] = useState<'mtn' | 'orange' | null>(null);
  const [activeOrder, setActiveOrder] = useState<ShopOrder | null>(null);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const submittingRef = useRef(false);
  const lastAutoLookupCodeRef = useRef<string>('');
  const [manualCheckingOrder, setManualCheckingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  // ETA 5-min clock & Notification state for pending payment
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [notifEnabled, setNotifEnabled] = useState<boolean>(() =>
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );
  const [notifDenied, setNotifDenied] = useState<boolean>(() =>
    typeof Notification !== 'undefined' && Notification.permission === 'denied'
  );

  // Background pending order tracker (even if user closes modal)
  const [bgPendingOrder, setBgPendingOrder] = useState<ShopOrder | null>(null);

  // PWA Install State (matching geny.payool.net)
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showIosInstall, setShowIosInstall] = useState(false);
  const isIOS = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true);

  // Modals: Mes codes, Account menu, Assistant Chat Panel
  const [showCodesModal, setShowCodesModal] = useState(false);
  const [codesSearch, setCodesSearch] = useState('');
  const [verifyCodeInput, setVerifyCodeInput] = useState('');
  const [verifyingManualCode, setVerifyingManualCode] = useState(false);
  const [manualCodeLookup, setManualCodeLookup] = useState<{ code: string; res?: CodeLookupResult; error?: string } | null>(null);
  const [lookupByCode, setLookupByCode] = useState<Record<string, CodeLookupResult | { error: string }>>({});
  const [checkingSavedCode, setCheckingSavedCode] = useState<string | null>(null);
  const [copiedSavedCode, setCopiedSavedCode] = useState<string | null>(null);
  const [showAccountMenu, setShowAccountMenu] = useState(false);

  // Assistant Geny Chat Drawer (matching geny.payool.net #chatFab + #chatPanel)
  const [showChat, setShowChat] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  async function loadCatalogAndOrders(forceRefresh = false) {
    if (forceRefresh) setRefreshing(true);
    setCatalogError('');
    try {
      const [catRes, ordRes] = await Promise.all([
        fetch(`/api/shop/catalog${forceRefresh ? '?refresh=1' : ''}`, {
          headers: { Accept: 'application/json' },
        }),
        fetch('/api/shop/orders', { headers: { Accept: 'application/json' } }),
      ]);
      if (catRes.status === 401 || ordRes.status === 401) {
        onLoggedOut();
        return;
      }
      const catJson = await catRes.json().catch(() => ({}));
      if (catRes.ok) {
        setCatalog(catJson);
      } else {
        setCatalogError(catJson.error || t('Impossible de charger les forfaits.', 'Unable to load plans.'));
      }
      if (ordRes.ok) {
        const ordJson = await ordRes.json().catch(() => ({}));
        const list: ShopOrder[] = ordJson.orders || [];
        setOrders(list);
        const latestPending = list.find((o) => o.status === 'pending');
        setBgPendingOrder((prev) => {
          if (latestPending) return latestPending;
          if (prev) {
            const synced = list.find((o) => o.order_ref === prev.order_ref);
            if (synced && synced.status !== 'pending') return null;
          }
          return prev;
        });
      }
    } catch {
      setCatalogError(t('Connexion interrompue.', 'Connection interrupted.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadCatalogAndOrders(false);
  }, []);

  // PWA install prompt listener
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  // Close top-most modal/drawer on Escape key
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (checkoutPlan) closeCheckout();
      else if (showCodesModal) setShowCodesModal(false);
      else if (showAccountMenu) setShowAccountMenu(false);
      else if (showIosInstall) setShowIosInstall(false);
      else if (showChat) setShowChat(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [checkoutPlan, showCodesModal, showAccountMenu, showIosInstall, showChat, activeOrder]);

  // Live 1s ETA clock when waiting for payment approval
  useEffect(() => {
    if (!activeOrder || activeOrder.status !== 'pending') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeOrder?.order_ref, activeOrder?.status]);

  // Scroll chat to bottom
  useEffect(() => {
    if (showChat) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, showChat]);

  function fireCodeNotification(order: ShopOrder) {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && order.code) {
      try {
        new Notification('Netpass · Code prêt !', {
          body: `${order.plan_name} : ${order.code}`,
          icon: '/netpass-192.png',
        });
      } catch {
        // ignore if unsupported in frame
      }
    }
  }

  // Official Geny Polling Cadence:
  // - 5s for the first 2 minutes, 30s afterward while pending
  // - 45s on failed/expired (supports late Mobile Money confirmations)
  // - Automatically stops after 45 min (2700s) or on succeeded/refunded
  const trackedOrder = activeOrder || bgPendingOrder;
  useEffect(() => {
    if (!trackedOrder || !trackedOrder.order_ref) return;
    if (trackedOrder.status === 'succeeded' || trackedOrder.status === 'refunded') return;

    const getDelayMs = (status: string, createdAt?: number) => {
      if (status === 'failed' || status === 'expired') return 45_000;
      const ageSec = Date.now() / 1000 - (createdAt || Date.now() / 1000);
      return ageSec < 120 ? 5_000 : 30_000;
    };

    let cancelled = false;
    let timerId: number | undefined;

    const poll = async () => {
      const ageSec = Date.now() / 1000 - (trackedOrder.created_at || Date.now() / 1000);
      if (ageSec > 2700) {
        if (!cancelled && bgPendingOrder && bgPendingOrder.order_ref === trackedOrder.order_ref) {
          setBgPendingOrder(null);
        }
        return;
      }

      let nextStatus = trackedOrder.status;
      try {
        const res = await fetch(`/api/shop/orders/${encodeURIComponent(trackedOrder.order_ref)}`, {
          headers: {
            Accept: 'application/json',
            ...(trackedOrder.order_token ? { 'X-Order-Token': trackedOrder.order_token } : {}),
          },
        });
        if (res.status === 401) {
          if (!cancelled) onLoggedOut();
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as ShopOrder;
          nextStatus = data.status;
          if (!cancelled) {
            if (activeOrder && activeOrder.order_ref === data.order_ref) {
              setActiveOrder((prev) => (prev ? { ...prev, ...data } : data));
            }
            if (bgPendingOrder && bgPendingOrder.order_ref === data.order_ref) {
              setBgPendingOrder(data.status === 'pending' ? { ...bgPendingOrder, ...data } : null);
            }
            if (data.status === 'succeeded' && data.code) {
              fireCodeNotification(data);
              setOrders((prev) => {
                const exists = prev.some((o) => o.order_ref === data.order_ref);
                return exists
                  ? prev.map((o) => (o.order_ref === data.order_ref ? { ...o, ...data } : o))
                  : [data, ...prev];
              });
              return;
            }
            if (data.status === 'refunded') {
              return;
            }
          }
        }
      } catch {
        // Retry on next tick
      }

      if (!cancelled) {
        timerId = window.setTimeout(poll, getDelayMs(nextStatus, trackedOrder.created_at));
      }
    };

    const initialAge = Date.now() / 1000 - (trackedOrder.created_at || Date.now() / 1000);
    if (initialAge <= 2700) {
      timerId = window.setTimeout(poll, getDelayMs(trackedOrder.status, trackedOrder.created_at));
    }

    return () => {
      cancelled = true;
      if (timerId) window.clearTimeout(timerId);
    };
  }, [trackedOrder?.order_ref, trackedOrder?.status]);

  function openCheckout(plan: Plan, forcedTopupCode?: string) {
    const isFree = Boolean(plan.free) || plan.price_fcfa === 0;
    const prefillCode = !isFree ? (forcedTopupCode || pendingTopupCode) : '';
    setCheckoutPlan(plan);
    setPurchaseIntent(prefillCode ? 'topup' : 'new');
    setPaymentMode(catalog?.direct_enabled === false && catalog?.wallet_enabled ? 'wallet' : 'direct');
    setTopupCodeInput(prefillCode);
    setTopupLookup(null);
    setTopupLookupError('');
    if (isReseller && registeredPhones.length > 0 && !isFree) {
      setPhone(registeredPhones[0].phone);
      setOperator(registeredPhones[0].operator);
      setDetectedOp(registeredPhones[0].operator);
    } else {
      setPhone('');
      setOperator('mtn');
      setDetectedOp(null);
    }
    setActiveOrder(null);
    setCheckoutError('');
    setOtpCode('');
    setCopiedCode(false);
    lastAutoLookupCodeRef.current = '';
    if (prefillCode) {
      setPendingTopupCode('');
    }
  }

  function closeCheckout() {
    if (activeOrder && activeOrder.status === 'pending') {
      setBgPendingOrder(activeOrder);
    }
    setActiveOrder(null);
    setCheckoutPlan(null);
    setCheckoutError('');
  }

  function formatOrderApiError(status: number, data: any, fallbackFr: string, fallbackEn: string): string {
    const code = data?.code;
    if (status === 429 || code === 'rate_limited' || code === 'daily_cap_reached') {
      return t(
        'Trop de tentatives ou plafond journalier atteint. Patientez quelques instants puis réessayez.',
        'Too many attempts or daily cap reached. Wait a moment and retry.'
      );
    }
    if (status === 503 || code === 'operator_unavailable' || code === 'payment_unavailable') {
      return t(
        'L’opérateur Mobile Money est momentanément indisponible. Aucun montant n’a été débité, réessayez dans 1 minute.',
        'Mobile Money operator temporarily unavailable. Nothing was charged, try again in 1 minute.'
      );
    }
    if (status === 504 || code === 'upstream_timeout') {
      return t(
        'Délai dépassé avec l’opérateur. Actualisez vos codes ou patientez avant de réessayer.',
        'Operator timed out. Check your orders or wait a moment before retrying.'
      );
    }
    if (code === 'phones_required') {
      onPhonesSaved();
      return data?.error || t('Enregistrez d’abord vos numéros de paiement.', 'Register your payment numbers first.');
    }
    return data?.error || t(fallbackFr, fallbackEn);
  }

  function resumePendingOrder(ord: ShopOrder) {
    const matchedPlan = (catalog?.plans || []).find((p) => p.id === ord.plan_id) || {
      id: ord.plan_id,
      name: ord.plan_name,
      quota_bytes: null,
      duration_value: 1,
      duration_unit: 'days',
      price_fcfa: ord.customer_price,
      public_price: ord.customer_price,
      customer_price: null,
      modes: ['direct'],
    };
    setCheckoutPlan(matchedPlan);
    setActiveOrder(ord);
    setCheckoutError('');
    setOtpCode('');
    setCopiedCode(false);
  }

  function handlePhoneInput(val: string) {
    setPhone(val);
    if (checkoutError) setCheckoutError('');
    const detected = detectOperatorFromPhone(val);
    if (detected) {
      setOperator(detected);
      setDetectedOp(detected);
    } else {
      setDetectedOp(null);
    }
  }

  async function performTopupLookup(rawCode: string) {
    const clean = rawCode.trim().replace(/^geny-/i, 'GENY-');
    if (!clean) return;
    setCheckingTopup(true);
    setTopupLookup(null);
    setTopupLookupError('');
    try {
      const res = await fetch('/api/shop/codes/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ code: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTopupLookupError(data.error || t('Code non rechargeable.', 'Code not rechargeable.'));
      } else {
        setTopupLookup(data);
      }
    } catch {
      setTopupLookupError(t('Erreur réseau.', 'Network error.'));
    } finally {
      setCheckingTopup(false);
    }
  }

  async function handleCheckTopupCode() {
    await performTopupLookup(topupCodeInput);
  }

  useEffect(() => {
    if (!checkoutPlan || purchaseIntent !== 'topup' || activeOrder) return;
    const clean = topupCodeInput.trim().replace(/^geny-/i, 'GENY-');
    if (!/^GENY-[A-Za-z0-9_-]{8,}$/i.test(clean)) return;
    if (topupLookup || topupLookupError || checkingTopup) return;
    if (lastAutoLookupCodeRef.current === clean) return;
    lastAutoLookupCodeRef.current = clean;
    void performTopupLookup(clean);
  }, [checkoutPlan?.id, purchaseIntent, activeOrder, topupCodeInput, topupLookup, topupLookupError, checkingTopup]);

  // Free Trial Order (Pass Test): NO Mobile Money / phone payment info required
  async function handleClaimFreeTrial() {
    if (!checkoutPlan || submittingRef.current) return;
    submittingRef.current = true;
    setCheckoutError('');
    setSubmittingOrder(true);
    try {
      const res = await fetch('/api/shop/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          plan_id: checkoutPlan.id,
          mode: 'direct',
        }),
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCheckoutError(formatOrderApiError(res.status, data, 'Impossible d’obtenir le code gratuit.', 'Unable to claim free code.'));
        return;
      }
      setActiveOrder(data);
      if (data.status === 'pending') {
        setBgPendingOrder(data);
      } else if (data.status === 'succeeded' && data.code) {
        setBgPendingOrder(null);
        setOrders((prev) => [data, ...prev.filter((o) => o.order_ref !== data.order_ref)]);
      }
    } catch {
      setCheckoutError(t('Erreur réseau. Réessayez.', 'Network error. Please retry.'));
    } finally {
      submittingRef.current = false;
      setSubmittingOrder(false);
    }
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!checkoutPlan || submittingRef.current) return;
    const isFree = Boolean(checkoutPlan.free) || checkoutPlan.price_fcfa === 0;
    if (isFree) {
      await handleClaimFreeTrial();
      return;
    }

    setCheckoutError('');

    if (paymentMode === 'direct' && !isValidCameroonPhone(phone)) {
      setCheckoutError(
        t(
          'Entrez un numéro camerounais valide à 9 chiffres commençant par 6 (ex: 670000000).',
          'Enter a valid 9-digit Cameroon number starting with 6 (e.g. 670000000).'
        )
      );
      return;
    }

    if (purchaseIntent === 'topup' && !topupCodeInput.trim()) {
      setCheckoutError(t('Indiquez le code à recharger.', 'Enter the code to top up.'));
      return;
    }

    submittingRef.current = true;
    setSubmittingOrder(true);

    try {
      const cleanPhone = normalizeCameroonPhone(phone);
      const bodyPayload: any = {
        plan_id: checkoutPlan.id,
        mode: paymentMode,
        customer: {
          ...(cleanPhone ? { phone: cleanPhone } : {}),
          ...(paymentMode === 'direct' ? { operator } : {}),
        },
      };
      if (paymentMode === 'direct' && checkoutPlan.price_fcfa > 0) {
        bodyPayload.customer_price = checkoutPlan.price_fcfa;
      }
      if (purchaseIntent === 'topup' && topupCodeInput.trim()) {
        bodyPayload.topup_code = topupCodeInput.trim().replace(/^geny-/i, 'GENY-');
      }

      const res = await fetch('/api/shop/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));

      if (res.status === 402 && data.code === 'payment_refused' && data.order) {
        setActiveOrder(data.order);
        return;
      }

      if (!res.ok) {
        setCheckoutError(formatOrderApiError(res.status, data, 'Échec de la création de commande.', 'Order creation failed.'));
        return;
      }

      setActiveOrder(data);
      if (data.status === 'pending') {
        setBgPendingOrder(data);
      } else if (data.status === 'succeeded' && data.code) {
        setBgPendingOrder(null);
        setOrders((prev) => [data, ...prev.filter((o) => o.order_ref !== data.order_ref)]);
      }
    } catch {
      setCheckoutError(t('Erreur réseau. Réessayez.', 'Network error. Please retry.'));
    } finally {
      submittingRef.current = false;
      setSubmittingOrder(false);
    }
  }

  async function handleRefreshActiveOrder() {
    if (!activeOrder?.order_ref || manualCheckingOrder) return;
    setManualCheckingOrder(true);
    setCheckoutError('');
    try {
      const res = await fetch(`/api/shop/orders/${encodeURIComponent(activeOrder.order_ref)}`, {
        headers: {
          Accept: 'application/json',
          ...(activeOrder.order_token ? { 'X-Order-Token': activeOrder.order_token } : {}),
        },
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const ord = data as ShopOrder;
        setActiveOrder((prev) => (prev ? { ...prev, ...ord } : ord));
        if (ord.status !== 'pending') {
          setBgPendingOrder((prev) => (prev?.order_ref === ord.order_ref ? null : prev));
        }
        if (ord.status === 'succeeded' && ord.code) {
          setBgPendingOrder(null);
          fireCodeNotification(ord);
          setOrders((prev) => {
            const exists = prev.some((o) => o.order_ref === ord.order_ref);
            return exists
              ? prev.map((o) => (o.order_ref === ord.order_ref ? { ...o, ...ord } : o))
              : [ord, ...prev];
          });
        }
      } else if (res.status !== 429) {
        setCheckoutError(data.error || t('Impossible de vérifier le statut pour le moment.', 'Unable to check status right now.'));
      }
    } catch {
      setCheckoutError(t('Erreur réseau lors de la vérification.', 'Network error while checking status.'));
    } finally {
      setManualCheckingOrder(false);
    }
  }

  async function handleSubmitOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOrder || !otpCode.trim() || submittingRef.current) return;
    submittingRef.current = true;
    setCheckoutError('');
    setSubmittingOrder(true);
    try {
      const res = await fetch(`/api/shop/orders/${encodeURIComponent(activeOrder.order_ref)}/otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(activeOrder.order_token ? { 'X-Order-Token': activeOrder.order_token } : {}),
        },
        body: JSON.stringify({ otp: otpCode.trim() }),
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCheckoutError(formatOrderApiError(res.status, data, 'Code de confirmation refusé.', 'Confirmation code refused.'));
        return;
      }
      setActiveOrder(data);
      if (data.status === 'succeeded' && data.code) {
        setBgPendingOrder(null);
        fireCodeNotification(data);
        setOrders((prev) => [data, ...prev.filter((o) => o.order_ref !== data.order_ref)]);
      }
    } catch {
      setCheckoutError(t('Erreur réseau.', 'Network error.'));
    } finally {
      submittingRef.current = false;
      setSubmittingOrder(false);
    }
  }

  async function handleEnableNotifications() {
    if (typeof Notification === 'undefined') return;
    try {
      const perm = await Notification.requestPermission();
      setNotifEnabled(perm === 'granted');
      setNotifDenied(perm === 'denied');
    } catch {
      // ignore
    }
  }

  async function handleCheckSavedCode(code: string) {
    setCheckingSavedCode(code);
    try {
      const res = await fetch('/api/shop/codes/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await res.json().catch(() => ({}));
      setLookupByCode((prev) => ({
        ...prev,
        [code]: res.ok ? data : { error: data.error || t('Non rechargeable', 'Not rechargeable') },
      }));
    } catch {
      setLookupByCode((prev) => ({ ...prev, [code]: { error: t('Erreur réseau', 'Network error') } }));
    } finally {
      setCheckingSavedCode(null);
    }
  }

  async function handleVerifyManualCode(e: React.FormEvent) {
    e.preventDefault();
    const clean = verifyCodeInput.trim().replace(/^geny-/i, 'GENY-');
    if (!clean) return;
    setVerifyingManualCode(true);
    setManualCodeLookup(null);
    try {
      const res = await fetch('/api/shop/codes/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ code: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setManualCodeLookup({ code: clean, error: data.error || t('Code introuvable ou non rechargeable.', 'Code not found or not rechargeable.') });
      } else {
        setManualCodeLookup({ code: clean, res: data });
      }
    } catch {
      setManualCodeLookup({ code: clean, error: t('Erreur réseau.', 'Network error.') });
    } finally {
      setVerifyingManualCode(false);
    }
  }

  function copyCheckoutCode(val: string) {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 2000);
  }

  function copySavedCode(val: string) {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedSavedCode(val);
    window.setTimeout(() => setCopiedSavedCode((curr) => (curr === val ? null : curr)), 2000);
  }

  async function handleInstallClick() {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice.catch(() => {});
      setDeferredPrompt(null);
    } else if (isIOS && !isStandalone) {
      setShowIosInstall(true);
    }
  }

  async function handleSaveSetupPhones(e: React.FormEvent) {
    e.preventDefault();
    if (savingSetupPhones) return;
    setSetupError('');
    const mtnRaw = setupMtn.trim();
    const orangeRaw = setupOrange.trim();
    if (!mtnRaw && !orangeRaw) {
      setSetupError(
        t(
          'Indiquez au moins un numéro Mobile Money (Orange Money ou MTN MoMo).',
          'Enter at least one Mobile Money number (Orange Money or MTN MoMo).'
        )
      );
      return;
    }
    if (orangeRaw && !isValidCameroonPhone(orangeRaw)) {
      setSetupError(
        t(
          'Le numéro Orange Money doit comporter 9 chiffres commençant par 6 (ex: 690000000).',
          'Orange Money number must have 9 digits starting with 6.'
        )
      );
      return;
    }
    if (mtnRaw && !isValidCameroonPhone(mtnRaw)) {
      setSetupError(
        t(
          'Le numéro MTN Mobile Money doit comporter 9 chiffres commençant par 6 (ex: 670000000).',
          'MTN Mobile Money number must have 9 digits starting with 6.'
        )
      );
      return;
    }

    setSavingSetupPhones(true);
    try {
      const res = await fetch('/api/v1/portal/phones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          mtn: mtnRaw,
          orange: orangeRaw,
        }),
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSetupError(data.error || t('Impossible d’enregistrer vos numéros.', 'Unable to save numbers.'));
        return;
      }
      setSetupMtn('');
      setSetupOrange('');
      await onPhonesSaved();
    } catch {
      setSetupError(t('Erreur réseau. Réessayez.', 'Network error. Please retry.'));
    } finally {
      setSavingSetupPhones(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/v1/portal/logout', { method: 'POST' }).catch(() => {});
    onLoggedOut();
  }

  // Interactive Assistant Geny (matching geny.payool.net Page 2 Chat drawer)
  function initChatWelcome() {
    setChatMessages([
      {
        id: 'welcome',
        sender: 'bot',
        text: t(
          'Bonjour ! Je peux afficher les forfaits, vérifier/recharger un code, ou retrouver vos codes générés.',
          'Hello! I can show plans, check/recharge a code, or list your generated codes.'
        ),
      },
    ]);
  }

  function openChatDrawer() {
    setShowChat(true);
    if (chatMessages.length === 0) initChatWelcome();
  }

  function pushBotMessage(msg: Omit<ChatMessage, 'id' | 'sender'>) {
    setChatMessages((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, sender: 'bot', ...msg },
    ]);
  }

  async function runChatCommand(rawInput: string) {
    const txt = rawInput.trim();
    if (!txt) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: txt,
    };
    setChatMessages((prev) => [...prev, userMsg]);
    const lower = txt.toLowerCase();

    if (lower === 'plans' || /forfait|prix|tarif|plan|buy|acheter|gratuit|test/.test(lower)) {
      pushBotMessage({
        text: t('Voici les forfaits disponibles en direct. Touchez un forfait pour obtenir ou payer :', 'Here are the live plans. Tap one to claim or pay:'),
        plans: catalog?.plans || [],
      });
      return;
    }

    if (lower === 'codes' || /mes codes|my codes|historique/.test(lower)) {
      pushBotMessage({
        text:
          succeededCodes.length > 0
            ? t(`Vous avez ${succeededCodes.length} code(s) récent(s) :`, `You have ${succeededCodes.length} recent code(s):`)
            : t('Aucun code généré pour le moment.', 'No codes generated yet.'),
        codes: succeededCodes.slice(0, 8),
      });
      return;
    }

    if (lower === 'topup' || /^recharger$/.test(lower)) {
      pushBotMessage({
        text: t(
          'Collez votre code ici pour vérifier son solde restant et le recharger, ou cliquez sur « Recharger » dans Mes codes.',
          'Paste your code here to check its remaining balance and top it up.'
        ),
      });
      return;
    }

    if (lower === 'help' || /aide|help|comment|ussd|mtn|orange|install/.test(lower)) {
      pushBotMessage({
        text: t(
          '• Pass Test (Gratuit) : cliquez Obtenir, aucun paiement requis.\n• Forfait payant : saisissez le numéro +237 et validez la demande USSD (*126# sur MTN MoMo, #150# sur Orange Money).\n• Ensuite, copiez le code et collez-le dans l’application Android ou Windows.',
          '• Free Trial: tap Get, no payment info required.\n• Paid plan: enter the +237 number and confirm USSD (*126# MTN MoMo, #150# Orange Money).\n• Copy the code into the Android or Windows app.'
        ),
        whatsappUrl: 'https://whatsapp.com/channel/0029VbDHCLBATRSfzRtsWV3D',
      });
      return;
    }

    // Check if user pasted a GENY-... code (case-sensitive!)
    const codeMatch = txt.match(/GENY-[A-Za-z0-9_-]+/i);
    if (codeMatch) {
      const code = codeMatch[0].replace(/^geny-/i, 'GENY-');
      try {
        const res = await fetch('/api/shop/codes/lookup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ code }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          pushBotMessage({ text: data.error || t('Code inconnu ou non rechargeable.', 'Unknown or non-rechargeable code.') });
        } else {
          pushBotMessage({
            text: t(`État du code ${code} :`, `Status for ${code}:`),
            lookup: { code, res: data },
          });
        }
      } catch {
        pushBotMessage({ text: t('Erreur réseau lors de la vérification du code.', 'Network error while checking code.') });
      }
      return;
    }

    pushBotMessage({
      text: t(
        'Utilisez les boutons rapides ci-dessous (Forfaits, Recharger, Mes codes, Aide) ou collez un code à vérifier.',
        'Use the quick buttons below (Plans, Recharge, My codes, Help) or paste a code to check.'
      ),
    });
  }

  const succeededCodes = orders.filter((o) => o.status === 'succeeded' && o.code);
  const filteredCodes = succeededCodes.filter((o) => {
    const q = codesSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (o.code || '').toLowerCase().includes(q) ||
      (o.plan_name || '').toLowerCase().includes(q) ||
      (o.customer?.phone || '').includes(q)
    );
  });

  const androidApp = catalog?.apps?.android || portalInfo.apps?.android;
  const windowsApp = catalog?.apps?.windows || portalInfo.apps?.windows;
  const linuxApp = catalog?.apps?.linux || portalInfo.apps?.linux;
  const guideDoc = catalog?.guide || portalInfo.guide;

  const isFreeSelected = Boolean(checkoutPlan && (checkoutPlan.free || checkoutPlan.price_fcfa === 0));
  const checkoutStep = !activeOrder ? 1 : activeOrder.status === 'succeeded' ? 3 : 2;
  const elapsedMs = activeOrder?.created_at ? Math.max(0, nowMs - activeOrder.created_at * 1000) : 0;
  const isEtaLate = elapsedMs > ETA_MS;

  const canShowInstallBtn = Boolean(deferredPrompt) || (isIOS && !isStandalone);

  return (
    <div className="min-h-screen bg-[#041313] text-[#E9F9F8] font-sans pb-[148px] relative overflow-x-hidden">
      {/* Subtle dark purple atmospheric glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-32 left-1/2 -translate-x-1/2 w-[560px] h-[300px] rounded-full bg-[#137C7C]/12 blur-[110px]"
      />

      {/* Top Bar matching geny.payool.net Page 2 */}
      <header className="sticky top-0 z-40 bg-[#041313]/90 backdrop-blur-md border-b border-[#012929]">
        <div className="max-w-[780px] mx-auto px-4 h-[60px] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[10px] bg-white flex items-center justify-center overflow-hidden shrink-0 shadow-[0_2px_10px_rgba(19,124,124,0.2)]">
              <img src="/netpass-logo.png" alt="Netpass" referrerPolicy="no-referrer" className="w-[84%] h-[84%] object-contain" />
            </div>
            <span className="font-display font-bold text-[18px] tracking-tight">Netpass</span>
            <motion.button
              whileTap={{ scale: 0.94 }}
              type="button"
              onClick={() => setShowAccountMenu(true)}
              aria-label={t('Compte', 'Account')}
              className="w-9 h-9 rounded-full bg-[#032020] border border-[#0B3333] hover:border-[#0D9495] flex items-center justify-center text-[#09CECF] cursor-pointer transition-colors"
            >
              <User className="w-4 h-4" />
            </motion.button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canShowInstallBtn && (
              <motion.button
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={handleInstallClick}
                className="h-9 px-3 rounded-full bg-[#033030] border border-[#137C7C]/40 hover:border-[#0D9495] text-[12.5px] font-semibold text-[#8EE2E1] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('Installer l’app', 'Install app')}</span>
                <span className="sm:hidden">{t('Installer', 'Install')}</span>
              </motion.button>
            )}

            <motion.button
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={() => setShowCodesModal(true)}
              className="h-9 px-3 rounded-full bg-[#032020] border border-[#0B3333] hover:border-[#0D9495] text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              <Calendar className="w-3.5 h-3.5 text-[#9FC0C0]" />
              <span>{t('Mes codes', 'My codes')}</span>
              <span className="px-1.5 py-0.2 rounded-full bg-[#137C7C] text-white text-[11px] font-bold font-mono tabular-nums leading-tight">
                {succeededCodes.length}
              </span>
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.92 }}
              type="button"
              onClick={() => loadCatalogAndOrders(true)}
              aria-label={t('Actualiser', 'Refresh')}
              className="w-9 h-9 rounded-full bg-[#032020] border border-[#0B3333] hover:border-[#0D9495] flex items-center justify-center text-[#9FC0C0] hover:text-white cursor-pointer transition-colors shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#19C7C8]' : ''}`} />
            </motion.button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 max-w-[780px] mx-auto px-4 pt-6 space-y-5">
        {isReseller && <AnnouncementBanner lang={lang} />}
        {hasGains && <MoneyChip lang={lang} refreshKey={showEarnings ? 1 : 0} onOpen={() => setShowEarnings(true)} />}
        {/* Hero */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: EASE }}
          className="space-y-2"
        >
          <h1 className="font-display text-[36px] sm:text-[42px] font-extrabold leading-[1.06] tracking-[-0.02em]">
            {t('Votre pass internet.', 'Your internet pass.')}
            <br />
            {t('En ', 'With ')}
            <span className="font-serif italic text-[#FF6B6B]">Mobile Money</span>.
          </h1>
          <p className="text-[14.5px] text-[#9FC0C0] leading-[1.45] max-w-[540px]">
            {t(
              'Un forfait simple, activé en un geste, sur votre téléphone Android ou votre ordinateur Windows.',
              'A simple plan, activated in one tap, on your Android phone or Windows computer.'
            )}
          </p>
        </motion.div>

        {/* Active Pending Payment Resume Banner (if modal was closed while awaiting MoMo approval) */}
        <AnimatePresence>
          {bgPendingOrder && bgPendingOrder.status === 'pending' && !checkoutPlan && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="p-3.5 rounded-2xl bg-[#032020] border border-[#137C7C] flex items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <RefreshCw className="w-4 h-4 text-[#19C7C8] animate-spin shrink-0" />
                <div className="min-w-0">
                  <div className="font-bold text-white truncate">
                    {t('Paiement en cours :', 'Payment in progress:')} {bgPendingOrder.plan_name}
                  </div>
                  <div className="text-[#9FC0C0] truncate">
                    {bgPendingOrder.customer?.phone || bgPendingOrder.reference}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => resumePendingOrder(bgPendingOrder)}
                className="px-3 py-1.5 rounded-xl bg-[#137C7C] text-white font-bold cursor-pointer shrink-0 whitespace-nowrap"
              >
                {t('Suivre', 'View')}
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Payment Mode Warning if completely disabled */}
        {catalog && !catalog.direct_enabled && !catalog.wallet_enabled && (
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/30 text-amber-200 text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
            <span>
              {t(
                'Le paiement en ligne est momentanément désactivé pour ce compte.',
                'Online payment is currently disabled for this account.'
              )}
            </span>
          </div>
        )}

        {/* Active top-up target banner */}
        <AnimatePresence>
          {pendingTopupCode && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="p-3.5 rounded-2xl bg-[#137C7C]/20 border border-[#159595] flex items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Zap className="w-4 h-4 text-[#19C7C8] shrink-0" />
                <span className="truncate">
                  {t('Rechargement du code', 'Topping up code')}{' '}
                  <b className="font-mono text-[#19C7C8]">{pendingTopupCode}</b> ·{' '}
                  {t('Choisissez un forfait ci-dessous.', 'Pick a plan below.')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPendingTopupCode('')}
                className="px-2.5 py-1 rounded-lg bg-[#041313] text-[#9FC0C0] hover:text-white cursor-pointer shrink-0"
              >
                {t('Annuler', 'Cancel')}
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Section: Nos forfaits */}
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-end justify-between gap-2.5">
            <div className="space-y-1">
              <h2 className="font-display text-[19px] font-bold tracking-tight">
                {t('Nos forfaits', 'Our plans')}
              </h2>
              <p className="text-[12.5px] text-[#9FC0C0] leading-[1.4]">
                * {t(
                  'Forfaits illimités · Usage raisonnable : 30 Go/jour à pleine vitesse, puis 2 Mbit/s jusqu’à minuit',
                  'Unlimited plans · Fair use: 30 GB/day at full speed, then 2 Mbps until midnight'
                )}
              </p>
            </div>
          </div>

          {!loading && (catalog?.plans?.length || 0) > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {(
                [
                  { id: 'all', label: t('Tous', 'All') },
                  { id: 'short', label: t('Court terme', 'Short term') },
                  { id: 'monthly', label: t('Mensuels', 'Monthly') },
                  { id: 'unlimited', label: t('Illimités*', 'Unlimited*') },
                ] as const
              ).map((tab) => {
                const active = planCategory === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPlanCategory(tab.id)}
                    className={`relative px-3.5 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 border ${
                      active
                        ? 'text-white border-[#159595]'
                        : 'bg-[#061B1B] text-[#9FC0C0] border-[#052F2F] hover:text-white hover:border-[#004141]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="salePlanCategoryBg"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-full bg-gradient-to-r from-[#159595] to-[#047272] -z-0"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {catalogError && (
            <div className="p-4 rounded-2xl bg-[#D92D20]/15 border border-[#FF6B6B]/30 text-[#FF8A8A] text-xs flex items-center justify-between gap-3">
              <span>{catalogError}</span>
              <button
                type="button"
                onClick={() => loadCatalogAndOrders(true)}
                className="px-3 py-1.5 rounded-lg bg-[#041313] text-white font-semibold cursor-pointer shrink-0"
              >
                {t('Réessayer', 'Retry')}
              </button>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 pt-1">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-[118px] rounded-[20px] border border-[#052F2F] geny-skeleton" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 pt-1">
              {(catalog?.plans || [])
                .filter((p) => {
                  if (planCategory === 'all') return true;
                  if (planCategory === 'unlimited') return p.quota_bytes === null;
                  if (planCategory === 'monthly') return p.duration_unit === 'days' && p.duration_value >= 14;
                  return p.duration_unit === 'hours' || (p.duration_unit === 'days' && p.duration_value < 14);
                })
                .map((plan, idx) => {
                  const isFree = Boolean(plan.free) || plan.price_fcfa === 0;
                  const isUnlimited = plan.quota_bytes === null;
                  const subtitle = [
                    formatQuota(plan.quota_bytes, lang),
                    `${formatDuration(plan.duration_value, plan.duration_unit, lang)}${plan.window ? ` (${plan.window})` : ''}`,
                  ].join(' · ');

                  return (
                    <motion.article
                      key={plan.id}
                      layout="position"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.28, ease: EASE, delay: Math.min(idx * 0.025, 0.24) }}
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.985 }}
                      onClick={() => openCheckout(plan)}
                      className={`group relative rounded-[20px] p-3.5 sm:p-4 bg-[#061B1B] flex flex-col justify-between gap-4 cursor-pointer transition-[border-color,background-color,box-shadow] hover:border-[#0D9495] hover:bg-[#042121] hover:shadow-[0_12px_28px_rgba(19,124,124,0.16)] ${
                        plan.featured
                          ? 'border-[1.5px] border-[#12ACAC] shadow-[0_0_0_1px_rgba(18,172,172,0.22),0_10px_28px_rgba(19,124,124,0.14)]'
                          : 'border border-[#052F2F]'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display font-bold text-[14.5px] sm:text-[15.5px] leading-snug text-[#E9F9F8]">
                            {plan.name}
                          </h3>
                          {plan.featured && (
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#5BD6D6] shrink-0 pt-0.5">
                              ★ {t('Populaire', 'Popular')}
                            </span>
                          )}
                        </div>
                        <p className="text-[12px] sm:text-[12.5px] text-[#19BDBD] font-medium leading-tight">
                          {subtitle}
                        </p>
                        {isUnlimited && plan.device_limit && (
                          <p className="text-[11px] text-[#9FC0C0]">
                            {plan.device_limit} {t('appareils', 'devices')}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-1.5 pt-1">
                        <div className="min-w-0">
                          {isFree ? (
                            <span className="font-display font-extrabold text-[17px] sm:text-[19px] text-[#4ADE80]">
                              {t('Gratuit', 'Free')}
                            </span>
                          ) : (
                            <div className="flex items-baseline gap-1">
                              <span className="font-display font-extrabold text-[17px] sm:text-[19px] tabular-nums text-[#E9F9F8]">
                                {formatPrice(plan.price_fcfa)}
                              </span>
                              <span className="text-[10.5px] font-bold text-[#9FC0C0]">FCFA</span>
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openCheckout(plan);
                          }}
                          className="rounded-full bg-[#002929] group-hover:bg-[#013838] border border-[#004141] group-hover:border-[#159595]/60 px-3 py-1.5 text-[11.5px] sm:text-[12px] font-semibold text-[#E9F9F8] inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <span>{isFree ? t('Obtenir', 'Get') : t('Acheter', 'Buy')}</span>
                          <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">→</span>
                        </button>
                      </div>
                    </motion.article>
                  );
                })}
            </div>
          )}
        </section>
      </main>

      {/* Bottom Sticky Download Bar matching screenshots */}
      <div className="fixed bottom-0 inset-x-0 z-30 bg-[#041313]/95 backdrop-blur-md border-t border-[#012929] px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
        <div className="max-w-[780px] mx-auto space-y-2.5">
          <motion.a
            whileTap={{ scale: 0.99 }}
            href={androidApp?.url || '/api/v1/app/android2.apk'}
            download="Netpass.apk"
            className="w-full h-[52px] rounded-2xl bg-gradient-to-r from-[#159595] to-[#047272] hover:brightness-105 text-white px-4 flex items-center justify-center gap-3 shadow-[0_8px_24px_rgba(4,114,114,0.35)] transition-[filter]"
          >
            <span className="w-8 h-8 rounded-lg bg-white flex items-center justify-center shrink-0">
              <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
                <path
                  fill="#3DDC84"
                  d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85a.64.64 0 0 0-.83.22l-1.88 3.24a11.43 11.43 0 0 0-8.94 0L5.65 5.67a.64.64 0 0 0-.87-.2c-.28.18-.37.54-.22.83L6.4 9.48A10.78 10.78 0 0 0 1 18h22a10.78 10.78 0 0 0-5.4-8.52M7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5m10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5"
                />
              </svg>
            </span>
            <div className="text-left leading-tight">
              <div className="font-display font-bold text-[14.5px]">{t('Télécharger pour Android', 'Download for Android')}</div>
              <div className="text-[11.5px] text-white/80 tabular-nums">
                {androidApp?.size ? formatSizeMb(androidApp.size, lang) : t('Nouvelle version', 'New version')}
              </div>
            </div>
          </motion.a>

          <div className="flex items-center justify-center gap-5 text-[13px] font-semibold text-[#9FC0C0]">
            <a
              href={windowsApp?.url || '/api/v1/app/windows2.exe'}
              download="Netpass.exe"
              className="hover:text-white transition-colors py-0.5"
            >
              {t('Version Windows', 'Windows version')}
            </a>
            <a
              href={linuxApp?.url || '/api/v1/app/linux-amd64.deb'}
              download="Netpass-linux-amd64.deb"
              className="hover:text-white transition-colors py-0.5"
            >
              {t('Version Linux', 'Linux version')}
            </a>
            <a
              href={guideDoc?.url || '/api/v1/guide.pdf'}
              download="Netpass_Guide.pdf"
              className="hover:text-white transition-colors py-0.5"
            >
              {t('Guide (PDF)', 'Guide (PDF)')}
            </a>
          </div>
        </div>
      </div>

      {/* Floating Assistant Geny Bubble bottom-right matching geny.payool.net Page 2 */}
      <motion.button
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.94 }}
        type="button"
        onClick={openChatDrawer}
        aria-label={t('Discuter avec Netpass', 'Chat with Netpass')}
        className="fixed bottom-[106px] right-4 sm:right-6 z-40 w-[52px] h-[52px] rounded-full bg-gradient-to-br from-[#159595] to-[#047272] text-white shadow-[0_10px_25px_rgba(19,124,124,0.5)] flex items-center justify-center cursor-pointer"
      >
        <MessageCircle className="w-6 h-6" />
      </motion.button>

      {/* ── ASSISTANT GENY CHAT DRAWER (matching geny.payool.net #chatPanel) ── */}
      <AnimatePresence>
        {showChat && (
          <motion.section
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.96 }}
            transition={{ duration: 0.22, ease: EASE }}
            aria-label={t('Assistant Netpass', 'Netpass assistant')}
            className="fixed bottom-[168px] right-4 sm:right-6 z-50 w-[min(370px,calc(100vw-32px))] h-[min(520px,calc(100dvh-200px))] bg-[#061B1B] border border-[#0B3333] rounded-3xl shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Chat Header */}
            <div className="p-3.5 bg-[#041313] border-b border-[#012929] flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-white p-1 shrink-0 overflow-hidden">
                <img src="/netpass-logo.png" alt="Netpass" referrerPolicy="no-referrer" className="w-full h-full object-contain" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-display font-bold text-sm truncate">{t('Assistant Netpass', 'Netpass assistant')}</div>
                <div className="text-[11px] text-[#19BDBD] truncate">
                  {t('Forfaits, paiement et aide', 'Plans, payment and help')}
                </div>
              </div>
              <button
                type="button"
                onClick={initChatWelcome}
                title={t('Recommencer', 'Restart')}
                className="w-8 h-8 rounded-xl bg-[#061B1B] border border-[#0B3333] text-[#9FC0C0] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowChat(false)}
                title={t('Fermer', 'Close')}
                className="w-8 h-8 rounded-xl bg-[#061B1B] border border-[#0B3333] text-[#9FC0C0] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Chat Log */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
              {chatMessages.map((m) => (
                <div key={m.id} className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'} gap-2`}>
                  <div
                    className={`max-w-[88%] px-3.5 py-2.5 rounded-2xl whitespace-pre-line leading-relaxed ${
                      m.sender === 'user'
                        ? 'bg-[#137C7C] text-white rounded-br-sm'
                        : 'bg-[#041313] border border-[#0B3333] text-[#E9F9F8] rounded-bl-sm'
                    }`}
                  >
                    {m.text}
                  </div>

                  {m.plans && m.plans.length > 0 && (
                    <div className="w-full space-y-1.5">
                      {m.plans.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setShowChat(false);
                            openCheckout(p);
                          }}
                          className="w-full p-2.5 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#137C7C] flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">{p.name}</div>
                            <div className="text-[10.5px] text-[#19BDBD]">
                              {formatQuota(p.quota_bytes, lang)} · {formatDuration(p.duration_value, p.duration_unit, lang)}
                            </div>
                          </div>
                          <span className={`font-mono font-bold shrink-0 ${p.free ? 'text-[#4ADE80]' : 'text-[#19C7C8]'}`}>
                            {p.free || p.price_fcfa === 0 ? t('Gratuit', 'Free') : `${formatPrice(p.price_fcfa)} F`}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {m.codes && m.codes.length > 0 && (
                    <div className="w-full space-y-1.5">
                      {m.codes.map((ord) => (
                        <div key={ord.order_ref} className="p-2.5 rounded-xl bg-[#041313] border border-[#0B3333] space-y-1.5">
                          <div className="flex items-center justify-between text-[10.5px] text-[#9FC0C0]">
                            <span className="font-semibold text-white">{ord.plan_name}</span>
                            <span className="font-mono">{new Date((ord.created_at || 0) * 1000).toLocaleDateString('fr-FR')}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-[#19C7C8] truncate">{ord.code}</span>
                            <div className="flex gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => ord.code && copySavedCode(ord.code)}
                                className="px-2 py-1 rounded-lg bg-[#137C7C] text-white text-[10px] font-bold cursor-pointer"
                              >
                                {copiedSavedCode === ord.code ? '✓' : t('Copier', 'Copy')}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!ord.code) return;
                                  setPendingTopupCode(ord.code);
                                  setShowChat(false);
                                }}
                                className="px-2 py-1 rounded-lg bg-[#002929] border border-[#004141] text-[#8EE2E1] text-[10px] font-bold cursor-pointer"
                              >
                                {t('Recharger', 'Top up')}
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {m.lookup?.res?.balance && (
                    <div className="w-full p-3 rounded-xl bg-[#237C5D]/15 border border-[#4ADE80]/30 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white">{m.lookup.res.balance.plan_name}</span>
                        <span className="text-[#4ADE80] font-bold">
                          {translateCodeStatus(m.lookup.res.balance.status, lang)}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#9FC0C0]">
                        {t('Restant :', 'Remaining:')} <b className="text-white">{formatQuota(m.lookup.res.balance.remaining_bytes ?? null, lang)}</b>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingTopupCode(m.lookup!.code);
                          setShowChat(false);
                        }}
                        className="w-full py-1.5 rounded-lg bg-[#137C7C] text-white font-bold cursor-pointer"
                      >
                        {t('Recharger ce code', 'Recharge this code')}
                      </button>
                    </div>
                  )}

                  {m.whatsappUrl && (
                    <a
                      href={m.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2 px-3 rounded-xl bg-[#25D366] text-[#020D0D] font-bold flex items-center justify-center gap-2"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>{t('Chaîne WhatsApp', 'WhatsApp Channel')}</span>
                    </a>
                  )}
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            {/* Quick action chips matching geny.payool.net */}
            <div className="px-3 py-2 border-t border-[#012929] bg-[#041717] flex flex-wrap gap-1.5">
              {[
                { cmd: 'plans', label: t('📶 Forfaits', '📶 Plans') },
                { cmd: 'topup', label: t('🔄 Recharger', '🔄 Recharge') },
                { cmd: 'codes', label: t('🔑 Mes codes', '🔑 My codes') },
                { cmd: 'help', label: t('❓ Aide', '❓ Help') },
              ].map((q) => (
                <button
                  key={q.cmd}
                  type="button"
                  onClick={() => runChatCommand(q.cmd)}
                  className="px-2.5 py-1 rounded-full bg-[#032020] border border-[#0B3333] hover:border-[#137C7C] text-[11px] font-semibold text-[#C4EFEE] cursor-pointer transition-colors"
                >
                  {q.label}
                </button>
              ))}
            </div>

            {/* Chat Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = chatInput;
                setChatInput('');
                runChatCommand(val);
              }}
              className="p-2.5 bg-[#041313] border-t border-[#012929] flex items-center gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                maxLength={200}
                placeholder={t('Tapez "forfaits" ou collez votre code', 'Type "plans" or paste your code')}
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#061B1B] border border-[#0B3333] text-xs text-white outline-none focus:border-[#137C7C]"
              />
              <button
                type="submit"
                aria-label={t('Envoyer', 'Send')}
                className="w-9 h-9 rounded-xl bg-[#137C7C] text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>

      {/* ── CHECKOUT / PAYMENT MODAL ("la même fenêtre de paiement", sans champs de paiement pour le Pass Test gratuit) ── */}
      <AnimatePresence>
        {checkoutPlan && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={closeCheckout}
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
              className="w-full max-w-[440px] bg-[#061B1B] border border-[#0B3333] rounded-3xl p-6 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#19C7C8]">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>
                      {isFreeSelected
                        ? t('Test gratuit · Sans paiement', 'Free trial · No payment')
                        : t('Paiement Mobile Money', 'Mobile Money Payment')}
                    </span>
                  </div>
                  <h3 className="font-display text-xl font-bold mt-0.5 text-[#E9F9F8]">{checkoutPlan.name}</h3>
                </div>
                <button
                  type="button"
                  onClick={closeCheckout}
                  aria-label={t('Fermer', 'Close')}
                  className="w-9 h-9 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#0D9495] flex items-center justify-center text-[#9FC0C0] hover:text-white cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Clean 3-step indicator for paid plans */}
              {!isFreeSelected && (
                <div className="grid grid-cols-3 gap-1.5 text-[10.5px] font-bold">
                  {[
                    { step: 1, label: t('1. Infos', '1. Info') },
                    { step: 2, label: t('2. Validation', '2. Approve') },
                    { step: 3, label: t('3. Code prêt', '3. Code ready') },
                  ].map((s) => {
                    const active = checkoutStep >= s.step;
                    return (
                      <div
                        key={s.step}
                        className={`py-1.5 px-2 rounded-lg text-center border transition-colors ${
                          active
                            ? 'bg-[#137C7C]/20 border-[#137C7C]/60 text-[#C4EFEE]'
                            : 'bg-[#041313] border-[#012929] text-[#567777]'
                        }`}
                      >
                        {s.label}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Summary Card */}
              <div className="p-4 rounded-2xl bg-[#041313] border border-[#012929] flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] text-[#9FC0C0]">{t('Forfait choisi', 'Selected plan')}</div>
                  <div className="text-xs font-semibold text-[#19BDBD] mt-0.5">
                    {formatQuota(checkoutPlan.quota_bytes, lang)} · {formatDuration(checkoutPlan.duration_value, checkoutPlan.duration_unit, lang)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-[#9FC0C0]">{t('Montant', 'Amount')}</div>
                  <div className={`font-display text-lg font-extrabold tabular-nums ${isFreeSelected ? 'text-[#4ADE80]' : 'text-[#E9F9F8]'}`}>
                    {isFreeSelected ? t('Gratuit', 'Free') : `${formatPrice(checkoutPlan.price_fcfa)} FCFA`}
                  </div>
                </div>
              </div>

              <AnimatePresence mode="wait">
                {/* FREE PASS TEST: ZERO PAYMENT INFO REQUESTED */}
                {!activeOrder && isFreeSelected && (
                  <motion.div
                    key="free-form"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: EASE }}
                    className="space-y-4"
                  >
                  <div className="p-3.5 rounded-2xl bg-[#237C5D]/12 border border-[#4ADE80]/30 text-xs text-[#BCECD6] leading-relaxed">
                    {t(
                      'Aucun numéro ni paiement Mobile Money requis. Obtenez immédiatement votre code d’essai gratuit prêt à coller dans l’application.',
                      'No phone number or payment info required. Claim your free trial code right away.'
                    )}
                  </div>

                  {checkoutError && (
                    <div className="p-3 rounded-xl bg-[#D92D20]/15 border border-[#FF6B6B]/30 text-xs text-[#FF8A8A]">
                      {checkoutError}
                    </div>
                  )}

                  <motion.button
                    whileTap={{ scale: 0.985 }}
                    type="button"
                    disabled={submittingOrder}
                    onClick={handleClaimFreeTrial}
                    className="w-full h-12 rounded-xl bg-gradient-to-r from-[#159595] to-[#047272] hover:brightness-105 text-white font-bold text-sm cursor-pointer shadow-lg shadow-[#137C7C]/30 flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {submittingOrder ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                    <span>{submittingOrder ? t('Génération en cours…', 'Generating…') : t('Obtenir mon code gratuit', 'Get my free code')}</span>
                  </motion.button>
                  </motion.div>
                )}

                {/* PAID PLAN FORM */}
                {!activeOrder && !isFreeSelected && (
                  <motion.form
                    key="paid-form"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: EASE }}
                    onSubmit={handleCreateOrder}
                    className="space-y-4"
                  >
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#041313] border border-[#012929]">
                    <button
                      type="button"
                      onClick={() => setPurchaseIntent('new')}
                      className={`min-h-[38px] rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        purchaseIntent === 'new' ? 'bg-[#137C7C] text-white' : 'text-[#9FC0C0] hover:text-white'
                      }`}
                    >
                      {t('Nouveau code', 'New code')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPurchaseIntent('topup')}
                      className={`min-h-[38px] rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        purchaseIntent === 'topup' ? 'bg-[#137C7C] text-white' : 'text-[#9FC0C0] hover:text-white'
                      }`}
                    >
                      {t('Recharger un code', 'Top up a code')}
                    </button>
                  </div>

                  {catalog?.direct_enabled && catalog?.wallet_enabled && (
                    <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#041313] border border-[#012929]">
                      <button
                        type="button"
                        onClick={() => setPaymentMode('direct')}
                        className={`min-h-[36px] rounded-lg text-[11.5px] font-bold cursor-pointer transition-colors ${
                          paymentMode === 'direct' ? 'bg-[#002929] text-white border border-[#137C7C]' : 'text-[#9FC0C0]'
                        }`}
                      >
                        Mobile Money Direct
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMode('wallet')}
                        className={`min-h-[36px] rounded-lg text-[11.5px] font-bold cursor-pointer transition-colors inline-flex items-center justify-center gap-1.5 ${
                          paymentMode === 'wallet' ? 'bg-[#002929] text-white border border-[#137C7C]' : 'text-[#9FC0C0]'
                        }`}
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        <span>{t('Solde Wallet', 'Wallet')}</span>
                      </button>
                    </div>
                  )}

                  {purchaseIntent === 'topup' && (
                    <div className="space-y-2">
                      <label className="text-xs font-semibold text-[#9FC0C0] block">
                        {t('Code à recharger', 'Code to recharge')}
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={topupCodeInput}
                          onChange={(e) => {
                            setTopupCodeInput(e.target.value);
                            if (topupLookup) setTopupLookup(null);
                            if (topupLookupError) setTopupLookupError('');
                            if (checkoutError) setCheckoutError('');
                          }}
                          placeholder="Votre code"
                          className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#041313] border border-[#0B3333] text-sm font-mono font-bold text-white outline-none focus:border-[#137C7C]"
                          required
                        />
                        <button
                          type="button"
                          onClick={handleCheckTopupCode}
                          disabled={checkingTopup || !topupCodeInput.trim()}
                          className="px-3.5 rounded-xl bg-[#002929] hover:bg-[#013838] border border-[#004141] text-xs font-bold text-white cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          {checkingTopup ? '…' : t('Vérifier', 'Check')}
                        </button>
                      </div>
                      {topupLookupError && <p className="text-xs text-[#FF6B6B]">{topupLookupError}</p>}
                      {topupLookup?.balance && (() => {
                        const preview = (topupLookup.plans || []).find((p) => p.id === checkoutPlan.id);
                        const effectMeta = preview ? getTopupEffectMeta(preview.effect, lang) : null;
                        const incompatible = Array.isArray(topupLookup.plans) && topupLookup.plans.length > 0 && !preview;
                        return (
                          <div className="rounded-xl bg-[#041313] border border-[#0B3333] overflow-hidden text-xs">
                            {/* Avant */}
                            <div className="p-2.5 bg-[#237C5D]/12 border-b border-[#012929] space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#86DFB8]">
                                  {t('État actuel (Avant)', 'Current status (Before)')}
                                </span>
                                <span className="font-mono font-bold text-white">
                                  {formatQuota(topupLookup.balance.remaining_bytes ?? null, lang)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[#8EE2E1]">
                                <span className="font-semibold text-white truncate">
                                  {topupLookup.balance.plan_name} · {translateCodeStatus(topupLookup.balance.status, lang)}
                                </span>
                                {topupLookup.balance.expires_at && (
                                  <span className="text-[11px] text-[#9FC0C0] font-mono tabular-nums shrink-0">
                                    {t('Exp.', 'Exp.')} {new Date(topupLookup.balance.expires_at * 1000).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR')}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Après */}
                            {preview && effectMeta ? (
                              <div
                                className={`p-2.5 space-y-1.5 ${
                                  effectMeta.tone === 'amber'
                                    ? 'bg-amber-500/10'
                                    : effectMeta.tone === 'emerald'
                                    ? 'bg-[#237C5D]/18'
                                    : 'bg-[#137C7C]/12'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8EE2E1]">
                                    {t('Après recharge', 'After top-up')}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold ${
                                      effectMeta.tone === 'amber'
                                        ? 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                                        : effectMeta.tone === 'emerald'
                                        ? 'bg-[#237C5D]/25 text-[#4ADE80] border border-[#4ADE80]/30'
                                        : 'bg-[#137C7C]/25 text-[#8EE2E1] border border-[#137C7C]/40'
                                    }`}
                                  >
                                    {effectMeta.label}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
                                  <span className="font-bold text-white">
                                    {formatQuota(preview.remaining_bytes ?? null, lang)}
                                  </span>
                                  {preview.expires_at && (
                                    <span className="text-[11px] text-[#C4EFEE]">
                                      {t('Nouvelle exp. :', 'New exp.:')}{' '}
                                      {new Date(preview.expires_at * 1000).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR')}
                                    </span>
                                  )}
                                </div>
                                {effectMeta.desc && (
                                  <p className={`text-[11px] leading-snug ${effectMeta.tone === 'amber' ? 'text-amber-200' : 'text-[#9FC0C0]'}`}>
                                    {effectMeta.desc}
                                  </p>
                                )}
                              </div>
                            ) : incompatible ? (
                              <div className="p-2.5 bg-[#D92D20]/10 text-[#FF8A8A] text-[11px]">
                                {t(
                                  'Ce forfait ne figure pas parmi les options compatibles pour recharger ce code.',
                                  'This plan is not compatible to recharge this code.'
                                )}
                              </div>
                            ) : null}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Payment Phone Selection (Locked cards for sub-resellers; free input for main admin) */}
                  {isReseller ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-[#9FC0C0]">
                          {t('Sélectionnez votre numéro de paiement', 'Select your payment number')}
                        </label>
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#19BDBD]">
                          <Lock className="w-3 h-3" />
                          <span>{t('Verrouillé', 'Locked')}</span>
                        </span>
                      </div>

                      {registeredPhones.length === 0 ? (
                        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200">
                          {t(
                            'Aucun numéro enregistré sur ce compte. Enregistrez d’abord votre numéro Mobile Money.',
                            'No payment number registered on this account yet.'
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-2">
                          {registeredPhones.map((rp) => {
                            const selected = phone === rp.phone && operator === rp.operator;
                            return (
                              <button
                                key={`${rp.operator}-${rp.phone}`}
                                type="button"
                                onClick={() => {
                                  setPhone(rp.phone);
                                  setOperator(rp.operator);
                                  setDetectedOp(rp.operator);
                                  if (checkoutError) setCheckoutError('');
                                }}
                                className={`w-full p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                                  selected
                                    ? 'bg-[#137C7C]/20 border-[#159595] shadow-[0_0_0_1px_rgba(21,149,149,0.45)]'
                                    : 'bg-[#041313] border-[#0B3333] hover:border-[#137C7C]/60'
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <span
                                    className={`w-3 h-3 rounded-full shrink-0 ${
                                      rp.operator === 'mtn' ? 'bg-[#FFCC00]' : 'bg-[#FF6600]'
                                    }`}
                                  />
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-bold text-[#9FC0C0] uppercase tracking-wide">
                                      {rp.label}
                                    </div>
                                    <div className="font-mono text-base font-bold text-white tabular-nums">
                                      +237 {formatCmPhoneDisplay(rp.phone)}
                                    </div>
                                  </div>
                                </div>
                                <span
                                  className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                    selected
                                      ? 'bg-[#137C7C] border-[#137C7C] text-white'
                                      : 'border-[#004141] bg-[#061B1B]'
                                  }`}
                                >
                                  {selected && <Check className="w-3 h-3" />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <p className="text-[11px] text-[#6C9493] flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#19BDBD] shrink-0" />
                        <span>
                          {t(
                            'Seuls vos numéros liés à ce compte sont autorisés pour payer.',
                            'Only your numbers locked to this account are allowed to pay.'
                          )}
                        </span>
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Phone input (Main Admin) */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-semibold text-[#9FC0C0]">
                            {paymentMode === 'wallet'
                              ? t('Numéro du client (facultatif)', 'Customer phone number (optional)')
                              : t('Numéro Mobile Money du client', 'Customer Mobile Money number')}
                          </label>
                          {detectedOp && (
                            <span className="text-[11px] font-semibold text-[#4ADE80]">
                              ✓ {detectedOp === 'mtn' ? 'MTN' : 'Orange'}
                            </span>
                          )}
                        </div>
                        <div className="relative">
                          <span className="absolute left-3.5 top-3 text-sm text-[#9FC0C0] font-mono">+237</span>
                          <input
                            type="tel"
                            inputMode="numeric"
                            value={phone}
                            onChange={(e) => handlePhoneInput(e.target.value)}
                            placeholder="670000000"
                            className="w-full pl-16 pr-4 py-3 rounded-xl bg-[#041313] border border-[#0B3333] text-base font-mono font-bold text-white focus:outline-none focus:border-[#137C7C] transition-colors"
                            required={paymentMode === 'direct'}
                          />
                        </div>
                      </div>

                      {/* Operator selector (Main Admin) */}
                      {paymentMode === 'direct' && (
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => setOperator('mtn')}
                            className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-all inline-flex items-center justify-center gap-2 ${
                              operator === 'mtn'
                                ? 'bg-[#137C7C]/20 border-[#137C7C] text-white shadow-[0_0_0_1px_rgba(19,124,124,0.4)]'
                                : 'bg-[#041313] border-[#0B3333] text-[#9FC0C0] hover:text-white'
                            }`}
                          >
                            <span className="w-2.5 h-2.5 rounded-full bg-[#FFCC00] shrink-0" />
                            <span>MTN Mobile Money</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setOperator('orange')}
                            className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-all inline-flex items-center justify-center gap-2 ${
                              operator === 'orange'
                                ? 'bg-[#137C7C]/20 border-[#137C7C] text-white shadow-[0_0_0_1px_rgba(19,124,124,0.4)]'
                                : 'bg-[#041313] border-[#0B3333] text-[#9FC0C0] hover:text-white'
                            }`}
                          >
                            <span className="w-2.5 h-2.5 rounded-full bg-[#FF6600] shrink-0" />
                            <span>Orange Money</span>
                          </button>
                        </div>
                      )}
                    </>
                  )}

                  {checkoutError && (
                    <div className="p-3 rounded-xl bg-[#D92D20]/15 border border-[#FF6B6B]/30 text-xs text-[#FF8A8A]">
                      {checkoutError}
                    </div>
                  )}

                  <motion.button
                    whileTap={{ scale: 0.985 }}
                    type="submit"
                    disabled={submittingOrder || (isReseller ? !phone.trim() : paymentMode === 'direct' && !phone.trim())}
                    className="w-full h-12 rounded-xl bg-gradient-to-r from-[#159595] to-[#047272] hover:brightness-105 text-white font-bold text-sm cursor-pointer shadow-lg shadow-[#137C7C]/30 flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {submittingOrder ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                    <span>
                      {submittingOrder
                        ? t('Traitement en cours…', 'Processing…')
                        : paymentMode === 'wallet'
                        ? t(`Débiter du Wallet (${formatPrice(checkoutPlan.price_fcfa)} FCFA)`, `Pay via Wallet`)
                        : t(`Confirmer le paiement (${formatPrice(checkoutPlan.price_fcfa)} FCFA)`, `Pay (${formatPrice(checkoutPlan.price_fcfa)} FCFA)`)}
                    </span>
                  </motion.button>
                  </motion.form>
                )}

                {/* Pending / OTP / 5-min ETA View (matching geny.payool.net) */}
                {activeOrder && activeOrder.status === 'pending' && (
                  <motion.div
                    key="pending-view"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: EASE }}
                    className="space-y-4"
                  >
                  <div className="p-4 rounded-2xl bg-[#041313] border border-[#0B3333] space-y-3 text-center">
                    <RefreshCw className="w-8 h-8 animate-spin text-[#19C7C8] mx-auto" />
                    <div className="font-bold text-sm">
                      {activeOrder.payment?.requires_otp
                        ? t('Code de confirmation requis', 'Confirmation code required')
                        : isEtaLate
                        ? t('Encore un peu de patience…', 'Almost there…')
                        : t('Patientez environ 5 minutes', 'Please wait about 5 minutes')}
                    </div>
                    <p className="text-xs text-[#9FC0C0] leading-relaxed">
                      {activeOrder.payment?.otp_instruction ||
                        t(
                          `Validez la demande sur ${phone || activeOrder.customer?.phone}. Si rien n’apparaît, composez ${
                            operator === 'orange' ? '#150# (Orange Money)' : '*126# (MTN MoMo)'
                          }.`,
                          `Approve the request on ${phone || activeOrder.customer?.phone}. Or dial ${
                            operator === 'orange' ? '#150#' : '*126#'
                          }.`
                        )}
                    </p>

                    {/* ETA progress bar & elapsed timer */}
                    <div className="space-y-1.5 text-left pt-1">
                      <div className="h-1.5 w-full rounded-full bg-[#002929] overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#159595] to-[#4ADE80] transition-all duration-500"
                          style={{ width: `${Math.min(100, (elapsedMs / ETA_MS) * 100)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-[#9FC0C0] tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-[#19BDBD]" />
                          {t('Temps écoulé :', 'Elapsed:')} {fmtClock(elapsedMs)}
                        </span>
                        {!isEtaLate && (
                          <span>
                            {t('encore ~', 'about ')}
                            {fmtClock(ETA_MS - elapsedMs)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-[11px] font-mono text-[#567777]">
                      {activeOrder.reference || activeOrder.order_ref}
                    </div>
                  </div>

                  {/* Notification opt-in matching geny.payool.net payNotifyBox */}
                  {typeof Notification !== 'undefined' && !notifDenied && (
                    <div className="p-3 rounded-2xl bg-[#041313] border border-[#012929] flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <Bell className={`w-4 h-4 shrink-0 ${notifEnabled ? 'text-[#4ADE80]' : 'text-[#19C7C8]'}`} />
                        <span className="truncate text-[#9FC0C0]">
                          {notifEnabled
                            ? t('Notification activée dès que le code est prêt', 'Notification enabled when code is ready')
                            : t('M’avertir quand le code est prêt', 'Notify me when code is ready')}
                        </span>
                      </div>
                      {!notifEnabled && (
                        <button
                          type="button"
                          onClick={handleEnableNotifications}
                          className="px-2.5 py-1.5 rounded-lg bg-[#002929] text-[#C4EFEE] font-bold cursor-pointer shrink-0"
                        >
                          {t('Activer', 'Enable')}
                        </button>
                      )}
                    </div>
                  )}

                  {activeOrder.payment?.requires_otp && (
                    <form onSubmit={handleSubmitOtp} className="space-y-3">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                        placeholder={t('Code OTP reçu par SMS', 'SMS OTP code')}
                        className="w-full px-4 py-3 rounded-xl bg-[#041313] border border-[#0B3333] text-center font-mono font-bold tracking-widest text-lg text-white outline-none focus:border-[#137C7C]"
                        required
                      />
                      <button
                        type="submit"
                        disabled={submittingOrder}
                        className="w-full h-11 rounded-xl bg-[#137C7C] text-white font-bold text-xs cursor-pointer"
                      >
                        {t('Valider le code SMS', 'Submit OTP')}
                      </button>
                    </form>
                  )}

                  <button
                    type="button"
                    onClick={handleRefreshActiveOrder}
                    disabled={manualCheckingOrder}
                    className="w-full h-10 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#0D9495] text-xs font-semibold text-[#9FC0C0] hover:text-white inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${manualCheckingOrder ? 'animate-spin text-[#19C7C8]' : ''}`} />
                    <span>{t('Vérifier le statut maintenant', 'Check status now')}</span>
                  </button>

                  {checkoutError && <div className="text-xs text-[#FF8A8A]">{checkoutError}</div>}
                  </motion.div>
                )}

                {/* Failed / Expired View */}
                {activeOrder && (activeOrder.status === 'failed' || activeOrder.status === 'expired') && (
                  <motion.div
                    key="failed-view"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: EASE }}
                    className="space-y-4 text-center"
                  >
                  <div className="w-12 h-12 rounded-2xl bg-[#D92D20]/15 text-[#FF6B6B] flex items-center justify-center mx-auto">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <div className="font-bold text-sm">
                      {activeOrder.failure?.message || activeOrder.failure_reason || t('Le paiement n’a pas encore abouti.', 'Payment did not complete.')}
                    </div>
                    <p className="text-[11px] font-mono text-[#9FC0C0]">
                      {t('Référence', 'Reference')} : {activeOrder.reference || activeOrder.order_ref}
                    </p>
                    <p className="text-xs text-[#9FC0C0]">
                      {t(
                        'Si vous venez de valider sur le téléphone, cliquez sur Actualiser ou patientez quelques secondes.',
                        'If you just approved on the phone, click Refresh or wait a few seconds.'
                      )}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={handleRefreshActiveOrder}
                      disabled={manualCheckingOrder}
                      className="h-11 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#0D9495] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${manualCheckingOrder ? 'animate-spin' : ''}`} />
                      <span>{t('Actualiser statut', 'Refresh status')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openCheckout(checkoutPlan)}
                      className="h-11 rounded-xl bg-[#137C7C] text-white text-xs font-bold cursor-pointer"
                    >
                      {t('Nouvelle commande', 'New order')}
                    </button>
                  </div>
                  </motion.div>
                )}

                {/* Succeeded View */}
                {activeOrder && activeOrder.status === 'succeeded' && (
                  <motion.div
                    key="succeeded-view"
                    initial={{ opacity: 0, scale: 0.94, y: 6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.24, ease: EASE }}
                    className="space-y-4 text-center"
                  >
                    <motion.div
                      initial={{ scale: 0.6, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                      className="w-12 h-12 rounded-2xl bg-[#237C5D]/20 text-[#4ADE80] flex items-center justify-center mx-auto"
                    >
                      <Check className="w-6 h-6" />
                    </motion.div>
                    <div>
                      <h4 className="font-display text-lg font-bold">
                        {activeOrder.code_kind === 'topup'
                          ? t('Code rechargé avec succès !', 'Code topped up!')
                          : t('Code activé et prêt !', 'Code ready!')}
                      </h4>
                      <p className="text-xs text-[#9FC0C0] mt-1">
                        {t('Copiez ce code et collez-le dans l’application :', 'Copy and paste this code in the app:')}
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl bg-[#041313] border border-dashed border-[#137C7C] font-mono text-base sm:text-xl font-bold tracking-wider text-[#19C7C8] select-all break-all text-center">
                      {activeOrder.code}
                    </div>
                    {activeOrder.code && (
                      <motion.button
                        whileTap={{ scale: 0.985 }}
                        type="button"
                        onClick={() => copyCheckoutCode(activeOrder.code!)}
                        className="w-full h-12 rounded-xl bg-gradient-to-r from-[#159595] to-[#047272] text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        <span>{copiedCode ? t('Copié !', 'Copied!') : t('Copier le code', 'Copy code')}</span>
                      </motion.button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── MES CODES MODAL (with code lookup / import + recharge) ── */}
      <AnimatePresence>
        {showCodesModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setShowCodesModal(false)}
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
              className="w-full max-w-[520px] bg-[#061B1B] border border-[#0B3333] rounded-3xl p-6 shadow-2xl flex flex-col gap-4 max-h-[88vh]"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold">{t('Mes codes', 'My codes')}</h3>
                  <p className="text-[11.5px] text-[#9FC0C0] tabular-nums">
                    {succeededCodes.length} {t('code(s) généré(s)', 'generated code(s)')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCodesModal(false)}
                  aria-label={t('Fermer', 'Close')}
                  className="w-9 h-9 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#0D9495] text-[#9FC0C0] hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Manual code checker (Vérifier un code existant) */}
              <form onSubmit={handleVerifyManualCode} className="flex gap-2">
                <input
                  type="text"
                  value={verifyCodeInput}
                  onChange={(e) => setVerifyCodeInput(e.target.value)}
                  placeholder={t('Vérifier ou recharger un code', 'Check or top up a code')}
                  className="flex-1 min-w-0 px-3.5 py-2 rounded-xl bg-[#041313] border border-[#0B3333] text-xs font-mono font-bold text-white outline-none focus:border-[#137C7C]"
                />
                <button
                  type="submit"
                  disabled={verifyingManualCode || !verifyCodeInput.trim()}
                  className="px-3.5 rounded-xl bg-[#002929] hover:bg-[#013838] border border-[#004141] text-xs font-bold text-white cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {verifyingManualCode ? '…' : t('Vérifier', 'Check')}
                </button>
              </form>

              {manualCodeLookup && (
                <div className="p-3 rounded-2xl bg-[#041313] border border-[#137C7C]/50 text-xs space-y-2">
                  {manualCodeLookup.error ? (
                    <span className="text-[#FF8A8A]">{manualCodeLookup.error}</span>
                  ) : manualCodeLookup.res?.balance ? (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white">{manualCodeLookup.res.balance.plan_name}</span>
                        <span className="text-[#4ADE80] font-bold">
                          {translateCodeStatus(manualCodeLookup.res.balance.status, lang)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[#9FC0C0]">
                        <span>
                          {t('Restant :', 'Remaining:')}{' '}
                          <b className="text-white">{formatQuota(manualCodeLookup.res.balance.remaining_bytes ?? null, lang)}</b>
                          {manualCodeLookup.res.plans && manualCodeLookup.res.plans.length > 0 && (
                            <span className="ml-2 text-[11px] text-[#19BDBD]">
                              · {manualCodeLookup.res.plans.length} {t('forfait(s) compatible(s)', 'compatible plan(s)')}
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setPendingTopupCode(manualCodeLookup.code);
                            setShowCodesModal(false);
                          }}
                          className="px-3 py-1 rounded-lg bg-[#137C7C] text-white font-bold cursor-pointer"
                        >
                          {t('Recharger', 'Top up')}
                        </button>
                      </div>
                    </>
                  ) : null}
                </div>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-[#9FC0C0] absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={codesSearch}
                  onChange={(e) => setCodesSearch(e.target.value)}
                  placeholder={t('Filtrer par code, forfait ou numéro…', 'Filter code, plan or phone…')}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#041313] border border-[#0B3333] text-xs text-white outline-none focus:border-[#137C7C]"
                />
              </div>

              <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                {filteredCodes.length === 0 ? (
                  <div className="text-center py-10 text-xs text-[#9FC0C0]">
                    {t('Aucun code généré pour le moment.', 'No generated codes yet.')}
                  </div>
                ) : (
                  filteredCodes.map((item) => {
                    const lk = item.code ? lookupByCode[item.code] : undefined;
                    const isCheckingThis = checkingSavedCode === item.code;
                    const isCopiedThis = copiedSavedCode === item.code;
                    return (
                      <div key={item.order_ref} className="p-4 rounded-2xl bg-[#041313] border border-[#0B3333] space-y-2.5">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="font-bold text-white truncate">{item.plan_name}</span>
                          <span className="text-[#9FC0C0] font-mono tabular-nums shrink-0">
                            {new Date((item.created_at || 0) * 1000).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR')}
                          </span>
                        </div>
                        <div className="p-3 rounded-xl bg-[#061B1B] font-mono text-sm font-bold text-[#19C7C8] flex flex-wrap items-center justify-between gap-2">
                          <span className="select-all truncate">{item.code}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {item.code && (
                              <button
                                type="button"
                                onClick={() => handleCheckSavedCode(item.code!)}
                                disabled={isCheckingThis}
                                className="px-2.5 py-1.5 rounded-lg bg-[#002929] hover:bg-[#013838] border border-[#004141] text-[11px] font-semibold text-white cursor-pointer inline-flex items-center gap-1 disabled:opacity-60"
                              >
                                {isCheckingThis && <RefreshCw className="w-3 h-3 animate-spin" />}
                                <span>{t('État', 'Status')}</span>
                              </button>
                            )}
                            {item.code && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPendingTopupCode(item.code!);
                                  setShowCodesModal(false);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-[#002929] hover:bg-[#013838] border border-[#004141] text-[11px] font-semibold text-[#19C7C8] cursor-pointer"
                              >
                                {t('Recharger', 'Top up')}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => item.code && copySavedCode(item.code)}
                              className={`px-3 py-1.5 rounded-lg text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 transition-colors ${
                                isCopiedThis ? 'bg-[#237C5D]' : 'bg-[#137C7C]'
                              }`}
                            >
                              {isCopiedThis ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                              <span>{isCopiedThis ? t('Copié !', 'Copied!') : t('Copier', 'Copy')}</span>
                            </button>
                          </div>
                        </div>
                        {lk && (
                          <div className="text-[11px] text-[#9FC0C0] flex flex-wrap items-center justify-between gap-2">
                            {'error' in lk ? (
                              <span className="text-[#FF8A8A]">{lk.error}</span>
                            ) : (
                              <>
                                <span>
                                  {translateCodeStatus(lk.balance?.status, lang)} ·{' '}
                                  <b className="text-white">{formatQuota(lk.balance?.remaining_bytes ?? null, lang)}</b>
                                </span>
                                {lk.balance?.expires_at && (
                                  <span className="font-mono tabular-nums">
                                    {t('Exp.', 'Exp.')} {new Date(lk.balance.expires_at * 1000).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR')}
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── ACCOUNT MODAL (No "Espace revendeur" for sub-resellers; Admin console ONLY for abess237) ── */}
      <AnimatePresence>
        {showAccountMenu && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setShowAccountMenu(false)}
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
              className="w-full max-w-[390px] bg-[#061B1B] border border-[#0B3333] rounded-3xl p-6 shadow-2xl space-y-5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#137C7C]/20 border border-[#137C7C]/40 flex items-center justify-center text-[#19C7C8]">
                    <User className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-display font-bold text-base">{portalInfo.name || portalInfo.login}</div>
                    <div className="text-xs text-[#19BDBD]">
                      @{portalInfo.login}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAccountMenu(false)}
                  aria-label={t('Fermer', 'Close')}
                  className="w-9 h-9 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#0D9495] text-[#9FC0C0] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isReseller && registeredPhones.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-[#041313] border border-[#012929] space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#9FC0C0]">
                    <span className="inline-flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#19C7C8]" />
                      <span>{t('Numéros de paiement verrouillés', 'Locked payment numbers')}</span>
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {registeredPhones.map((rp) => (
                      <div key={rp.phone} className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-2 text-[#9FC0C0]">
                          <span className={`w-2 h-2 rounded-full ${rp.operator === 'mtn' ? 'bg-[#FFCC00]' : 'bg-[#FF6600]'}`} />
                          <span>{rp.operator === 'mtn' ? 'MTN MoMo' : 'Orange Money'}</span>
                        </span>
                        <span className="font-mono font-bold text-white tabular-nums">
                          +237 {formatCmPhoneDisplay(rp.phone)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[10.5px] text-[#567777]">
                    {t(
                      'Ces numéros sont exclusifs à votre compte. Contactez l’administrateur pour toute modification.',
                      'Exclusive to your account. Contact admin to modify.'
                    )}
                  </p>
                </div>
              )}

              <div className="space-y-2.5">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAccountMenu(false);
                      onOpenAdmin();
                    }}
                    className="w-full h-11 px-4 rounded-xl bg-[#137C7C] hover:brightness-105 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Users className="w-4 h-4" />
                    <span>{t('Gérer mes revendeurs & Espace API', 'Manage resellers & API Space')}</span>
                  </button>
                )}
                {isVendor && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAccountMenu(false);
                      onOpenAdmin();
                    }}
                    className="w-full h-11 px-4 rounded-xl bg-[#137C7C] hover:brightness-105 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Users className="w-4 h-4" />
                    <span>{t('Mon espace vendeur (revendeurs, clé, ventes)', 'My vendor area (resellers, key, sales)')}</span>
                  </button>
                )}

                {isPromoted && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAccountMenu(false);
                      setShowMyNetwork(true);
                    }}
                    className="w-full h-11 px-4 rounded-xl bg-[#137C7C] hover:brightness-105 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Users className="w-4 h-4" />
                    <span>{t('Mes revendeurs (ajouter, prix, ventes)', 'My resellers (add, prices, sales)')}</span>
                  </button>
                )}
                {hasGains && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAccountMenu(false);
                      setShowEarnings(true);
                    }}
                    className="w-full h-11 px-4 rounded-xl bg-[#137C7C] hover:brightness-105 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Wallet className="w-4 h-4" />
                    <span>{t('Mon argent (solde, retraits, historique, prix)', 'My money (balance, withdrawals, history, prices)')}</span>
                  </button>
                )}
                {isReseller && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAccountMenu(false);
                      setShowBot(true);
                    }}
                    className="w-full h-11 px-4 rounded-xl bg-[#137C7C] hover:brightness-105 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>{t('Mon bot WhatsApp (lien pour mes clients)', 'My WhatsApp bot (link for my customers)')}</span>
                  </button>
                )}
                {(isReseller || isVendor) && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAccountMenu(false);
                      setShowAccountSettings(true);
                    }}
                    className="w-full h-11 px-4 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#0D9495] text-[#E9F9F8] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <UserCog className="w-4 h-4 text-[#19C7C8]" />
                    <span>{t('Mon compte (nom, mot de passe)', 'My account (name, password)')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onToggleLang}
                  className="w-full h-11 px-4 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#0D9495] text-[#E9F9F8] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Globe className="w-4 h-4 text-[#19C7C8]" />
                  <span>{lang === 'fr' ? 'Langue : Français → English' : 'Language: English → Français'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full h-11 px-4 rounded-xl bg-[#D92D20]/15 border border-[#FF6B6B]/30 text-[#FF8A8A] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{t('Se déconnecter', 'Sign out')}</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {showMyNetwork && isPromoted && (
        <div className="fixed inset-0 z-[70] bg-[#020D0D]/90 backdrop-blur-sm overflow-y-auto" onClick={() => setShowMyNetwork(false)}>
          <div className="max-w-2xl mx-auto px-4 py-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2 text-white">
              <h3 className="text-lg font-bold">{t('Mes revendeurs', 'My resellers')}</h3>
              <button
                type="button"
                onClick={() => setShowMyNetwork(false)}
                aria-label={t('Fermer', 'Close')}
                className="w-9 h-9 rounded-xl border border-[#0B3333] flex items-center justify-center text-[#9FC0C0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <VendorResellersCard lang={lang} keyConfigured mode="promoted" />
            <NetworkSalesCard lang={lang} myLogin={portalInfo.login || ''} />
          </div>
        </div>
      )}

      {showBot && isReseller && (
        <div className="fixed inset-0 z-[70] bg-[#020D0D]/90 backdrop-blur-sm overflow-y-auto" onClick={() => setShowBot(false)}>
          <div className="max-w-2xl mx-auto px-4 py-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2 text-white">
              <h3 className="text-lg font-bold">{t('Mon bot WhatsApp', 'My WhatsApp bot')}</h3>
              <button
                type="button"
                onClick={() => setShowBot(false)}
                aria-label={t('Fermer', 'Close')}
                className="w-9 h-9 rounded-xl border border-[#0B3333] flex items-center justify-center text-[#9FC0C0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <WhatsAppBotCard lang={lang} />
          </div>
        </div>
      )}

      {showEarnings && hasGains && (
        <EarningsModal lang={lang} onClose={() => setShowEarnings(false)} onPricesChanged={() => loadCatalogAndOrders(true)} />
      )}

      {showAccountSettings && (isReseller || isVendor) && (
        <AccountSettingsModal
          lang={lang}
          login={portalInfo.login || ''}
          currentName={portalInfo.name || ''}
          onClose={() => setShowAccountSettings(false)}
          onChanged={onPhonesSaved}
        />
      )}

      {/* ── BLOCKING FIRST-LOGIN PAYMENT PHONE REGISTRATION MODAL (SUB-RESELLERS ONLY) ── */}
      <AnimatePresence>
        {needsPhoneSetup && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] bg-[#020D0D]/90 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.form
              onSubmit={handleSaveSetupPhones}
              role="dialog"
              aria-modal="true"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.25, ease: EASE }}
              className="w-full max-w-[440px] max-h-[92dvh] overflow-y-auto bg-[#061B1B] border border-[#137C7C]/50 rounded-3xl p-6 shadow-2xl space-y-5"
            >
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#137C7C]/20 border border-[#137C7C]/40 text-[11px] font-bold text-[#8EE2E1]">
                  <Lock className="w-3.5 h-3.5" />
                  <span>{t('Sécurisation du compte revendeur', 'Reseller Account Security')}</span>
                </div>
                <h2 className="font-display text-2xl font-extrabold tracking-tight text-white">
                  {t('Vos numéros de paiement', 'Your payment numbers')}
                </h2>
                <p className="text-xs text-[#9FC0C0] leading-relaxed">
                  {t(
                    'Lors de votre première connexion, enregistrez le ou les numéros Mobile Money avec lesquels vous allez effectuer vos paiements sur ce compte.',
                    'On your first sign-in, register the Mobile Money number(s) you will use to pay on this account.'
                  )}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/35 text-xs text-amber-200 leading-relaxed flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                <span>
                  {t(
                    'Vérifiez attentivement avant de valider : ces numéros deviennent exclusifs à ce compte et vous ne pourrez plus les modifier vous-même.',
                    'Double-check before saving: these numbers become exclusive to this account and cannot be changed afterward.'
                  )}
                </span>
              </div>

              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#C4EFEE] flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#FF6600]" />
                      <span>{t('Numéro Orange Money', 'Orange Money number')}</span>
                    </label>
                    {(() => {
                      const op = detectOperatorFromPhone(setupOrange);
                      if (!op) return null;
                      return op === 'orange' ? (
                        <span className="text-[11px] font-semibold text-[#4ADE80]">✓ Orange Money</span>
                      ) : (
                        <span className="text-[11px] font-semibold text-amber-300">
                          {t('Préfixe MTN détecté', 'MTN prefix detected')}
                        </span>
                      );
                    })()}
                  </div>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-sm text-[#9FC0C0] font-mono">+237</span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={setupOrange}
                      onChange={(e) => {
                        setSetupOrange(e.target.value);
                        if (setupError) setSetupError('');
                      }}
                      placeholder="690 00 00 00"
                      className="w-full pl-16 pr-4 py-3 rounded-xl bg-[#041313] border border-[#0B3333] text-sm font-mono font-bold text-white focus:outline-none focus:border-[#137C7C] transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#C4EFEE] flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#FFCC00]" />
                      <span>{t('Numéro MTN Mobile Money', 'MTN Mobile Money number')}</span>
                    </label>
                    {(() => {
                      const op = detectOperatorFromPhone(setupMtn);
                      if (!op) return null;
                      return op === 'mtn' ? (
                        <span className="text-[11px] font-semibold text-[#4ADE80]">✓ MTN MoMo</span>
                      ) : (
                        <span className="text-[11px] font-semibold text-amber-300">
                          {t('Préfixe Orange détecté', 'Orange prefix detected')}
                        </span>
                      );
                    })()}
                  </div>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-sm text-[#9FC0C0] font-mono">+237</span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={setupMtn}
                      onChange={(e) => {
                        setSetupMtn(e.target.value);
                        if (setupError) setSetupError('');
                      }}
                      placeholder="670 00 00 00"
                      className="w-full pl-16 pr-4 py-3 rounded-xl bg-[#041313] border border-[#0B3333] text-sm font-mono font-bold text-white focus:outline-none focus:border-[#137C7C] transition-colors"
                    />
                  </div>
                </div>

                <p className="text-[11px] text-[#6C9493]">
                  {t(
                    'Vous pouvez enregistrer un seul numéro (Orange ou MTN) ou les deux.',
                    'You may register one number (Orange or MTN) or both.'
                  )}
                </p>
              </div>

              {setupError && (
                <div className="p-3 rounded-xl bg-[#D92D20]/15 border border-[#FF6B6B]/30 text-xs text-[#FF8A8A]">
                  {setupError}
                </div>
              )}

              <div className="space-y-2.5 pt-1">
                <motion.button
                  whileTap={{ scale: 0.985 }}
                  type="submit"
                  disabled={savingSetupPhones || (!setupMtn.trim() && !setupOrange.trim())}
                  className="w-full h-12 rounded-xl bg-gradient-to-r from-[#159595] to-[#047272] hover:brightness-105 text-white font-bold text-sm cursor-pointer shadow-lg shadow-[#137C7C]/30 flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {savingSetupPhones ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                  <span>
                    {savingSetupPhones
                      ? t('Enregistrement…', 'Saving…')
                      : t('Enregistrer et verrouiller mes numéros', 'Save & lock my numbers')}
                  </span>
                </motion.button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full h-10 rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#FF6B6B]/40 text-xs font-semibold text-[#9FC0C0] hover:text-[#FF8A8A] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t('Se déconnecter', 'Sign out')}</span>
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── IOS PWA INSTALL GUIDE MODAL (matching geny.payool.net iosInstallModal) ── */}
      <AnimatePresence>
        {showIosInstall && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowIosInstall(false)}
            className="fixed inset-0 z-50 bg-[#020D0D]/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[390px] bg-[#061B1B] border border-[#0B3333] rounded-3xl p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-5 h-5 text-[#19C7C8]" />
                  <h3 className="font-display font-bold text-base">
                    {t('Ajouter Netpass à l’écran d’accueil', 'Add Netpass to your Home Screen')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIosInstall(false)}
                  className="w-8 h-8 rounded-xl bg-[#041313] border border-[#0B3333] text-[#9FC0C0] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-[#9FC0C0] leading-relaxed space-y-2 list-decimal pl-4">
                <li>{t('Touchez le bouton Partager de Safari (en bas ou en haut de l’écran).', 'Tap the Share button in Safari.')}</li>
                <li>{t('Choisissez « Sur l’écran d’accueil ».', 'Choose “Add to Home Screen”.')}</li>
                <li>{t('Touchez « Ajouter » : Netpass s’ouvre ensuite comme une application.', 'Tap “Add”: Netpass then opens like an app.')}</li>
              </ol>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
