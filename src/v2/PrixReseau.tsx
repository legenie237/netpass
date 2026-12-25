// Admin : prix fixes du réseau Netpass (23/12) : ce que paient ses distributeurs et ses revendeurs directs ; vendeurs non concernés.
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

export function PrixReseau() {
  const [plans, setPlans] = useState<Forfait[] | null>(null);
  const [saisie, setSaisie] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function charger() {
    const r = await api<{ plans: Forfait[] }>('/api/v1/portal/admin/prix-reseau');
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
      await api('/api/v1/portal/admin/prix-reseau', { method: 'PUT', body: { prix } });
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
      <p className="m-0 text-sm text-base-content/75">
        Vos distributeurs et vos revendeurs directs paient ce prix. Chaque distributeur fixe ensuite les prix de ses revendeurs, jamais en dessous, et gagne la différence. Les vendeurs et leur réseau ne sont pas concernés.
      </p>
      <Card className="px-4 py-1">
        {plans.map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-3 py-3 border-t border-base-300 first:border-t-0">
            <span className="flex flex-col min-w-0">
              <b className="text-base">{p.name}</b>
              <span className="text-xs text-base-content/70">
                Geny {fcfa(p.geny)} · je gagne {fcfa(Math.max(0, (Number(saisie[p.id]) || 0) - p.geny))}
              </span>
            </span>
            <input
              className="h-11 w-24 shrink-0 rounded-field border border-base-content/20 bg-base-100 text-base-content px-2.5 text-right text-base"
              inputMode="numeric"
              aria-label={`Prix fixe de ${p.name}`}
              value={saisie[p.id] ?? ''}
              onChange={(e) => {
                setOk(false);
                setSaisie({ ...saisie, [p.id]: e.target.value.replace(/\D/g, '') });
              }}
            />
          </div>
        ))}
      </Card>
      {err ? <Alert>{err}</Alert> : null}
      {ok ? <Alert tone="green">Enregistré. Ces prix comptent dès la prochaine vente de votre réseau.</Alert> : null}
      <Button onClick={enregistrer} loading={busy}>
        Enregistrer les prix
      </Button>
    </div>
  );
}
