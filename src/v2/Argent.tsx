// Mon argent (distributeur) : disponible, retirer, détail de chaque gain
import React, { useEffect, useState } from 'react';
import { api, fcfa, heure } from './api';
import { Alert, Button, Card, Chip, Field, Sheet, Spinner, inputCls } from './ui';

export function Argent({ prixFixe }: { prixFixe?: boolean }) {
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
      {prixFixe ? <Alert tone="amber">Vous payez maintenant le prix fixe Netpass : votre bénéfice, vous le prenez directement auprès de vos clients. {d.available > 0 && d.available < d.min_withdrawal ? `Il vous reste ${fcfa(d.available)}, moins que le minimum de ${fcfa(d.min_withdrawal)} : demandez cette somme directement à votre vendeur.` : 'Retirez ici ce qui vous reste ; ensuite cette page disparaît.'}</Alert> : null}
      <Card className="p-5 flex flex-col gap-3">
        <span className="text-[14px] text-slate-600">Disponible au retrait</span>
        <b className="text-[36px] leading-none text-[#0f766e]">{fcfa(d.available)}</b>
        <Button onClick={() => setRetrait(true)} disabled={d.available < d.min_withdrawal}>
          Retirer sur mon Mobile Money
        </Button>
        <span className="text-[12px] text-slate-500 text-center">Minimum {fcfa(d.min_withdrawal)} · une demande à la fois</span>
      </Card>
      <div className="grid grid-cols-3 gap-2.5">
        {[
          ['Gagné', d.earned],
          ['Déjà retiré', d.paid],
          ['En cours', d.pending],
        ].map(([k, v]) => (
          <Card key={k as string} className="p-3 flex flex-col gap-1">
            <span className="text-[12px] text-slate-500">{k}</span>
            <b className="text-[15px]">{fcfa(v as number)}</b>
          </Card>
        ))}
      </div>
      <Card className="px-4 py-3">
        <h2 className="m-0 pb-1 text-[16px] font-bold">Détail de mes gains</h2>
        {lignes.length === 0 ? <p className="m-0 py-3 text-[14px] text-slate-500">Pas encore de gain. Chaque vente de votre réseau s’affichera ici.</p> : null}
        {lignes.map((l, i) => (
          <div key={i} className="flex items-center justify-between gap-3 py-2.5 border-t border-slate-100 first:border-t-0">
            <span className="flex flex-col min-w-0">
              <b className="text-[14px] truncate">{l.titre}</b>
              <span className="text-[12px] text-slate-500">
                {l.sous} · {heure(l.t)}
              </span>
            </span>
            {l.plus ? <b className="text-[14px] text-green-700 whitespace-nowrap">+{fcfa(l.m)}</b> : <span className="flex flex-col items-end gap-1"><b className="text-[14px] text-slate-700 whitespace-nowrap">−{fcfa(l.m)}</b>{l.statut === 'pending' || l.statut === 'sending' ? <Chip tone="amber">En cours</Chip> : null}</span>}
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
