import React, { useEffect, useState } from 'react';
import { BarChart3, Download, RefreshCw, Trophy, Wifi } from 'lucide-react';
import { csvDate, periodText } from './downloadCsv';
import { downloadPdf } from './downloadPdf';
import type { Lang } from '../types';

interface Period {
  sales: number;
  revenue: number;
  gain: number;
  pending: number;
  failed: number;
}
interface Day {
  date: string;
  sales: number;
  revenue: number;
  gain: number;
}
interface Row {
  login: string;
  name: string;
  me: boolean;
  sales: number;
  revenue: number;
  gain: number;
  last_sale_at: number;
  network?: boolean;
}
interface Dash {
  days: number;
  periods: { today: Period; d7: Period; d30: Period; all: Period };
  series: Day[];
  resellers: Row[];
  plans: { plan_name: string; sales: number; revenue: number }[];
}
type Metric = 'revenue' | 'gain' | 'sales';

const nf = (n: number) => new Intl.NumberFormat('fr-FR').format(Math.round(n || 0));
const fcfa = (n: number) => `${nf(n)} F`;

// Tableau de bord : chiffres du jour / 7 j / 30 j, courbe jour par jour, classement des revendeurs
export function DashboardCard({
  lang,
  onShowCodes,
}: {
  lang: Lang;
  onShowCodes?: (reseller: string) => void;
}) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState<Metric>('revenue');
  const [data, setData] = useState<Dash | null>(null);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<number | null>(null);

  async function load(d = days) {
    setFailed(false);
    const r = await fetch(`/api/v1/dashboard?days=${d}`).catch(() => null);
    if (r?.ok) setData(await r.json());
    else setFailed(true);
  }
  useEffect(() => {
    load(days);
  }, [days]);

  const metricLabel = (m: Metric) =>
    m === 'revenue' ? t('Encaissé', 'Collected') : m === 'gain' ? t('Mon gain', 'My profit') : t('Ventes', 'Sales');
  const fmt = (m: Metric, v: number) => (m === 'sales' ? nf(v) : fcfa(v));
  const dayLabel = (iso: string, long = false) =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR', long ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' });

  const series = data?.series || [];
  function downloadRanking() {
    if (!data) return;
    downloadPdf(
      `netpass-classement-revendeurs-${days}j`,
      `Classement des revendeurs - ${periodText(days)}`,
      ['Rang', 'Revendeur', 'Identifiant', 'Ventes', 'Encaissé (F)', 'Mon gain (F)', 'Dernière vente'],
      data.resellers.map((r, i) => [
        i + 1,
        (r.me ? 'Mes ventes directes' : r.name) + (r.network ? ' + son réseau' : ''),
        r.login,
        r.sales,
        Math.round(r.revenue),
        Math.round(r.gain),
        csvDate(r.last_sale_at),
      ])
    );
  }
  const max = Math.max(1, ...series.map((d) => d[metric]));
  const total = series.reduce((s, d) => s + d[metric], 0);
  const shown = hover !== null ? series[hover] : null;

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold">
            <BarChart3 className="w-5 h-5 text-[#159595]" />
            {t('Mes chiffres', 'My figures')}
          </div>
          <button
            type="button"
            onClick={() => load()}
            aria-label={t('Actualiser', 'Refresh')}
            className="w-9 h-9 rounded-xl border border-[#0B3333] flex items-center justify-center text-[#9FC0C0] cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
        {failed && <p className="text-xs rounded-lg bg-[#D92D20]/15 text-[#FF8A8A] px-3 py-2">{t('Chargement impossible. Réessayez.', 'Could not load. Try again.')}</p>}
        {!data ? (
          <div className="h-28 rounded-xl bg-[#0B3333] animate-pulse" />
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              <PeriodTile title={t("Aujourd'hui", 'Today')} p={data.periods.today} t={t} />
              <PeriodTile title={t('7 jours', '7 days')} p={data.periods.d7} t={t} />
              <PeriodTile title={t('30 jours', '30 days')} p={data.periods.d30} t={t} />
            </div>
            {(data.periods.today.pending > 0 || data.periods.today.failed > 0) && (
              <p className="text-[11px] text-[#9FC0C0]">
                {t("Aujourd'hui aussi", 'Also today')} : {data.periods.today.pending} {t('en attente', 'pending')} · {data.periods.today.failed}{' '}
                {t('échouée(s)', 'failed')}
              </p>
            )}
            <p className="text-[11px] text-[#5E8585]">
              {t(
                'Seules les ventes réussies sont comptées. « Gain » = ce qui vous reste après la part de vos revendeurs.',
                'Only successful sales are counted. “Profit” = what you keep after your resellers’ share.'
              )}
            </p>
          </>
        )}
      </section>

      <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented
            value={metric}
            onChange={(v) => setMetric(v as Metric)}
            options={(['revenue', 'gain', 'sales'] as Metric[]).map((m) => ({ value: m, label: metricLabel(m) }))}
          />
          <Segmented
            value={String(days)}
            onChange={(v) => setDays(Number(v))}
            options={[7, 30, 90].map((d) => ({ value: String(d), label: lang === 'en' ? `${d} d` : `${d} j` }))}
          />
        </div>
        <div className="min-h-[40px]">
          {shown ? (
            <>
              <div className="text-[11px] text-[#9FC0C0]">{dayLabel(shown.date, true)}</div>
              <div className="text-lg font-bold">
                {fmt(metric, shown[metric])}
                <span className="ml-2 text-xs font-normal text-[#9FC0C0]">
                  {metric !== 'sales' && `${shown.sales} ${t('vente(s)', 'sale(s)')}`}
                  {metric === 'sales' && fcfa(shown.revenue)}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="text-[11px] text-[#9FC0C0]">
                {metricLabel(metric)} · {t(`${days} derniers jours`, `last ${days} days`)}
              </div>
              <div className="text-lg font-bold">{fmt(metric, total)}</div>
            </>
          )}
        </div>
        {!data ? (
          <div className="h-36 rounded-xl bg-[#0B3333] animate-pulse" />
        ) : (
          <div>
            <div className="relative h-36" onMouseLeave={() => setHover(null)}>
              <div className="absolute inset-x-0 top-0 border-t border-dashed border-[#0B3333]" />
              <div className="absolute right-0 -top-0.5 -translate-y-full text-[10px] text-[#5E8585]">{fmt(metric, max)}</div>
              <div className="absolute inset-x-0 bottom-0 border-t border-[#1A4A4A]" />
              <div className="absolute inset-0 flex items-end" style={{ gap: series.length > 40 ? 1 : 2 }}>
                {series.map((d, i) => {
                  const h = d[metric] > 0 ? Math.max(3, (d[metric] / max) * 100) : 0;
                  return (
                    <button
                      key={d.date}
                      type="button"
                      aria-label={`${dayLabel(d.date)} : ${fmt(metric, d[metric])}`}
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
            <div className="flex justify-between mt-1 text-[10px] text-[#5E8585]">
              <span>{series[0] && dayLabel(series[0].date)}</span>
              <span>{t("Aujourd'hui", 'Today')}</span>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-3">
        <div className="flex items-center gap-2 font-semibold">
          <Trophy className="w-5 h-5 text-[#159595]" />
          {t('Qui vend le plus', 'Top sellers')}
          <span className="text-xs font-normal text-[#9FC0C0]">· {t(`${days} jours`, `${days} days`)}</span>
          {data && data.resellers.length > 0 && (
            <button type="button" onClick={downloadRanking} className="ml-auto inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-[#0B3333] text-xs font-semibold text-[#9FC0C0] hover:border-[#137C7C] hover:text-white cursor-pointer">
              <Download className="w-4 h-4" />
              {t('Télécharger', 'Download')}
            </button>
          )}
        </div>
        {!data ? (
          <div className="h-16 rounded-xl bg-[#0B3333] animate-pulse" />
        ) : data.resellers.length === 0 ? (
          <p className="text-sm text-[#9FC0C0]">{t('Aucune vente réussie sur cette période.', 'No successful sale in this period.')}</p>
        ) : (
          <div className="space-y-1.5">
            {data.resellers.map((r, i) => (
              <button
                key={r.login}
                type="button"
                onClick={() => onShowCodes?.(r.login)}
                className="w-full text-left rounded-xl bg-[#041313] border border-[#0B3333] hover:border-[#137C7C] px-3 py-2 flex items-center gap-3 cursor-pointer"
              >
                <span className="w-6 text-center text-xs font-bold text-[#5E8585]">{i + 1}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold truncate">
                    {r.me ? t('Mes ventes directes', 'My direct sales') : r.name}
                    {r.network && <span className="font-normal text-[#9FC0C0]"> {t('+ son réseau', '+ network')}</span>}
                  </span>
                  <span className="block text-[11px] text-[#9FC0C0]">
                    {r.sales} {t('vente(s)', 'sale(s)')} · {fcfa(r.revenue)}
                  </span>
                </span>
                <span className="text-right shrink-0">
                  <span className="block text-sm font-bold text-[#7FD8C8]">{fcfa(r.gain)}</span>
                  <span className="block text-[10px] text-[#5E8585]">{t('mon gain', 'my profit')}</span>
                </span>
              </button>
            ))}
          </div>
        )}
        {data && data.plans.length > 0 && (
          <div className="pt-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#9FC0C0] mb-1.5">
              <Wifi className="w-4 h-4" />
              {t('Forfaits les plus vendus', 'Best-selling plans')}
            </div>
            <div className="space-y-1">
              {data.plans.map((p) => (
                <div key={p.plan_name} className="flex items-center gap-2 text-xs">
                  <span className="flex-1 truncate">{p.plan_name}</span>
                  <span className="relative w-24 h-1.5 rounded-full bg-[#0B3333] overflow-hidden">
                    <span className="absolute inset-y-0 left-0 rounded-full bg-[#137C7C]" style={{ width: `${(p.sales / data.plans[0].sales) * 100}%` }} />
                  </span>
                  <span className="w-10 text-right font-bold">{p.sales}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function PeriodTile({ title, p, t }: { title: string; p: Period; t: (fr: string, en: string) => string }) {
  return (
    <div className="rounded-xl border border-[#0B3333] bg-[#041313] p-2.5 min-w-0">
      <div className="text-[11px] text-[#9FC0C0]">{title}</div>
      <div className="mt-0.5 text-base font-bold truncate">{fcfa(p.revenue)}</div>
      <div className="text-[11px] text-[#9FC0C0]">
        {p.sales} {t('vente(s)', 'sale(s)')}
      </div>
      <div className="mt-1 text-xs font-bold text-[#7FD8C8] truncate">+{fcfa(p.gain)}</div>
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
