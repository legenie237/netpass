import React, { useEffect, useState } from 'react';
import { Banknote, Check, History, Loader2, Tag, Wallet, X } from 'lucide-react';
import type { Lang } from '../types';
import { PeriodChips, periodWord, type Period } from './VendorAccountCard';

interface Withdrawal {
  id: string;
  amount: number;
  phone: string;
  operator: 'mtn' | 'orange' | '';
  status: 'pending' | 'sending' | 'paid' | 'rejected' | 'cancelled';
  last_failure?: string;
  created_at: number;
  decided_at: number | null;
  note: string;
}

interface Earnings {
  earned: number;
  paid: number;
  pending: number;
  available: number;
  min_withdrawal: number;
  max_withdrawal?: number;
  default_phone: string;
  distributor?: boolean;
  withdrawals: Withdrawal[];
  recent: Array<{ order_ref: string; plan_name: string; created_at: number; customer_price: number; gain: number; from: string | null }>;
}

interface LedgerEntry {
  kind: 'sale' | 'withdrawal';
  at: number;
  ref: string;
  plan_name?: string;
  price?: number;
  base?: number;
  gain: number;
  from?: string | null;
  status?: Withdrawal['status'];
  amount?: number;
  delta: number;
  balance: number;
}

interface PricePlan {
  id: string;
  name: string;
  min: number;
  max: number;
  base: number;
  price: number;
  gain: number;
  editable: boolean;
}

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0))} F`;
const input =
  'w-full h-11 px-3 rounded-xl bg-[#041313] border border-[#0B3333] focus:border-[#159595] outline-none text-sm text-white placeholder:text-[#567777]';

// Gains d'un revendeur : solde, demande de retrait, historique, et ses propres prix de vente
export function EarningsModal({ lang, onClose, onPricesChanged }: { lang: Lang; onClose: () => void; onPricesChanged: () => void }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [data, setData] = useState<Earnings | null>(null);
  const [plans, setPlans] = useState<PricePlan[] | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [amount, setAmount] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [priceMsg, setPriceMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [ledger, setLedger] = useState<{ entries: LedgerEntry[]; zero_gain_sales: number; summary?: { sales: number; earned: number; withdrawn: number } } | null>(null);
  const [period, setPeriod] = useState<Period>('all');
  const [shown, setShown] = useState(20);

  async function load() {
    const r = await fetch('/api/v1/account/earnings').catch(() => null);
    if (r?.ok) {
      const d: Earnings = await r.json();
      setData(d);
      setPhone((p) => p || d.default_phone || '');
    }
    await loadLedger(period);
  }
  async function loadLedger(p: Period) {
    const l = await fetch(`/api/v1/account/ledger?period=${p}`).catch(() => null);
    if (l?.ok) setLedger(await l.json());
    else setLedger({ entries: [], zero_gain_sales: 0 });
  }
  async function loadPrices() {
    const r = await fetch('/api/v1/account/prices').catch(() => null);
    if (!r?.ok) return setPlans([]);
    const d = await r.json();
    setPlans(d.plans || []);
    const dr: Record<string, string> = {};
    for (const p of d.plans || []) if (p.editable) dr[p.id] = String(p.price);
    setDraft(dr);
  }
  useEffect(() => {
    load();
    loadPrices();
  }, []);

  async function post(url: string, body: object) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || t('Erreur.', 'Error.'));
    return d;
  }

  async function requestWithdrawal(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const d = await post('/api/v1/account/withdrawals', { amount: Number(amount), phone });
      setAmount('');
      const st = d?.withdrawal?.status;
      setMsg(
        !d?.auto
          ? { kind: 'ok', text: t('Demande envoyée. Votre vendeur va vous payer sur ce numéro.', 'Request sent. Your vendor will pay you on this number.') }
          : st === 'paid' || st === 'sending'
            ? { kind: 'ok', text: t('Argent envoyé automatiquement sur ce numéro. Vous allez le recevoir dans quelques minutes.', 'Money sent automatically to this number. You will receive it in a few minutes.') }
            : { kind: 'error', text: t('Votre vendeur n’a pas pu vous payer automatiquement. Ses ventes sont mises en pause jusqu’à ce qu’il vous paie. Votre argent reste réservé.', 'Your vendor could not pay you automatically. Their sales are paused until they pay you. Your money stays reserved.') }
      );
      await load();
    } catch (err: any) {
      setMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function cancel(id: string) {
    setBusy(true);
    try {
      await post(`/api/v1/account/withdrawals/${encodeURIComponent(id)}/cancel`, {});
      await load();
    } catch (err: any) {
      setMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function savePrices() {
    setPriceMsg(null);
    setBusy(true);
    try {
      const prices: Record<string, number> = {};
      for (const [k, v] of Object.entries(draft)) if (v.trim()) prices[k] = Number(v);
      const r = await fetch('/api/v1/account/prices', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ custom_prices: prices }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || t('Erreur.', 'Error.'));
      setPriceMsg({ kind: 'ok', text: t('Prix enregistrés.', 'Prices saved.') });
      await loadPrices();
      onPricesChanged();
    } catch (err: any) {
      setPriceMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  const statusLabel = (s: Withdrawal['status']) =>
    s === 'pending'
      ? t('En attente', 'Pending')
      : s === 'sending'
        ? t('Envoi en cours', 'Sending')
        : s === 'paid'
        ? t('Payé', 'Paid')
        : s === 'rejected'
          ? t('Refusé', 'Rejected')
          : t('Annulé', 'Cancelled');
  const statusClass = (s: Withdrawal['status']) =>
    s === 'paid' ? 'text-[#7FE8A8]' : s === 'pending' || s === 'sending' ? 'text-amber-200' : 'text-[#FF8A8A]';
  const date = (ts: number) => new Date(ts * 1000).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR');
  const dateTime = (ts: number) =>
    new Date(ts * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const hasPending = Boolean(data?.withdrawals.some((w) => w.status === 'pending' || w.status === 'sending'));
  const editable = (plans || []).filter((p) => p.editable);
  // Revendeur simple : il paie seulement le forfait. Le solde reste affiché tant qu'il a d'anciens gains.
  const simple = data?.distributor === false;
  const showMoney = !simple || Boolean(data && (data.earned > 0 || data.withdrawals.length > 0));

  return (
    <div className="fixed inset-0 z-[70] bg-[#020D0D]/90 backdrop-blur-sm overflow-y-auto" onClick={onClose}>
      <div className="max-w-xl mx-auto px-4 py-6 space-y-4 text-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-bold">{t('Mon argent', 'My money')}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Fermer', 'Close')}
            className="w-9 h-9 rounded-xl border border-[#0B3333] flex items-center justify-center text-[#9FC0C0] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {simple && (
          <p className="rounded-2xl border border-[#137C7C]/50 bg-[#061B1B] p-4 text-sm text-[#C4EFEE]">
            {t(
              'Vous payez chaque forfait au prix fixé par votre vendeur. Vous n’avez pas de gains à retirer ici : faites-vous payer directement par votre client.',
              'You pay each plan at the price set by your vendor. You have no earnings to withdraw here: get paid directly by your customer.'
            )}
          </p>
        )}
        {showMoney && (
          <>
        <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-3">
          <div className="flex items-center gap-2 font-semibold">
            <Wallet className="w-5 h-5 text-[#159595]" />
            {t('Mon solde', 'My balance')}
          </div>
          {!data ? (
            <div className="h-16 rounded-xl bg-[#0B3333] animate-pulse" />
          ) : (
            <>
              <div className="rounded-xl bg-[#041313] border border-[#137C7C]/40 p-4 text-center">
                <div className="text-xs text-[#9FC0C0]">{t('Il me reste (je peux retirer)', 'Left for me (I can withdraw)')}</div>
                <div className="text-3xl font-black text-[#19C7C8]">{fcfa(data.available)}</div>
              </div>
              <div className="rounded-xl bg-[#041313] border border-[#0B3333] divide-y divide-[#0B3333] text-sm">
                <Line label={t('J’ai gagné en tout', 'I earned in total')} value={`+${fcfa(data.earned)}`} cls="text-[#7FE8A8]" />
                <Line label={t('Déjà retiré', 'Already withdrawn')} value={`−${fcfa(data.paid)}`} cls="text-white" />
                {data.pending > 0 && <Line label={t('Retrait en attente', 'Withdrawal pending')} value={`−${fcfa(data.pending)}`} cls="text-amber-200" />}
                <Line label={t('Il me reste', 'Left for me')} value={`=${fcfa(data.available)}`} cls="text-[#19C7C8] font-black" />
              </div>
              {ledger && ledger.zero_gain_sales > 0 && (
                <p className="text-xs rounded-lg px-3 py-2 bg-amber-400/10 border border-amber-400/30 text-amber-200">
                  {t(
                    `${ledger.zero_gain_sales} vente(s) ne vous ont rien rapporté : vous les avez vendues au prix que vous payez. Montez votre prix client ci-dessous.`,
                    `${ledger.zero_gain_sales} sale(s) earned you nothing: you sold them at the price you pay. Raise your customer price below.`
                  )}
                </p>
              )}
            </>
          )}
        </section>

        <form onSubmit={requestWithdrawal} className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-3">
          <div className="flex items-center gap-2 font-semibold">
            <Banknote className="w-5 h-5 text-[#159595]" />
            {t('Demander un retrait', 'Request a withdrawal')}
          </div>
          {hasPending ? (
            <p className="text-sm text-amber-200">
              {t('Vous avez une demande en attente. Votre vendeur doit la traiter avant la suivante.', 'You have a pending request. Your vendor must handle it first.')}
            </p>
          ) : (
            <>
              <input
                className={input}
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder={t(`Montant (${data?.min_withdrawal ?? 500} à ${(data?.max_withdrawal ?? 50000).toLocaleString('fr-FR')} F)`, `Amount (${data?.min_withdrawal ?? 500} to ${data?.max_withdrawal ?? 50000} F)`)}
              />
              <input
                className={input}
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={t('Numéro Mobile Money (6XX XX XX XX)', 'Mobile Money number (6XX XX XX XX)')}
              />
              <button
                type="submit"
                disabled={busy || !amount || !data || data.available < (data.min_withdrawal || 0)}
                className="w-full h-11 rounded-xl bg-[#137C7C] hover:bg-[#159595] disabled:opacity-50 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                {t('Envoyer la demande', 'Send request')}
              </button>
              <p className="text-[11px] text-[#5E8585]">
                {t(
                  'Si l’argent est envoyé automatiquement par Geny, les frais Mobile Money sont déduits du montant.',
                  'If the money is sent automatically by Geny, Mobile Money fees are deducted from the amount.'
                )}
              </p>
            </>
          )}
          {msg && (
            <p className={`text-xs rounded-lg px-3 py-2 ${msg.kind === 'ok' ? 'bg-[#4ADE80]/10 text-[#7FE8A8]' : 'bg-[#D92D20]/15 text-[#FF8A8A]'}`}>{msg.text}</p>
          )}
          {data && data.withdrawals.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-xs text-[#9FC0C0]">{t('Mes demandes', 'My requests')}</div>
              {data.withdrawals.map((w) => (
                <div key={w.id} className="rounded-xl border border-[#0B3333] bg-[#041313] px-3 py-2 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">{fcfa(w.amount)}</span>
                    <span className={statusClass(w.status)}>{statusLabel(w.status)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[#9FC0C0]">
                    <span className="font-mono">
                      {w.phone} · {date(w.created_at)}
                    </span>
                    {w.status === 'pending' && (
                      <button type="button" disabled={busy} onClick={() => cancel(w.id)} className="text-[#FF8A8A] underline cursor-pointer">
                        {t('Annuler', 'Cancel')}
                      </button>
                    )}
                  </div>
                  {w.note && <div className="text-[#9FC0C0]">« {w.note} »</div>}
                  {w.status === 'pending' && w.last_failure && (
                    <div className="text-amber-200">{t('Envoi non abouti. Les ventes de votre vendeur sont en pause jusqu’à ce qu’il vous paie.', 'Sending failed. Your vendor’s sales are paused until they pay you.')}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </form>
          </>
        )}

        <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-2">
          <div className="flex items-center gap-2 font-semibold">
            <History className="w-5 h-5 text-[#159595]" />
            {t('Historique de mon compte', 'My account history')}
          </div>
          <PeriodChips
            lang={lang}
            value={period}
            onChange={(p) => {
              setPeriod(p);
              setShown(20);
              loadLedger(p);
            }}
          />
          {ledger?.summary && (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-[#041313] border border-[#0B3333] px-2 py-1.5">
                <div className="text-[10px] text-[#9FC0C0]">{t('Ventes', 'Sales')}</div>
                <div className="text-sm font-bold tabular-nums">{ledger.summary.sales}</div>
              </div>
              <div className="rounded-lg bg-[#041313] border border-[#0B3333] px-2 py-1.5">
                <div className="text-[10px] text-[#9FC0C0]">{t('Gagné', 'Earned')}</div>
                <div className="text-sm font-bold tabular-nums text-[#7FE8A8]">+{fcfa(ledger.summary.earned)}</div>
              </div>
              <div className="rounded-lg bg-[#041313] border border-[#0B3333] px-2 py-1.5">
                <div className="text-[10px] text-[#9FC0C0]">{t('Retiré', 'Withdrawn')}</div>
                <div className="text-sm font-bold tabular-nums">{fcfa(ledger.summary.withdrawn)}</div>
              </div>
            </div>
          )}
          {!ledger ? (
            <div className="h-16 rounded-xl bg-[#0B3333] animate-pulse" />
          ) : ledger.entries.length === 0 ? (
            <p className="text-sm text-[#9FC0C0]">
              {t('Aucune vente ni retrait', 'No sale or withdrawal')} {periodWord(lang, period)}.
            </p>
          ) : (
            <>
              {ledger.entries.slice(0, shown).map((e) => (
                <div key={`${e.kind}-${e.ref}-${e.from || ''}`} className="flex items-start justify-between gap-3 text-xs border-b border-[#0B3333] last:border-0 py-2">
                  <span className="min-w-0">
                    {e.kind === 'sale' ? (
                      <>
                        <span className="block text-white truncate">
                          {e.plan_name}
                          {e.from && <span className="text-[#9FC0C0] font-mono"> · {t('vendu par', 'sold by')} @{e.from}</span>}
                        </span>
                        <span className="block text-[#5E8585] tabular-nums">
                          {fcfa(e.price || 0)} − {e.from ? t('ce que je paie', 'what I pay') : t('ce qu’il paie', 'what they pay')} {fcfa(e.base || 0)} · {dateTime(e.at)}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="block text-white">
                          {t('Retrait', 'Withdrawal')} · <span className={statusClass(e.status!)}>{statusLabel(e.status!)}</span>
                        </span>
                        <span className="block text-[#5E8585]">{dateTime(e.at)}</span>
                      </>
                    )}
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    <span
                      className={`block font-bold ${
                        e.kind === 'sale' ? (e.gain > 0 ? 'text-[#7FE8A8]' : 'text-[#5E8585]') : e.delta < 0 ? 'text-white' : 'text-[#5E8585] line-through'
                      }`}
                    >
                      {e.kind === 'sale' ? `+${fcfa(e.gain)}` : `−${fcfa(e.amount || 0)}`}
                    </span>
                    <span className="block text-[10px] text-[#5E8585]">
                      {t('solde', 'balance')} {fcfa(e.balance)}
                    </span>
                  </span>
                </div>
              ))}
              {ledger.entries.length > shown && (
                <button type="button" onClick={() => setShown((n) => n + 30)} className="w-full h-9 rounded-xl border border-[#0B3333] text-xs text-[#9FC0C0] cursor-pointer">
                  {t('Voir plus', 'Show more')}
                </button>
              )}
            </>
          )}
        </section>

        <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-3">
          <div className="flex items-center gap-2 font-semibold">
            <Tag className="w-5 h-5 text-[#159595]" />
            {simple ? t('Ce que je paie par forfait', 'What I pay per plan') : t('Mes prix pour mes clients', 'My customer prices')}
          </div>
          {plans === null ? (
            <div className="h-16 rounded-xl bg-[#0B3333] animate-pulse" />
          ) : simple ? (
            <div className="rounded-xl bg-[#041313] border border-[#0B3333] divide-y divide-[#0B3333] text-sm">
              {plans.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="min-w-0 break-words text-white">{p.name}</span>
                  <span className="shrink-0 tabular-nums font-bold text-[#19C7C8]">{fcfa(p.price)}</span>
                </div>
              ))}
            </div>
          ) : editable.length === 0 ? (
            <p className="text-sm text-[#9FC0C0]">
              {t(
                'Votre vendeur n’a pas encore fixé sa part. Pour l’instant, vos prix sont fixés par lui.',
                'Your vendor has not set base prices for you yet. Your prices are set by them.'
              )}
            </p>
          ) : (
            <>
              <p className="text-[11px] text-[#9FC0C0]">
                {t(
                  'Pour chaque forfait, vous payez le prix Geny + la part de votre vendeur. Choisissez votre prix client : tout ce qui est au-dessus est pour vous.',
                  'For each plan, you pay the Geny price + your vendor’s cut. Choose your customer price: everything above is yours.'
                )}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[#9FC0C0]">{t('Je gagne, sur chaque forfait :', 'I earn, on each plan:')}</span>
                {[100, 200, 300, 500].map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => {
                      const d: Record<string, string> = {};
                      for (const p of editable) d[p.id] = String(Math.min(p.max, p.base + g));
                      setDraft(d);
                    }}
                    className="h-8 px-2.5 rounded-lg border border-[#137C7C] text-[#19C7C8] text-xs font-semibold cursor-pointer"
                  >
                    +{fcfa(g)}
                  </button>
                ))}
              </div>
              {editable.map((p) => {
                const v = Number(draft[p.id] || 0);
                const gain = v >= p.base ? v - p.base : 0;
                return (
                  <div key={p.id} className="flex items-center gap-2 text-xs">
                    <span className="flex-1 min-w-0">
                      <span className="block truncate text-white">{p.name}</span>
                      <span className="text-[#5E8585]">
                        {t('je paie', 'I pay')} {fcfa(p.base)} · max {fcfa(p.max)}
                      </span>
                      <span className="block text-[#7FD8C8]">
                        {t('Vous gagnez', 'You earn')} {fcfa(gain)}
                      </span>
                    </span>
                    <input
                      className="w-28 shrink-0 rounded-xl border border-[#0B3333] bg-[#041313] px-3 py-2 text-sm text-white focus:outline-none focus:border-[#137C7C]"
                      inputMode="numeric"
                      value={draft[p.id] || ''}
                      onChange={(e) => setDraft((d) => ({ ...d, [p.id]: e.target.value.replace(/[^0-9]/g, '') }))}
                      placeholder={String(p.base)}
                    />
                  </div>
                );
              })}
              <button
                type="button"
                disabled={busy}
                onClick={savePrices}
                className="w-full h-11 rounded-xl bg-[#137C7C] hover:bg-[#159595] disabled:opacity-50 text-sm font-bold cursor-pointer"
              >
                {t('Enregistrer mes prix', 'Save my prices')}
              </button>
              {priceMsg && (
                <p className={`text-xs rounded-lg px-3 py-2 ${priceMsg.kind === 'ok' ? 'bg-[#4ADE80]/10 text-[#7FE8A8]' : 'bg-[#D92D20]/15 text-[#FF8A8A]'}`}>
                  {priceMsg.text}
                </p>
              )}
            </>
          )}
        </section>

      </div>
    </div>
  );
}

function Line({ label, value, cls }: { label: string; value: string; cls: string }) {
  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2">
      <span className="text-[#9FC0C0]">{label}</span>
      <span className={`tabular-nums font-bold ${cls}`}>{value}</span>
    </div>
  );
}


// Bandeau visible sur la page de vente : ce qu'il reste au revendeur, un clic ouvre « Mon argent »
export function MoneyChip({ lang, onOpen, refreshKey = 0 }: { lang: Lang; onOpen: () => void; refreshKey?: number }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [d, setD] = useState<{ available: number; pending: number; simple: boolean } | null>(null);
  useEffect(() => {
    fetch('/api/v1/account/earnings')
      .then((r) => (r.ok ? r.json() : null))
      .then((x) => x && setD({ available: x.available || 0, pending: x.pending || 0, simple: x.distributor === false }))
      .catch(() => {});
  }, [refreshKey]);
  // Revendeur simple sans ancien solde : rien à retirer, pas de bandeau
  if (d && d.simple && d.available <= 0 && d.pending <= 0) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full flex items-center gap-3 rounded-2xl border border-[#137C7C]/50 bg-[#061B1B] px-4 py-3 text-left cursor-pointer hover:bg-[#0B2626]"
    >
      <Wallet className="w-5 h-5 text-[#19C7C8] shrink-0" />
      <span className="flex-1 min-w-0">
        <span className="block text-[11px] text-[#9FC0C0]">{t('Mon argent : il me reste', 'My money: left for me')}</span>
        <span className="block text-lg font-black text-white tabular-nums">{d ? fcfa(d.available) : '…'}</span>
        {d && d.pending > 0 && (
          <span className="block text-[11px] text-amber-200">
            {t('Retrait en attente', 'Withdrawal pending')} : {fcfa(d.pending)}
          </span>
        )}
      </span>
      <span className="shrink-0 text-xs font-bold text-[#19C7C8]">{t('Voir le détail →', 'See details →')}</span>
    </button>
  );
}
