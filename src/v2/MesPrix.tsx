// « Mes prix de vente » (07/12) : le distributeur ou le revendeur choisit son prix client,
// jamais sous ce qu'il paie ; la différence est son gain.
import React, { useEffect, useState } from 'react';
import { api, fcfa } from './api';
import { Alert, Button, Chip, Spinner, inputCls } from './ui';

interface Ligne {
  id: string;
  name: string;
  min: number;
  max: number;
  base: number;
  price: number;
  gain: number;
  mine: boolean;
  usual: number;
}

export function MesPrix() {
  const [lignes, setLignes] = useState<Ligne[] | null>(null);
  const [saisie, setSaisie] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function charger() {
    try {
      const r = await api<{ plans: Ligne[] }>('/api/v1/account/prices');
      setLignes(r.plans);
      const s: Record<string, string> = {};
      for (const p of r.plans) if (p.mine) s[p.id] = String(p.price);
      setSaisie(s);
    } catch (e: any) {
      setErr(e.message);
      setLignes([]);
    }
  }
  useEffect(() => {
    charger();
  }, []);

  async function enregistrer() {
    setErr('');
    setOk(false);
    const own: Record<string, number | null> = {};
    for (const p of lignes || []) {
      const v = (saisie[p.id] || '').replace(/\s/g, '');
      if (!v) {
        own[p.id] = null;
        continue;
      }
      const n = Math.round(Number(v));
      if (!Number.isFinite(n) || n < p.min || n > p.max) return setErr(`${p.name} : le prix doit être entre ${fcfa(p.min)} et ${fcfa(p.max)}.`);
      own[p.id] = n;
    }
    setBusy(true);
    try {
      await api('/api/v1/account/prices', { method: 'PUT', body: { own_prices: own } });
      setOk(true);
      await charger();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (lignes === null)
    return (
      <div className="py-8 flex justify-center">
        <Spinner />
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[13px] text-slate-600">
        Choisissez le prix que paient vos clients. Il ne peut pas être plus bas que ce que vous payez. <b>La différence est votre gain.</b> Laissez vide pour vendre au prix habituel.
      </p>
      {lignes.map((p) => {
        const v = saisie[p.id] ?? '';
        const prix = v ? Math.round(Number(v)) || 0 : p.usual;
        const gain = Math.max(0, prix - p.base);
        const trop = v !== '' && (prix < p.min || prix > p.max);
        return (
          <div key={p.id} className="rounded-2xl border border-slate-200 p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <b className="text-[15px]">{p.name}</b>
              {v ? <Chip tone="amber">Mon prix</Chip> : <Chip>Prix habituel</Chip>}
            </div>
            <input
              className={inputCls}
              inputMode="numeric"
              placeholder={`${p.usual} (habituel)`}
              value={v}
              onChange={(e) => setSaisie({ ...saisie, [p.id]: e.target.value.replace(/[^\d]/g, '') })}
              aria-label={`Mon prix client pour ${p.name}`}
            />
            <span className={`text-[12px] ${trop ? 'text-red-600' : 'text-slate-600'}`}>
              Je paie {fcfa(p.base)} · {trop ? `entre ${fcfa(p.min)} et ${fcfa(p.max)}` : <b className="text-[#0f766e]">je gagne {fcfa(gain)}</b>}
            </span>
          </div>
        );
      })}
      {err ? <Alert>{err}</Alert> : null}
      {ok ? <Alert tone="green">Prix enregistrés. Ils comptent dès votre prochaine vente.</Alert> : null}
      <Button onClick={enregistrer} loading={busy}>
        Enregistrer mes prix
      </Button>
    </div>
  );
}
