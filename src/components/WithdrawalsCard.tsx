import React, { useEffect, useState } from 'react';
import { Banknote, Check, Loader2, RefreshCw, Send, X, Zap } from 'lucide-react';
import type { Lang } from '../types';

interface Withdrawal {
  id: string;
  reseller: string;
  reseller_name: string;
  amount: number;
  phone: string;
  operator: 'mtn' | 'orange' | '';
  status: 'pending' | 'sending' | 'paid' | 'rejected' | 'cancelled';
  created_at: number;
  decided_at: number | null;
  note: string;
  available: number;
  last_failure?: string;
}
interface PayoutInfo {
  configured: boolean;
  last4?: string;
  mode?: 'live' | 'test';
  check?: string;
  vault_ready?: boolean;
  server_ip?: string;
}
type Action = 'send' | 'paid' | 'reject';

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0))} F`;

// Demandes de retrait des revendeurs : envoi automatique par Geny (clé gk_pay_) ou paiement à la main puis « Payé »
export function WithdrawalsCard({ lang, base = '/api/v1/vendor/withdrawals' }: { lang: Lang; base?: string }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const keyBase = base.replace(/\/withdrawals$/, '/payout-key');
  // Vendeur : les retraits de ses revendeurs partent automatiquement ; seul l'admin peut marquer payé ou refuser
  const isVendor = base.startsWith('/api/v1/vendor/');
  const [data, setData] = useState<{ withdrawals: Withdrawal[]; total_owed: number; payout?: PayoutInfo } | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; action: Action } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [keyForm, setKeyForm] = useState(false);
  const [payoutKey, setPayoutKey] = useState('');
  const [password, setPassword] = useState('');

  async function load() {
    const r = await fetch(base).catch(() => null);
    if (r?.ok) setData(await r.json());
    else setData({ withdrawals: [], total_owed: 0 });
  }
  useEffect(() => {
    load();
  }, []);
  // Un envoi en cours : on relit toutes les 10 secondes
  const hasSending = Boolean(data?.withdrawals.some((w) => w.status === 'sending'));
  useEffect(() => {
    if (!hasSending) return;
    const h = setInterval(load, 10_000);
    return () => clearInterval(h);
  }, [hasSending]);

  async function decide() {
    if (!confirm) return;
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const r = await fetch(`${base}/${encodeURIComponent(confirm.id)}/${confirm.action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || t('Erreur.', 'Error.'));
      if (confirm.action === 'send') {
        setInfo(
          d.withdrawal?.status === 'paid'
            ? t('Envoyé par Geny.', 'Sent by Geny.')
            : t('Geny envoie l’argent. Le statut se met à jour tout seul.', 'Geny is sending the money. The status updates by itself.')
        );
      }
      setConfirm(null);
      setNote('');
    } catch (err: any) {
      setError(err.message);
    } finally {
      await load();
      setBusy(false);
    }
  }

  async function keyCall(method: 'PUT' | 'DELETE' | 'POST') {
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const r = await fetch(method === 'POST' ? `${keyBase}/check` : keyBase, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'PUT' ? JSON.stringify({ payout_key: payoutKey.trim(), password }) : undefined,
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || t('Erreur.', 'Error.'));
      setKeyForm(false);
      setPayoutKey('');
      setPassword('');
      if (method === 'PUT') setInfo(t('Clé de retrait enregistrée.', 'Payout key saved.'));
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const payout = data?.payout;
  const auto = Boolean(payout?.configured);
  const checkText = (c?: string) =>
    c === 'ok'
      ? t('Prêt : les envois partiront de vos gains Geny.', 'Ready: payouts will come from your Geny earnings.')
      : c === 'disabled'
        ? t('Geny n’a pas encore activé les retraits par API pour votre compte. Demandez-le à Geny.', 'Geny has not enabled API payouts for your account yet. Ask Geny.')
        : c === 'ip_required' || c === 'ip_not_allowed'
          ? t(
              `Ajoutez l’adresse IP ${payout?.server_ip || 'du serveur'} dans Geny (Paramètres → Adresses IP de retrait).`,
              `Add the IP address ${payout?.server_ip || 'of the server'} in Geny (Settings → Payout IP addresses).`
            )
          : c === 'ip_pending'
            ? t('Adresses IP de retrait modifiées il y a moins d’1 heure chez Geny : patientez puis cliquez « Vérifier ».', 'Payout IP addresses changed less than 1 hour ago at Geny: wait, then click “Check”.')
            : t('État non vérifié. Cliquez « Vérifier ».', 'Status not checked. Click “Check”.');

  const date = (ts: number) => new Date(ts * 1000).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR');
  const op = (o: string) => (o === 'mtn' ? 'MTN MoMo' : o === 'orange' ? 'Orange Money' : 'Mobile Money');
  const open = (data?.withdrawals || []).filter((w) => w.status === 'pending' || w.status === 'sending');
  const pendingCount = open.filter((w) => w.status === 'pending').length;
  const done = (data?.withdrawals || []).filter((w) => w.status === 'paid' || w.status === 'rejected');
  const input =
    'w-full h-10 px-3 rounded-xl bg-[#061B1B] border border-[#0B3333] focus:border-[#159595] outline-none text-sm text-white placeholder:text-[#567777]';

  return (
    <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <Banknote className="w-5 h-5 text-[#159595]" />
          {t('Retraits de mes revendeurs', 'My resellers’ withdrawals')}
          {pendingCount > 0 && (
            <span className="text-[10px] font-bold rounded-full bg-amber-400/20 text-amber-200 px-2 py-0.5">{pendingCount}</span>
          )}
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
      {data && (
        <p className="text-xs text-[#9FC0C0]">
          {t('Total de leurs gains pas encore payés', 'Total of their unpaid earnings')} :{' '}
          <span className="font-bold text-white">{fcfa(data.total_owed)}</span>
        </p>
      )}

      {data && (
        <div className={`rounded-xl border p-3 space-y-2 ${auto ? 'border-[#137C7C]/60 bg-[#137C7C]/10' : 'border-[#0B3333] bg-[#041313]'}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Zap className="w-4 h-4 text-[#19C7C8]" />
              {t('Envoi automatique par Geny', 'Automatic sending by Geny')}
            </div>
            <span className={`shrink-0 whitespace-nowrap text-[11px] font-bold ${auto ? 'text-[#7FE8A8]' : 'text-[#9FC0C0]'}`}>
              {auto ? t('Activé', 'On') : t('Non configuré', 'Not set up')}
            </span>
          </div>
          {auto ? (
            <>
              <div className="text-xs text-[#9FC0C0]">
                {t('Clé de retrait', 'Payout key')} <span className="font-mono text-white">…{payout?.last4}</span> ·{' '}
                {payout?.mode === 'live' ? t('production', 'live') : t('test', 'test')}
              </div>
              <p className={`text-xs ${payout?.check === 'ok' ? 'text-[#7FE8A8]' : 'text-amber-200'}`}>{checkText(payout?.check)}</p>
              {!keyForm && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => keyCall('POST')} className="h-8 px-3 rounded-lg border border-[#0B3333] text-xs text-[#9FC0C0] cursor-pointer disabled:opacity-50">
                    {t('Vérifier', 'Check')}
                  </button>
                  <button type="button" onClick={() => setKeyForm(true)} className="h-8 px-3 rounded-lg border border-[#0B3333] text-xs text-[#9FC0C0] cursor-pointer">
                    {t('Remplacer la clé', 'Replace key')}
                  </button>
                  <button type="button" disabled={busy} onClick={() => keyCall('DELETE')} className="h-8 px-3 rounded-lg border border-[#FF6B6B]/40 text-xs text-[#FF8A8A] cursor-pointer disabled:opacity-50">
                    {t('Désactiver', 'Turn off')}
                  </button>
                </div>
              )}
            </>
          ) : (
            !keyForm && (
              <>
                <p className="text-xs text-[#9FC0C0]">
                  {t(
                    'Avec une clé de retrait Geny (gk_pay_…), le bouton « Envoyer par Geny » paie le revendeur directement depuis vos gains Geny.',
                    'With a Geny payout key (gk_pay_…), the “Send by Geny” button pays the reseller directly from your Geny earnings.'
                  )}
                  {isVendor &&
                    t(
                      ' Elle est obligatoire : sans elle, vos ventes sont mises en pause dès qu’un revendeur demande un retrait.',
                      ' It is required: without it, your sales are paused as soon as a reseller asks for a withdrawal.'
                    )}
                </p>
                <button type="button" onClick={() => setKeyForm(true)} className="h-9 px-3 rounded-lg bg-[#137C7C] hover:bg-[#159595] text-xs font-bold text-white cursor-pointer">
                  {t('Configurer', 'Set up')}
                </button>
              </>
            )
          )}
          {keyForm && (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                keyCall('PUT');
              }}
            >
              <ol className="text-[11px] text-[#9FC0C0] list-decimal pl-4 space-y-0.5">
                <li>{t('Geny doit avoir activé les retraits par API pour votre compte.', 'Geny must have enabled API payouts for your account.')}</li>
                <li>
                  {t('Dans Geny, Paramètres → Adresses IP de retrait : ajoutez', 'In Geny, Settings → Payout IP addresses: add')}{' '}
                  <span className="font-mono text-white">{payout?.server_ip}</span> {t('(actif après 1 heure).', '(active after 1 hour).')}
                </li>
                <li>{t('Créez une clé de retrait (page Clés d’API) et collez-la ici.', 'Create a payout key (API keys page) and paste it here.')}</li>
              </ol>
              <input
                className={`${input} font-mono`}
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={payoutKey}
                onChange={(e) => setPayoutKey(e.target.value)}
                placeholder="gk_pay_live_…"
              />
              <input
                className={input}
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('Votre mot de passe Netpass', 'Your Netpass password')}
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busy || !payoutKey.trim() || !password}
                  className="flex-1 h-10 rounded-xl bg-[#137C7C] text-white text-xs font-bold cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                >
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  {t('Enregistrer la clé', 'Save key')}
                </button>
                <button type="button" onClick={() => setKeyForm(false)} className="h-10 px-4 rounded-xl border border-[#0B3333] text-xs text-[#9FC0C0] cursor-pointer">
                  {t('Retour', 'Back')}
                </button>
              </div>
              <p className="text-[11px] text-[#5E8585]">
                {t('La clé est gardée chiffrée sur le serveur et ne sera plus jamais affichée.', 'The key is stored encrypted on the server and will never be shown again.')}
              </p>
            </form>
          )}
        </div>
      )}

      {error && <p className="text-xs rounded-lg bg-[#D92D20]/15 text-[#FF8A8A] px-3 py-2">{error}</p>}
      {info && <p className="text-xs rounded-lg bg-[#4ADE80]/10 text-[#7FE8A8] px-3 py-2">{info}</p>}
      {data === null ? (
        <div className="h-16 rounded-xl bg-[#0B3333] animate-pulse" />
      ) : open.length === 0 ? (
        <p className="text-sm text-[#9FC0C0]">{t('Aucune demande en attente.', 'No pending request.')}</p>
      ) : (
        <div className="space-y-2">
          {open.map((w) => (
            <div key={w.id} className="rounded-xl border border-amber-400/30 bg-[#041313] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold truncate">
                  {w.reseller_name} <span className="text-[#9FC0C0] font-mono text-xs font-normal">@{w.reseller}</span>
                </span>
                <span className="text-lg font-black text-[#19C7C8] shrink-0">{fcfa(w.amount)}</span>
              </div>
              <div className="text-xs text-[#9FC0C0]">
                {t('À envoyer sur', 'Send to')} <span className="font-mono font-bold text-white">{w.phone}</span> ({op(w.operator)}) ·{' '}
                {t('demandé le', 'requested on')} {date(w.created_at)}
              </div>
              {w.status === 'sending' ? (
                <div className="flex items-center gap-2 text-xs text-amber-200">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {t('Envoi en cours par Geny…', 'Geny is sending…')}
                </div>
              ) : (
                <>
                  {w.last_failure && (
                    <p className="text-[11px] rounded-lg bg-amber-400/10 text-amber-200 px-2 py-1.5">
                      {t('Dernier envoi non abouti', 'Last sending failed')} : {w.last_failure}
                    </p>
                  )}
                  {confirm?.id === w.id ? (
                    <div className="space-y-2">
                      {confirm.action !== 'send' && (
                        <input
                          className={input}
                          value={note}
                          maxLength={160}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder={
                            confirm.action === 'paid'
                              ? t('Référence du transfert (facultatif)', 'Transfer reference (optional)')
                              : t('Raison du refus (facultatif)', 'Reason (optional)')
                          }
                        />
                      )}
                      <p className="text-[11px] text-amber-200">
                        {confirm.action === 'send'
                          ? t(
                              `Geny va envoyer ${fcfa(w.amount)} sur ${w.phone}, pris sur vos gains Geny. Les frais Mobile Money sont déduits du montant reçu.`,
                              `Geny will send ${fcfa(w.amount)} to ${w.phone}, taken from your Geny earnings. Mobile Money fees are deducted from the amount received.`
                            )
                          : confirm.action === 'paid'
                            ? t(
                                `Confirmez seulement si vous avez déjà envoyé ${fcfa(w.amount)} sur ${w.phone}.`,
                                `Confirm only if you already sent ${fcfa(w.amount)} to ${w.phone}.`
                              )
                            : t('Le montant revient dans le solde du revendeur.', 'The amount goes back to the reseller’s balance.')}
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={decide}
                          className={`flex-1 h-10 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5 ${
                            confirm.action === 'reject' ? 'bg-[#D92D20]/80 text-white' : 'bg-[#137C7C] text-white'
                          }`}
                        >
                          {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                          {confirm.action === 'send'
                            ? t('Oui, envoyer', 'Yes, send')
                            : confirm.action === 'paid'
                              ? t('Oui, c’est payé', 'Yes, it’s paid')
                              : t('Oui, refuser', 'Yes, reject')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirm(null)}
                          className="h-10 px-4 rounded-xl border border-[#0B3333] text-xs text-[#9FC0C0] cursor-pointer"
                        >
                          {t('Retour', 'Back')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {auto && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirm({ id: w.id, action: 'send' });
                            setNote('');
                          }}
                          className="w-full h-10 rounded-xl bg-[#137C7C] hover:bg-[#159595] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Send className="w-4 h-4" />
                          {isVendor ? t('Réessayer l’envoi par Geny', 'Retry sending by Geny') : t('Envoyer par Geny', 'Send by Geny')}
                        </button>
                      )}
                      {!isVendor && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirm({ id: w.id, action: 'paid' });
                          setNote('');
                        }}
                        className={`flex-1 h-10 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                          auto ? 'border border-[#137C7C] text-[#19C7C8]' : 'bg-[#137C7C] hover:bg-[#159595] text-white'
                        }`}
                      >
                        <Check className="w-4 h-4" />
                        {auto ? t('Déjà payé à la main', 'Already paid by hand') : t('Payé', 'Paid')}
                      </button>
                      )}
                      {!isVendor && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirm({ id: w.id, action: 'reject' });
                          setNote('');
                        }}
                        className="h-10 px-4 rounded-xl border border-[#FF6B6B]/40 text-[#FF8A8A] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                        {t('Refuser', 'Reject')}
                      </button>
                      )}
                      {isVendor && !auto && (
                        <p className="text-xs text-[#FF8A8A]">
                          {t(
                            'Ajoutez votre clé de retrait Geny ci-dessus : ce revendeur sera payé automatiquement et vos ventes reprendront.',
                            'Add your Geny payout key above: this reseller will be paid automatically and your sales will resume.'
                          )}
                        </p>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {done.length > 0 && (
        <div className="space-y-2">
          <button type="button" onClick={() => setShowHistory((v) => !v)} className="text-xs text-[#19C7C8] underline cursor-pointer">
            {showHistory ? t('Masquer l’historique', 'Hide history') : t(`Voir l’historique (${done.length})`, `Show history (${done.length})`)}
          </button>
          {showHistory &&
            done.map((w) => (
              <div key={w.id} className="flex items-center justify-between gap-2 text-xs rounded-lg bg-[#041313] px-3 py-2">
                <span className="min-w-0 truncate">
                  {w.reseller_name} · <span className="font-mono">{w.phone}</span> · {date(w.decided_at || w.created_at)}
                  {w.note && <span className="text-[#9FC0C0]"> · {w.note}</span>}
                </span>
                <span className={`shrink-0 font-bold ${w.status === 'paid' ? 'text-[#7FE8A8]' : 'text-[#FF8A8A]'}`}>
                  {w.status === 'paid' ? t('Payé', 'Paid') : t('Refusé', 'Rejected')} {fcfa(w.amount)}
                </span>
              </div>
            ))}
        </div>
      )}
      <p className="text-[11px] text-[#5E8585]">
        {isVendor
          ? t(
              'Quand un revendeur demande un retrait, Geny l’envoie automatiquement depuis vos gains Geny. Si l’envoi échoue (pas de clé, gains insuffisants), vos ventes et celles de vos revendeurs sont mises en pause jusqu’au paiement.',
              'When a reseller asks for a withdrawal, Geny sends it automatically from your Geny earnings. If sending fails (no key, not enough earnings), your sales and your resellers’ are paused until it is paid.'
            )
          : auto
          ? t(
              'Les gains des revendeurs sont sur votre compte Geny. « Envoyer par Geny » les paie directement ; vous pouvez aussi payer à la main.',
              'Resellers’ earnings sit on your Geny account. “Send by Geny” pays them directly; you can also pay by hand.'
            )
          : t(
              'Les gains des revendeurs sont sur votre compte Geny. Envoyez l’argent vous-même par Mobile Money, puis cliquez « Payé ».',
              'Resellers’ earnings sit on your Geny account. Send the money yourself by Mobile Money, then click “Paid”.'
            )}
      </p>
    </section>
  );
}
