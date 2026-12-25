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
  // Sur PC, l'accueil et la vente utilisent toute la largeur (deux colonnes)
  const large = tab === 'accueil' || tab === 'vendre' ? 'lg:max-w-6xl' : 'lg:max-w-4xl';
  const role = me.role === 'admin' ? 'Admin' : me.role === 'vendor' ? 'Vendeur' : me.promoted ? 'Distributeur' : 'Revendeur';
  return (
    <div className="min-h-screen bg-base-200 text-base-content np-police">
      {/* Version PC (07/12) : menu fixe à gauche sur grand écran, à la place du menu du bas */}
      <aside className="np-cote hidden lg:flex fixed inset-y-0 left-0 z-30 w-64 flex-col bg-base-100 border-r border-base-300 px-4 py-5 gap-6">
        <div className="flex items-center gap-2.5 px-2">
          <img src="/netpass-192.png" alt="" width={38} height={38} className="rounded-field bg-base-100" />
          <span className="flex flex-col min-w-0">
            <b className="text-lg leading-tight">Netpass</b>
            <span className="text-xs text-base-content/70 truncate">{me.name}</span>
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
              className={`min-h-12 px-3.5 rounded-field flex items-center gap-3 text-base font-semibold text-left ${tab === t ? 'bg-primary/10 text-primary' : 'text-base-content/75 hover:bg-base-200'}`}
            >
              <Icon name={ICONS[t]} size={20} />
              {TITRES[t] === 'Bonjour' ? LABELS[t] : TITRES[t]}
            </button>
          ))}
        </nav>
        <span className={`badge badge-soft font-semibold mt-auto self-start ${me.promoted ? 'badge-accent' : 'badge-primary'}`}>{role}</span>
      </aside>
      <header className="sticky top-0 z-20 bg-base-200/95 backdrop-blur lg:pl-64">
        <div className={`max-w-xl ${large} mx-auto px-4 lg:px-8 h-16 lg:h-20 flex items-center justify-between gap-3`}>
          <div className="flex items-center gap-2.5 min-w-0">
            {tab === 'vendre' || tab === 'argent' ? (
              <button type="button" onClick={() => setTab('accueil')} aria-label="Retour à l’accueil" className="w-[34px] h-[34px] rounded-field bg-base-100 border border-base-300 inline-flex items-center justify-center lg:hidden">
                <Icon name="back" size={20} />
              </button>
            ) : (
              <img src="/netpass-192.png" alt="" width={34} height={34} className="rounded-field bg-base-100 lg:hidden" />
            )}
            <div className="flex flex-col min-w-0">
              <span className="text-xs text-base-content/70 leading-tight">{tab === 'accueil' ? 'Bonjour' : 'Netpass'}</span>
              <h1 className="m-0 text-lg lg:text-2xl font-bold leading-tight truncate">{tab === 'accueil' ? me.name : TITRES[tab]}</h1>
            </div>
          </div>
          <span className="flex items-center gap-1.5 shrink-0">
            <span className={`badge badge-soft font-semibold ${me.promoted ? 'badge-accent' : 'badge-primary'}`}>{role}</span>
            <Cloche login={me.login || me.name || "moi"} go={go} />
          </span>
        </div>
      </header>
      <div className="lg:pl-64">
      <main className={`np-principal max-w-xl ${large} mx-auto px-4 lg:px-8 pt-2 lg:pt-4 pb-28 lg:pb-12`}>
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
              className="min-h-12 rounded-field bg-primary text-primary-content font-semibold">
              Ajouter ma clé API
            </button>
          </div>
        ) : tab === 'accueil' ? (
          me.role === 'admin' ? <AdminAccueil go={go} /> : <Accueil me={me} go={go} />
        ) : tab === 'vendre' ? (
          <Vendre key={recharge} me={me} onPhonesSaved={onRefresh} recharger={recharge > 0} planInitial={recharge < 0 ? planChoisi : ''} />
        ) : tab === 'ventes' ? (
          <Ventes showGain={me.role !== 'reseller' || Boolean(me.promoted)} />
        ) : tab === 'reseau' ? (
          <Reseau key={recherche} me={me} ouvrirAjout={ajout} onAjoutOuvert={() => setAjout(false)} rechercheInitiale={recherche} />
        ) : tab === 'argent' ? (
          <Argent />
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
      {guide ? <Guide me={me} onFini={() => setGuide(false)} /> : null}
      {/* Menu du téléphone : « Vendre » est dans la barre, il ne cache plus les montants */}
      <nav className="dock lg:hidden z-30 bg-base-100 border-t border-base-300 px-1.5" aria-label="Menu principal">
        {menuTelephone(tabs).map((t) => {
          const actif = tab === t || (t === 'accueil' && tab === 'argent');
          return (
            <button
              key={t}
              type="button"
              onClick={() => {
                if (t === 'reseau') setRecherche('');
                if (t === 'compte') setOutilAOuvrir(null);
                setTab(t);
              }}
              aria-current={actif ? 'page' : undefined}
              className={`gap-0.5 ${actif ? 'dock-active text-primary' : 'text-base-content/70'}`}
            >
              <Icon name={ICONS[t]} size={21} />
              <span className="dock-label text-[11px] font-semibold">{LABELS[t]}</span>
            </button>
          );
        })}
        {!vendeurSansCle && tabs.includes('vendre') ? (
          <button
            type="button"
            onClick={() => {
              setRecharge(0);
              setPlanChoisi('');
              setTab('vendre');
            }}
            aria-current={tab === 'vendre' ? 'page' : undefined}
            className="gap-0.5 h-13 basis-16! w-16 shrink-0 my-1.5 ml-1.5 rounded-field bg-primary text-primary-content hover:opacity-100"
          >
            <Icon name="plus" size={21} />
            <span className="dock-label text-[11px] font-bold">Vendre</span>
          </button>
        ) : null}
      </nav>
    </div>
  );
}
