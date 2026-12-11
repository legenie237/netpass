// Admin : mon compte Geny (soldes, plafonds du jour, webhook, catalogue) dans la nouvelle version
import React, { useEffect, useState } from 'react';
import { api, copier, fcfa } from './api';
import { Alert, Button, Card, Chip, Field, Icon, Spinner, inputCls } from './ui';

interface Donnees {
  name: string;
  livemode: boolean;
  modes?: { direct?: boolean; wallet?: boolean };
  balances?: { currency?: string; wallet?: number; earnings?: number };
  limits?: { wallet_spent_today?: number; wallet_daily_cap?: number | null; direct_opened_today?: number; direct_daily_cap?: number | null };
  webhook?: { url?: string; enabled?: boolean; disabled_by_admin?: boolean } | null;
  plans: { id: string; name: string; wholesale_price: number; public_price?: number; free?: boolean; customer_price?: { min?: number; max?: number; default?: number } }[];
  alerts?: { message?: string; created_at?: number }[];
  network_limits: LimitesReseau;
}

interface RegleLimite {
  distributeurs: number;
  revendeurs: number;
}

interface LimitesReseau {
  vendeur: RegleLimite;
  distributeurVendeur: RegleLimite;
  distributeurAdmin: RegleLimite;
  sousDistributeur: RegleLimite;
}

export function CompteGeny() {
  const [d, setD] = useState<Donnees | null>(null);
  const [err, setErr] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState('');
  const [info, setInfo] = useState('');
  const [secret, setSecret] = useState('');
  const [copie, setCopie] = useState(false);
  const [savingNetworkLimits, setSavingNetworkLimits] = useState(false);
  async function charger() {
    setErr('');
    try {
      const r = await api<Donnees>('/api/v1/portal/api');
      setD(r);
      setUrl(r.webhook?.url || `${window.location.origin}/api/webhooks/geny`);
    } catch (e: any) {
      setErr(e.message);
    }
  }
  useEffect(() => {
    charger();
  }, []);
  async function webhook(body: any, quoi: string, msg: string) {
    setBusy(quoi);
    setInfo('');
    setErr('');
    try {
      const r = await api<any>('/api/v1/portal/admin/webhook', { method: 'PUT', body });
      if (r.secret) setSecret(r.secret);
      setInfo(msg);
      await charger();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  }
  async function tester() {
    setBusy('test');
    setInfo('');
    setErr('');
    try {
      await api('/api/v1/portal/admin/webhook/test', { body: {} });
      setInfo('Test envoyé : Geny a appelé votre site.');
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  }
  async function enregistrerLimitesReseau() {
    if (!d) return;
    setSavingNetworkLimits(true);
    setInfo('');
    setErr('');
    try {
      const r = await api<{ network_limits: LimitesReseau }>('/api/v1/portal/admin/network-limits', {
        method: 'PUT',
        body: d.network_limits,
      });
      setD((prev) => (prev ? { ...prev, network_limits: r.network_limits } : prev));
      setInfo('Limites du réseau enregistrées et appliquées dès maintenant.');
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSavingNetworkLimits(false);
    }
  }
  if (!d)
    return err ? (
      <Alert>{err}</Alert>
    ) : (
      <div className="py-10 flex justify-center">
        <Spinner />
      </div>
    );
  const cap = (v: number | null | undefined) => (!v ? 'illimité' : fcfa(v));
  const capN = (v: number | null | undefined) => (!v ? 'illimité' : `${v.toLocaleString('fr-FR')} ventes`);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2 flex-wrap items-center">
        <b className="text-[16px]">{d.name}</b>
        <Chip tone={d.livemode ? 'green' : 'amber'}>{d.livemode ? 'Production (gk_live_)' : 'Mode test'}</Chip>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Card className="px-4 py-3 flex flex-col">
          <span className="text-[12px] text-slate-500">Solde prépayé (wallet)</span>
          <b className="text-[20px]">{fcfa(d.balances?.wallet || 0)}</b>
        </Card>
        <Card className="px-4 py-3 flex flex-col">
          <span className="text-[12px] text-slate-500">Gains chez Geny</span>
          <b className="text-[20px]">{fcfa(d.balances?.earnings || 0)}</b>
        </Card>
        <Card className="px-4 py-3 flex flex-col">
          <span className="text-[12px] text-slate-500">Ventes Mobile Money aujourd’hui</span>
          <b className="text-[16px]">{(d.limits?.direct_opened_today || 0).toLocaleString('fr-FR')} ventes</b>
          <span className="text-[11px] text-slate-500">plafond {capN(d.limits?.direct_daily_cap)}</span>
        </Card>
        <Card className="px-4 py-3 flex flex-col">
          <span className="text-[12px] text-slate-500">Wallet dépensé aujourd’hui</span>
          <b className="text-[16px]">{fcfa(d.limits?.wallet_spent_today || 0)}</b>
          <span className="text-[11px] text-slate-500">plafond {cap(d.limits?.wallet_daily_cap)}</span>
        </Card>
      </div>

      <Card className="px-4 py-3 flex flex-col gap-3">
        <div>
          <h2 className="m-0 text-[16px] font-bold">Limites du réseau</h2>
          <p className="m-0 mt-1 text-[12px] text-slate-500">
            Réglez le maximum de comptes que chaque niveau peut créer. Les comptes existants sont conservés; les nouvelles créations et promotions appliquent ces plafonds tout de suite.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {([
            ['vendeur', 'Chaque vendeur'],
            ['distributeurVendeur', 'Distributeurs des vendeurs'],
            ['distributeurAdmin', 'Vos distributeurs Geny'],
            ['sousDistributeur', 'Sous-distributeurs'],
          ] as const).map(([key, title]) => (
            <div key={key} className="rounded-xl border border-slate-200 p-3 flex flex-col gap-2">
              <b className="text-[13px]">{title}</b>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Distributeurs">
                  <input
                    className={inputCls}
                    type="number"
                    min="0"
                    max="10000"
                    step="1"
                    value={d.network_limits[key].distributeurs}
                    disabled={key === 'sousDistributeur'}
                    onChange={(e) => {
                      const value = Number(e.target.value);
                      setD((prev) =>
                        prev
                          ? {
                              ...prev,
                              network_limits: {
                                ...prev.network_limits,
                                [key]: { ...prev.network_limits[key], distributeurs: value },
                              },
                            }
                          : prev
                      );
                    }}
                  />
                </Field>
                <Field label="Revendeurs">
                  <input
                    className={inputCls}
                    type="number"
                    min="0"
                    max="10000"
                    step="1"
                    value={d.network_limits[key].revendeurs}
                    onChange={(e) => {
                      const value = Number(e.target.value);
                      setD((prev) =>
                        prev
                          ? {
                              ...prev,
                              network_limits: {
                                ...prev.network_limits,
                                [key]: { ...prev.network_limits[key], revendeurs: value },
                              },
                            }
                          : prev
                      );
                    }}
                  />
                </Field>
              </div>
            </div>
          ))}
        </div>
        <p className="m-0 text-[11px] text-slate-500">
          0 interdit les nouvelles créations de ce type. Valeurs initiales conservées : vendeurs 20/50, distributeurs des vendeurs 0/10, vos distributeurs 5/10, sous-distributeurs 0/10.
          {' '}La création de distributeurs par un sous-distributeur reste désactivée car le réseau est limité à trois niveaux.
        </p>
        <Button loading={savingNetworkLimits} onClick={enregistrerLimitesReseau}>
          Enregistrer les limites
        </Button>
        {info ? <Alert tone="green">{info}</Alert> : null}
        {err ? <Alert>{err}</Alert> : null}
      </Card>

      <Card className="px-4 py-3 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="m-0 text-[16px] font-bold">Webhook Geny</h2>
          {d.webhook?.disabled_by_admin ? <Chip tone="red">Bloqué par Geny</Chip> : d.webhook?.url ? <Chip tone={d.webhook.enabled ? 'green' : 'gray'}>{d.webhook.enabled ? 'Actif' : 'Suspendu'}</Chip> : <Chip>Non configuré</Chip>}
        </div>
        <p className="m-0 text-[13px] text-slate-600">Geny prévient votre site dès qu’un paiement réussit, pour livrer le code sans attendre.</p>
        <Field label="Adresse">
          <input className={inputCls} value={url} onChange={(e) => setUrl(e.target.value)} autoCapitalize="none" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Button loading={busy === 'save'} onClick={() => webhook({ url: url.trim(), enabled: true }, 'save', 'Webhook enregistré.')}>
            Enregistrer
          </Button>
          <Button kind="secondary" loading={busy === 'test'} disabled={!d.webhook?.url} onClick={tester}>
            Tester
          </Button>
          {d.webhook?.url ? (
            <Button kind="secondary" loading={busy === 'on'} onClick={() => webhook({ enabled: !d.webhook?.enabled }, 'on', d.webhook?.enabled ? 'Webhook suspendu.' : 'Webhook activé.')}>
              {d.webhook?.enabled ? 'Suspendre' : 'Activer'}
            </Button>
          ) : null}
          {d.webhook?.url ? (
            <Button kind="secondary" loading={busy === 'rot'} onClick={() => webhook({ rotate_secret: true }, 'rot', 'Nouveau secret créé, actif tout de suite.')}>
              Nouveau secret
            </Button>
          ) : null}
        </div>
        {secret ? (
          <Alert tone="amber">
            Nouveau secret (affiché une seule fois) : <b className="font-mono break-all">{secret}</b>
            <button type="button" className="ml-2 underline" onClick={async () => setCopie(await copier(secret))}>
              {copie ? 'copié' : 'copier'}
            </button>
          </Alert>
        ) : null}
        {info ? <Alert tone="green">{info}</Alert> : null}
        {err ? <Alert>{err}</Alert> : null}
      </Card>

      <Card className="px-4 py-3">
        <h2 className="m-0 pb-1 text-[16px] font-bold">Catalogue Geny ({d.plans.length} forfaits)</h2>
        <p className="m-0 pb-2 text-[12px] text-slate-500">Prix Geny = ce que coûte le forfait. Prix client = plage autorisée par Geny.</p>
        {d.plans.map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-3 py-2.5 border-t border-slate-100 first:border-t-0">
            <span className="flex flex-col min-w-0">
              <b className="text-[14px] truncate">{p.name}</b>
              <span className="text-[12px] text-slate-500">
                {p.free ? 'Gratuit' : p.customer_price ? `client ${fcfa(p.customer_price.min ?? 0)} – ${fcfa(p.customer_price.max ?? 0)}` : ''}
              </span>
            </span>
            <span className="flex flex-col items-end shrink-0">
              <b className="text-[14px]">{fcfa(p.wholesale_price)}</b>
              <span className="text-[11px] text-slate-500">prix Geny</span>
            </span>
          </div>
        ))}
      </Card>
      <p className="m-0 text-[12px] text-slate-500 flex items-center gap-1.5">
        <Icon name="check" size={14} /> Votre clé Geny reste sur le serveur : elle n’est jamais affichée ici.
      </p>
    </div>
  );
}
