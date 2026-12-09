import React, { Suspense, lazy, useEffect, useState } from 'react';
import type { Lang, PortalMe } from './types';
// Chaque espace est chargé seulement quand on en a besoin (site plus rapide)
const LoginPage = lazy(() => import('./components/LoginPage').then((m) => ({ default: m.LoginPage })));
const SalePage = lazy(() => import('./components/SalePage').then((m) => ({ default: m.SalePage })));
const AdminConsole = lazy(() => import('./components/AdminConsole').then((m) => ({ default: m.AdminConsole })));
const VendorSpace = lazy(() => import('./components/VendorSpace').then((m) => ({ default: m.VendorSpace })));
// Netpass 2027 : nouvelle interface (l'ancienne reste ouverte depuis « Toutes les options »)
const Shell = lazy(() => import('./v2/Shell').then((m) => ({ default: m.Shell })));
const Connexion = lazy(() => import('./v2/Connexion').then((m) => ({ default: m.Connexion })));
const IphoneClientPublicCard = lazy(() => import('./components/iphone/IphoneClientPublicCard').then((m) => ({ default: m.IphoneClientPublicCard })));

// Netpass 2027 : seulement la nouvelle interface (l'ancienne est retirée)
function lireUi(): 'nouvelle' | 'classique' {
  try {
    window.sessionStorage.removeItem('np_ui');
  } catch {
    // sans importance
  }
  return 'nouvelle';
}

type RouteView = 'main' | 'admin' | 'iphone-card';

function resolveRoute(pathname: string): RouteView {
  if (pathname.startsWith('/iphone-card/')) return 'iphone-card';
  if (pathname.startsWith('/revendeur') || pathname.startsWith('/espace-api') || pathname.startsWith('/admin')) {
    return 'admin';
  }
  return 'main';
}

function getInitialLang(): Lang {
  try {
    const saved = window.localStorage.getItem('geny_lang');
    if (saved === 'en' || saved === 'fr') return saved;
  } catch {
    // ignore storage errors
  }
  return /^en\b/i.test(navigator.language || '') ? 'en' : 'fr';
}

export default function App() {
  const [lang, setLang] = useState<Lang>(getInitialLang);
  const [portalInfo, setPortalInfo] = useState<PortalMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [route, setRoute] = useState<RouteView>(() => resolveRoute(window.location.pathname));
  const [ui, setUi] = useState<'nouvelle' | 'classique'>(lireUi);
  function choisirUi(next: 'nouvelle' | 'classique') {
    try {
      window.sessionStorage.setItem('np_ui', next);
    } catch {
      // sans importance
    }
    setUi(next);
  }

  function handleToggleLang() {
    setLang((prev) => {
      const next: Lang = prev === 'fr' ? 'en' : 'fr';
      try {
        window.localStorage.setItem('geny_lang', next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  // Envoie le modèle du téléphone (ex. SM-A145F) pour que le vendeur voie le nom de l'appareil
  async function sendDeviceModel() {
    try {
      const uad = (navigator as any).userAgentData;
      if (!uad?.getHighEntropyValues) return;
      const { model } = await uad.getHighEntropyValues(['model']);
      if (!model) return;
      await fetch('/api/v1/account/device', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model }) });
    } catch {
      // sans importance
    }
  }

  async function refreshSession() {
    try {
      const res = await fetch('/api/v1/portal/me', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const data = (await res.json()) as PortalMe;
        setPortalInfo(data);
        if (data.signed_in) sendDeviceModel();
      }
    } catch {
      // keep state
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refreshSession();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    }
    const onPop = () => setRoute(resolveRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    const isAdminRoute = route === 'admin' && portalInfo?.role === 'admin';
    if (!portalInfo?.signed_in) {
      document.title = lang === 'en' ? 'Netpass · Reseller area' : 'Netpass · Espace revendeurs';
    } else if (portalInfo?.role === 'vendor') {
      document.title = lang === 'en' ? 'Netpass · Vendor area' : 'Netpass · Espace vendeur';
    } else if (isAdminRoute) {
      document.title = lang === 'en' ? 'Netpass · Admin & Resellers' : 'Netpass · Gestion Revendeurs & API';
    } else {
      document.title = lang === 'en' ? 'Netpass · Your internet pass, with Mobile Money' : 'Netpass · Votre pass internet en Mobile Money';
    }
  }, [portalInfo?.signed_in, portalInfo?.role, route, lang]);

  function navigate(next: RouteView) {
    if (next === 'admin' && portalInfo?.role !== 'admin' && portalInfo?.role !== 'vendor') return;
    setRoute(next);
    const target = next === 'admin' ? '/revendeur' : '/';
    if (window.location.pathname !== target) {
      window.history.pushState(null, '', target);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const splash = (
        <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[#f1f5f4]">
          <div className="w-12 h-12 rounded-2xl bg-white p-1.5 shadow-[0_0_30px_rgba(19,124,124,0.35)]">
            <img src="/netpass-logo.png" alt="Netpass" referrerPolicy="no-referrer" className="w-full h-full object-contain" />
          </div>
          <div className="w-7 h-7 rounded-full border-2 border-[#137C7C]/30 border-t-[#159595] animate-spin" />
        </div>
  );

  return (
    <>
      <Suspense fallback={splash}>
      {route === 'iphone-card' ? (
        <IphoneClientPublicCard
          token={decodeURIComponent(window.location.pathname.replace(/^\/iphone-card\//, '').split('/')[0] || '')}
          lang={lang}
          onToggleLang={handleToggleLang}
        />
      ) : loading ? (
        splash
      ) : ui === 'nouvelle' && !portalInfo?.signed_in ? (
        <Connexion onConnecte={refreshSession} />
      ) : ui === 'nouvelle' && portalInfo?.signed_in ? (
        <Shell
          me={portalInfo}
          onRefresh={refreshSession}
          onAncienne={() => {
            choisirUi('classique');
            if (portalInfo.role === 'admin' || portalInfo.role === 'vendor') navigate('admin');
          }}
          onDeconnecte={() => {
            setPortalInfo({ signed_in: false } as PortalMe);
            refreshSession();
          }}
        />
      ) : !portalInfo?.signed_in ? (
        <LoginPage
          portalInfo={portalInfo}
          lang={lang}
          onToggleLang={handleToggleLang}
          onSignedIn={refreshSession}
        />
      ) : portalInfo.role === 'vendor' && (route === 'admin' || !portalInfo.vendor_key_configured) ? (
        <VendorSpace
          portalInfo={portalInfo}
          lang={lang}
          onToggleLang={handleToggleLang}
          onOpenSale={portalInfo.vendor_key_configured ? () => navigate('main') : undefined}
          onKeyChanged={refreshSession}
          onLoggedOut={() => {
            navigate('main');
            refreshSession();
          }}
        />
      ) : route === 'admin' && portalInfo.role === 'admin' ? (
        <AdminConsole
          portalInfo={portalInfo}
          lang={lang}
          onToggleLang={handleToggleLang}
          onBackToSale={() => navigate('main')}
          onLoggedOut={() => {
            navigate('main');
            refreshSession();
          }}
        />
      ) : (
        <SalePage
          portalInfo={portalInfo}
          lang={lang}
          onToggleLang={handleToggleLang}
          onOpenAdmin={() => navigate('admin')}
          onPhonesSaved={refreshSession}
          onLoggedOut={() => {
            navigate('main');
            refreshSession();
          }}
        />
      )}
      {false ? (
        <button
          type="button"
          onClick={() => {
            choisirUi('nouvelle');
            navigate('main');
          }}
          style={{ position: 'fixed', right: 12, bottom: 12, zIndex: 9999, minHeight: 44, padding: '0 16px', borderRadius: 999, background: '#0f766e', color: '#fff', fontWeight: 700, border: 0, boxShadow: '0 4px 14px rgba(0,0,0,.25)' }}
        >
          ← Nouvelle interface
        </button>
      ) : null}
      </Suspense>
    </>
  );
}
