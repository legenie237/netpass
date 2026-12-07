import React, { useEffect, useState } from 'react';
import { Check, Copy, ListOrdered, RefreshCw } from 'lucide-react';
import type { Lang } from '../types';

interface NetOrder {
  order_ref: string;
  reseller_login?: string;
  plan_name: string;
  status: string;
  customer_price: number;
  upline_share?: number;
  code?: string | null;
  created_at: number;
}

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0))} F`;

// Ventes des revendeurs en dessous (vendeur ou revendeur promu), avec récupération du code
export function NetworkSalesCard({ lang, myLogin }: { lang: Lang; myLogin: string }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [orders, setOrders] = useState<NetOrder[] | null>(null);
  const [busyRef, setBusyRef] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [msg, setMsg] = useState('');

  async function load() {
    const r = await fetch('/api/shop/orders').catch(() => null);
    if (!r?.ok) return setOrders([]);
    const d = await r.json();
    setOrders((d.orders || []).filter((o: NetOrder) => o.reseller_login && o.reseller_login !== myLogin));
  }
  useEffect(() => {
    load();
  }, []);

  async function refetch(o: NetOrder) {
    setBusyRef(o.order_ref);
    setMsg('');
    try {
      const r = await fetch(`/api/shop/orders/${encodeURIComponent(o.order_ref)}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setMsg(d.error || t('Impossible de récupérer cette vente.', 'Could not fetch this sale.'));
      else if (!d.code) setMsg(t('Le code n’est pas encore disponible pour cette vente.', 'No code available yet for this sale.'));
      await load();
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
      // copie impossible : le code reste affiché
    }
  }

  const statusLabel = (s: string) =>
    s === 'succeeded'
      ? t('Réussie', 'Succeeded')
      : s === 'pending'
        ? t('En attente', 'Pending')
        : s === 'refunded'
          ? t('Remboursée', 'Refunded')
          : t('Échouée', 'Failed');

  return (
    <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <ListOrdered className="w-5 h-5 text-[#159595]" />
          {t('Ventes de mes revendeurs', 'My resellers’ sales')}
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
      {msg && <p className="text-xs rounded-lg bg-amber-400/10 text-amber-200 px-3 py-2">{msg}</p>}
      {orders === null ? (
        <div className="h-16 rounded-xl bg-[#0B3333] animate-pulse" />
      ) : orders.length === 0 ? (
        <p className="text-sm text-[#9FC0C0]">{t('Aucune vente de vos revendeurs pour le moment.', 'No sales from your resellers yet.')}</p>
      ) : (
        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
          {orders.slice(0, 50).map((o) => (
            <div key={o.order_ref} className="rounded-xl border border-[#0B3333] bg-[#041313] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-white truncate">
                  {o.plan_name} <span className="text-[#9FC0C0] font-mono font-normal">@{o.reseller_login}</span>
                </span>
                <span className="text-[#9FC0C0] font-mono shrink-0">
                  {new Date((o.created_at || 0) * 1000).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className={o.status === 'succeeded' ? 'text-[#7FE8A8]' : o.status === 'pending' ? 'text-amber-200' : 'text-[#FF8A8A]'}>
                  {statusLabel(o.status)} · {fcfa(o.customer_price)}
                  {typeof o.upline_share === 'number' && o.status === 'succeeded' && (
                    <span className="text-[#7FD8C8]"> · {t('votre part', 'your share')} {fcfa(o.upline_share)}</span>
                  )}
                </span>
              </div>
              {o.code ? (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-[#061B1B] px-2.5 py-2">
                  <span className="font-mono text-xs font-bold text-[#19C7C8] break-all">{o.code}</span>
                  <button
                    type="button"
                    onClick={() => copy(o.code!)}
                    className="shrink-0 px-2 py-1 rounded-lg bg-[#137C7C] text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copied === o.code ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copied === o.code ? t('Copié', 'Copied') : t('Copier', 'Copy')}
                  </button>
                </div>
              ) : o.status === 'pending' || o.status === 'succeeded' ? (
                <button
                  type="button"
                  disabled={busyRef === o.order_ref}
                  onClick={() => refetch(o)}
                  className="w-full rounded-lg border border-[#137C7C] text-[#19C7C8] text-xs font-semibold py-2 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busyRef === o.order_ref ? 'animate-spin' : ''}`} />
                  {t('Récupérer le code', 'Fetch the code')}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
