import React, { useEffect, useState } from 'react';
import { Download, Globe2, RefreshCw, Store, Trophy, Users, Wifi } from 'lucide-react';
import { csvDate, periodText } from './downloadCsv';
import { downloadPdf } from './downloadPdf';
import type { Lang } from '../types';

interface Period {
  sales: number;
  revenue: number;
  mine_sales: number;
  mine_revenue: number;
  my_gain: number;
}
interface Day {
  date: string;
  sales: number;
  revenue: number;
  mine_sales: number;
  mine_revenue: number;
}
interface Stats {
  days: number;
  periods: { today: Period; d7: Period; d30: Period; all: Period };
  series: Day[];
  accounts: {
    vendors: number;
    vendors_enabled: number;
    vendors_active: number;
    vendors_new: number;
    resellers: number;
    resellers_mine: number;
    resellers_vendors: number;
    resellers_active: number;
    resellers_new: number;
  };
  vendors: { login: string; name: string; enabled: boolean; sales: number; revenue: number; resellers: number; resellers_active: number; last_sale_at: number }[];
  my_resellers: { login: string; name: string; me: boolean; sales: number; revenue: number; gain: number }[];
  plans: { plan_name: string; sales: number; revenue: number }[];
}

const nf = (n: number) => new Intl.NumberFormat('fr-FR').format(Math.round(n || 0));
const fcfa = (n: number) => `${nf(n)} F`;
const card = 'rounded-2xl bg-[#061B1B] border border-[#052F2F]';

// Tableau de bord admin : chiffres de TOUT Netpass. Vendeurs = totaux seulement (ni clients, ni codes, ni gains).
export function GlobalStatsCard({ lang }: { lang: Lang }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [days, setDays] = useState(30);
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [metric, setMetric] = useState<'revenue' | 'sales'>('revenue');
  const [data, setData] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<number | null>(null);

  async function load(d = days) {
    setFailed(false);
    const r = await fetch(`/api/v1/portal/admin/global-stats?days=${d}`).catch(() => null);
    if (r?.ok) setData(await r.json());
    else setFailed(true);
  }
  useEffect(() => {
    load(days);
  }, [days]);

  const series = data?.series || [];
  const val = (d: Day) => (scope === 'all' ? (metric === 'revenue' ? d.revenue : d.sales) : metric === 'revenue' ? d.mine_revenue : d.mine_sales);
  const fmt = (v: number) => (metric === 'revenue' ? fcfa(v) : nf(v));
  const max = Math.max(1, ...series.map(val));
  const total = series.reduce((s, d) => s + val(d), 0);
  const shown = hover !== null ? series[hover] : null;
  const dayLabel = (iso: string, long = false) =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR', long ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' });
  function downloadVendors() {
    if (!data) return;
    downloadPdf(
      `netpass-classement-vendeurs-${days}j`,
      `Classement des vendeurs - ${periodText(days)}`,
      ['Rang', 'Vendeur', 'Identifiant', 'Ventes', 'Encaissé (F)', 'Revendeurs actifs', 'Revendeurs', 'Dernière vente', 'Bloqué'],
      data.vendors.map((v, i) => [i + 1, v.name, v.login, v.sales, Math.round(v.revenue), v.resellers_active, v.resellers, csvDate(v.last_sale_at), v.enabled ? '' : 'oui'])
    );
  }
  function downloadMine() {
    if (!data) return;
    downloadPdf(
      `netpass-classement-mes-revendeurs-${days}j`,
      `Mes meilleurs revendeurs - ${periodText(days)}`,
      ['Rang', 'Revendeur', 'Identifiant', 'Ventes', 'Encaissé (F)', 'Mon gain (F)'],
      data.my_resellers.map((r, i) => [i + 1, r.me ? 'Mes ventes directes' : r.name, r.login, r.sales, Math.round(r.revenue), Math.round(r.gain)])
    );
  }
  const ago = (ts: number) => {
    if (!ts) return t('aucune vente', 'no sale');
    const d = Math.floor((Date.now() / 1000 - ts) / 86400);
    return d <= 0 ? t("aujourd'hui", 'today') : t(`il y a ${d} j`, `${d} d ago`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <Globe2 className="w-5 h-5 text-[#19C7C8]" />
            {t('Tout Netpass', 'All of Netpass')}
          </h2>
          <p className="text-xs text-[#6C9493]">
            {t(
              'Vous, vos revendeurs, les vendeurs et leurs revendeurs. Ventes réussies seulement.',
              'You, your resellers, vendors and their resellers. Successful sales only.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Segmented value={String(days)} onChange={(v) => setDays(Number(v))} options={[7, 30, 90].map((d) => ({ value: String(d), label: lang === 'en' ? `${d} d` : `${d} j` }))} />
          <button
            type="button"
            onClick={() => load()}
            aria-label={t('Actualiser', 'Refresh')}
            className="w-9 h-9 rounded-xl border border-[#0B3333] flex items-center justify-center text-[#9FC0C0] cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>
      {failed && <p className="text-xs rounded-lg bg-[#D92D20]/15 text-[#FF8A8A] px-3 py-2">{t('Chargement impossible. Réessayez.', 'Could not load. Try again.')}</p>}

      {!data ? (
        <div className="h-40 rounded-2xl geny-skeleton" />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                ['today', t("Aujourd'hui", 'Today')],
                ['d7', t('7 derniers jours', 'Last 7 days')],
                ['d30', t('30 derniers jours', 'Last 30 days')],
              ] as const
            ).map(([k, label]) => {
              const p = data.periods[k];
              return (
                <div key={k} className={`${card} p-4 space-y-1`}>
                  <div className="text-xs text-[#9FC0C0]">{label}</div>
                  <div className="text-xl font-bold font-mono tabular-nums">{fcfa(p.revenue)}</div>
                  <div className="text-[11.5px] text-[#9FC0C0]">
                    {nf(p.sales)} {t('ventes sur tout Netpass', 'sales across Netpass')}
                  </div>
                  <div className="pt-1 mt-1 border-t border-[#012929] text-[11.5px] text-[#6C9493] font-mono tabular-nums">
                    {t('Mon réseau', 'My network')} {fcfa(p.mine_revenue)} · <span className="text-[#4ADE80]">+{fcfa(p.my_gain)}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className={`${card} p-4 flex items-center gap-4`}>
              <Store className="w-8 h-8 text-[#19C7C8] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs text-[#9FC0C0]">{t('Vendeurs actifs (7 j)', 'Active vendors (7 d)')}</div>
                <div className="text-xl font-bold font-mono tabular-nums">
                  {data.accounts.vendors_active} <span className="text-sm text-[#6C9493]">/ {data.accounts.vendors}</span>
                </div>
                <div className="text-[11.5px] text-[#6C9493]">
                  {data.accounts.vendors_enabled} {t('autorisés', 'enabled')} · +{data.accounts.vendors_new} {t('ce mois', 'this month')}
                </div>
              </div>
            </div>
            <div className={`${card} p-4 flex items-center gap-4`}>
              <Users className="w-8 h-8 text-[#19C7C8] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs text-[#9FC0C0]">{t('Revendeurs actifs (7 j)', 'Active resellers (7 d)')}</div>
                <div className="text-xl font-bold font-mono tabular-nums">
                  {data.accounts.resellers_active} <span className="text-sm text-[#6C9493]">/ {data.accounts.resellers}</span>
                </div>
                <div className="text-[11.5px] text-[#6C9493]">
                  {data.accounts.resellers_mine} {t('à moi', 'mine')} · {data.accounts.resellers_vendors} {t('chez les vendeurs', 'at vendors')} · +{data.accounts.resellers_new}{' '}
                  {t('ce mois', 'this month')}
                </div>
              </div>
            </div>
          </div>

          <div className={`${card} p-5 space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Segmented
                value={scope}
                onChange={(v) => setScope(v as 'all' | 'mine')}
                options={[
                  { value: 'all', label: t('Tout Netpass', 'All Netpass') },
                  { value: 'mine', label: t('Mon réseau', 'My network') },
                ]}
              />
              <Segmented
                value={metric}
                onChange={(v) => setMetric(v as 'revenue' | 'sales')}
                options={[
                  { value: 'revenue', label: t('Encaissé', 'Collected') },
                  { value: 'sales', label: t('Ventes', 'Sales') },
                ]}
              />
            </div>
            <div className="min-h-[40px]">
              <div className="text-[11px] text-[#9FC0C0]">
                {shown ? dayLabel(shown.date, true) : t(`${days} derniers jours`, `last ${days} days`)}
              </div>
              <div className="text-lg font-bold font-mono tabular-nums">{fmt(shown ? val(shown) : total)}</div>
            </div>
            <div className="relative h-44" onMouseLeave={() => setHover(null)}>
              <div className="absolute inset-x-0 top-0 border-t border-dashed border-[#0B3333]" />
              <div className="absolute right-0 -top-0.5 -translate-y-full text-[10px] text-[#5E8585]">{fmt(max)}</div>
              <div className="absolute inset-x-0 bottom-0 border-t border-[#1A4A4A]" />
              <div className="absolute inset-0 flex items-end" style={{ gap: series.length > 40 ? 1 : 2 }}>
                {series.map((d, i) => {
                  const v = val(d);
                  const h = v > 0 ? Math.max(2, (v / max) * 100) : 0;
                  return (
                    <button
                      key={d.date}
                      type="button"
                      aria-label={`${dayLabel(d.date)} : ${fmt(v)}`}
                      onMouseEnter={() => setHover(i)}
                      onFocus={() => setHover(i)}
                      onClick={() => setHover(hover === i ? null : i)}
                      className="relative flex-1 h-full flex items-end cursor-pointer outline-none"
                    >
                      <span
                        className={`block w-full rounded-t-[4px] ${hover === i ? 'bg-[#19C7C8]' : i === series.length - 1 ? 'bg-[#159595]' : 'bg-[#137C7C]'}`}
                        style={{ height: `${h}%` }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-between text-[10px] text-[#5E8585]">
              <span>{series[0] && dayLabel(series[0].date)}</span>
              <span>{t("Aujourd'hui", 'Today')}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className={`${card} overflow-hidden`}>
              <div className="px-5 py-4 border-b border-[#012929] flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#19C7C8]" />
                <h3 className="font-display font-bold text-sm">{t('Classement des vendeurs', 'Vendor ranking')}</h3>
                <span className="text-xs text-[#6C9493]">· {t(`${days} j`, `${days} d`)}</span>
                {data.vendors.length > 0 && (
                  <button type="button" onClick={downloadVendors} className="ml-auto inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-[#0B3333] text-xs font-semibold text-[#9FC0C0] hover:border-[#137C7C] hover:text-white cursor-pointer">
                    <Download className="w-4 h-4" />
                    {t('Télécharger', 'Download')}
                  </button>
                )}
              </div>
              {data.vendors.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#6C9493]">{t('Aucun vendeur pour le moment.', 'No vendor yet.')}</div>
              ) : (
                <div className="divide-y divide-[#012929] text-xs">
                  {data.vendors.map((v, i) => (
                    <div key={v.login} className="px-5 py-3 flex items-center gap-3">
                      <span className="w-5 text-center font-bold text-[#5E8585]">{i + 1}</span>
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-white truncate">
                          {v.name}
                          {!v.enabled && <span className="ml-2 text-[10px] font-bold text-[#FF8A8A]">{t('bloqué', 'blocked')}</span>}
                        </div>
                        <div className="text-[11px] text-[#6C9493] font-mono tabular-nums">
                          @{v.login} · {v.resellers_active}/{v.resellers} {t('revendeurs actifs', 'active resellers')} · {ago(v.last_sale_at)}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="font-bold text-white">{fcfa(v.revenue)}</div>
                        <div className="text-[11px] text-[#9FC0C0]">
                          {nf(v.sales)} {t('ventes', 'sales')}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <p className="px-5 py-3 text-[11px] text-[#5E8585] border-t border-[#012929]">
                {t(
                  'Pour les vendeurs, seuls les totaux sont visibles : pas leurs clients, leurs codes ni leurs gains.',
                  'For vendors, only totals are visible: not their customers, codes or profits.'
                )}
              </p>
            </div>

            <div className="space-y-4">
              <div className={`${card} overflow-hidden`}>
                <div className="px-5 py-4 border-b border-[#012929] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#19C7C8]" />
                  <h3 className="font-display font-bold text-sm">{t('Mes meilleurs revendeurs', 'My best resellers')}</h3>
                  <span className="text-xs text-[#6C9493]">· {t(`${days} j`, `${days} d`)}</span>
                  {data.my_resellers.length > 0 && (
                    <button type="button" onClick={downloadMine} className="ml-auto inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-[#0B3333] text-xs font-semibold text-[#9FC0C0] hover:border-[#137C7C] hover:text-white cursor-pointer">
                      <Download className="w-4 h-4" />
                      {t('Télécharger', 'Download')}
                    </button>
                  )}
                </div>
                {data.my_resellers.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#6C9493]">{t('Aucune vente sur cette période.', 'No sale in this period.')}</div>
                ) : (
                  <div className="divide-y divide-[#012929] text-xs">
                    {data.my_resellers.slice(0, 8).map((r) => (
                      <div key={r.login} className="px-5 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">{r.me ? t('Mes ventes directes', 'My direct sales') : r.name}</div>
                          <div className="text-[11px] text-[#6C9493] font-mono tabular-nums">
                            {nf(r.sales)} {t('ventes', 'sales')} · {fcfa(r.revenue)}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums text-[#4ADE80] font-bold shrink-0">+{fcfa(r.gain)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className={`${card} p-5 space-y-2`}>
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Wifi className="w-4 h-4 text-[#19C7C8]" />
                  {t('Forfaits les plus vendus (tout Netpass)', 'Best-selling plans (all Netpass)')}
                </div>
                {data.plans.length === 0 ? (
                  <div className="text-xs text-[#6C9493]">{t('Aucune vente sur cette période.', 'No sale in this period.')}</div>
                ) : (
                  data.plans.map((p) => (
                    <div key={p.plan_name} className="flex items-center gap-2 text-xs">
                      <span className="flex-1 truncate">{p.plan_name}</span>
                      <span className="relative w-28 h-1.5 rounded-full bg-[#0B3333] overflow-hidden">
                        <span className="absolute inset-y-0 left-0 rounded-full bg-[#137C7C]" style={{ width: `${(p.sales / data.plans[0].sales) * 100}%` }} />
                      </span>
                      <span className="w-12 text-right font-bold font-mono">{nf(p.sales)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Segmented({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div className="inline-flex rounded-xl border border-[#0B3333] bg-[#041313] p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`h-8 px-3 rounded-[10px] text-xs font-semibold cursor-pointer ${value === o.value ? 'bg-[#137C7C] text-white' : 'text-[#9FC0C0]'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
