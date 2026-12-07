// Prix d'un revendeur précis + « Ce que je gagne sur mes distributeurs » (3 générations)
import React, { useEffect, useState } from 'react';
import { api, fcfa } from './api';
import { Alert, Button, Card, Chip, Empty, Icon, Segments, Sheet, Spinner, inputCls } from './ui';

interface PrixLigne {
  id: string;
  name: string;
  my_cost: number;
  min: number;
  max: number;
  general: number;
  price: number;
  custom: boolean;
  my_gain: number;
  sells_at: number;
  client_price?: number | null;
  his_own?: number | null;
}

// Prix de ce revendeur seulement : vide = prix général
export function PrixRevendeur({ url, nom, promoted, onFini }: { url: string; nom: string; promoted: boolean; onFini: () => void }) {
  const [lignes, setLignes] = useState<PrixLigne[] | null>(null);
  const [saisie, setSaisie] = useState<Record<string, string>>({});
  // Distributeur : prix auquel il vend à ses clients (fixé par son vendeur)
  const [vente, setVente] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function charger() {
    setErr('');
    try {
      const r = await api<{ plans: PrixLigne[] }>(`${url}/prices`);
      setLignes(r.plans);
      const s: Record<string, string> = {};
      for (const p of r.plans) if (p.custom) s[p.id] = String(p.price);
      setSaisie(s);
      const v: Record<string, string> = {};
      for (const p of r.plans) if (p.client_price) v[p.id] = String(p.client_price);
      setVente(v);
    } catch (e: any) {
      setErr(e.message);
      setLignes([]);
    }
  }
  useEffect(() => {
    charger();
  }, [url]);

  async function enregistrer() {
    setErr('');
    setOk(false);
    const base: Record<string, number> = {};
    for (const p of lignes || []) {
      const v = (saisie[p.id] || '').replace(/\s/g, '');
      if (!v) continue;
      const n = Math.round(Number(v));
      if (!Number.isFinite(n) || n < p.min || n > p.max) {
        return setErr(`${p.name} : le prix doit être entre ${fcfa(p.min)} et ${fcfa(p.max)}.`);
      }
      base[p.id] = n;
    }
    const client: Record<string, number> = {};
    if (promoted) {
      for (const p of lignes || []) {
        const v = (vente[p.id] || '').replace(/\s/g, '');
        if (!v) continue;
        const n = Math.round(Number(v));
        const paie = base[p.id] ?? p.general;
        if (!Number.isFinite(n) || n < paie || n > p.max) return setErr(`${p.name} : il ne peut pas vendre sous ce qu’il paie (${fcfa(paie)}) ni au-dessus de ${fcfa(p.max)}.`);
        client[p.id] = n;
      }
    }
    setBusy(true);
    try {
      await api(url, { method: 'PUT', body: { base_prices: base, ...(promoted ? { custom_prices: client } : {}) } });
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
        Prix que <b>{nom}</b> paie pour chaque forfait, rien que pour lui. Laissez vide pour garder le prix général de son rang. Ce prix reste en place même si vous changez le prix général ou votre commission.
      </p>
      {lignes.map((p) => {
        const v = saisie[p.id] ?? '';
        const prix = v ? Math.round(Number(v)) || 0 : p.general;
        const gain = Math.max(0, prix - p.my_cost);
        return (
          <div key={p.id} className="rounded-2xl border border-slate-200 p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <b className="text-[15px]">{p.name}</b>
              {v ? <Chip tone="amber">Prix à lui</Chip> : <Chip>Prix général</Chip>}
            </div>
            <div className="flex items-center gap-2">
              <input
                className={inputCls}
                inputMode="numeric"
                placeholder={`${p.general} (général)`}
                value={v}
                onChange={(e) => setSaisie({ ...saisie, [p.id]: e.target.value.replace(/[^\d]/g, '') })}
                aria-label={`Prix de ${p.name} pour ${nom}`}
              />
              {v ? (
                <button type="button" className="shrink-0 h-12 px-3 rounded-xl border border-slate-300 text-[13px] font-semibold" onClick={() => setSaisie({ ...saisie, [p.id]: '' })}>
                  Général
                </button>
              ) : null}
            </div>
            <span className="text-[12px] text-slate-600">
              Il paie · mon coût {fcfa(p.my_cost)} · <b className="text-[#0f766e]">je gagne {fcfa(gain)}</b>
            </span>
            {promoted ? (
              <>
                <input
                  className={inputCls}
                  inputMode="numeric"
                  placeholder={`Il vend à ${Math.max(p.sells_at, prix)} (actuel)`}
                  value={vente[p.id] ?? ''}
                  onChange={(e) => setVente({ ...vente, [p.id]: e.target.value.replace(/[^\d]/g, '') })}
                  aria-label={`Prix client de ${nom} pour ${p.name}`}
                />
                <span className="text-[12px] text-slate-600">
                  Prix que ses clients paient
                  {vente[p.id] ? ` · il gagne ${fcfa(Math.max(0, (Math.round(Number(vente[p.id])) || 0) - prix))}` : ''}
                  {p.his_own ? ` · il avait mis lui-même ${fcfa(p.his_own)} : votre prix le remplace si vous en mettez un` : ''}
                </span>
              </>
            ) : null}
          </div>
        );
      })}
      {err ? <Alert>{err}</Alert> : null}
      {ok ? <Alert tone="green">Prix enregistrés. Ils comptent dès sa prochaine vente.</Alert> : null}
      <Button onClick={enregistrer} loading={busy}>
        Enregistrer ses prix
      </Button>
      <CopierPrix url={url} nom={nom} />
      <Button kind="secondary" onClick={onFini}>
        Retour
      </Button>
    </div>
  );
}

// Réutiliser les mêmes prix : copier ce que paie cette personne vers une ou plusieurs autres
function CopierPrix({ url, nom }: { url: string; nom: string }) {
  const liste = url.slice(0, url.lastIndexOf('/'));
  const moi = decodeURIComponent(url.slice(url.lastIndexOf('/') + 1));
  const [ouvert, setOuvert] = useState(false);
  const [gens, setGens] = useState<{ login: string; name: string; promoted?: boolean; parent?: string | null }[] | null>(null);
  const [coches, setCoches] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);

  async function ouvrir() {
    setOuvert(true);
    setErr('');
    setOk('');
    try {
      const r = await api<{ resellers: { login: string; name: string; promoted?: boolean; parent?: string | null }[] }>(liste);
      const distrib = liste.startsWith('/api/v1/reseller/');
      setGens((r.resellers || []).filter((x) => x.login !== moi && (distrib || !x.parent)));
    } catch (e: any) {
      setErr(e.message);
      setGens([]);
    }
  }
  async function copier() {
    setErr('');
    setOk('');
    setBusy(true);
    try {
      const r = await api<{ updated: number }>(`${url}/copy-prices`, { method: 'POST', body: { logins: coches } });
      setOk(`Mêmes prix que ${nom} mis à ${r.updated} personne(s).`);
      setCoches([]);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!ouvert)
    return (
      <Button kind="secondary" onClick={ouvrir}>
        Mettre ces prix à d’autres personnes
      </Button>
    );
  const qq = q.trim().toLowerCase();
  const vus = (gens || []).filter((g) => !qq || g.login.includes(qq) || (g.name || '').toLowerCase().includes(qq));
  return (
    <div className="rounded-2xl border border-teal-200 bg-teal-50/50 p-3 flex flex-col gap-2">
      <b className="text-[15px]">Réutiliser les prix de {nom}</b>
      <p className="m-0 text-[13px] text-slate-600">Cochez une ou plusieurs personnes : elles paieront les mêmes prix que {nom} (enregistrez d’abord ses prix si vous venez de les changer).</p>
      {gens === null ? (
        <Spinner />
      ) : (
        <>
          <input className={inputCls} placeholder="Rechercher un nom…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher une personne" />
          <div className="max-h-64 overflow-y-auto flex flex-col">
            {vus.length === 0 ? <span className="text-[13px] text-slate-500 py-2">Personne d’autre pour le moment.</span> : null}
            {vus.map((g) => {
              const on = coches.includes(g.login);
              return (
                <label key={g.login} className="flex items-center gap-2 py-2 border-b border-slate-200 last:border-0 cursor-pointer">
                  <input type="checkbox" className="w-5 h-5 accent-[#0f766e]" checked={on} onChange={() => setCoches(on ? coches.filter((x) => x !== g.login) : [...coches, g.login])} />
                  <span className="flex-1 text-[14px]">
                    {g.name || g.login} <span className="text-slate-500 text-[12px]">@{g.login}</span>
                  </span>
                  {g.promoted ? <Chip tone="amber">Distributeur</Chip> : null}
                </label>
              );
            })}
          </div>
          {vus.length > 1 ? (
            <button type="button" className="self-start text-[13px] underline text-[#0f766e]" onClick={() => setCoches(Array.from(new Set([...coches, ...vus.map((g) => g.login)])))}>
              Tout cocher
            </button>
          ) : null}
        </>
      )}
      {err ? <Alert>{err}</Alert> : null}
      {ok ? <Alert tone="green">{ok}</Alert> : null}
      <Button onClick={copier} loading={busy} disabled={!coches.length}>
        {coches.length ? `Mettre ces prix à ${coches.length} personne(s)` : 'Cochez au moins une personne'}
      </Button>
    </div>
  );
}

interface Ligne {
  sales: number;
  revenue: number;
  my_gain: number;
  dist_gain: number;
  seller_gain: number;
}
interface Rev extends Ligne {
  login: string;
  name: string;
  promoted?: boolean;
  level: number;
  mid_gain?: number;
  resellers?: Rev[];
}
interface Distrib {
  login: string;
  name: string;
  enabled: boolean;
  own: Ligne;
  total: Ligne;
  plans: { plan_name: string; sales: number; my_gain: number }[];
  resellers: Rev[];
  balance?: { earned: number; paid: number; pending: number; available: number; origine?: { ventes: number; ventes_n: number; reseau: number; reseau_n: number; ancien_reseau: number } };
}
interface Reponse {
  total: Ligne;
  direct: Ligne;
  distributors: Distrib[];
}

// « Ce que je gagne sur mes distributeurs » : vendeur et admin
export function GainsReseau({ url }: { url: string }) {
  const [jours, setJours] = useState<'1' | '7' | '30' | '0'>('30');
  const [data, setData] = useState<Reponse | null>(null);
  const [err, setErr] = useState('');
  const [ouvert, setOuvert] = useState<Distrib | null>(null);
  useEffect(() => {
    setData(null);
    setErr('');
    api<Reponse>(`${url}?days=${jours}`)
      .then(setData)
      .catch((e) => setErr(e.message));
  }, [jours, url]);
  const surDistribs = data ? data.distributors.reduce((s, d) => s + d.total.my_gain, 0) : 0;
  return (
    <div className="flex flex-col gap-3">
      <Segments
        value={jours}
        onChange={setJours}
        items={[
          { id: '1', label: 'Aujourd’hui' },
          { id: '7', label: '7 j' },
          { id: '30', label: '30 j' },
          { id: '0', label: 'Tout' },
        ]}
      />
      {err ? <Alert>{err}</Alert> : null}
      {!data ? (
        <div className="py-8 flex justify-center">
          <Spinner />
        </div>
      ) : (
        <>
          <div className="rounded-2xl bg-[#0f766e] text-white p-4 flex flex-col gap-1">
            <span className="text-[13px] opacity-90">Je gagne sur mes distributeurs et leurs revendeurs</span>
            <b className="text-[28px] leading-tight">{fcfa(surDistribs)}</b>
            <span className="text-[13px] opacity-90">
              + {fcfa(data.direct.my_gain)} sur mes ventes et mes revendeurs simples · total {fcfa(data.total.my_gain)}
            </span>
          </div>
          {data.distributors.length === 0 ? (
            <Card>
              <Empty title="Aucun distributeur" text="Passez un revendeur en distributeur pour le voir ici." />
            </Card>
          ) : (
            data.distributors.map((d) => (
              <button key={d.login} type="button" onClick={() => setOuvert(d)} className="text-left bg-white rounded-2xl border border-slate-200 px-3.5 py-3 flex items-center justify-between gap-3">
                <span className="flex flex-col min-w-0">
                  <b className="text-[15px] truncate">{d.name}</b>
                  <span className="text-[12px] text-slate-500">
                    {d.total.sales} ventes · {d.resellers.length} revendeurs actifs{!d.enabled ? ' · bloqué' : ''}
                  </span>
                </span>
                <span className="flex items-center gap-1 shrink-0">
                  <span className="flex flex-col items-end">
                    <b className="text-[15px] text-[#0f766e]">{fcfa(d.total.my_gain)}</b>
                    <span className="text-[11px] text-slate-500">ma part · sa part {fcfa(d.total.dist_gain)}</span>
                  </span>
                  <Icon name="chevron" size={18} className="text-slate-400" />
                </span>
              </button>
            ))
          )}
        </>
      )}
      <Sheet open={Boolean(ouvert)} onClose={() => setOuvert(null)} title={ouvert?.name || ''}>
        {ouvert ? <DetailDistrib d={ouvert} /> : null}
      </Sheet>
    </div>
  );
}

function Case({ t, v, fort }: { t: string; v: string; fort?: boolean }) {
  return (
    <div className="flex flex-col">
      <span className="text-[11px] text-slate-500">{t}</span>
      <b className={`text-[14px] ${fort ? 'text-[#0f766e]' : ''}`}>{v}</b>
    </div>
  );
}

function DetailDistrib({ d }: { d: Distrib }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[13px] text-slate-500">
        {d.total.sales} ventes dans son réseau sur la période. Chaque part est comptée à part : la sienne ne touche jamais la vôtre.
      </p>
      <div className="rounded-2xl bg-[#0f766e] text-white p-4 flex flex-col gap-0.5">
        <span className="text-[13px] opacity-90">Ma part sur {d.name} (pour moi)</span>
        <b className="text-[26px] leading-tight">{fcfa(d.total.my_gain)}</b>
        <span className="text-[12px] opacity-90">Ce que je gagne sur ses ventes et celles de ses revendeurs.</span>
      </div>
      <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 flex flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] text-amber-900">Part de {d.name} (pour lui)</span>
          <b className="text-[26px] leading-tight text-amber-900">{fcfa(d.total.dist_gain)}</b>
          <span className="text-[12px] text-amber-900/80">Ce qu’il gagne sur la période. C’est son argent, à lui verser.</span>
        </div>
        {d.balance ? (
          <div className="grid grid-cols-3 gap-2 border-t border-amber-200 pt-2">
            <Case t="Gagné (depuis le début)" v={fcfa(d.balance.earned)} />
            <Case t="Déjà payé" v={fcfa(d.balance.paid)} />
            <Case t="Reste à lui verser" v={fcfa(d.balance.available + d.balance.pending)} />
          </div>
        ) : null}
        {d.balance?.origine && d.balance.earned ? (
          <div className="flex flex-col gap-1 border-t border-amber-200 pt-2 text-[12.5px] text-amber-900">
            <b className="text-[13px]">D’où vient ce qu’il a gagné (depuis le début)</b>
            <span>
              • Ses propres ventes : <b>{fcfa(d.balance.origine.ventes)}</b> ({d.balance.origine.ventes_n} ventes). C’est l’écart entre le prix payé par le client et le prix que vous lui avez fixé.
            </span>
            <span>
              • Les ventes de ses revendeurs : <b>{fcfa(d.balance.origine.reseau)}</b> ({d.balance.origine.reseau_n} ventes)
              {d.balance.origine.ancien_reseau ? `, dont ${fcfa(d.balance.origine.ancien_reseau)} de revendeurs qui ne sont plus chez lui (ventes faites avant)` : ''}.
            </span>
            <span className="text-amber-900/80">Un distributeur sans revendeur peut donc avoir de l’argent à recevoir : celui de ses propres ventes.</span>
          </div>
        ) : null}
        {d.balance && d.balance.pending ? (
          <span className="text-[12px] text-amber-900/80">Dont {fcfa(d.balance.pending)} déjà demandés en retrait.</span>
        ) : null}
      </div>
      <h3 className="m-0 text-[15px] font-bold">Ses propres ventes</h3>
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-200 p-3">
        <Case t="Ventes" v={String(d.own.sales)} />
        <Case t="Ma part" v={fcfa(d.own.my_gain)} fort />
        <Case t="Sa part" v={fcfa(d.own.dist_gain)} />
      </div>
      <h3 className="m-0 text-[15px] font-bold">Ses revendeurs</h3>
      {d.resellers.length === 0 ? <p className="m-0 text-[13px] text-slate-500">Pas encore de vente de ses revendeurs sur cette période.</p> : null}
      {d.resellers.map((r) => (
        <div key={r.login} className="rounded-2xl border border-slate-200 p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <b className="text-[14px] truncate">{r.name}</b>
            {r.promoted ? <Chip tone="amber">Sous-distributeur</Chip> : null}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Case t="Ventes" v={String(r.sales)} />
            <Case t="Ma part" v={fcfa(r.my_gain)} fort />
            <Case t={`Part de ${d.name.split(' ')[0]}`} v={fcfa(r.dist_gain)} />
          </div>
          {r.resellers && r.resellers.length ? (
            <div className="flex flex-col gap-1.5 border-t border-slate-100 pt-2">
              <span className="text-[12px] text-slate-500">Ses revendeurs à lui (3e génération)</span>
              {r.resellers.map((s) => (
                <div key={s.login} className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="truncate">
                    {s.name} · {s.sales} ventes
                  </span>
                  <b className="text-[#0f766e] shrink-0">{fcfa(s.my_gain)}</b>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ))}
      {d.plans.length ? (
        <>
          <h3 className="m-0 text-[15px] font-bold">Par forfait</h3>
          <div className="flex flex-col gap-1.5">
            {d.plans.map((p) => (
              <div key={p.plan_name} className="flex items-center justify-between gap-2 text-[13px]">
                <span className="truncate">
                  {p.plan_name} · {p.sales} ventes
                </span>
                <b className="text-[#0f766e] shrink-0">{fcfa(p.my_gain)}</b>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
