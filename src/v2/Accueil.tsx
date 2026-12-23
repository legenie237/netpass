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
  const val = (x: { revenue: number; gain: number }) => (me.role === 'reseller' && (!me.promoted || me.prix_fixe) ? x.revenue : x.gain);
  const n = p === 'd30' ? 30 : 7;
  const barres = serie.slice(-n).map(val);
  const lg = p === 'today' ? 1 : n;
  const actuel = serie.slice(-lg).reduce((a, x) => a + val(x), 0);
  const avant = serie.length >= 2 * lg ? serie.slice(-2 * lg, -lg).reduce((a, x) => a + val(x), 0) : 0;
  const evol = avant > 0 ? Math.round(((actuel - avant) / avant) * 100) : null;
  const gere = me.role === 'admin' || me.role === 'vendor' || Boolean(me.promoted);
  // Prix fixe (réseau Netpass) : pas de gains dans Netpass, on montre le montant vendu
  const simple = me.role === 'reseller' && (!me.promoted || Boolean(me.prix_fixe));
  return (
    <div className="flex flex-col gap-4">
      <div className="np-banniere rounded-3xl bg-gradient-to-br from-[#14b8a6] via-[#0f766e] to-[#134e4a] text-white px-5 pt-4 pb-4 flex flex-col gap-2 shadow-lg shadow-teal-900/20">
        <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Période">
          {(['today', 'd7', 'd30'] as Periode[]).map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={p === id}
              onClick={() => setP(id)}
              className={`h-8 px-3 rounded-full whitespace-nowrap text-[12px] font-semibold ${p === id ? 'bg-white text-[#0f766e]' : 'bg-white/15 text-teal-50'}`}
            >
              {{ today: 'Aujourd’hui', d7: '7 jours', d30: '30 jours' }[id]}
            </button>
          ))}
        </div>
        {per ? (
          <>
            <span className="text-[13px] text-teal-50/90 pt-1">{simple ? (gere ? 'Montant vendu · tout mon réseau' : 'Montant vendu') : gere ? 'Mes gains · tout mon réseau' : 'Mes gains'}</span>
            <b className="text-[34px] leading-none tracking-tight">{fcfa(simple ? per.revenue : per.gain)}</b>
            {evol !== null ? (
              <span className="text-[12px] text-teal-50/90">
                {evol >= 0 ? '▲' : '▼'} {evol >= 0 ? '+' : ''}
                {evol} % par rapport {p === 'today' ? 'à hier' : p === 'd7' ? 'aux 7 jours d’avant' : 'aux 30 jours d’avant'}
              </span>
            ) : null}
            <Barres valeurs={barres} />
          </>
        ) : (
          <div className="py-6">
            <Spinner />
          </div>
        )}
      </div>
      {per ? (
        <div className="grid grid-cols-2 gap-2.5">
          <Chiffre titre={`Ventes · ${titre.toLowerCase()}`} valeur={String(per.sales)} sous={per.pending || per.failed ? `${per.pending ? `${per.pending} en cours` : ''}${per.pending && per.failed ? ' · ' : ''}${per.failed ? `${per.failed} échouées` : ''}` : 'aucune échouée'} />
          {simple ? (
            <Chiffre titre="Encaissé" valeur={fcfa(per.revenue)} sous={gere ? 'par tout mon réseau' : 'payé par mes clients'} />
          ) : (
            <Chiffre titre="Encaissé" valeur={fcfa(per.revenue)} sous={gere ? 'par tout mon réseau' : 'payé par les clients'} />
          )}
        </div>
      ) : null}
      {err ? <Alert>{err}</Alert> : null}
      <Comptoir go={go} max={gere ? 3 : 5} />
      {gere ? <RechercheReseau go={go} texte="Chercher un revendeur" /> : null}
      {me.role === 'vendor' || (me.promoted && !me.prix_fixe) || me.retirable ? <MonArgentResume role={me.role === 'vendor' ? 'vendeur' : 'distributeur'} go={go} /> : null}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start">
      <Card className="px-4 py-3">
        <div className="flex items-center justify-between pb-1">
          <h2 className="m-0 text-[16px] font-bold">Dernières ventes</h2>
          <button type="button" onClick={() => go('ventes')} className="min-h-10 text-[13px] font-semibold text-[#0f766e]">
            Tout voir
          </button>
        </div>
        {ventes === null ? (
          <div className="py-6 flex justify-center">
            <Spinner />
          </div>
        ) : ventes.length === 0 ? (
          <p className="text-[14px] text-slate-500 py-3 m-0">Pas encore de vente.</p>
        ) : (
          ventes.map((v) => <LigneVente key={v.order_ref} v={v} showGain={!simple} onClick={() => setDetail(v)} />)
        )}
      </Card>
      {gere && dash?.resellers?.length ? (
        <Card className="px-4 py-3">
          <div className="flex items-center justify-between gap-2 pb-1">
            <h2 className="m-0 text-[16px] font-bold">Qui vend le plus (30 jours)</h2>
            <button type="button" onClick={() => setClassement(true)} className="text-[13px] font-semibold text-[#0f766e] min-h-9">
              Classement
            </button>
          </div>
          <Classement open={classement} onClose={() => setClassement(false)} />
          <Podium liste={dash.resellers.slice(0, 5)} montant={simple} />
        </Card>
      ) : null}
      </div>
      <DetailVente v={detail} onClose={() => setDetail(null)} showGain={!simple} />
    </div>
  );
}

function Barres({ valeurs }: { valeurs: number[] }) {
  const max = Math.max(1, ...valeurs);
  if (!valeurs.length) return null;
  return (
    <div className="flex items-end gap-[3px] h-14 pt-2" aria-hidden="true">
      {valeurs.map((v, i) => (
        <span
          key={i}
          className={`np-barre flex-1 rounded-[4px] ${i === valeurs.length - 1 ? 'bg-white' : 'bg-white/40'}`}
          style={{ height: `${Math.max(6, (v / max) * 100)}%`, animationDelay: `${i * 25}ms` }}
        />
      ))}
    </div>
  );
}

function Chiffre({ titre, valeur, sous }: { titre: string; valeur: string; sous: string }) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl px-3.5 py-3 flex flex-col">
      <span className="text-[12px] text-slate-500">{titre}</span>
      <b className="text-[22px] leading-tight text-slate-900">{valeur}</b>
      <span className="text-[11px] text-slate-500 truncate">{sous}</span>
    </div>
  );
}

const MEDAILLES = ['🥇', '🥈', '🥉'];
function Podium({ liste, montant }: { liste: any[]; montant?: boolean }) {
  return (
    <div className="flex flex-col">
      {liste.map((r, i) => (
        <div key={r.login} className="flex items-center justify-between gap-3 py-2.5 border-t border-slate-100 first:border-t-0">
          <span className="flex items-center gap-2.5 min-w-0">
            {i < 3 ? (
              <span className="w-8 h-8 text-[20px] inline-flex items-center justify-center" aria-label={`${i + 1}e`}>
                {MEDAILLES[i]}
              </span>
            ) : (
              <span className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 text-[13px] font-bold inline-flex items-center justify-center">{i + 1}</span>
            )}
            <span className="truncate text-[14px] font-semibold">{r.me ? 'Moi' : r.name}</span>
          </span>
          <span className="text-[13px] text-slate-600 whitespace-nowrap">
            {r.sales} vente{r.sales > 1 ? 's' : ''} · <b className="text-[#0f766e]">{fcfa(montant ? r.revenue : r.gain)}</b>
          </span>
        </div>
      ))}
    </div>
  );
}
