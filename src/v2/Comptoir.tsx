// Comptoir (15/12) : vente rapide depuis l'accueil. On touche un forfait, la page Vendre s'ouvre
// avec ce forfait déjà choisi : il ne reste qu'à payer.
import React, { useEffect, useState } from 'react';
import { api, duree, fcfa, octets } from './api';
import { Icon, Spinner } from './ui';

interface PlanCourt {
  id: string;
  name: string;
  quota_bytes: number | null;
  duration_value: number;
  duration_unit: string;
  price_fcfa: number;
  free: boolean;
}

// Le catalogue est gardé 2 minutes en mémoire : l'accueil s'affiche tout de suite au retour
let cache: { t: number; plans: PlanCourt[] } | null = null;

export function Comptoir({ go, max = 5 }: { go: (t: string) => void; max?: number }) {
  const [plans, setPlans] = useState<PlanCourt[] | null>(cache?.plans || null);
  useEffect(() => {
    if (cache && Date.now() - cache.t < 120000) return;
    api<any>('/api/shop/catalog')
      .then((c) => {
        const list: PlanCourt[] = (c.plans || []).filter((p: PlanCourt) => !p.free && p.price_fcfa > 0);
        cache = { t: Date.now(), plans: list };
        setPlans(list);
      })
      .catch(() => setPlans([]));
  }, []);
  const montres = (plans || []).slice(0, max);
  return (
    <section className="flex flex-col gap-2" aria-label="Vente rapide">
      <div className="flex items-center justify-between">
        <h2 className="m-0 text-[13px] font-bold tracking-wide text-slate-500 uppercase">Vente rapide</h2>
        {(plans?.length || 0) > max ? (
          <button type="button" onClick={() => go('vendre')} className="min-h-9 text-[13px] font-semibold text-[#0f766e]">
            Tous les forfaits
          </button>
        ) : null}
      </div>
      {plans === null ? (
        <div className="py-6 flex justify-center">
          <Spinner />
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5">
          {montres.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => go(`vendre:plan:${p.id}`)}
              className="np-tuile text-left bg-white border border-slate-200 rounded-2xl px-3.5 py-3 min-h-[92px] flex flex-col justify-between gap-1 active:scale-[0.98] transition-transform"
            >
              <span className="flex flex-col">
                <b className="text-[15px] leading-tight text-slate-900 line-clamp-2">{p.name}</b>
                <span className="text-[12px] text-slate-500">
                  {octets(p.quota_bytes)} · {duree(p.duration_value, p.duration_unit)}
                </span>
              </span>
              <b className="text-[18px] text-[#0f766e]">{fcfa(p.price_fcfa)}</b>
            </button>
          ))}
          <button
            type="button"
            onClick={() => go('vendre:recharger')}
            className="np-tuile text-left bg-teal-50 border border-teal-200 rounded-2xl px-3.5 py-3 min-h-[92px] flex flex-col justify-between gap-1 active:scale-[0.98] transition-transform"
          >
            <span className="w-9 h-9 rounded-xl bg-white text-[#0f766e] inline-flex items-center justify-center">
              <Icon name="refresh" size={20} />
            </span>
            <b className="text-[15px] leading-tight text-[#115e59]">Recharger ou vérifier un code</b>
          </button>
        </div>
      )}
    </section>
  );
}

// Derniers numéros qui ont payé (vendeur / admin) : gardés sur ce téléphone seulement
const CLE_NUMEROS = 'np_derniers_numeros';
export function derniersNumeros(): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(CLE_NUMEROS) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 4) : [];
  } catch {
    return [];
  }
}
export function retenirNumero(n: string) {
  if (!n) return;
  try {
    const l = [n, ...derniersNumeros().filter((x) => x !== n)].slice(0, 4);
    window.localStorage.setItem(CLE_NUMEROS, JSON.stringify(l));
  } catch {
    // sans importance
  }
}
export const joliNumero = (n: string) => n.replace(/^(\d{3})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4');

/** Chercher quelqu'un du réseau (nom, identifiant ou numéro) et ajouter en un geste */
export function RechercheReseau({ go, texte = 'Chercher dans mon réseau' }: { go: (t: string) => void; texte?: string }) {
  const [q, setQ] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        go(`reseau:chercher:${q.trim()}`);
      }}
      className="flex gap-2"
    >
      <label className="flex-1 h-12 rounded-xl border border-slate-300 bg-white px-3 flex items-center gap-2 focus-within:border-[#0f766e]">
        <Icon name="search" size={18} className="text-slate-400 shrink-0" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={texte} aria-label={texte} className="w-full h-full bg-transparent outline-none text-[15px] text-slate-900" />
      </label>
      <button type="button" onClick={() => go('reseau:ajouter')} className="h-12 px-3.5 rounded-xl bg-[#0f766e] text-white font-semibold text-[14px] inline-flex items-center gap-1.5 shrink-0">
        <Icon name="plus" size={18} /> Ajouter
      </button>
    </form>
  );
}
