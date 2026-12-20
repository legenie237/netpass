import React from 'react';
import type { Lang } from '../types';

// Prix d'un forfait expliqués simplement : prix Geny + ma part + part du revendeur = le client paie.
// (en interne : prix de base = coût + ma part ; prix de vente = prix de base + part du revendeur)
export interface PartPlan {
  id: string;
  name: string;
  price_fcfa: number;
  free?: boolean;
  wholesale_fcfa?: number;
  customer_price?: { min?: number; max?: number; default?: number } | null;
  max_fcfa?: number;
}
export type Parts = Record<string, { me: string; them: string }>;
export const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0))} F`;

export function planLimits(p: PartPlan, floor?: number) {
  const def = p.customer_price?.default ?? p.price_fcfa;
  const max = p.customer_price?.max ?? p.max_fcfa ?? Math.max(def, (p.wholesale_fcfa || def) * 3);
  const min = Math.max(floor ?? 0, p.customer_price?.min ?? p.wholesale_fcfa ?? 0);
  return { def, min, max };
}

// Prix enregistrés -> parts affichées
export function partsFromPrices(
  plans: PartPlan[],
  cost: (p: PartPlan) => number | null,
  base: Record<string, number>,
  sale: Record<string, number>,
  floor?: (p: PartPlan) => number | undefined,
  all = false
): Parts {
  const out: Parts = {};
  for (const p of plans) {
    const c = cost(p);
    if (c === null) continue;
    const { def } = planLimits(p, floor?.(p));
    const s = sale[p.id] || def;
    const b = base[p.id] || 0;
    if (!b && !sale[p.id] && !all) continue;
    out[p.id] = b ? { me: String(Math.max(0, b - c)), them: String(Math.max(0, s - b)) } : { me: String(Math.max(0, s - c)), them: '0' };
  }
  return out;
}

// Parts -> prix (bornés par les limites du forfait)
export function computePrices(p: PartPlan, c: number, me: number, them: number, floor?: number) {
  const { min, max } = planLimits(p, floor);
  const base = Math.min(max, Math.max(min, c + me));
  const sale = Math.min(max, Math.max(base, min, base + them));
  return { base, sale, me: base - c, them: sale - base };
}
export function pricesFromParts(plans: PartPlan[], cost: (p: PartPlan) => number | null, parts: Parts, floor?: (p: PartPlan) => number | undefined) {
  const base: Record<string, number> = {};
  const sale: Record<string, number> = {};
  for (const p of plans) {
    const v = parts[p.id];
    const c = cost(p);
    if (!v || c === null || (v.me === '' && v.them === '')) continue;
    const r = computePrices(p, c, Number(v.me) || 0, Number(v.them) || 0, floor?.(p));
    base[p.id] = r.base;
    sale[p.id] = r.sale;
  }
  return { base, sale };
}

export function PartsEditor({
  lang,
  plans,
  cost,
  parts,
  onChange,
  promoted = false,
  floor,
  withReseller = false,
}: {
  lang: Lang;
  plans: PartPlan[];
  cost: (p: PartPlan) => number | null;
  parts: Parts;
  onChange: (id: string, v: { me: string; them: string }) => void;
  promoted?: boolean;
  floor?: (p: PartPlan) => number | undefined;
  withReseller?: boolean; // false : le revendeur fixe lui-même son prix client
}) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const cls =
    'w-[4.5rem] shrink-0 rounded-xl border border-[#0B3333] bg-[#061B1B] px-2 py-2 text-sm text-white text-center placeholder:text-[#5E8585] focus:outline-none focus:border-[#137C7C]';
  return (
    <div className="space-y-2">
      <div className="flex items-end gap-2 text-[10px] uppercase tracking-wide text-[#5E8585]">
        <span className="flex-1">{t('Forfait', 'Plan')}</span>
        <span className="w-[4.5rem] text-center">{t('Moi +', 'Me +')}</span>
        {withReseller && <span className="w-[4.5rem] text-center">{t('Revendeur +', 'Reseller +')}</span>}
      </div>
      {plans.map((p) => {
        const c = cost(p);
        if (c === null) return null;
        const v = parts[p.id] || { me: '', them: '' };
        const set = v.me !== '' || (withReseller && v.them !== '');
        const r = computePrices(p, c, Number(v.me) || 0, withReseller ? Number(v.them) || 0 : 0, floor?.(p));
        return (
          <div key={p.id} className="flex items-center gap-2 text-xs">
            <span className="flex-1 min-w-0">
              <span className="block truncate text-white">{p.name}</span>
              <span className="text-[#5E8585]">
                {promoted ? t('Je paie', 'I pay') : 'Geny'} {fcfa(c)}
                {set && (
                  <span className="text-[#7FD8C8]">
                    {' '}
                    · {withReseller ? t('client paie', 'customer pays') : t('revendeur paie', 'reseller pays')} <b>{fcfa(withReseller ? r.sale : r.base)}</b>
                  </span>
                )}
                {set && r.me > 0 && String(r.me) !== (v.me || '0') && (
                  <span className="text-[#5FE0E0]">
                    {' '}
                    · {t('vous', 'you')} {fcfa(r.me)}
                  </span>
                )}
                {withReseller && set && r.them > 0 && String(r.them) !== (v.them || '0') && (
                  <span className="text-[#7FE8A8]">
                    {' '}
                    · {t('revendeur', 'reseller')} {fcfa(r.them)}
                  </span>
                )}
                {set && r.me <= 0 && <span className="text-[#FF8A8A] font-semibold"> · {t('vous 0 F', 'you 0 F')}</span>}
                {withReseller && set && r.them <= 0 && <span className="text-amber-300 font-semibold"> · {t('revendeur 0 F', 'reseller 0 F')}</span>}
              </span>
            </span>
            <input
              className={cls}
              inputMode="numeric"
              aria-label={`${p.name} : ${t('ma part', 'my cut')}`}
              value={v.me}
              placeholder="—"
              onChange={(e) =>
                onChange(p.id, {
                  ...v,
                  me: e.target.value.replace(/[^0-9]/g, ''),
                })
              }
            />
            {withReseller && (
              <input
                className={cls}
                inputMode="numeric"
                aria-label={`${p.name} : ${t('part du revendeur', 'reseller cut')}`}
                value={v.them}
                placeholder="—"
                onChange={(e) =>
                  onChange(p.id, {
                    ...v,
                    them: e.target.value.replace(/[^0-9]/g, ''),
                  })
                }
              />
            )}
          </div>
        );
      })}
      <p className="text-[11px] text-[#5E8585]">
        {t(
          promoted ? 'Votre revendeur paie : votre prix + votre part. Une ligne vide ne change rien.' : 'Votre revendeur paie : prix Geny + votre part. Une ligne vide ne change rien.',
          'Your reseller pays: cost + your cut. An empty row changes nothing.'
        )}
      </p>
    </div>
  );
}
