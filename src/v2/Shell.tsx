// Nouvelle interface Netpass 2027 : en-tête, écrans, menu du bas adapté au rôle
import React, { useEffect, useState } from 'react';
import type { PortalMe } from '../types';
import { Accueil } from './Accueil';
import { AdminAccueil } from './AdminAccueil';
import { Argent } from './Argent';
import { Compte } from './Compte';
import { Reseau } from './Reseau';
import { Vendre } from './Vendre';
import { Ventes } from './Ventes';
import { Transactions } from './Transactions';
import { Alert, Icon, Segments } from './ui';
import { Cloche } from './Notifications';
import { IphoneNpvAdminPanel } from '../components/iphone/IphoneNpvAdminPanel';
import { IphoneNpvResellerPanel } from '../components/iphone/IphoneNpvResellerPanel';

type Tab = 'accueil' | 'vendre' | 'ventes' | 'reseau' | 'argent' | 'iphone' | 'compte';
const LABELS: Record<Tab, string> = { accueil: 'Accueil', vendre: 'Vendre', ventes: 'Ventes', reseau: 'Réseau', argent: 'Argent', iphone: 'iPhone', compte: 'Compte' };
const ICONS: Record<Tab, 'home' | 'cart' | 'list' | 'users' | 'wallet' | 'phone' | 'gear'> = { accueil: 'home', vendre: 'cart', ventes: 'list', reseau: 'users', argent: 'wallet', iphone: 'phone', compte: 'gear' };
const TITRES: Record<Tab, string> = { accueil: 'Bonjour', vendre: 'Vendre un forfait', ventes: 'Mes ventes', reseau: 'Mon réseau', argent: 'Mon argent', iphone: 'Accès iPhone', compte: 'Mon compte' };

function tabsPour(me: PortalMe): Tab[] {
  if (me.role === 'admin') return ['accueil', 'vendre', 'ventes', 'reseau', 'iphone', 'compte'];
  if (me.role === 'vendor') return ['accueil', 'vendre', 'ventes', 'reseau', 'iphone', 'compte'];
  if (me.promoted) return ['accueil', 'vendre', 'ventes', 'reseau', 'argent', 'iphone', 'compte'];
  // Ancien sous-distributeur : garde la page Argent tant qu'il lui reste des gains à retirer
  if (me.retirable) return ['accueil', 'vendre', 'ventes', 'argent', 'iphone', 'compte'];
  return ['accueil', 'vendre', 'ventes', 'iphone', 'compte'];
}

export function Shell({ me, onRefresh, onDeconnecte }: { me: PortalMe; onAncienne?: () => void; onRefresh: () => void; onDeconnecte: () => void }) {
  const tabs = tabsPour(me);
  const [tab, setTab] = useState<Tab>(() => {
    const h = window.location.hash.replace('#', '') as Tab;
    return tabs.includes(h) ? h : me.role === 'reseller' && !me.promoted ? 'vendre' : 'accueil';
  });
  const [ajout, setAjout] = useState(false);
  const [outilAOuvrir, setOutilAOuvrir] = useState<string | null>(null);
  const [recharge, setRecharge] = useState(0);
  useEffect(() => {
    if (window.location.hash !== `#${tab}`) window.history.replaceState(null, '', `#${tab}`);
    window.scrollTo({ top: 0 });
  }, [tab]);
  function go(t: string) {
    if (t === 'vendre:recharger') {
      setRecharge((n) => n + 1);
      setTab('vendre');
    } else if (t === 'reseau:ajouter') {
      setAjout(true);
      setTab('reseau');
    } else if (tabs.includes(t as Tab)) setTab(t as Tab);
  }
  const vendeurSansCle = me.role === 'vendor' && !me.vendor_key_configured;
  const role = me.role === 'admin' ? 'Admin' : me.role === 'vendor' ? 'Vendeur' : me.promoted ? 'Distributeur' : 'Revendeur';
  return (
    <div className="min-h-screen bg-[#f1f5f4] text-slate-900" style={{ fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' }}>
      {/* Version PC (07/12) : menu fixe à gauche sur grand écran, à la place du menu du bas */}
      <aside className="np-cote hidden lg:flex fixed inset-y-0 left-0 z-30 w-64 flex-col bg-white border-r border-slate-200 px-4 py-5 gap-6">
        <div className="flex items-center gap-2.5 px-2">
          <img src="/netpass-192.png" alt="" width={38} height={38} className="rounded-xl bg-white" />
          <span className="flex flex-col min-w-0">
            <b className="text-[18px] leading-tight">Netpass</b>
            <span className="text-[12px] text-slate-500 truncate">{me.name}</span>
          </span>
        </div>
        <nav className="flex flex-col gap-1" aria-label="Menu PC">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                if (t === 'vendre') setRecharge(0);
                setTab(t);
              }}
              aria-current={tab === t ? 'page' : undefined}
              className={`min-h-12 px-3.5 rounded-xl flex items-center gap-3 text-[15px] font-semibold text-left ${tab === t ? 'bg-teal-50 text-[#0f766e]' : 'text-slate-600 hover:bg-slate-100'}`}
            >
              <Icon name={ICONS[t]} size={20} />
              {TITRES[t] === 'Bonjour' ? LABELS[t] : TITRES[t]}
            </button>
          ))}
        </nav>
        <span className={`mt-auto self-start text-[12px] font-semibold px-2.5 py-1 rounded-full ${me.promoted ? 'bg-amber-100 text-amber-800' : 'bg-teal-100 text-teal-800'}`}>{role}</span>
      </aside>
      <header className="sticky top-0 z-20 bg-[#f1f5f4]/95 backdrop-blur border-b border-slate-200/70 lg:pl-64">
        <div className="max-w-xl lg:max-w-4xl mx-auto px-4 lg:px-8 h-16 lg:h-20 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/netpass-192.png" alt="" width={34} height={34} className="rounded-xl bg-white lg:hidden" />
            <div className="flex flex-col min-w-0">
              <span className="text-[12px] text-slate-500 leading-tight">{tab === 'accueil' ? 'Bonjour' : 'Netpass'}</span>
              <h1 className="m-0 text-[19px] lg:text-[24px] font-bold leading-tight truncate">{tab === 'accueil' ? me.name : TITRES[tab]}</h1>
            </div>
          </div>
          <span className="flex items-center gap-1.5 shrink-0">
            <span className={`text-[12px] font-semibold px-2.5 py-1 rounded-full ${me.promoted ? 'bg-amber-100 text-amber-800' : 'bg-teal-100 text-teal-800'}`}>{role}</span>
            <Cloche login={me.login || me.name || "moi"} go={go} />
          </span>
        </div>
      </header>
      <div className="lg:pl-64">
      <main className="np-principal max-w-xl lg:max-w-4xl mx-auto px-4 lg:px-8 pt-4 lg:pt-6 pb-28 lg:pb-12">
        {vendeurSansCle && tab !== 'compte' ? (
          <div className="flex flex-col gap-3">
            <Alert tone="amber">Pour vendre, ajoutez d’abord votre clé API Geny.</Alert>
            <button
              type="button"
              onClick={() => {
                setOutilAOuvrir('cle');
                setTab('compte');
              }}
              className="min-h-12 rounded-xl bg-[#0f766e] text-white font-semibold">
              Ajouter ma clé API
            </button>
          </div>
        ) : tab === 'accueil' ? (
          me.role === 'admin' ? <AdminAccueil go={go} /> : <Accueil me={me} go={go} />
        ) : tab === 'vendre' ? (
          <Vendre key={recharge} me={me} onPhonesSaved={onRefresh} recharger={recharge > 0} />
        ) : tab === 'ventes' ? (
          me.role === 'admin' || me.role === 'vendor' ? (
            <VentesEtReseau role={me.role} />
          ) : (
            <Ventes showGain={me.role !== 'reseller' || Boolean(me.promoted)} />
          )
        ) : tab === 'reseau' ? (
          <Reseau me={me} ouvrirAjout={ajout} onAjoutOuvert={() => setAjout(false)} />
        ) : tab === 'argent' ? (
          <Argent />
        ) : tab === 'iphone' ? (
          me.role === 'admin' ? (
            <IphoneNpvAdminPanel lang={document.documentElement.lang === 'en' ? 'en' : 'fr'} onUnauthorized={() => onDeconnecte()} />
          ) : (
            <IphoneNpvResellerPanel lang={document.documentElement.lang === 'en' ? 'en' : 'fr'} onUnauthorized={() => onDeconnecte()} />
          )
        ) : (
          <Compte me={me} onRefresh={onRefresh} onDeconnecte={onDeconnecte} ouvrir={outilAOuvrir} go={go} />
        )}
      </main>
      </div>
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200" aria-label="Menu principal" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="max-w-xl mx-auto flex">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                if (t === 'vendre') setRecharge(0);
                setTab(t);
              }}
              aria-current={tab === t ? 'page' : undefined}
              className={`flex-1 min-h-16 flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${tab === t ? 'text-[#0f766e]' : 'text-slate-500'}`}
            >
              <Icon name={ICONS[t]} size={22} />
              {LABELS[t]}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

// Admin et vendeur : « Mes ventes » (comme avant) ou « Tout mon réseau » (ventes + retraits de tout le réseau)
function VentesEtReseau({ role }: { role: 'admin' | 'vendor' }) {
  const [vue, setVue] = useState<'ventes' | 'reseau'>(() => (sessionStorage.getItem('np_ventes_vue') === 'reseau' ? 'reseau' : 'ventes'));
  useEffect(() => sessionStorage.setItem('np_ventes_vue', vue), [vue]);
  return (
    <div className="flex flex-col gap-3">
      <Segments
        value={vue}
        onChange={setVue}
        items={[
          { id: 'ventes', label: 'Mes ventes' },
          { id: 'reseau', label: 'Tout mon réseau' },
        ]}
      />
      {vue === 'ventes' ? <Ventes showGain /> : <Transactions role={role} />}
    </div>
  );
}
