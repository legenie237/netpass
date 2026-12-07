import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Clock, Loader2, X } from 'lucide-react';
import type { Lang } from '../types';

interface DebtWithdrawal {
  id: string;
  reseller_name: string;
  amount: number;
  phone: string;
  status: string;
  created_at: number;
  last_failure: string;
}
interface Debt {
  login: string;
  name: string;
  payout_configured: boolean;
  paused: boolean;
  owed: number;
  count: number;
  lifted_until: number | null;
  withdrawals: DebtWithdrawal[];
}
const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0))} F`;

// Admin : vendeurs qui n'ont pas payé leurs revendeurs (ventes en pause)
export function VendorDebtsCard({ lang }: { lang: Lang }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [list, setList] = useState<Debt[]>([]);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  async function load() {
    const r = await fetch('/api/v1/portal/admin/vendor-debts').catch(() => null);
    if (r?.ok) setList((await r.json()).vendors || []);
  }
  useEffect(() => {
    load();
  }, []);
  async function post(key: string, url: string, body: object) {
    setBusy(key);
    setErr('');
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setErr(d.error || t('Erreur.', 'Error.'));
      await load();
    } finally {
      setBusy('');
    }
  }
  if (!list.length) return null;
  const when = (s: number) => new Date(s * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <div className="rounded-2xl border border-[#FF6B6B]/40 bg-[#D92D20]/10 p-4 space-y-3">
      <div className="flex items-center gap-2 font-bold text-white">
        <AlertTriangle className="w-5 h-5 text-[#FF8A8A]" />
        {t('Vendeurs qui doivent payer leurs revendeurs', 'Vendors who owe their resellers')}
      </div>
      <p className="text-xs text-[#FFD0D0]">
        {t(
          'Le retrait automatique a échoué. Leurs ventes (et celles de leurs revendeurs) sont en pause jusqu’au paiement. Vous pouvez lever la pause 24 h, ou trancher vous-même une demande.',
          'The automatic payout failed. Their sales (and their resellers’) are paused until paid. You can lift the pause for 24 h, or settle a request yourself.'
        )}
      </p>
      {err && <p className="text-xs text-amber-200">{err}</p>}
      {list.map((v) => (
        <div key={v.login} className="rounded-xl bg-[#041313] border border-[#0B3333] p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-bold text-sm text-white break-words">
                {v.name} <span className="text-[#9FC0C0] font-normal">({v.login})</span>
              </div>
              <div className="text-xs text-[#9FC0C0]">
                {t('Doit', 'Owes')} <b className="text-white">{fcfa(v.owed)}</b> · {v.paused ? <span className="text-[#FF8A8A] font-bold">{t('EN PAUSE', 'PAUSED')}</span> : v.lifted_until ? <span className="text-amber-200">{t('pause levée jusqu’au', 'pause lifted until')} {when(v.lifted_until)}</span> : <span className="text-[#5FE0E0]">{t('envoi en cours', 'sending')}</span>}
                {!v.payout_configured && <span className="text-amber-200"> · {t('pas de clé de retrait', 'no payout key')}</span>}
              </div>
            </div>
            {v.count > 0 &&
              (v.lifted_until ? (
                <button type="button" disabled={!!busy} onClick={() => post('l' + v.login, `/api/v1/portal/admin/vendors/${encodeURIComponent(v.login)}/lift-pause`, { hours: 0 })} className="h-8 px-3 rounded-lg border border-[#0B3333] text-xs text-[#C4EFEE] cursor-pointer disabled:opacity-50">
                  {t('Remettre la pause', 'Pause again')}
                </button>
              ) : (
                <button type="button" disabled={!!busy} onClick={() => post('l' + v.login, `/api/v1/portal/admin/vendors/${encodeURIComponent(v.login)}/lift-pause`, { hours: 24 })} className="h-8 px-3 rounded-lg bg-amber-500/20 border border-amber-400/40 text-xs text-amber-100 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                  {busy === 'l' + v.login ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clock className="w-3.5 h-3.5" />}
                  {t('Lever la pause 24 h', 'Lift pause 24 h')}
                </button>
              ))}
          </div>
          {v.withdrawals.map((w) => (
            <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#0B3333] pt-2 text-xs">
              <div className="min-w-0 text-[#C4EFEE]">
                <b className="text-white">{fcfa(w.amount)}</b> → {w.reseller_name} · {w.phone} · {when(w.created_at)}
                {w.last_failure && <div className="text-amber-200">{w.last_failure}</div>}
              </div>
              {w.status === 'pending' && (
                <div className="flex gap-1.5">
                  <button type="button" disabled={!!busy} title={t('Le vendeur a payé à la main (vous avez vérifié)', 'The vendor paid by hand (you checked)')} onClick={() => post('p' + w.id, `/api/v1/portal/admin/vendor-withdrawals/${encodeURIComponent(w.id)}/paid`, {})} className="h-8 px-2.5 rounded-lg bg-[#237C5D] text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50">
                    <Check className="w-3.5 h-3.5" />
                    {t('Payé', 'Paid')}
                  </button>
                  <button type="button" disabled={!!busy} onClick={() => post('r' + w.id, `/api/v1/portal/admin/vendor-withdrawals/${encodeURIComponent(w.id)}/reject`, {})} className="h-8 px-2.5 rounded-lg border border-[#FF6B6B]/40 text-[#FFB4B4] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50">
                    <X className="w-3.5 h-3.5" />
                    {t('Refuser', 'Reject')}
                  </button>
                </div>
              )}
              {w.status === 'sending' && <span className="text-[#5FE0E0]">{t('envoi en cours…', 'sending…')}</span>}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
