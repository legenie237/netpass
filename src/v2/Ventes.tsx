// Ventes et codes : recherche, filtres, détail d'un code avec les appareils connectés
import React, { useEffect, useRef, useState } from 'react';
import { api, copier, fcfa, heure, lienWhatsApp, texteApplis } from './api';
import { Alert, Button, Card, Chip, Empty, Etat, Icon, Sheet, Spinner, inputCls, statutVente } from './ui';

export interface Vente {
  order_ref: string;
  reseller_login: string;
  reseller_name: string;
  me: boolean;
  plan_name: string;
  status: string;
  customer_price: number;
  gain: number;
  phone: string;
  operator: string;
  code: string | null;
  created_at: number;
  channel?: string;
  maintenance?: boolean;
  split?: { price: number; lines: { label: string; role: string; amount: number }[] } | null;
}

export function LigneVente({ v, onClick, showGain = true }: { v: Vente; onClick?: () => void; showGain?: boolean }) {
  const s = statutVente(v.status, v.code);
  return (
    <button type="button" onClick={onClick} className="w-full text-left flex items-center justify-between gap-3 py-3 border-t border-base-300 first:border-t-0 min-h-14">
      <span className="flex flex-col gap-0.5 min-w-0">
        <b className="text-base text-base-content truncate">{v.plan_name}</b>
        <span className="text-xs text-base-content/70 truncate">
          {v.me ? 'Moi' : v.reseller_name} · {heure(v.created_at)}
          {v.channel === 'whatsapp' ? ' · WhatsApp' : ''}
        </span>
      </span>
      <span className="flex flex-col items-end gap-1 shrink-0">
        <b className="np-chiffres text-base text-base-content">{showGain && v.status === 'succeeded' ? `+${fcfa(v.gain)}` : fcfa(v.customer_price)}</b>
        <Etat tone={s.tone}>{s.label}</Etat>
      </span>
    </button>
  );
}

const FILTRES = [
  { id: '', label: 'Toutes' },
  { id: 'succeeded', label: 'Réussies' },
  { id: 'pending', label: 'En cours' },
  { id: 'failed', label: 'Échouées' },
];

export function Ventes({ showGain }: { showGain: boolean }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [data, setData] = useState<{ total: number; orders: Vente[] } | null>(null);
  const [err, setErr] = useState('');
  const [plus, setPlus] = useState(false);
  const [detail, setDetail] = useState<Vente | null>(null);
  const t = useRef<number | null>(null);

  async function charger(offset = 0) {
    setErr('');
    try {
      const r = await api<{ total: number; orders: Vente[] }>(`/api/v1/codes?limit=30&offset=${offset}&status=${status}&q=${encodeURIComponent(q.trim())}`);
      setData((prev) => (offset && prev ? { total: r.total, orders: [...prev.orders, ...r.orders] } : r));
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setPlus(false);
    }
  }
  useEffect(() => {
    if (t.current) window.clearTimeout(t.current);
    t.current = window.setTimeout(() => charger(0), q ? 350 : 0);
  }, [q, status]);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 z-10 text-base-content/60">
          <Icon name="search" size={18} />
        </span>
        <input className={`${inputCls} pl-10`} type="search" placeholder="Code, numéro, forfait, revendeur…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher une vente" />
      </div>
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
        {FILTRES.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setStatus(f.id)}
            aria-pressed={status === f.id}
            className={`btn min-h-10 h-10 px-3 rounded-full text-sm whitespace-nowrap ${status === f.id ? 'border-0 bg-base-content text-base-100' : 'bg-base-100 border-base-300'}`}
          >
            {f.label}
          </button>
        ))}
      </div>
      {err ? <Alert>{err}</Alert> : null}
      <Card className="px-4 py-1">
        {data === null ? (
          <div className="py-10 flex justify-center">
            <Spinner />
          </div>
        ) : data.orders.length === 0 ? (
          <Empty title="Aucune vente trouvée" text={q ? 'Essayez un autre mot.' : undefined} />
        ) : (
          data.orders.map((v) => <LigneVente key={v.order_ref} v={v} showGain={showGain} onClick={() => setDetail(v)} />)
        )}
      </Card>
      {data && data.orders.length < data.total ? (
        <Button
          kind="secondary"
          loading={plus}
          onClick={() => {
            setPlus(true);
            charger(data.orders.length);
          }}
        >
          Voir plus ({data.total - data.orders.length})
        </Button>
      ) : null}
      <DetailVente v={detail} onClose={() => setDetail(null)} showGain={showGain} />
    </div>
  );
}

interface Appareils {
  available: boolean;
  message?: string;
  en_ligne?: number;
  limite?: number | null;
  statut?: string;
  liste?: { nom: string; systeme: string; version_appli: string; active_le: number | null; vu_le: number | null }[];
}

export function DetailVente({ v, onClose, showGain }: { v: Vente | null; onClose: () => void; showGain: boolean }) {
  const [app, setApp] = useState<Appareils | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copie, setCopie] = useState(false);
  async function appareils() {
    if (!v) return;
    setBusy(true);
    setErr('');
    try {
      setApp(await api<Appareils>('/api/v1/codes/devices', { body: { order_ref: v.order_ref } }));
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    setApp(null);
    setErr('');
    setCopie(false);
    if (v?.code) appareils();
  }, [v?.order_ref]);
  if (!v) return null;
  const s = statutVente(v.status, v.code);
  const enLigne = (vu: number | null) => Boolean(vu && Date.now() / 1000 - vu < 300);
  return (
    <Sheet open={Boolean(v)} onClose={onClose} title={v.plan_name}>
      <div className="flex items-center justify-between">
        <Chip tone={s.tone}>{s.label}</Chip>
        <span className="text-sm text-base-content/70">{heure(v.created_at)}</span>
      </div>
      {v.code ? (
        <>
          <div className="font-mono text-lg tracking-wide bg-base-200 rounded-field px-3 py-3 break-all select-all">{v.code}</div>
          <div className="grid grid-cols-2 gap-2">
            <Button kind="secondary" onClick={async () => setCopie(await copier(v.code!))}>
              <Icon name="copy" size={18} />
              {copie ? 'Copié' : 'Copier'}
            </Button>
            <a href={lienWhatsApp(`Votre code Netpass (${v.plan_name}) : ${v.code}` + texteApplis())} target="_blank" rel="noreferrer" className="min-h-12 rounded-field font-semibold text-base inline-flex items-center justify-center gap-2 bg-[#15803d] text-white">
              <Icon name="share" size={18} /> WhatsApp
            </a>
          </div>
        </>
      ) : null}
      <dl className="grid grid-cols-2 gap-3 text-sm m-0">
        <div>
          <dt className="text-base-content/70 text-xs">Prix client</dt>
          <dd className="m-0 font-semibold">{fcfa(v.customer_price)}</dd>
        </div>
        {showGain ? (
          <div>
            <dt className="text-base-content/70 text-xs">Mon gain</dt>
            <dd className="m-0 font-semibold text-success">{v.status === 'succeeded' ? `+${fcfa(v.gain)}` : '—'}</dd>
          </div>
        ) : null}
        <div>
          <dt className="text-base-content/70 text-xs">Vendu par</dt>
          <dd className="m-0 font-semibold">{v.me ? 'Moi' : v.reseller_name}</dd>
        </div>
        <div>
          <dt className="text-base-content/70 text-xs">Numéro</dt>
          <dd className="m-0 font-semibold">{v.phone || '—'}</dd>
        </div>
      </dl>
      {v.split && v.split.lines.length ? <PartageVente split={v.split} /> : null}
      {v.code ? (
        <div className="flex flex-col gap-2">
          <div className="rounded-box bg-[#0d655e] text-[#fff] p-4 flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <span className="text-sm text-[#fff]/85">Appareils connectés en ce moment</span>
              {app?.available ? (
                <b className="text-3xl leading-tight">
                  {app.en_ligne}
                  {app.limite ? <span className="text-base text-[#fff]/85"> sur {app.limite} permis</span> : null}
                </b>
              ) : (
                <span className="text-sm mt-1">{busy ? 'Lecture…' : app?.message || err || '—'}</span>
              )}
            </div>
            <button type="button" onClick={appareils} disabled={busy} className="min-h-11 px-3.5 rounded-field bg-[#fff] text-[#0b5751] font-bold text-sm inline-flex items-center gap-1.5">
              {busy ? <Spinner small /> : <Icon name="refresh" size={16} />}
              Actualiser
            </button>
          </div>
          {app?.available && app.liste?.length ? (
            <ul className="m-0 p-0 list-none">
              {app.liste.map((d, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2.5 border-t border-base-300">
                  <span className="flex items-center gap-2.5">
                    <span className={`w-2.5 h-2.5 rounded-full ${enLigne(d.vu_le) ? 'bg-success' : 'bg-base-300'}`} />
                    <span className="flex flex-col">
                      <b className="text-sm">{d.nom || 'Appareil'}</b>
                      <span className="text-xs text-base-content/70">
                        {d.systeme}
                        {d.active_le ? ` · activé ${heure(d.active_le)}` : ''}
                      </span>
                    </span>
                  </span>
                  <span className="text-xs text-base-content/70">{enLigne(d.vu_le) ? 'En ligne' : d.vu_le ? `Vu ${heure(d.vu_le)}` : ''}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="m-0 text-xs text-base-content/70 text-center">Information donnée par Geny, mise à jour au plus une fois par minute.</p>
        </div>
      ) : null}
    </Sheet>
  );
}

const ROLE_VENTE: Record<string, string> = {
  moi: 'ma part',
  distributeur: 'part du distributeur',
  'sous-distributeur': 'part du sous-distributeur',
  revendeur: 'part du revendeur',
  geny: 'coût du forfait',
  fournisseur: 'payé au fournisseur',
  supprime: 'compte supprimé (sa part reste due)',
};

// Qui gagne quoi sur cette vente : chaque part sur sa ligne, pour éviter les litiges
function PartageVente({ split }: { split: NonNullable<Vente['split']> }) {
  return (
    <div className="rounded-box border border-base-300 p-3 flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-sm">
        <b>Partage de cette vente</b>
        <b>{fcfa(split.price)}</b>
      </div>
      {split.lines.map((l, i) => (
        <div key={i} className={`flex items-center justify-between gap-2 text-sm rounded-field px-2.5 py-2 ${l.role === 'moi' ? 'bg-primary/10' : 'bg-base-200'}`}>
          <span className="flex flex-col min-w-0">
            <span className={`truncate ${l.role === 'moi' ? 'font-bold text-primary' : 'font-semibold'}`}>{l.label}</span>
            <span className="text-xs text-base-content/70">{ROLE_VENTE[l.role] || l.role}</span>
          </span>
          <b className={l.role === 'moi' ? 'text-primary' : ''}>{fcfa(l.amount)}</b>
        </div>
      ))}
    </div>
  );
}
