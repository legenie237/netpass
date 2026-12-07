import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import type { Lang } from '../types';

interface Pause {
  paused: boolean;
  owed: number;
  count: number;
  reason: string;
  lifted_until: number | null;
}
const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0))} F`;

// Bandeau rouge du vendeur : il doit de l'argent à ses revendeurs, ses ventes sont en pause
export function VendorPauseBanner({ lang, onOpenAccount }: { lang: Lang; onOpenAccount: () => void }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [p, setP] = useState<Pause | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  async function load() {
    const r = await fetch('/api/v1/vendor/pause').catch(() => null);
    if (r?.ok) setP(await r.json());
  }
  useEffect(() => {
    load();
    const h = setInterval(load, 60_000);
    return () => clearInterval(h);
  }, []);
  async function retry() {
    setBusy(true);
    setMsg('');
    try {
      const r = await fetch('/api/v1/vendor/withdrawals-retry', { method: 'POST' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setMsg(d.error || t('Erreur.', 'Error.'));
      else {
        setP(d);
        setMsg(d.paused ? t('L’envoi a encore échoué.', 'Sending failed again.') : t('Revendeurs payés. Vos ventes reprennent.', 'Resellers paid. Your sales resume.'));
      }
    } finally {
      setBusy(false);
    }
  }
  if (!p || p.count === 0) return null;
  const lifted = !p.paused && p.lifted_until;
  return (
    <div className={`rounded-2xl border p-4 space-y-2 ${lifted ? 'border-amber-400/40 bg-amber-400/10' : 'border-[#FF6B6B]/50 bg-[#D92D20]/15'}`} role="alert">
      <div className="flex items-start gap-2">
        <AlertTriangle className={`w-5 h-5 shrink-0 ${lifted ? 'text-amber-200' : 'text-[#FF8A8A]'}`} />
        <div className="min-w-0 space-y-1">
          <div className="font-bold text-sm text-white">
            {lifted
              ? t('Pause levée temporairement par l’admin', 'Pause lifted for now by the admin')
              : t('Vos ventes sont en pause', 'Your sales are paused')}
          </div>
          <p className="text-xs text-[#FFD0D0]">
            {t(
              `Vous devez ${fcfa(p.owed)} à ${p.count} revendeur(s), et le paiement automatique par Geny n’a pas marché. Tant que ce n’est pas payé, ni vous ni vos revendeurs ne pouvez vendre.`,
              `You owe ${fcfa(p.owed)} to ${p.count} reseller(s) and the automatic Geny payment failed. Until it is paid, neither you nor your resellers can sell.`
            )}
          </p>
          {p.reason && (
            <p className="text-xs text-amber-200">
              {t('Raison', 'Reason')} : {p.reason}
            </p>
          )}
          {lifted && p.lifted_until && (
            <p className="text-xs text-amber-200">
              {t('Ventes autorisées jusqu’au', 'Sales allowed until')}{' '}
              {new Date(p.lifted_until * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={retry}
          className="h-9 px-3 rounded-lg bg-[#137C7C] hover:bg-[#159595] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          {t('Réessayer le paiement', 'Retry payment')}
        </button>
        <button type="button" onClick={onOpenAccount} className="h-9 px-3 rounded-lg border border-[#0B3333] text-xs text-[#C4EFEE] cursor-pointer">
          {t('Voir les demandes et ma clé de retrait', 'See requests and my payout key')}
        </button>
      </div>
      {msg && <p className="text-xs text-white">{msg}</p>}
    </div>
  );
}
