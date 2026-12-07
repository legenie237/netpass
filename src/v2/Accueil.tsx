// Accueil : chiffres du jour, raccourcis, dernières ventes
import React, { useEffect, useState } from 'react';
import type { PortalMe } from '../types';
import { api, fcfa } from './api';
import { Alert, Card, Icon, Segments, Spinner } from './ui';
import { DetailVente, LigneVente, type Vente } from './Ventes';
import { Classement } from './Classement';
import { MonArgentResume } from './MonArgentResume';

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
    api<{ orders: Vente[] }>('/api/v1/codes?limit=5')
      .then((r) => setVentes(r.orders))
      .catch(() => setVentes([]));
  }, []);
  const per = dash?.periods?.[p];
  const gere = me.role === 'admin' || me.role === 'vendor' || Boolean(me.promoted);
  const simple = me.role === 'reseller' && !me.promoted;
  const titre = { today: 'Aujourd’hui', d7: '7 derniers jours', d30: '30 derniers jours' }[p];
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-3xl bg-[#0f766e] text-white p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between text-[14px] text-teal-100">
          <span>{titre}</span>
          {gere ? <span>Tout mon réseau</span> : null}
        </div>
        {per ? (
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col">
              <b className="text-[30px] leading-tight">{per.sales}</b>
              <span className="text-[13px] text-teal-100">forfaits vendus</span>
            </div>
            <div className="flex flex-col">
              <b className="text-[30px] leading-tight">{fcfa(simple ? per.revenue : per.gain)}</b>
              <span className="text-[13px] text-teal-100">{simple ? 'montant vendu' : 'mes gains'}</span>
            </div>
          </div>
        ) : (
          <div className="py-3">
            <Spinner />
          </div>
        )}
        {per && (per.pending || per.failed) ? (
          <div className="flex gap-2 flex-wrap text-[12px]">
            {per.pending ? <span className="bg-white/15 rounded-lg px-2.5 py-1">{per.pending} en cours</span> : null}
            {per.failed ? <span className="bg-white/15 rounded-lg px-2.5 py-1">{per.failed} échouées</span> : null}
            <span className="bg-white/15 rounded-lg px-2.5 py-1">Encaissé {fcfa(per.revenue)}</span>
          </div>
        ) : per ? (
          <div className="text-[12px]">
            <span className="bg-white/15 rounded-lg px-2.5 py-1">Encaissé {fcfa(per.revenue)}</span>
          </div>
        ) : null}
      </div>
      <Segments<Periode>
        value={p}
        onChange={setP}
        items={[
          { id: 'today', label: 'Aujourd’hui' },
          { id: 'd7', label: '7 jours' },
          { id: 'd30', label: '30 jours' },
        ]}
      />
      {err ? <Alert>{err}</Alert> : null}
      {me.role === 'vendor' || me.promoted || me.retirable ? <MonArgentResume role={me.role === 'vendor' ? 'vendeur' : 'distributeur'} go={go} /> : null}
      <div className={`grid gap-2.5 ${gere ? 'grid-cols-3' : 'grid-cols-2'}`}>
        <Raccourci icon="cart" label="Vendre" onClick={() => go('vendre')} />
        {gere ? <Raccourci icon="plus" label="Ajouter" onClick={() => go('reseau:ajouter')} /> : null}
        <Raccourci icon="list" label="Mes ventes" onClick={() => go('ventes')} />
      </div>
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
          ventes.map((v) => <LigneVente key={v.order_ref} v={v} showGain={me.role !== 'reseller' || Boolean(me.promoted)} onClick={() => setDetail(v)} />)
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
          {dash.resellers.slice(0, 5).map((r: any, i: number) => (
            <div key={r.login} className="flex items-center justify-between gap-3 py-2.5 border-t border-slate-100 first:border-t-0">
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-full bg-slate-100 text-slate-700 text-[13px] font-bold inline-flex items-center justify-center">{i + 1}</span>
                <span className="truncate text-[14px] font-semibold">{r.me ? 'Moi' : r.name}</span>
              </span>
              <span className="text-[13px] text-slate-600 whitespace-nowrap">
                {r.sales} ventes · <b className="text-slate-900">{fcfa(r.gain)}</b>
              </span>
            </div>
          ))}
        </Card>
      ) : null}
      </div>
      <DetailVente v={detail} onClose={() => setDetail(null)} showGain={me.role !== 'reseller' || Boolean(me.promoted)} />
    </div>
  );
}

function Raccourci({ icon, label, onClick }: { icon: 'cart' | 'plus' | 'list'; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="bg-white border border-slate-200 rounded-2xl min-h-20 flex flex-col items-center justify-center gap-1.5 font-semibold text-[13px] text-slate-900">
      <span className="w-9 h-9 rounded-xl bg-teal-100 text-[#0f766e] inline-flex items-center justify-center">
        <Icon name={icon} size={20} />
      </span>
      {label}
    </button>
  );
}
