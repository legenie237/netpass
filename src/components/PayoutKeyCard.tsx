import React, { useEffect, useState } from 'react';
import { Wallet, RefreshCw, KeyRound, Trash2, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';

// Clé de RETRAIT Geny (gk_pay_…) : voir, vérifier, remplacer, retirer (06/12 : visible à côté de la clé de vente)
interface PayoutState {
  configured: boolean;
  last4?: string;
  mode?: 'live' | 'test';
  check?: string;
  vault_ready?: boolean;
  server_ip?: string;
}
const input =
  'w-full rounded-xl border border-[#0B3333] bg-[#041313] px-3 py-2.5 text-sm text-white placeholder:text-[#5E8585] focus:outline-none focus:border-[#137C7C]';
const btn = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50';
const TEXTE: Record<string, string> = {
  ok: 'Clé de retrait active : les retraits partent tout seuls.',
  disabled: 'Geny n’a pas encore activé les retraits par API sur votre compte.',
  ip_required: 'Ajoutez l’adresse du serveur dans Geny (Paramètres → Adresses IP de retrait).',
  ip_pending: 'Adresse IP ajoutée chez Geny il y a moins d’1 heure : réessayez plus tard.',
  ip_not_allowed: 'Geny refuse l’adresse du serveur : ajoutez-la dans Paramètres → Adresses IP de retrait.',
  unverified: 'Clé enregistrée, mais Geny n’a pas pu être joint pour la vérifier.',
};

export function PayoutKeyCard({ base = '/api/v1/vendor/payout-key' }: { base?: string }) {
  const [st, setSt] = useState<PayoutState | null>(null);
  const [form, setForm] = useState(false);
  const [cle, setCle] = useState('');
  const [mdp, setMdp] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  async function charger() {
    const r = await fetch(base).catch(() => null);
    if (r?.ok) setSt(await r.json());
  }
  useEffect(() => {
    void charger();
  }, []);

  async function appel(method: string, url: string, body?: any, msg = '') {
    setBusy(true);
    setErr('');
    setOk('');
    try {
      const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErr(d.error || 'Une erreur est survenue.');
        return;
      }
      setForm(false);
      setCle('');
      setMdp('');
      setOk(msg);
      await charger();
    } catch {
      setErr('Connexion impossible. Réessayez.');
    } finally {
      setBusy(false);
    }
  }

  const bon = st?.check === 'ok';
  return (
    <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-3">
      <div className="flex items-center gap-2">
        <Wallet className="w-5 h-5 text-[#19C7C8]" />
        <h3 className="font-bold text-base">Votre clé de retrait</h3>
      </div>
      <p className="text-xs text-[#9FC0C0]">Elle sert à payer vos distributeurs tout seuls depuis vos gains Geny (gk_pay_…). Ce n’est pas la même que la clé de vente.</p>
      {!st ? (
        <div className="h-5 w-40 rounded bg-[#0B3333] animate-pulse" />
      ) : st.configured ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-base tracking-wider">gk_pay_{st.mode}_••••••••{st.last4}</span>
          </div>
          <p className={`flex items-start gap-2 text-sm ${bon ? 'text-[#7FD8C8]' : 'text-[#F2C27B]'}`}>
            {bon ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> : <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />}
            <span>{TEXTE[st.check || ''] || 'Clé enregistrée.'}</span>
          </p>
        </div>
      ) : (
        <p className="text-sm text-[#F2C27B]">Aucune clé de retrait : vos distributeurs ne peuvent pas être payés automatiquement.</p>
      )}
      {st && !form ? (
        <div className="flex flex-wrap gap-2">
          {st.configured ? (
            <button type="button" disabled={busy} onClick={() => appel('POST', `${base}/check`, undefined, 'Clé revérifiée.')} className={`${btn} border border-[#0B3333] text-[#9FC0C0]`}>
              <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
              Revérifier
            </button>
          ) : null}
          <button type="button" onClick={() => setForm(true)} className={`${btn} ${st.configured ? 'border border-[#0B3333] text-[#9FC0C0]' : 'bg-[#137C7C] text-white'}`}>
            <KeyRound className="w-4 h-4" />
            {st.configured ? 'Remplacer la clé' : 'Ajouter ma clé de retrait'}
          </button>
          {st.configured ? (
            <button type="button" disabled={busy} onClick={() => appel('DELETE', base, undefined, 'Clé de retrait retirée.')} className={`${btn} border border-[#5A1E1E] text-[#F19A9A]`}>
              <Trash2 className="w-4 h-4" />
              Retirer
            </button>
          ) : null}
        </div>
      ) : null}
      {form ? (
        <form
          className="space-y-2"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            void appel('PUT', base, { payout_key: cle.trim(), password: mdp }, 'Nouvelle clé de retrait enregistrée.');
          }}
        >
          {st?.server_ip ? (
            <p className="text-xs text-[#9FC0C0]">
              Dans Geny, Paramètres → Adresses IP de retrait, l’adresse <span className="font-mono text-white">{st.server_ip}</span> doit être ajoutée (active après 1 heure).
            </p>
          ) : null}
          <input className={`${input} font-mono`} type="password" autoComplete="off" spellCheck={false} placeholder="gk_pay_live_…" value={cle} onChange={(e) => setCle(e.target.value)} aria-label="Clé de retrait" />
          <input className={input} type="password" autoComplete="current-password" placeholder="Votre mot de passe Netpass" value={mdp} onChange={(e) => setMdp(e.target.value)} aria-label="Mot de passe" />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !cle.trim() || !mdp} className={`${btn} bg-[#137C7C] text-white`}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Enregistrer la clé
            </button>
            <button type="button" onClick={() => { setForm(false); setErr(''); }} className={`${btn} border border-[#0B3333] text-[#9FC0C0]`}>
              Annuler
            </button>
          </div>
        </form>
      ) : null}
      {err ? <p className="text-sm text-[#F19A9A]">{err}</p> : null}
      {ok ? <p className="text-sm text-[#7FD8C8]">{ok}</p> : null}
    </section>
  );
}
