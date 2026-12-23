// Admin : prix fixes du réseau Netpass (23/12). Un seul prix par forfait, du distributeur au revendeur. Le vendeur voit la même liste sans pouvoir la changer.
import React, { useEffect, useState } from 'react';
import { api, fcfa } from './api';
import { Alert, Button, Card, Spinner } from './ui';

interface Forfait {
  id: string;
  name: string;
  geny: number;
  min: number;
  max: number;
  prix: number;
}

export function PrixReseau({ lecture }: { lecture?: boolean }) {
  const url = lecture ? '/api/v1/vendor/prix-reseau' : '/api/v1/portal/admin/prix-reseau';
  const [plans, setPlans] = useState<Forfait[] | null>(null);
  const [saisie, setSaisie] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function charger() {
    const r = await api<{ plans: Forfait[] }>(url);
    setPlans(r.plans);
    setSaisie(Object.fromEntries(r.plans.map((p) => [p.id, String(p.prix)])));
  }
  useEffect(() => {
    charger().catch((e) => setErr(e.message));
  }, []);

  async function enregistrer() {
    setErr('');
    setOk(false);
    const prix: Record<string, number> = {};
    for (const p of plans || []) {
      const n = Number(saisie[p.id]);
      if (!n || n < p.min || n > p.max) return setErr(`${p.name} : le prix doit être entre ${fcfa(p.min)} et ${fcfa(p.max)}.`);
      // Seulement ceux qui changent
      if (n !== p.prix) prix[p.id] = n;
    }
    if (!Object.keys(prix).length) return setErr('Aucun prix n’a changé.');
    setBusy(true);
    try {
      await api(url, { method: 'PUT', body: { prix } });
      await charger();
      setOk(true);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!plans) return err ? <Alert>{err}</Alert> : <div className="py-10 flex justify-center"><Spinner /></div>;
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[14px] text-slate-600">
        {lecture
          ? 'Prix fixés par Netpass : vos distributeurs et vos revendeurs paient tous ce prix. Ils gagnent en vendant plus cher à leurs clients. Vos propres ventes ne sont pas concernées.'
          : 'Tous les distributeurs et revendeurs de Netpass paient ce prix, chez vous comme chez les vendeurs. Ils gagnent en vendant plus cher à leurs clients. Les ventes faites par un vendeur lui-même ne sont pas concernées.'}
      </p>
      <Card className="px-4 py-1">
        {plans.map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-3 py-3 border-t border-slate-100 first:border-t-0">
            <span className="flex flex-col min-w-0">
              <b className="text-[15px]">{p.name}</b>
              <span className="text-[12px] text-slate-500">
                Geny {fcfa(p.geny)} · je gagne {fcfa(Math.max(0, (Number(saisie[p.id]) || 0) - p.geny))}
              </span>
            </span>
            {lecture ? <b className="text-[16px] shrink-0">{fcfa(p.prix)}</b> : <input
              className="h-11 w-24 shrink-0 rounded-xl border border-slate-300 bg-white text-slate-900 px-2.5 text-right text-[16px]"
              inputMode="numeric"
              aria-label={`Prix fixe de ${p.name}`}
              value={saisie[p.id] ?? ''}
              onChange={(e) => {
                setOk(false);
                setSaisie({ ...saisie, [p.id]: e.target.value.replace(/\D/g, '') });
              }}
            />}
          </div>
        ))}
      </Card>
      {err ? <Alert>{err}</Alert> : null}
      {ok ? <Alert tone="green">Enregistré. Ces prix comptent dès la prochaine vente de votre réseau.</Alert> : null}
      {lecture ? null : <Button onClick={enregistrer} loading={busy}>
        Enregistrer les prix
      </Button>}
    </div>
  );
}
