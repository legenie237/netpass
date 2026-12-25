// Accueil : chiffres du jour, raccourcis, dernières ventes
import React, { useEffect, useState } from 'react';
import type { PortalMe } from '../types';
import { api, fcfa } from './api';
import { Alert, Card, Icon, Spinner } from './ui';
import { DetailVente, LigneVente, type Vente } from './Ventes';
import { Classement } from './Classement';
import { MonArgentResume } from './MonArgentResume';
import { Comptoir, RechercheReseau } from './Comptoir';

type Periode = 'today' | 'd7' | 'd30';

export function Accueil({ me, go }: { me: PortalMe; go: (tab: string) => void }) {
  const [dash, setDash] = useState<any>(null);
  const [ventes, setVentes] = useState<Vente[] | null>(null);
  const [p, setP] = useState<Periode>('today');
  const [err, setErr] = useState('');
  const [detail, setDetail] = useState<Vente | null>(null);
  const [classement, setClassement] = useState(false);
  useEffect(() => {
    api('/api/v1/dashboard?days=30').then(setDash).catch((e) => setErr(e.message));
    api<{ orders: Vente[] }>('/api/v1/codes?limit=4')
      .then((r) => setVentes(r.orders))
      .catch(() => setVentes([]));
  }, []);
  const per = dash?.periods?.[p];
  const titre = { today: 'Aujourd’hui', d7: '7 jours', d30: '30 jours' }[p];
  // Courbe et comparaison avec la période d'avant (gains, ou montant vendu pour un revendeur simple)
  const serie: { date: string; sales: number; revenue: number; gain: number }[] = dash?.series || [];
  const val = (x: { revenue: number; gain: number }) => (me.role === 'reseller' && !me.promoted ? x.revenue : x.gain);
  const n = p === 'd30' ? 30 : 7;
  const barres = serie.slice(-n).map(val);
  const lg = p === 'today' ? 1 : n;
  const actuel = serie.slice(-lg).reduce((a, x) => a + val(x), 0);
  const avant = serie.length >= 2 * lg ? serie.slice(-2 * lg, -lg).reduce((a, x) => a + val(x), 0) : 0;
  const evol = avant > 0 ? Math.round(((actuel - avant) / avant) * 100) : null;
  const gere = me.role === 'admin' || me.role === 'vendor' || Boolean(me.promoted);
  const simple = me.role === 'reseller' && !me.promoted;
  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:gap-6 lg:items-start">
      <div className="contents lg:flex lg:flex-col lg:gap-6">
      <section className="np-billet order-1" aria-label={titre}>
        <div className="np-billet-haut px-5 pt-4 pb-5 flex flex-col gap-1">
          <ChoixPeriode p={p} onChange={setP} />
          {per ? (
            <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between lg:gap-10">
              <div className="flex flex-col gap-1.5 shrink-0">
                <span className="text-sm text-white/85 pt-3">{simple ? (gere ? 'Montant vendu · tout mon réseau' : 'Montant vendu') : gere ? 'Mes gains · tout mon réseau' : 'Mes gains'}</span>
                <b className="np-chiffres text-[2.75rem] leading-none tracking-tight font-extrabold">{fcfa(simple ? per.revenue : per.gain)}</b>
                {evol !== null ? (
                  <span className="text-xs text-white/85">
                    {evol >= 0 ? '▲' : '▼'} {evol >= 0 ? '+' : ''}
                    {evol} % par rapport {p === 'today' ? 'à hier' : p === 'd7' ? 'aux 7 jours d’avant' : 'aux 30 jours d’avant'}
                  </span>
                ) : null}
              </div>
              <Barres valeurs={barres} />
            </div>
          ) : (
            <div className="py-6">
              <span className="loading loading-spinner loading-lg" aria-label="Chargement" />
            </div>
          )}
        </div>
        {per ? (
          <div className="np-billet-bas px-5 pt-4 pb-4 grid grid-cols-2 gap-4">
            <Chiffre titre={`Ventes · ${titre.toLowerCase()}`} valeur={String(per.sales)} sous={per.pending || per.failed ? `${per.pending ? `${per.pending} en cours` : ''}${per.pending && per.failed ? ' · ' : ''}${per.failed ? `${per.failed} échouées` : ''}` : 'aucune échouée'} />
            <Chiffre titre="Encaissé" valeur={fcfa(per.revenue)} sous={gere ? 'par tout mon réseau' : simple ? 'payé par mes clients' : 'payé par les clients'} />
          </div>
        ) : null}
      </section>
      {err ? <Alert>{err}</Alert> : null}
      <div className="order-2">
        <Comptoir go={go} max={gere ? 3 : 5} />
      </div>
      <div className="order-5">
      <Card className="px-4 py-3">
        <div className="flex items-center justify-between pb-1">
          <h2 className="m-0 text-lg font-bold">Dernières ventes</h2>
          <button type="button" onClick={() => go('ventes')} className="min-h-10 text-sm font-semibold text-primary">
            Tout voir
          </button>
        </div>
        {ventes === null ? (
          <div className="py-6 flex justify-center">
            <Spinner />
          </div>
        ) : ventes.length === 0 ? (
          <p className="text-sm text-base-content/70 py-3 m-0">Pas encore de vente.</p>
        ) : (
          ventes.map((v) => <LigneVente key={v.order_ref} v={v} showGain={!simple} onClick={() => setDetail(v)} />)
        )}
      </Card>
      </div>
      </div>
      <div className="contents lg:flex lg:flex-col lg:gap-6">
        {gere ? <div className="order-3"><RechercheReseau go={go} texte="Chercher un revendeur" /></div> : null}
        {me.role === 'vendor' || me.promoted || me.retirable ? <div className="order-4"><MonArgentResume role={me.role === 'vendor' ? 'vendeur' : 'distributeur'} go={go} /></div> : null}
        <div className="order-6 empty:hidden">
      {gere && dash?.resellers?.length ? (
        <Card className="px-4 py-3">
          <div className="flex items-center justify-between gap-2 pb-1">
            <h2 className="m-0 text-lg font-bold">Qui vend le plus (30 jours)</h2>
            <button type="button" onClick={() => setClassement(true)} className="text-sm font-semibold text-primary min-h-9">
              Classement
            </button>
          </div>
          <Classement open={classement} onClose={() => setClassement(false)} />
          <Podium liste={dash.resellers.slice(0, 5)} montant={simple} />
        </Card>
      ) : null}
        </div>
      </div>
      <DetailVente v={detail} onClose={() => setDetail(null)} showGain={!simple} />
    </div>
  );
}

/** Aujourd'hui / 7 jours / 30 jours, sur le ticket (vendeurs et admin) */
export function ChoixPeriode({ p, onChange }: { p: Periode; onChange: (p: Periode) => void }) {
  return (
    <div className="flex items-center gap-1 -ml-1.5" role="radiogroup" aria-label="Période">
      {(['today', 'd7', 'd30'] as Periode[]).map((id) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={p === id}
          onClick={() => onChange(id)}
          className={`h-9 px-3.5 rounded-full whitespace-nowrap text-sm font-semibold ${p === id ? 'bg-[#fff] text-[#0b5751]' : 'text-white/85 hover:bg-white/10'}`}
        >
          {{ today: 'Aujourd’hui', d7: '7 jours', d30: '30 jours' }[id]}
        </button>
      ))}
    </div>
  );
}

function Barres({ valeurs }: { valeurs: number[] }) {
  const max = Math.max(1, ...valeurs);
  if (!valeurs.length) return null;
  return (
    <div className={`flex items-end h-16 lg:h-24 mt-4 lg:mt-0 lg:flex-1 lg:max-w-md ${valeurs.length > 7 ? 'gap-[3px]' : 'gap-2'}`} aria-hidden="true">
      {valeurs.map((v, i) => (
        <span
          key={i}
          className={`np-barre flex-1 rounded-t-[5px] rounded-b-[2px] ${i === valeurs.length - 1 ? 'bg-[#5eead4]' : 'bg-white/25'}`}
          style={{ height: `${Math.max(6, (v / max) * 100)}%`, animationDelay: `${i * 25}ms` }}
        />
      ))}
    </div>
  );
}

export function Chiffre({ titre, valeur, sous }: { titre: string; valeur: string; sous?: string }) {
  return (
    <div className="flex flex-col min-w-0">
      <span className="text-xs text-white/85">{titre}</span>
      <b className="np-chiffres text-2xl leading-tight">{valeur}</b>
      {sous ? <span className="text-xs text-white/85 truncate">{sous}</span> : null}
    </div>
  );
}

const MEDAILLES = ['🥇', '🥈', '🥉'];
function Podium({ liste, montant }: { liste: any[]; montant?: boolean }) {
  return (
    <div className="flex flex-col">
      {liste.map((r, i) => (
        <div key={r.login} className="flex items-center justify-between gap-3 py-2.5 border-t border-base-300 first:border-t-0">
          <span className="flex items-center gap-2.5 min-w-0">
            {i < 3 ? (
              <span className="w-8 h-8 text-xl inline-flex items-center justify-center" aria-label={`${i + 1}e`}>
                {MEDAILLES[i]}
              </span>
            ) : (
              <span className="w-8 h-8 rounded-full bg-base-200 text-base-content/85 text-sm font-bold inline-flex items-center justify-center">{i + 1}</span>
            )}
            <span className="truncate text-sm font-semibold">{r.me ? 'Moi' : r.name}</span>
          </span>
          <span className="text-sm text-base-content/75 whitespace-nowrap">
            {r.sales} vente{r.sales > 1 ? 's' : ''} · <b className="text-primary">{fcfa(montant ? r.revenue : r.gain)}</b>
          </span>
        </div>
      ))}
    </div>
  );
}
