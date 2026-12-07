// Espace API (admin) : compte Geny, vérificateur de code, commandes chez Geny, mouvements, événements webhook
import React, { useEffect, useState } from 'react';
import { api, fcfa, octets } from './api';
import { CompteGeny } from './CompteGeny';
import { Alert, Button, Card, Chip, Empty, Segments, Spinner, inputCls } from './ui';

type Onglet = 'compte' | 'code' | 'commandes' | 'mouvements' | 'evenements';

export function EspaceApi() {
  const [o, setO] = useState<Onglet>('compte');
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Espace API">
        {(
          [
            ['compte', 'Compte'],
            ['code', 'Vérifier un code'],
            ['commandes', 'Commandes'],
            ['mouvements', 'Mouvements'],
            ['evenements', 'Événements'],
          ] as [Onglet, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={o === id}
            onClick={() => setO(id)}
            className={`min-h-10 px-4 rounded-full text-[14px] font-semibold border ${o === id ? 'bg-[#0f766e] border-[#0f766e] text-white' : 'bg-white border-slate-200 text-slate-700'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {o === 'compte' ? <CompteGeny /> : null}
      {o === 'code' ? <VerifierCode /> : null}
      {o === 'commandes' ? <Liste ressource="orders" /> : null}
      {o === 'mouvements' ? <Mouvements /> : null}
      {o === 'evenements' ? <Liste ressource="events" /> : null}
    </div>
  );
}

const date = (s?: number) => (s ? new Date(s * 1000).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');

export function VerifierCode() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<any>(null);
  const [err, setErr] = useState('');
  async function verifier(e: React.FormEvent) {
    e.preventDefault();
    const c = code.trim().replace(/^geny-/i, 'GENY-');
    if (!c) return;
    setBusy(true);
    setErr('');
    setR(null);
    try {
      setR(await api('/api/shop/codes/lookup', { body: { code: c } }));
    } catch (e: any) {
      setErr(e.message || 'Code introuvable.');
    } finally {
      setBusy(false);
    }
  }
  const b = r?.balance;
  return (
    <Card className="px-4 py-3 flex flex-col gap-3">
      <h2 className="m-0 text-[16px] font-bold">Vérifier un code</h2>
      <p className="m-0 text-[13px] text-slate-600">Voir directement chez Geny le forfait d’un code, ce qu’il reste et les appareils connectés.</p>
      <form onSubmit={verifier} className="flex gap-2">
        <input className={`${inputCls} font-mono`} placeholder="GENY-XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" aria-label="Code à vérifier" />
        <Button type="submit" loading={busy} className="shrink-0 px-4">
          Vérifier
        </Button>
      </form>
      {err ? <Alert>{err}</Alert> : null}
      {b ? (
        <div className="grid grid-cols-2 gap-2 text-[14px]">
          <Info t="Forfait" v={b.plan_name || '—'} />
          <Info t="État" v={b.status || '—'} />
          <Info t="Reste" v={b.remaining_bytes === undefined ? '—' : octets(b.remaining_bytes)} />
          <Info t="Expire" v={b.expires_at ? date(b.expires_at) : '—'} />
          {b.devices_online !== undefined ? <Info t="Appareils en ligne" v={`${b.devices_online}${b.device_limit ? ` / ${b.device_limit}` : ''}`} /> : null}
        </div>
      ) : null}
      {r?.plans?.length ? (
        <div className="flex flex-col gap-1">
          <span className="text-[12px] text-slate-500">Recharges possibles sur ce code</span>
          {r.plans.slice(0, 8).map((p: any) => (
            <div key={p.id || p.plan_id} className="flex justify-between text-[13px] border-t border-slate-100 pt-1.5">
              <span>{p.name || p.plan_name}</span>
              <span className="text-slate-500">{p.effect || p.topup_effect || ''}</span>
            </div>
          ))}
        </div>
      ) : null}
    </Card>
  );
}

function Info({ t, v }: { t: string; v: string }) {
  return (
    <div className="bg-slate-100 rounded-xl px-3 py-2 flex flex-col">
      <span className="text-[11px] text-slate-500">{t}</span>
      <b className="text-[14px] break-words">{v}</b>
    </div>
  );
}

function Mouvements() {
  const [compte, setCompte] = useState<'ledger_earnings' | 'ledger_wallet'>('ledger_earnings');
  return (
    <div className="flex flex-col gap-3">
      <Segments
        value={compte}
        onChange={setCompte}
        items={[
          { id: 'ledger_earnings', label: 'Gains' },
          { id: 'ledger_wallet', label: 'Wallet prépayé' },
        ]}
      />
      <Liste key={compte} ressource={compte} />
    </div>
  );
}

const STATUTS: Record<string, { t: string; tone: 'green' | 'amber' | 'red' | 'gray' }> = {
  succeeded: { t: 'Réussie', tone: 'green' },
  pending: { t: 'En attente', tone: 'amber' },
  failed: { t: 'Échouée', tone: 'red' },
  expired: { t: 'Expirée', tone: 'gray' },
  refunded: { t: 'Remboursée', tone: 'gray' },
  delivered: { t: 'Livré', tone: 'green' },
};

function Liste({ ressource }: { ressource: 'orders' | 'events' | 'ledger_earnings' | 'ledger_wallet' }) {
  const [lignes, setLignes] = useState<any[] | null>(null);
  const [plus, setPlus] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [statut, setStatut] = useState('');
  async function charger(suite = false) {
    setBusy(true);
    setErr('');
    try {
      const p = new URLSearchParams({ resource: ressource, limit: '30' });
      if (ressource === 'orders' && statut) p.set('status', statut);
      if (suite && lignes?.length) {
        const last = lignes[lignes.length - 1];
        p.set('starting_after', String(ressource === 'orders' ? last.order_ref : last.id));
      }
      const r = await api<{ data: any[]; has_more: boolean }>(`/api/v1/portal/admin/geny/list?${p}`);
      setLignes(suite ? [...(lignes || []), ...(r.data || [])] : r.data || []);
      setPlus(Boolean(r.has_more));
    } catch (e: any) {
      setErr(e.message);
      if (!suite) setLignes([]);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    charger();
  }, [ressource, statut]);
  return (
    <div className="flex flex-col gap-2">
      {ressource === 'orders' ? (
        <select className={inputCls} value={statut} onChange={(e) => setStatut(e.target.value)} aria-label="Filtrer par état">
          <option value="">Toutes les commandes</option>
          <option value="succeeded">Réussies</option>
          <option value="pending">En attente</option>
          <option value="failed">Échouées</option>
          <option value="expired">Expirées</option>
        </select>
      ) : null}
      {err ? <Alert>{err}</Alert> : null}
      {lignes === null ? (
        <div className="py-8 flex justify-center">
          <Spinner />
        </div>
      ) : lignes.length === 0 ? (
        <Card>
          <Empty title="Rien pour l’instant" text={ressource === 'events' ? 'Aucun événement webhook récent.' : 'Aucune ligne chez Geny.'} />
        </Card>
      ) : (
        <Card className="px-4 py-1">
          {lignes.map((x, i) => (
            <div key={x.id || x.order_ref || i} className="py-2.5 border-t border-slate-100 first:border-t-0 flex items-start justify-between gap-3">
              {ressource === 'orders' ? (
                <>
                  <span className="flex flex-col min-w-0">
                    <b className="text-[14px] truncate">{x.plan?.name || x.plan_id || '—'}</b>
                    <span className="text-[12px] text-slate-500 truncate">
                      {x.is_local ? (x.reseller_login ? `@${x.reseller_login}` : 'Ma boutique') : 'Hors Netpass'} · {x.mode} · {date(x.created_at)}
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono truncate">{x.order_ref}</span>
                  </span>
                  <span className="flex flex-col items-end shrink-0 gap-1">
                    <b className="text-[14px]">{fcfa(x.customer_price ?? 0)}</b>
                    <Chip tone={STATUTS[x.status]?.tone || 'gray'}>{STATUTS[x.status]?.t || x.status}</Chip>
                  </span>
                </>
              ) : ressource === 'events' ? (
                <>
                  <span className="flex flex-col min-w-0">
                    <b className="text-[14px] truncate">{x.type}</b>
                    <span className="text-[12px] text-slate-500">{date(x.created_at)}</span>
                  </span>
                  <span className="flex flex-col items-end shrink-0 gap-1">
                    <Chip tone={x.delivery?.status === 'delivered' ? 'green' : x.delivery?.status === 'failed' ? 'red' : 'amber'}>
                      {x.delivery?.status === 'delivered' ? 'Livré' : x.delivery?.status === 'failed' ? 'Échec' : 'En attente'} ({x.delivery?.attempts || 0})
                    </Chip>
                    <span className="text-[11px] text-slate-500">HTTP {x.delivery?.last_status ?? '—'}</span>
                  </span>
                </>
              ) : (
                <>
                  <span className="flex flex-col min-w-0">
                    <b className="text-[14px] truncate">{x.kind || x.type || 'Mouvement'}</b>
                    <span className="text-[12px] text-slate-500 truncate">
                      {date(x.created_at)}
                      {x.ref ? ` · ${x.ref}` : ''}
                    </span>
                  </span>
                  <span className="flex flex-col items-end shrink-0">
                    <b className={`text-[14px] ${Number(x.amount) < 0 ? 'text-red-700' : 'text-green-700'}`}>
                      {Number(x.amount) > 0 ? '+' : ''}
                      {fcfa(x.amount)}
                    </b>
                    {x.balance_after !== undefined ? <span className="text-[11px] text-slate-500">solde {fcfa(x.balance_after)}</span> : null}
                  </span>
                </>
              )}
            </div>
          ))}
        </Card>
      )}
      {plus ? (
        <Button kind="secondary" loading={busy} onClick={() => charger(true)}>
          Voir la suite
        </Button>
      ) : null}
    </div>
  );
}
