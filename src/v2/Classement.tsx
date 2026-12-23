// Classement des revendeurs : qui vend le plus dans mon réseau, sur la période choisie
import React, { useEffect, useState } from 'react';
import { api, fcfa } from './api';
import { Alert, Empty, Segments, Sheet, Spinner } from './ui';
import { downloadPdf } from '../components/downloadPdf';

interface Ligne {
  login: string;
  name: string;
  sales: number;
  revenue: number;
  gain: number;
  me?: boolean;
  network?: boolean;
  via?: string;
}
type Periode = '1' | '7' | '30' | '90';
type Tri = 'ventes' | 'montant';

const MEDAILLES = ['bg-amber-400 text-white', 'bg-slate-400 text-white', 'bg-orange-400 text-white'];

export function Classement({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [periode, setPeriode] = useState<Periode>('30');
  const [tri, setTri] = useState<Tri>('ventes');
  const [liste, setListe] = useState<Ligne[] | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setListe(null);
    setErr('');
    api<{ resellers: Ligne[] }>(`/api/v1/dashboard?days=${periode}&detail=1`)
      .then((d) => setListe((d.resellers || []).filter((r) => !r.me)))
      .catch((e) => {
        setErr(e.message);
        setListe([]);
      });
  }, [open, periode]);

  const rangees = [...(liste || [])].sort((a, b) => (tri === 'ventes' ? b.sales - a.sales || b.revenue - a.revenue : b.revenue - a.revenue || b.sales - a.sales));
  const total = rangees.reduce((t, r) => t + r.sales, 0);
  const nomPeriode = { '1': 'aujourd\u2019hui', '7': '7 derniers jours', '30': '30 derniers jours', '90': '90 derniers jours' }[periode];
  const pdf = () =>
    downloadPdf(
      `netpass-classement-revendeurs-${periode === '1' ? 'jour' : periode + 'j'}`,
      `Classement des revendeurs - ${nomPeriode} (par ${tri === 'ventes' ? 'ventes' : 'montant'})`,
      ['Rang', 'Revendeur', 'Identifiant', 'Ventes', 'Encaissé (F)', 'Mon gain (F)', 'Chez'],
      rangees.map((r, i) => [i + 1, r.name, r.login, r.sales, Math.round(r.revenue), Math.round(r.gain), r.via || (r.network ? 'avec son réseau' : '')]),
    );

  return (
    <Sheet open={open} onClose={onClose} title="Classement des revendeurs">
      <div className="flex flex-col gap-3">
        <Segments
          value={periode}
          onChange={setPeriode}
          items={[
            { id: '1', label: 'Aujourd’hui' },
            { id: '7', label: '7 j' },
            { id: '30', label: '30 j' },
            { id: '90', label: '90 j' },
          ]}
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] text-slate-600">{liste ? `${rangees.length} revendeurs · ${total} ventes` : ' '}</span>
          <span className="flex gap-1.5">
            {(['ventes', 'montant'] as Tri[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTri(t)}
                className={`h-9 px-3 whitespace-nowrap rounded-full text-[13px] font-semibold border ${tri === t ? 'bg-[#0f172a] text-white border-[#0f172a]' : 'bg-white text-slate-700 border-slate-200'}`}>
                {t === 'ventes' ? 'Ventes' : 'Montant'}
              </button>
            ))}
          </span>
        </div>
        {err ? <Alert>{err}</Alert> : null}
        {liste === null ? (
          <div className="py-10 flex justify-center">
            <Spinner />
          </div>
        ) : rangees.length === 0 ? (
          <Empty title="Aucune vente sur cette période" text="Le classement se remplit dès que vos revendeurs vendent." />
        ) : (
          <>
          <button type="button" onClick={pdf} className="h-11 w-full rounded-xl border border-slate-200 bg-white text-[14px] font-semibold text-[#0f766e]">
            Télécharger en PDF
          </button>
          <div className="flex flex-col rounded-2xl border border-slate-200 bg-white overflow-hidden">
            {rangees.map((r, i) => (
              <div key={r.login} className="flex items-center justify-between gap-3 px-3.5 py-3 border-t border-slate-100 first:border-t-0">
                <span className="flex items-center gap-3 min-w-0">
                  <span className={`w-8 h-8 shrink-0 rounded-full inline-flex items-center justify-center text-[13px] font-bold ${MEDAILLES[i] || 'bg-slate-100 text-slate-700'}`}>{i + 1}</span>
                  <span className="flex flex-col min-w-0">
                    <b className="text-[15px] truncate">{r.name}</b>
                    <span className="text-[12px] text-slate-500">
                      {r.sales} vente{r.sales > 1 ? 's' : ''}
                      {r.via ? ` · chez ${r.via}` : r.network ? ' avec son réseau' : ''} · {fcfa(r.revenue)}
                    </span>
                  </span>
                </span>
                <span className="flex flex-col items-end shrink-0">
                  {r.gain > 0 ? <b className="text-[14px] text-[#0f766e]">+{fcfa(r.gain)}</b> : null}
                  <span className="text-[11px] text-slate-500">pour moi</span>
                </span>
              </div>
            ))}
          </div>
          </>
        )}
      </div>
    </Sheet>
  );
}
