import React, { useEffect, useState } from 'react';
import { Award } from 'lucide-react';
import type { Lang } from '../types';

interface Row {
  login: string;
  name: string;
  enabled: boolean;
  promoted?: boolean;
  children_count?: number;
  earnings?: { earned: number; paid: number; pending: number; available: number };
  network?: { sales: number; revenue: number; margin: number };
  stats?: { succeeded_orders: number; revenue_fcfa: number };
}
const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0))} F`;

// Tableau de bord : mes distributeurs (leurs revendeurs, ventes de leur réseau, ce que je leur dois)
export function DistributorsCard({ lang, base, onOpen }: { lang: Lang; base: string; onOpen?: () => void }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    fetch(base)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setRows(((d?.resellers || []) as Row[]).filter((r) => r.promoted)))
      .catch(() => setRows([]));
  }, [base]);
  if (rows === null) return <div className="h-24 rounded-2xl bg-[#0B3333] animate-pulse" />;
  const owed = (r: Row) => (r.earnings?.available || 0) + (r.earnings?.pending || 0);
  const sales = (r: Row) => (r.stats?.succeeded_orders || 0) + (r.network?.sales || 0);
  const total = {
    subs: rows.reduce((s, r) => s + (r.children_count || 0), 0),
    sales: rows.reduce((s, r) => s + sales(r), 0),
    owed: rows.reduce((s, r) => s + owed(r), 0),
  };
  return (
    <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <Award className="w-5 h-5 text-[#FFD166]" />
          {t('Mes distributeurs', 'My distributors')}
        </div>
        {onOpen && (
          <button type="button" onClick={onOpen} className="text-xs font-bold text-[#19C7C8] cursor-pointer">
            {t('Gérer →', 'Manage →')}
          </button>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-[#9FC0C0]">
          {t(
            'Aucun distributeur. Un distributeur crée ses propres revendeurs, fixe son prix client et garde la différence. Choisissez « Faire distributeur » sur un revendeur.',
            'No distributor yet. A distributor creates their own resellers, sets their customer price and keeps the difference. Use “Make distributor” on a reseller.'
          )}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <Tile label={t('Distributeurs', 'Distributors')} value={String(rows.length)} />
            <Tile label={t('Leurs revendeurs', 'Their resellers')} value={String(total.subs)} />
            <Tile label={t('Ventes (eux + réseau)', 'Sales (them + network)')} value={String(total.sales)} />
            <Tile label={t('Gains à leur payer', 'Owed to them')} value={fcfa(total.owed)} cls="text-amber-200" />
          </div>
          <div className="rounded-xl border border-[#0B3333] divide-y divide-[#0B3333] text-xs">
            <div className="flex items-center gap-2 px-3 py-1.5 text-[10px] uppercase tracking-wide text-[#5E8585]">
              <span className="flex-1">{t('Distributeur', 'Distributor')}</span>
              <span className="w-12 shrink-0 text-right">{t('Rev.', 'Res.')}</span>
              <span className="w-12 shrink-0 text-right">{t('Ventes', 'Sales')}</span>
              <span className="w-20 shrink-0 text-right">{t('À payer', 'Owed')}</span>
            </div>
            {rows.map((r) => (
              <div key={r.login} className="flex items-center gap-2 px-3 py-2 tabular-nums">
                <span className="flex-1 min-w-0 break-words">
                  <span className="text-white">{r.name || r.login}</span>
                  {!r.enabled && <span className="text-[#FF8A8A]"> · {t('suspendu', 'suspended')}</span>}
                </span>
                <span className="w-12 shrink-0 text-right">{r.children_count || 0}</span>
                <span className="w-12 shrink-0 text-right">{sales(r)}</span>
                <span className="w-20 shrink-0 text-right font-bold text-amber-200">{fcfa(owed(r))}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
function Tile({ label, value, cls = 'text-white' }: { label: string; value: string; cls?: string }) {
  return (
    <div className="rounded-xl bg-[#041313] border border-[#0B3333] p-2">
      <div className="text-[11px] text-[#9FC0C0]">{label}</div>
      <div className={`text-lg font-black tabular-nums ${cls}`}>{value}</div>
    </div>
  );
}

// Case « Distributeur » dans le formulaire d'ajout d'un revendeur
export function DistributorCheck({ lang, checked, onChange }: { lang: Lang; checked: boolean; onChange: (v: boolean) => void }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  return (
    <label className="flex items-start gap-2.5 rounded-xl border border-[#0B3333] bg-[#041313] p-3 cursor-pointer">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[#137C7C] cursor-pointer" />
      <span className="text-xs">
        <span className="block font-bold text-[#FFD166]">{t('Distributeur', 'Distributor')}</span>
        <span className="block text-[#9FC0C0]">
          {t(
            'Il pourra créer ses propres revendeurs, fixer son prix client et garder la différence. Sinon, c’est un revendeur simple : il paie seulement le forfait.',
            'They can create their own resellers, set their customer price and keep the difference. Otherwise, a simple reseller only pays the plan.'
          )}
        </span>
      </span>
    </label>
  );
}
