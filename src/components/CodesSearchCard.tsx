import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, RefreshCw, Search, Ticket, X } from 'lucide-react';
import type { Lang } from '../types';

interface CodeRow {
  order_ref: string;
  reseller_login: string;
  reseller_name: string;
  me: boolean;
  plan_name: string;
  status: string;
  customer_price: number;
  gain: number;
  phone: string;
  operator: string;
  code?: string | null;
  created_at: number;
  channel?: 'whatsapp';
  maintenance?: boolean;
}

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0))} F`;
const PAGE = 30;

// Recherche des codes vendus : par numéro du client, code, forfait ou revendeur
export function CodesSearchCard({
  lang,
  resellers = [],
  reseller,
  onResellerChange,
}: {
  lang: Lang;
  resellers?: { login: string; name: string }[];
  reseller: string;
  onResellerChange: (login: string) => void;
}) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [days, setDays] = useState('');
  const [rows, setRows] = useState<CodeRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyRef, setBusyRef] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const seq = useRef(0);

  function url(offset: number) {
    const p = new URLSearchParams({ limit: String(PAGE), offset: String(offset) });
    if (q.trim()) p.set('q', q.trim());
    if (status) p.set('status', status);
    if (days) p.set('days', days);
    if (reseller) p.set('reseller', reseller);
    return `/api/v1/codes?${p}`;
  }

  async function load() {
    const my = ++seq.current;
    setMsg('');
    const r = await fetch(url(0)).catch(() => null);
    if (my !== seq.current) return;
    if (!r?.ok) {
      setRows([]);
      setTotal(0);
      return;
    }
    const d = await r.json();
    setRows(d.orders || []);
    setTotal(d.total || 0);
  }
  async function more() {
    if (!rows) return;
    setLoadingMore(true);
    const r = await fetch(url(rows.length)).catch(() => null);
    if (r?.ok) {
      const d = await r.json();
      setRows([...rows, ...(d.orders || [])]);
      setTotal(d.total || 0);
    }
    setLoadingMore(false);
  }
  useEffect(() => {
    const h = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(h);
  }, [q, status, days, reseller]);

  async function refetch(o: CodeRow) {
    setBusyRef(o.order_ref);
    setMsg('');
    try {
      const r = await fetch(`/api/shop/orders/${encodeURIComponent(o.order_ref)}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setMsg(d.error || t('Impossible de récupérer cette vente.', 'Could not fetch this sale.'));
      else {
        if (!d.code) setMsg(t('Le code n’est pas encore disponible pour cette vente.', 'No code available yet for this sale.'));
        setRows((list) => (list || []).map((x) => (x.order_ref === o.order_ref ? { ...x, code: d.code ?? x.code, status: d.status || x.status } : x)));
      }
    } finally {
      setBusyRef(null);
    }
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // copie impossible : le code reste affiché et sélectionnable
    }
  }

  const statusLabel = (s: string) =>
    s === 'succeeded' ? t('Réussie', 'Succeeded') : s === 'pending' ? t('En attente', 'Pending') : s === 'refunded' ? t('Remboursée', 'Refunded') : t('Échouée', 'Failed');
  const statusClass = (s: string) =>
    s === 'succeeded' ? 'text-[#7FE8A8]' : s === 'pending' ? 'text-amber-200' : 'text-[#FF8A8A]';
  const when = (ts: number) =>
    new Date(ts * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const select =
    'h-10 px-2 rounded-xl bg-[#041313] border border-[#0B3333] focus:border-[#159595] outline-none text-xs text-white min-w-0';

  return (
    <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <Ticket className="w-5 h-5 text-[#159595]" />
          {t('Retrouver un code', 'Find a code')}
        </div>
        <button
          type="button"
          onClick={load}
          aria-label={t('Actualiser', 'Refresh')}
          className="w-9 h-9 rounded-xl border border-[#0B3333] flex items-center justify-center text-[#9FC0C0] cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#5E8585]" />
        <input
          className="w-full h-11 pl-9 pr-9 rounded-xl bg-[#041313] border border-[#0B3333] focus:border-[#159595] outline-none text-sm text-white placeholder:text-[#567777]"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('Numéro, code, forfait, revendeur', 'Number, code, plan, reseller')}
        />
        {q && (
          <button
            type="button"
            onClick={() => setQ('')}
            aria-label={t('Effacer', 'Clear')}
            className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center text-[#9FC0C0] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <select className={select} value={status} onChange={(e) => setStatus(e.target.value)} aria-label={t('État', 'Status')}>
          <option value="">{t('Toutes', 'All')}</option>
          <option value="succeeded">{t('Réussies', 'Succeeded')}</option>
          <option value="nocode">{t('Sans code', 'No code')}</option>
          <option value="pending">{t('En attente', 'Pending')}</option>
          <option value="failed">{t('Échouées', 'Failed')}</option>
        </select>
        <select className={select} value={days} onChange={(e) => setDays(e.target.value)} aria-label={t('Période', 'Period')}>
          <option value="">{t('Toutes les dates', 'Any time')}</option>
          <option value="1">{t('24 heures', '24 hours')}</option>
          <option value="7">{t('7 jours', '7 days')}</option>
          <option value="30">{t('30 jours', '30 days')}</option>
        </select>
        <select className={`${select} col-span-2 sm:col-span-1`} value={reseller} onChange={(e) => onResellerChange(e.target.value)} aria-label={t('Revendeur', 'Reseller')}>
          <option value="">{t('Tous les vendeurs', 'All sellers')}</option>
          {resellers.map((r) => (
            <option key={r.login} value={r.login}>
              {r.name}
            </option>
          ))}
        </select>
      </div>
      {msg && <p className="text-xs rounded-lg bg-amber-400/10 text-amber-200 px-3 py-2">{msg}</p>}
      {rows === null ? (
        <div className="h-24 rounded-xl bg-[#0B3333] animate-pulse" />
      ) : rows.length === 0 ? (
        <p className="text-sm text-[#9FC0C0]">{t('Aucune vente trouvée.', 'No sale found.')}</p>
      ) : (
        <>
          <p className="text-[11px] text-[#9FC0C0]">
            {total} {t('vente(s) trouvée(s)', 'sale(s) found')}
          </p>
          <div className="space-y-2">
            {rows.map((o) => (
              <div key={o.order_ref} className="rounded-xl border border-[#0B3333] bg-[#041313] p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">
                      {o.plan_name}
                      {o.channel === 'whatsapp' && (
                        <span className="ml-1.5 align-middle text-[10px] font-bold rounded-full bg-[#25D366]/15 text-[#7FE3A6] px-1.5 py-0.5">WhatsApp</span>
                      )}
                      {o.maintenance && (
                        <span className="ml-1.5 align-middle text-[10px] font-bold rounded-full bg-amber-400/15 text-amber-200 px-1.5 py-0.5">
                          {t('Entretien plateforme', 'Platform upkeep')}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#9FC0C0] truncate">
                      {o.me ? t('Ma vente', 'My sale') : o.reseller_name} · {when(o.created_at)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold">{fcfa(o.customer_price)}</div>
                    <div className={`text-[11px] font-semibold ${statusClass(o.status)}`}>{statusLabel(o.status)}</div>
                  </div>
                </div>
                <div className="text-xs text-[#9FC0C0]">
                  {t('Client', 'Customer')} <span className="font-mono text-white">{o.phone || '—'}</span>
                  {o.status === 'succeeded' && (
                    <span>
                      {' '}
                      · {t('mon gain', 'my profit')} <span className="font-bold text-[#7FD8C8]">{fcfa(o.gain)}</span>
                    </span>
                  )}
                </div>
                {o.code ? (
                  <div className="flex items-center gap-2">
                    <span className="flex-1 min-w-0 rounded-lg bg-[#061B1B] border border-[#137C7C]/50 px-3 py-2 font-mono text-sm font-bold tracking-wide select-all truncate">
                      {o.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => copy(o.code!)}
                      className="h-9 px-3 rounded-lg bg-[#137C7C] hover:bg-[#159595] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {copied === o.code ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      {copied === o.code ? t('Copié', 'Copied') : t('Copier', 'Copy')}
                    </button>
                  </div>
                ) : o.status === 'succeeded' || o.status === 'pending' ? (
                  <button
                    type="button"
                    disabled={busyRef === o.order_ref}
                    onClick={() => refetch(o)}
                    className="h-9 px-3 rounded-lg border border-[#137C7C] text-[#19C7C8] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${busyRef === o.order_ref ? 'animate-spin' : ''}`} />
                    {t('Récupérer le code', 'Fetch the code')}
                  </button>
                ) : null}
              </div>
            ))}
          </div>
          {rows.length < total && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={more}
              className="w-full h-10 rounded-xl border border-[#0B3333] text-xs font-semibold text-[#19C7C8] cursor-pointer disabled:opacity-50"
            >
              {loadingMore ? t('Chargement…', 'Loading…') : t(`Voir plus (${total - rows.length} restantes)`, `Show more (${total - rows.length} left)`)}
            </button>
          )}
        </>
      )}
    </section>
  );
}
