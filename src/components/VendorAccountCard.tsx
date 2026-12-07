import React, { useEffect, useState } from 'react';
import { History, Users, Wallet, Wrench } from 'lucide-react';
import type { Lang } from '../types';

interface Totals {
  sales: number;
  revenue: number;
  cost: number;
  margin: number;
  resellers_part: number;
  my_part: number;
  owed: number;
  paid_out: number;
  maintenance_sales?: number;
  maintenance_amount?: number;
}
interface Balance {
  login: string;
  name: string;
  earned: number;
  paid: number;
  pending: number;
  available: number;
  network: boolean;
}
interface Entry {
  kind: 'sale' | 'payout';
  at: number;
  ref: string;
  plan_name?: string;
  seller?: string | null;
  network?: boolean;
  price?: number;
  cost?: number;
  resellers_part?: number;
  gain: number;
  amount?: number;
  maintenance?: boolean;
  platform?: number;
}

export type Period = 'day' | 'week' | 'month' | 'all';

// Boutons de période : Aujourd'hui / 7 jours / 30 jours / Tout
export function PeriodChips({ lang, value, onChange }: { lang: Lang; value: Period; onChange: (p: Period) => void }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const opts: { id: Period; label: string }[] = [
    { id: 'day', label: t('Aujourd’hui', 'Today') },
    { id: 'week', label: t('7 jours', '7 days') },
    { id: 'month', label: t('30 jours', '30 days') },
    { id: 'all', label: t('Tout', 'All') },
  ];
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('Période', 'Period')}>
      {opts.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={`h-8 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
            value === o.id ? 'bg-[#137C7C] border-[#137C7C] text-white' : 'border-[#0B3333] text-[#9FC0C0] hover:bg-[#0B2626]'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
export const periodWord = (lang: Lang, p: Period) =>
  lang === 'en'
    ? { day: 'today', week: 'last 7 days', month: 'last 30 days', all: 'since the start' }[p]
    : { day: 'aujourd’hui', week: 'sur 7 jours', month: 'sur 30 jours', all: 'depuis le début' }[p];

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0))} F`;

// « Mon compte » du vendeur (ou de l'admin) : ce que rapportent les ventes, la part des revendeurs, ce qui leur est dû
export function VendorAccountCard({ lang, base = '/api/v1/vendor/account' }: { lang: Lang; base?: string }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [d, setD] = useState<{ totals: Totals; balances: Balance[]; entries: Entry[]; maintenance?: { enabled: boolean; every: number } } | null>(null);
  const [maintBusy, setMaintBusy] = useState(false);
  const isAdmin = base.includes('/admin/');
  async function toggleMaint(on: boolean) {
    setMaintBusy(true);
    try {
      const r = await fetch('/api/v1/portal/admin/maintenance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: on }) });
      const j = await r.json().catch(() => null);
      if (r.ok && j) setD((old) => (old ? { ...old, maintenance: j } : old));
    } finally {
      setMaintBusy(false);
    }
  }
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(20);
  const [period, setPeriod] = useState<Period>('all');
  useEffect(() => {
    fetch(`${base}?period=${period}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setD)
      .catch(() => setFailed(true));
  }, [base, period]);
  const dateTime = (ts: number) =>
    new Date(ts * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  if (failed) return null;
  if (!d) return <div className="h-40 rounded-2xl bg-[#0B3333] animate-pulse" />;
  const x = d.totals;
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-3">
        <div className="flex items-center gap-2 font-semibold">
          <Wallet className="w-5 h-5 text-[#159595]" />
          {t('Mon compte', 'My account')}
        </div>
        <PeriodChips lang={lang} value={period} onChange={(p) => { setShown(20); setPeriod(p); }} />
        <div className="rounded-xl bg-[#041313] border border-[#137C7C]/40 p-4 text-center">
          <div className="text-xs text-[#9FC0C0]">{t('Ce que je gagne (ma part)', 'What I earn (my share)')}</div>
          <div className="text-3xl font-black text-[#19C7C8] tabular-nums">{fcfa(x.my_part)}</div>
          <div className="text-[11px] text-[#5E8585]">
            {x.sales} {t('vente(s) réussie(s)', 'successful sale(s)')} {periodWord(lang, period)}
          </div>
        </div>
        <div className="rounded-xl bg-[#041313] border border-[#0B3333] divide-y divide-[#0B3333] text-sm">
          <div className="px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-[#19C7C8]">
            {t('Ventes', 'Sales')} {periodWord(lang, period)}
          </div>
          <Line label={t('Payé par les clients', 'Paid by customers')} value={fcfa(x.revenue)} cls="text-white" />
          <Line label={t('Coût des forfaits chez Geny', 'Plan cost at Geny')} value={`−${fcfa(x.cost)}`} cls="text-white" />
          <Line label={t('Marge', 'Margin')} value={`=${fcfa(x.margin)}`} cls="text-white" />
          <Line label={t('Part de mes revendeurs', 'My resellers’ share')} value={`−${fcfa(x.resellers_part)}`} cls="text-amber-200" />
          <Line label={t('Ma part', 'My share')} value={`=${fcfa(x.my_part)}`} cls="text-[#19C7C8] font-black" />
        </div>
        <p className="text-[11px] text-[#5E8585]">
          {t(
            'Sur chaque vente : prix payé par le client − coût Geny = marge. La marge se partage : le revendeur garde l’écart au-dessus de son prix de base, vous gardez le reste.',
            'On each sale: price paid by the customer − Geny cost = margin. The reseller keeps what is above their base price, you keep the rest.'
          )}
        </p>
      </section>

      {(x.maintenance_sales || 0) > 0 && (
        <section className="rounded-2xl border border-amber-300/30 bg-[#1A1606] p-5 space-y-2">
          <div className="flex items-center gap-2 font-semibold text-amber-100">
            <Wrench className="w-5 h-5 text-amber-300" />
            {t('Entretien plateforme', 'Platform upkeep')}
          </div>
          <p className="text-[11px] text-amber-100/80">
            {isAdmin
              ? t(
                  `Une vente sur ${d.maintenance?.every || 3} des revendeurs simples des vendeurs passe par votre compte pour l’entretien du site et du serveur. Le vendeur la voit dans ses ventes. Distributeurs et leurs revendeurs non concernés.`,
                  `One sale in ${d.maintenance?.every || 3} from vendors’ simple resellers goes through your account for site and server upkeep. Vendors see it in their sales. Distributors and their resellers are not affected.`
                )
              : t(
                  `Comme annoncé : une vente sur ${d.maintenance?.every || 3} de vos revendeurs simples va à l’entretien du site et du serveur. Vos distributeurs ne sont pas concernés.`,
                  `As announced: one sale in ${d.maintenance?.every || 3} from your simple resellers goes to site and server upkeep. Your distributors are not affected.`
                )}
          </p>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#041313] border border-[#0B3333] px-3 py-2 text-sm">
            <span className="text-[#9FC0C0]">
              {x.maintenance_sales || 0} {t('vente(s)', 'sale(s)')} {periodWord(lang, period)}
            </span>
            <span className="font-bold tabular-nums text-amber-200">
              {fcfa(x.maintenance_amount || 0)} {isAdmin ? t('reçus', 'received') : t('à la plateforme', 'to the platform')}
            </span>
          </div>
          {isAdmin && (
            <button
              type="button"
              disabled={maintBusy}
              onClick={() => toggleMaint(!d.maintenance?.enabled)}
              className={`w-full h-9 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-60 ${
                d.maintenance?.enabled ? 'border border-amber-300/40 text-amber-100' : 'bg-[#137C7C] text-white'
              }`}
            >
              {d.maintenance?.enabled ? t('Activé · cliquer pour couper', 'On · click to turn off') : t('Coupé · cliquer pour activer', 'Off · click to turn on')}
            </button>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-3">
        <div className="flex items-center gap-2 font-semibold">
          <Users className="w-5 h-5 text-[#159595]" />
          {t('Ce que je dois à mes revendeurs', 'What I owe my resellers')}
        </div>
        <p className="text-[11px] text-[#9FC0C0]">
          {t(
            'Toujours calculé depuis le début : tout ce qu’ils ont gagné, moins ce que vous leur avez déjà payé. La période choisie en haut ne change pas ce chiffre.',
            'Always counted since the start: everything they earned, minus what you already paid them. The period chosen above does not change this figure.'
          )}
        </p>
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-[#041313] border border-[#0B3333] p-3">
            <div className="text-[11px] text-[#9FC0C0]">{t('Je dois encore, depuis le début', 'I still owe, since the start')}</div>
            <div className="text-lg font-black text-amber-200 tabular-nums">{fcfa(x.owed)}</div>
          </div>
          <div className="rounded-xl bg-[#041313] border border-[#0B3333] p-3">
            <div className="text-[11px] text-[#9FC0C0]">
              {t('Payé', 'Paid')} {periodWord(lang, period)}
            </div>
            <div className="text-lg font-black text-white tabular-nums">{fcfa(x.paid_out)}</div>
          </div>
        </div>
        {d.balances.length === 0 ? (
          <p className="text-sm text-[#9FC0C0]">{t('Aucun revendeur n’a encore gagné d’argent.', 'No reseller has earned money yet.')}</p>
        ) : (
          <div className="rounded-xl border border-[#0B3333] divide-y divide-[#0B3333] text-xs">
            <div className="flex items-center gap-2 px-3 py-1.5 text-[10px] uppercase tracking-wide text-[#5E8585]">
              <span className="flex-1">{t('Revendeur', 'Reseller')}</span>
              <span className="w-16 shrink-0 text-right">{t('Gagné', 'Earned')}</span>
              <span className="w-16 shrink-0 text-right">{t('Payé', 'Paid')}</span>
              <span className="w-16 shrink-0 text-right">{t('Reste', 'Left')}</span>
            </div>
            {d.balances.map((b) => (
              <div key={b.login} className="flex items-center gap-2 px-3 py-2 tabular-nums">
                <span className="flex-1 min-w-0 break-words">
                  {b.name}
                  {b.network && <span className="text-[#5E8585]"> {t('+ son réseau', '+ their network')}</span>}
                </span>
                <span className="w-16 shrink-0 text-right text-[#7FE8A8]">{fcfa(b.earned)}</span>
                <span className="w-16 shrink-0 text-right">{fcfa(b.paid)}</span>
                <span className="w-16 shrink-0 text-right font-bold text-amber-200">{fcfa(b.available + b.pending)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-2">
        <div className="flex items-center gap-2 font-semibold">
          <History className="w-5 h-5 text-[#159595]" />
          {t('Historique des transactions', 'Transaction history')}
        </div>
        {d.entries.length === 0 ? (
          <p className="text-sm text-[#9FC0C0]">{t('Pas encore de vente.', 'No sale yet.')}</p>
        ) : (
          <>
            {d.entries.slice(0, shown).map((e) => (
              <div key={`${e.kind}-${e.ref}`} className="flex items-start justify-between gap-3 text-xs border-b border-[#0B3333] last:border-0 py-2">
                <span className="min-w-0">
                  {e.kind === 'sale' ? (
                    <>
                      <span className="block text-white truncate">
                        {e.plan_name}
                        {e.maintenance && (
                          <span className="ml-1.5 text-[10px] font-bold rounded-full bg-amber-400/15 text-amber-200 px-1.5 py-0.5">
                            {t('Entretien plateforme', 'Platform upkeep')}
                          </span>
                        )}
                        <span className="text-[#9FC0C0]">
                          {' · '}
                          {e.seller ? `@${e.seller}${e.network ? ` (${t('son réseau', 'their network')})` : ''}` : t('vente directe', 'direct sale')}
                        </span>
                      </span>
                      <span className="block text-[#5E8585] tabular-nums">
                        {fcfa(e.price || 0)} − {t('Geny', 'Geny')} {fcfa(e.cost || 0)}
                        {(e.resellers_part || 0) > 0 && ` − ${t('revendeur', 'reseller')} ${fcfa(e.resellers_part || 0)}`}
                        {(e.platform || 0) > 0 && ` → ${t('plateforme', 'platform')} ${fcfa(e.platform || 0)}`} · {dateTime(e.at)}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="block text-white">
                        {t('Payé à', 'Paid to')} @{e.seller}
                      </span>
                      <span className="block text-[#5E8585]">
                        {t('retrait de ses gains', 'withdrawal of their earnings')} · {dateTime(e.at)}
                      </span>
                    </>
                  )}
                </span>
                <span
                  className={`shrink-0 font-bold tabular-nums ${
                    e.kind === 'payout' ? 'text-amber-200' : e.gain > 0 ? 'text-[#7FE8A8]' : 'text-[#5E8585]'
                  }`}
                >
                  {e.kind === 'sale' ? `+${fcfa(e.gain)}` : fcfa(e.amount || 0)}
                </span>
              </div>
            ))}
            {d.entries.length > shown && (
              <button type="button" onClick={() => setShown((n) => n + 30)} className="w-full h-9 rounded-xl border border-[#0B3333] text-xs text-[#9FC0C0] cursor-pointer">
                {t('Voir plus', 'Show more')}
              </button>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function Line({ label, value, cls }: { label: string; value: string; cls: string }) {
  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2">
      <span className="text-[#9FC0C0]">{label}</span>
      <span className={`shrink-0 whitespace-nowrap tabular-nums font-bold ${cls}`}>{value}</span>
    </div>
  );
}
