// Mon argent (distributeur) : disponible, retirer, détail de chaque gain
import React, { useEffect, useState } from 'react';
import { api, fcfa, heure } from './api';
import { Alert, Button, Card, Chip, Field, Sheet, Spinner, inputCls } from './ui';

export function Argent() {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  const [retrait, setRetrait] = useState(false);
  async function charger() {
    try {
      setD(await api('/api/v1/account/earnings'));
    } catch (e: any) {
      setErr(e.message);
    }
  }
  useEffect(() => {
    charger();
  }, []);
  if (!d) return err ? <Alert>{err}</Alert> : <div className="py-10 flex justify-center"><Spinner /></div>;
  const lignes = [
    ...(d.recent || []).map((o: any) => ({ t: o.created_at, titre: `${o.plan_name} · vendu ${fcfa(o.customer_price)}`, sous: o.from ? `Vendu par ${o.from}` : 'Ma vente', m: o.gain, plus: true })),
    ...(d.withdrawals || []).map((w: any) => ({
      t: w.created_at,
      titre: `Retrait ${w.operator === 'orange' ? 'Orange Money' : w.operator === 'mtn' ? 'MTN MoMo' : ''}`.trim(),
      sous: w.status === 'paid' ? `Reçu ${heure(w.decided_at || w.created_at)}${w.payout?.fee ? ` · frais ${fcfa(w.payout.fee)}` : ''}` : w.status === 'pending' || w.status === 'sending' ? 'En cours' : w.status === 'rejected' ? `Refusé${w.note ? ` : ${w.note}` : ''}` : 'Annulé',
      m: w.amount,
      plus: false,
      statut: w.status,
    })),
  ].sort((a, b) => b.t - a.t);
  return (
    <div className="flex flex-col gap-4">
      <section className="np-billet">
        <div className="np-billet-haut p-5 pb-6 flex flex-col gap-3">
          <span className="text-sm text-white/85">Disponible au retrait</span>
          <b className="np-chiffres text-[2.75rem] leading-none tracking-tight font-extrabold">{fcfa(d.available)}</b>
          <button type="button" onClick={() => setRetrait(true)} disabled={d.available < d.min_withdrawal} className="btn h-auto min-h-13 mt-2 text-base border-0 bg-[#fff] text-[#0b5751] disabled:bg-white/20 disabled:text-white/80">
            Retirer sur mon Mobile Money
          </button>
          <span className="text-xs text-white/85 text-center">Minimum {fcfa(d.min_withdrawal)} · une demande à la fois</span>
        </div>
        <div className="np-billet-bas px-5 py-4 grid grid-cols-3 gap-3">
          {[
            ['Gagné', d.earned],
            ['Déjà retiré', d.paid],
            ['En cours', d.pending],
          ].map(([k, v]) => (
            <div key={k as string} className="flex flex-col gap-0.5">
              <span className="text-xs text-white/85">{k}</span>
              <b className="np-chiffres text-lg leading-tight">{fcfa(v as number)}</b>
            </div>
          ))}
        </div>
      </section>
      <Card className="px-4 py-3">
        <h2 className="m-0 pb-1 text-lg font-bold">Détail de mes gains</h2>
        {lignes.length === 0 ? <p className="m-0 py-3 text-sm text-base-content/70">Pas encore de gain. Chaque vente de votre réseau s’affichera ici.</p> : null}
        {lignes.map((l, i) => (
          <div key={i} className="flex items-center justify-between gap-3 py-2.5 border-t border-base-300 first:border-t-0">
            <span className="flex flex-col min-w-0">
              <b className="text-base truncate">{l.titre}</b>
              <span className="text-xs text-base-content/70">
                {l.sous} · {heure(l.t)}
              </span>
            </span>
            {l.plus ? <b className="np-chiffres text-base text-success whitespace-nowrap">+{fcfa(l.m)}</b> : <span className="flex flex-col items-end gap-1"><b className="np-chiffres text-base text-base-content/85 whitespace-nowrap">−{fcfa(l.m)}</b>{l.statut === 'pending' || l.statut === 'sending' ? <Chip tone="amber">En cours</Chip> : null}</span>}
          </div>
        ))}
      </Card>
      <Retrait open={retrait} d={d} onClose={() => setRetrait(false)} onFait={charger} />
    </div>
  );
}

function Retrait({ open, d, onClose, onFait }: { open: boolean; d: any; onClose: () => void; onFait: () => void }) {
  const [montant, setMontant] = useState('');
  const [tel, setTel] = useState(d.default_phone || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState<null | 'auto' | 'echec' | 'attente'>(null);
  async function envoyer() {
    setErr('');
    const m = Math.round(Number(montant));
    if (!m || m < d.min_withdrawal) return setErr(`Le minimum est ${fcfa(d.min_withdrawal)}.`);
    if (m > d.available) return setErr(`Vous pouvez retirer au plus ${fcfa(d.available)}.`);
    setBusy(true);
    try {
      const r = await api<{ auto?: boolean; withdrawal?: { status?: string; last_failure?: string } }>('/api/v1/account/withdrawals', { body: { amount: m, phone: tel } });
      setOk(r.auto ? (r.withdrawal?.status === 'pending' ? 'echec' : 'auto') : 'attente');
      onFait();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  function fermer() {
    setOk(null);
    setMontant('');
    setErr('');
    onClose();
  }
  return (
    <Sheet open={open} onClose={fermer} title="Retirer mes gains">
      {ok ? (
        <>
          {ok === 'auto' ? (
            <Alert tone="green">C’est parti : l’argent est envoyé tout de suite sur votre Mobile Money (les frais de l’opérateur sont déduits). Personne n’a besoin de valider.</Alert>
          ) : ok === 'echec' ? (
            <Alert tone="amber">Demande enregistrée, mais l’envoi automatique n’a pas abouti. Netpass réessaie tout seul toutes les 30 minutes.</Alert>
          ) : (
            <Alert tone="green">Demande envoyée. L’argent arrive sur votre Mobile Money dès qu’il a été envoyé.</Alert>
          )}
          <Button onClick={fermer}>Terminé</Button>
        </>
      ) : (
        <>
          <Field label="Montant (F)" hint={`Disponible : ${fcfa(d.available)}`}>
            <input className={inputCls} inputMode="numeric" value={montant} onChange={(e) => setMontant(e.target.value.replace(/\D/g, ''))} placeholder={String(d.available)} />
          </Field>
          <Field label="Numéro qui reçoit">
            <input className={inputCls} type="tel" inputMode="numeric" value={tel} onChange={(e) => setTel(e.target.value)} />
          </Field>
          {err ? <Alert>{err}</Alert> : null}
          <Button onClick={envoyer} loading={busy}>
            Envoyer la demande
          </Button>
        </>
      )}
    </Sheet>
  );
}
