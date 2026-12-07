import React, { useEffect, useState } from 'react';
import { Banknote, BarChart3, LogOut, Languages, MessageCircle, Settings, ShoppingBag, Ticket, UserCog, Users } from 'lucide-react';
import { AccountSettingsModal } from './AccountSettingsModal';
import { VendorApiKeyCard } from './VendorApiKeyCard';
import { VendorWebhookCard } from './VendorWebhookCard';
import { VendorResellersCard } from './VendorResellersCard';
import { WithdrawalsCard } from './WithdrawalsCard';
import { VendorAccountCard } from './VendorAccountCard';
import { DistributorsCard } from './DistributorsCard';
import { VendorPauseBanner } from './VendorPauseBanner';
import { DashboardCard } from './DashboardCard';
import { CodesSearchCard } from './CodesSearchCard';
import { WhatsAppBotCard } from './WhatsAppBotCard';
import { AnnouncementBanner } from './AnnouncementBanner';
import type { Lang, PortalMe } from '../types';

interface VendorSpaceProps {
  portalInfo: PortalMe;
  lang: Lang;
  onToggleLang: () => void;
  onLoggedOut: () => void;
  onOpenSale?: () => void;
  onKeyChanged?: () => void;
}

type Tab = 'dashboard' | 'codes' | 'resellers' | 'withdrawals' | 'whatsapp' | 'settings';
const TAB_KEY = 'netpass.vendor.tab';

export function VendorSpace({ portalInfo, lang, onToggleLang, onLoggedOut, onOpenSale, onKeyChanged }: VendorSpaceProps) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const keyConfigured = Boolean(portalInfo.vendor_key_configured);
  const [showAccount, setShowAccount] = useState(false);
  const [tab, setTabState] = useState<Tab>(() => {
    if (!keyConfigured) return 'settings';
    try {
      const v = localStorage.getItem(TAB_KEY) as Tab | null;
      if (v && ['dashboard', 'codes', 'resellers', 'withdrawals', 'whatsapp', 'settings'].includes(v)) return v;
    } catch {
      // stockage indisponible : onglet par défaut
    }
    return 'dashboard';
  });
  const [codesReseller, setCodesReseller] = useState('');
  const [resellers, setResellers] = useState<{ login: string; name: string }[]>([]);
  const [pendingWithdrawals, setPendingWithdrawals] = useState(0);

  function setTab(v: Tab) {
    setTabState(v);
    try {
      localStorage.setItem(TAB_KEY, v);
    } catch {
      // rien
    }
  }

  useEffect(() => {
    fetch('/api/v1/vendor/resellers')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setResellers((d.resellers || []).map((r: any) => ({ login: r.login, name: r.name || r.login }))))
      .catch(() => {});
    fetch('/api/v1/vendor/withdrawals')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setPendingWithdrawals((d.withdrawals || []).filter((w: any) => w.status === 'pending').length))
      .catch(() => {});
  }, [tab]);

  const tabs: { id: Tab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'dashboard', label: t('Tableau de bord', 'Dashboard'), icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'codes', label: t('Codes vendus', 'Sold codes'), icon: <Ticket className="w-4 h-4" /> },
    { id: 'resellers', label: t('Revendeurs', 'Resellers'), icon: <Users className="w-4 h-4" /> },
    { id: 'withdrawals', label: t('Mon compte', 'My account'), icon: <Banknote className="w-4 h-4" />, badge: pendingWithdrawals },
    { id: 'whatsapp', label: t('Bot WhatsApp', 'WhatsApp bot'), icon: <MessageCircle className="w-4 h-4" /> },
    { id: 'settings', label: t('Réglages', 'Settings'), icon: <Settings className="w-4 h-4" /> },
  ];

  async function logout() {
    await fetch('/api/v1/portal/logout', { method: 'POST' }).catch(() => {});
    onLoggedOut();
  }

  return (
    <div className="min-h-screen bg-[#041313] text-white">
      <header className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-[#0B3333]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 shrink-0 rounded-xl bg-white p-1">
            <img src="/netpass-logo.png" alt="Netpass" className="w-full h-full object-contain" />
          </div>
          <div className="min-w-0">
            <div className="font-bold">Netpass</div>
            <div className="text-xs text-[#9FC0C0] truncate">
              {t('Espace vendeur', 'Vendor area')} · {portalInfo.name || portalInfo.login}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAccount(true)}
            className="flex items-center gap-1 rounded-lg border border-[#0B3333] px-3 py-2 text-sm text-[#9FC0C0] hover:bg-[#061B1B]"
          >
            <UserCog className="w-4 h-4" />
            <span className="hidden sm:inline">{t('Mon compte', 'My account')}</span>
          </button>
          <button
            type="button"
            onClick={onToggleLang}
            className="flex items-center gap-1 rounded-lg border border-[#0B3333] px-3 py-2 text-sm text-[#9FC0C0] hover:bg-[#061B1B]"
          >
            <Languages className="w-4 h-4" />
            {lang === 'en' ? 'FR' : 'EN'}
          </button>
          <button
            type="button"
            onClick={logout}
            className="flex items-center gap-1 rounded-lg border border-[#0B3333] px-3 py-2 text-sm text-[#9FC0C0] hover:bg-[#061B1B]"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">{t('Déconnexion', 'Sign out')}</span>
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-8 space-y-4">
        <h1 className="text-2xl font-bold">
          {t('Bienvenue', 'Welcome')}, {portalInfo.name || portalInfo.login}
        </h1>
        <AnnouncementBanner lang={lang} />
        {onOpenSale && (
          <button
            type="button"
            onClick={onOpenSale}
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#137C7C] hover:bg-[#159595] px-4 py-3.5 font-semibold"
          >
            <ShoppingBag className="w-5 h-5" />
            {t('Ouvrir ma page de vente', 'Open my sales page')}
          </button>
        )}
        <nav className="-mx-4 sm:mx-0 px-4 sm:px-0 overflow-x-auto">
          <div className="flex gap-1.5 min-w-max">
            {tabs.map((x) => (
              <button
                key={x.id}
                type="button"
                onClick={() => setTab(x.id)}
                aria-current={tab === x.id ? 'page' : undefined}
                className={`h-10 px-3 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer border ${
                  tab === x.id ? 'bg-[#137C7C] border-[#137C7C] text-white' : 'border-[#0B3333] text-[#9FC0C0] hover:bg-[#061B1B]'
                }`}
              >
                {x.icon}
                {x.label}
                {!!x.badge && (
                  <span className="text-[10px] font-bold rounded-full bg-amber-400 text-[#041313] px-1.5 min-w-[18px] text-center">{x.badge}</span>
                )}
              </button>
            ))}
          </div>
        </nav>
        {!keyConfigured && tab !== 'settings' && (
          <button
            type="button"
            onClick={() => setTab('settings')}
            className="w-full text-left text-xs rounded-xl bg-amber-400/10 border border-amber-400/30 text-amber-200 px-3 py-2.5 cursor-pointer"
          >
            {t('Ajoutez d’abord votre clé API Geny dans « Réglages » pour pouvoir vendre.', 'First add your Geny API key in “Settings” to start selling.')}
          </button>
        )}
        <VendorPauseBanner lang={lang} onOpenAccount={() => setTab('withdrawals')} />
        {tab === 'dashboard' && (
          <>
            <DashboardCard
              lang={lang}
              onShowCodes={(login) => {
                setCodesReseller(login);
                setTab('codes');
              }}
            />
            {keyConfigured && <DistributorsCard lang={lang} base="/api/v1/vendor/resellers" onOpen={() => setTab('resellers')} />}
          </>
        )}
        {tab === 'codes' && (
          <CodesSearchCard
            lang={lang}
            reseller={codesReseller}
            onResellerChange={setCodesReseller}
            resellers={[{ login: portalInfo.login || '', name: t('Mes ventes directes', 'My direct sales') }, ...resellers]}
          />
        )}
        {tab === 'resellers' && <VendorResellersCard lang={lang} keyConfigured={keyConfigured} />}
        {tab === 'withdrawals' && (
          <>
            <VendorAccountCard lang={lang} />
            <WithdrawalsCard lang={lang} />
          </>
        )}
        {tab === 'whatsapp' && <WhatsAppBotCard lang={lang} />}
        {tab === 'settings' && (
          <>
            <VendorApiKeyCard lang={lang} onChanged={onKeyChanged} />
            <VendorWebhookCard lang={lang} keyConfigured={keyConfigured} />
          </>
        )}
      </main>
      {showAccount && (
        <AccountSettingsModal
          lang={lang}
          login={portalInfo.login || ''}
          currentName={portalInfo.name || ''}
          onClose={() => setShowAccount(false)}
          onChanged={() => onKeyChanged?.()}
        />
      )}
    </div>
  );
}
