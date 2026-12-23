// Nouvelle interface Netpass 2027 : en-tête, écrans, menu du bas adapté au rôle
import { ReglePub } from './ReglePub';
import { AnnoncesRecues } from './AnnoncesRecues';
import React, { useEffect, useState } from 'react';
import type { PortalMe } from '../types';
import { Accueil } from './Accueil';
import { AdminAccueil } from './AdminAccueil';
import { Argent } from './Argent';
import { Compte } from './Compte';
import { Reseau } from './Reseau';
import { Vendre } from './Vendre';
import { Ventes } from './Ventes';
import { Alert, Icon } from './ui';
import { Cloche } from './Notifications';
import { entrerEspace } from './theme';
import { Guide, guideDejaVu } from './Guide';
import { IphoneNpvAdminPanel } from '../components/iphone/IphoneNpvAdminPanel';
import { IphoneNpvResellerPanel } from '../components/iphone/IphoneNpvResellerPanel';

type Tab = 'accueil' | 'vendre' | 'ventes' | 'reseau' | 'argent' | 'iphone' | 'compte';
const LABELS: Record<Tab, string> = { accueil: 'Accueil', vendre: 'Vendre', ventes: 'Ventes', reseau: 'Réseau', argent: 'Argent', iphone: 'iPhone', compte: 'Compte' };
const ICONS: Record<Tab, 'home' | 'cart' | 'list' | 'users' | 'wallet' | 'phone' | 'gear'> = { accueil: 'home', vendre: 'cart', ventes: 'list', reseau: 'users', argent: 'wallet', iphone: 'phone', compte: 'gear' };
const TITRES: Record<Tab, string> = { accueil: 'Bonjour', vendre: 'Vendre un forfait', ventes: 'Mes ventes', reseau: 'Mon réseau', argent: 'Mon argent', iphone: 'Accès iPhone', compte: 'Mon compte' };

function tabsPour(me: PortalMe): Tab[] {
  if (me.role === 'admin') return ['accueil', 'vendre', 'ventes', 'reseau', 'iphone', 'compte'];
  if (me.role === 'vendor') return ['accueil', 'vendre', 'ventes', 'reseau', 'iphone', 'compte'];
  // 23/12 : réseau Netpass au prix fixe : la page Argent reste seulement pour vider un ancien solde
  if (me.promoted && me.prix_fixe && !me.retirable) return ['accueil', 'vendre', 'ventes', 'reseau', 'iphone', 'compte'];
  if (me.promoted) return ['accueil', 'vendre', 'ventes', 'reseau', 'argent', 'iphone', 'compte'];
  // Ancien sous-distributeur : garde la page Argent tant qu'il lui reste des gains à retirer
  if (me.retirable) return ['accueil', 'vendre', 'ventes', 'argent', 'iphone', 'compte'];
  return ['accueil', 'vendre', 'ventes', 'iphone', 'compte'];
}

// 15/12 : menu du téléphone allégé (5 boutons max). « Vendre » se fait depuis l'accueil (vente rapide)
// et « Argent » s'ouvre depuis la carte Mon argent de l'accueil ou depuis Compte.
function menuTelephone(tabs: Tab[]): Tab[] {
  return tabs.filter((t) => t !== 'vendre' && t !== 'argent');
}

export function Shell({ me, onRefresh, onDeconnecte }: { me: PortalMe; onAncienne?: () => void; onRefresh: () => void; onDeconnecte: () => void }) {
  const tabs = tabsPour(me);
  const [tab, setTab] = useState<Tab>(() => {
    const h = window.location.hash.replace('#', '') as Tab;
    return tabs.includes(h) ? h : 'accueil';
  });
  const [planChoisi, setPlanChoisi] = useState('');
  const [ajout, setAjout] = useState(false);
  const [outilAOuvrir, setOutilAOuvrir] = useState<string | null>(null);
  const [recharge, setRecharge] = useState(0);
  const [outilCle, setOutilCle] = useState(0);
  const [recherche, setRecherche] = useState('');
  const [guide, setGuide] = useState(() => !guideDejaVu());
  // Thème sombre par défaut seulement dans l'espace connecté
  // (fait dès le premier affichage pour que Compte > Apparence montre le bon choix)
  useState(() => entrerEspace(true));
  useEffect(() => {
    entrerEspace(true);
    return () => entrerEspace(false);
  }, []);
  useEffect(() => {
    if (window.location.hash !== `#${tab}`) window.history.replaceState(null, '', `#${tab}`);
    window.scrollTo({ top: 0 });
  }, [tab]);
  function go(t: string) {
    if (t === 'vendre:recharger') {
      setPlanChoisi('');
      setRecharge((n) => Math.abs(n) + 1);
      setTab('vendre');
    } else if (t.startsWith('vendre:plan:')) {
      setPlanChoisi(t.slice('vendre:plan:'.length));
      setRecharge((n) => -Math.abs(n) - 1);
      setTab('vendre');
    } else if (t.startsWith('compte:')) {
      setOutilAOuvrir(t.slice('compte:'.length));
      setOutilCle((n) => n + 1);
      setTab('compte');
    } else if (t.startsWith('reseau:chercher:')) {
      setRecherche(t.slice('reseau:chercher:'.length));
      setTab('reseau');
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
                if (t === 'reseau') setRecherche('');
                if (t === 'compte') setOutilAOuvrir(null);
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
            {tab === 'vendre' || tab === 'argent' ? (
              <button type="button" onClick={() => setTab('accueil')} aria-label="Retour à l’accueil" className="w-[34px] h-[34px] rounded-xl bg-white border border-slate-200 inline-flex items-center justify-center lg:hidden">
                <Icon name="back" size={20} />
              </button>
            ) : (
              <img src="/netpass-192.png" alt="" width={34} height={34} className="rounded-xl bg-white lg:hidden" />
            )}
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
      <main className="np-principal max-w-xl lg:max-w-4xl mx-auto px-4 lg:px-8 pt-4 lg:pt-6 pb-40 lg:pb-12">
        {me.role !== 'admin' && (tab === 'accueil' || tab === 'vendre') ? <ReglePub className="mb-4" /> : null}
        {me.role !== 'admin' && tab === 'accueil' ? <AnnoncesRecues className="mb-4" /> : null}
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
          <Vendre key={recharge} me={me} onPhonesSaved={onRefresh} recharger={recharge > 0} planInitial={recharge < 0 ? planChoisi : ''} />
        ) : tab === 'ventes' ? (
          <Ventes showGain={me.role !== 'reseller' || Boolean(me.promoted && !me.prix_fixe)} />
        ) : tab === 'reseau' ? (
          <Reseau key={recherche} me={me} ouvrirAjout={ajout} onAjoutOuvert={() => setAjout(false)} rechercheInitiale={recherche} />
        ) : tab === 'argent' ? (
          <Argent prixFixe={Boolean(me.prix_fixe)} />
        ) : tab === 'iphone' ? (
          me.role === 'admin' ? (
            <IphoneNpvAdminPanel lang={document.documentElement.lang === 'en' ? 'en' : 'fr'} onUnauthorized={() => onDeconnecte()} />
          ) : (
            <IphoneNpvResellerPanel lang={document.documentElement.lang === 'en' ? 'en' : 'fr'} onUnauthorized={() => onDeconnecte()} />
          )
        ) : (
          <Compte key={outilCle} me={me} onRefresh={onRefresh} onDeconnecte={onDeconnecte} ouvrir={outilAOuvrir} go={go} />
        )}
      </main>
      </div>
      {/* Bouton Vendre flottant (téléphone) */}
      {!vendeurSansCle && (tab === 'accueil' || tab === 'ventes') && tabs.includes('vendre') ? (
        <button
          type="button"
          onClick={() => {
            setRecharge(0);
            setPlanChoisi('');
            setTab('vendre');
          }}
          className="np-fab lg:hidden fixed right-4 z-30 h-14 pl-4 pr-5 rounded-full bg-[#14b8a6] text-[#042f2b] font-bold text-[16px] inline-flex items-center gap-2 shadow-lg shadow-teal-500/30"
          style={{ bottom: 'calc(80px + env(safe-area-inset-bottom))' }}
        >
          <Icon name="plus" size={22} /> Vendre
        </button>
      ) : null}
      {guide ? <Guide me={me} onFini={() => setGuide(false)} /> : null}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200" aria-label="Menu principal" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="max-w-xl mx-auto flex">
          {menuTelephone(tabs).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                if (t === 'vendre') setRecharge(0);
                if (t === 'reseau') setRecherche('');
                if (t === 'compte') setOutilAOuvrir(null);
                setTab(t);
              }}
              aria-current={tab === t || (t === 'accueil' && (tab === 'vendre' || tab === 'argent')) ? 'page' : undefined}
              className={`flex-1 min-h-16 flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${tab === t || (t === 'accueil' && (tab === 'vendre' || tab === 'argent')) ? 'text-[#0f766e]' : 'text-slate-500'}`}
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
