// 07/12 : toutes les transactions de mon réseau (ventes + retraits), y compris les ventes des revendeurs de mes distributeurs.
// Admin et vendeur, chacun son réseau. Recherche, filtres (type, état, période, personne), totaux, PDF.
import React, { useEffect, useRef, useState } from 'react';
import { downloadPdf } from '../components/downloadPdf';
import { api, fcfa, heure } from './api';
import { Alert, Button, Card, Chip, Empty, Icon, Sheet, Spinner, inputCls, statutVente } from './ui';
import { DetailVente, type Vente } from './Ventes';

interface Ligne {
  kind: 'vente' | 'retrait';
  ref: string;
  at: number;
  login: string;
  name: string;
  via: string;
  via_name: string;
  me: boolean;
  plan: string;
  phone: string;
  operator: string;
  code: string | null;
  amount: number;
  status: string;
  state: 'succeeded' | 'pending' | 'failed';
  gain: number;
  channel?: string;
  split?: Vente['split'];
  note?: string;
}
interface Totaux {
  ventes: number;
  ventes_reussies: number;
  encaisse: number;
  mes_gains: number;
  retraits: number;
  retraits_payes: number;
  montant_retire: number;
}
interface Personne {
  login: string;
  name: string;
  distributeur: boolean;
  chez: string;
}
interface Reponse {
  total: number;
  totaux: Totaux;
  rows: Ligne[];
  personnes: Personne[];
}

const TYPES = [
  { id: '', label: 'Tout' },
  { id: 'ventes', label: 'Ventes' },
  { id: 'retraits', label: 'Retraits' },
];
const ETATS = [
  { id: '', label: 'Tous les états' },
  { id: 'succeeded', label: 'Réussies / payés' },
  { id: 'pending', label: 'En cours' },
  { id: 'failed', label: 'Échouées / refusés' },
];
const PERIODES = [
  { id: '1', label: 'Aujourd’hui' },
  { id: '7', label: '7 jours' },
  { id: '30', label: '30 jours' },
  { id: '0', label: 'Depuis le début' },
  { id: 'dates', label: 'Choisir les dates' },
];

function statutRetrait(status: string): { label: string; tone: 'green' | 'amber' | 'red' | 'gray' } {
  if (status === 'paid') return { label: 'Payé', tone: 'green' };
  if (status === 'pending') return { label: 'À valider', tone: 'amber' };
  if (status === 'sending') return { label: 'Envoi en cours', tone: 'amber' };
  if (status === 'cancelled') return { label: 'Annulé', tone: 'gray' };
  return { label: 'Refusé', tone: 'red' };
}
const statut = (l: Ligne) => (l.kind === 'vente' ? statutVente(l.status, l.code) : statutRetrait(l.status));
const dateLongue = (sec: number) =>
  new Date(sec * 1000).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function LigneTransaction({ l, onClick }: { l: Ligne; onClick: () => void }) {
  const s = statut(l);
  return (
    <button type="button" onClick={onClick} className="w-full text-left flex items-center justify-between gap-3 py-3 border-t border-slate-100 first:border-t-0 min-h-14">
      <span className="flex items-center gap-2.5 min-w-0">
        <span className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center ${l.kind === 'vente' ? 'bg-teal-50 text-[#0f766e]' : 'bg-amber-50 text-amber-700'}`}>
          <Icon name={l.kind === 'vente' ? 'cart' : 'wallet'} size={17} />
        </span>
        <span className="flex flex-col gap-0.5 min-w-0">
          <b className="text-[14px] text-slate-900 truncate">{l.kind === 'vente' ? l.plan : 'Retrait de gains'}</b>
          <span className="text-[12px] text-slate-500 truncate">
            {l.me ? 'Moi' : l.name}
            {l.via ? ` · chez ${l.via_name}` : ''} · {heure(l.at)}
            {l.channel === 'whatsapp' ? ' · WhatsApp' : ''}
          </span>
        </span>
      </span>
      <span className="flex flex-col items-end gap-1 shrink-0">
        <b className="text-[14px] text-slate-900">
          {l.kind === 'retrait' ? '−' : ''}
          {fcfa(l.amount)}
        </b>
        <Chip tone={s.tone}>{s.label}</Chip>
      </span>
    </button>
  );
}

export function Transactions({ role }: { role: 'admin' | 'vendor' }) {
  const base = role === 'admin' ? '/api/v1/portal/admin/transactions' : '/api/v1/vendor/transactions';
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [etat, setEtat] = useState('');
  const [periode, setPeriode] = useState('30');
  const [du, setDu] = useState('');
  const [au, setAu] = useState('');
  const [qui, setQui] = useState('');
  const [data, setData] = useState<Reponse | null>(null);
  const [err, setErr] = useState('');
  const [plus, setPlus] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [vente, setVente] = useState<Vente | null>(null);
  const [retrait, setRetrait] = useState<Ligne | null>(null);
  const t = useRef<number | null>(null);
  const appel = useRef(0);

  const params = () => {
    const p = new URLSearchParams({ q: q.trim(), type, status: etat, who: qui });
    if (periode === 'dates') {
      if (du) p.set('from', du);
      if (au) p.set('to', au);
    } else p.set('days', periode);
    return p;
  };

  async function charger(offset = 0) {
    setErr('');
    const n = ++appel.current;
    try {
      const p = params();
      p.set('limit', '40');
      p.set('offset', String(offset));
      const r = await api<Reponse>(`${base}?${p}`);
      if (n !== appel.current) return;
      setData((prev) => (offset && prev ? { ...r, rows: [...prev.rows, ...r.rows] } : r));
    } catch (e: any) {
      if (n === appel.current) setErr(e.message);
    } finally {
      setPlus(false);
    }
  }
  useEffect(() => {
    if (t.current) window.clearTimeout(t.current);
    t.current = window.setTimeout(() => charger(0), q ? 350 : 0);
  }, [q, type, etat, periode, du, au, qui]);

  const nomPeriode =
    periode === 'dates'
      ? du || au
        ? `du ${du ? du.split('-').reverse().join('/') : 'début'} au ${au ? au.split('-').reverse().join('/') : "aujourd'hui"}`
        : 'depuis le début'
      : PERIODES.find((x) => x.id === periode)?.label.toLowerCase() || '';

  async function pdf() {
    setPdfBusy(true);
    setErr('');
    try {
      const p = params();
      p.set('export', '1');
      const r = await api<Reponse>(`${base}?${p}`);
      const personne = qui ? r.personnes.find((x) => x.login === qui)?.name || qui : '';
      const titre = `Transactions de mon réseau - ${nomPeriode}${personne ? ` - ${personne}` : ''}${type ? ` - ${type}` : ''} (${r.total})`;
      downloadPdf(
        `netpass-transactions-${periode === 'dates' ? `${du || 'debut'}-${au || 'jour'}` : periode === '0' ? 'tout' : periode + 'j'}`,
        titre,
        ['N°', 'Personne', 'Forfait / retrait', 'Date', 'Chez', 'Numéro', 'Code', 'Montant (F)', 'État', 'Mon gain (F)'],
        r.rows.map((l, i) => [
          i + 1,
          l.me ? 'Moi' : l.name,
          l.kind === 'vente' ? l.plan : 'Retrait',
          dateLongue(l.at),
          l.via_name,
          l.phone,
          l.code || '',
          l.kind === 'retrait' ? -l.amount : l.amount,
          statut(l).label,
          l.kind === 'vente' && l.state === 'succeeded' ? l.gain : '',
        ]),
      );
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setPdfBusy(false);
    }
  }

  const tot = data?.totaux;
  const pills = (items: { id: string; label: string }[], value: string, set: (v: string) => void) => (
    <div className="flex gap-2 overflow-x-auto no-scrollbar">
      {items.map((f) => (
        <button
          key={f.id}
          type="button"
          onClick={() => set(f.id)}
          aria-pressed={value === f.id}
          className={`min-h-10 px-3.5 rounded-full text-[13px] font-semibold whitespace-nowrap ${value === f.id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
        >
          {f.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[13px] text-slate-600">
        Chaque vente et chaque retrait de ton réseau : tes revendeurs, tes distributeurs <b>et les revendeurs de tes distributeurs</b>.
      </p>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
          <Icon name="search" size={18} />
        </span>
        <input className={`${inputCls} pl-10`} type="search" placeholder="Code, numéro, forfait, nom…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher une transaction" />
      </div>
      {pills(PERIODES, periode, setPeriode)}
      {periode === 'dates' ? (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-[12px] text-slate-600">
            Du
            <input type="date" className={inputCls} value={du} max={au || undefined} onChange={(e) => setDu(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-slate-600">
            Au
            <input type="date" className={inputCls} value={au} min={du || undefined} onChange={(e) => setAu(e.target.value)} />
          </label>
        </div>
      ) : null}
      {pills(TYPES, type, setType)}
      {pills(ETATS, etat, setEtat)}
      <select className={inputCls} value={qui} onChange={(e) => setQui(e.target.value)} aria-label="Choisir une personne">
        <option value="">Toutes les personnes</option>
        {(data?.personnes || []).map((p) => (
          <option key={p.login} value={p.login}>
            {p.distributeur ? `${p.name} (distributeur, avec ses revendeurs)` : p.chez ? `${p.name} (chez ${p.chez})` : p.name}
          </option>
        ))}
      </select>

      {tot ? (
        <Card className="p-4 grid grid-cols-2 gap-3">
          <div className="flex flex-col">
            <span className="text-[12px] text-slate-500">Ventes réussies</span>
            <b className="text-[20px]">{tot.ventes_reussies.toLocaleString('fr-FR')}</b>
            <span className="text-[12px] text-slate-500">sur {tot.ventes.toLocaleString('fr-FR')} ventes</span>
          </div>
          <div className="flex flex-col">
            <span className="text-[12px] text-slate-500">Encaissé</span>
            <b className="text-[20px]">{fcfa(tot.encaisse)}</b>
            <span className="text-[12px] text-green-700 font-semibold">mon gain +{fcfa(tot.mes_gains)}</span>
          </div>
          <div className="flex flex-col">
            <span className="text-[12px] text-slate-500">Retraits payés</span>
            <b className="text-[20px]">{fcfa(tot.montant_retire)}</b>
            <span className="text-[12px] text-slate-500">
              {tot.retraits_payes} payés sur {tot.retraits}
            </span>
          </div>
          <div className="flex items-end">
            <Button kind="secondary" loading={pdfBusy} onClick={pdf}>
              Télécharger en PDF
            </Button>
          </div>
        </Card>
      ) : null}

      {err ? <Alert>{err}</Alert> : null}
      <Card className="px-4 py-1">
        {data === null ? (
          <div className="py-10 flex justify-center">
            <Spinner />
          </div>
        ) : data.rows.length === 0 ? (
          <Empty title="Aucune transaction trouvée" text="Essayez une autre période ou un autre mot." />
        ) : (
          data.rows.map((l) => (
            <LigneTransaction
              key={l.kind + l.ref}
              l={l}
              onClick={() =>
                l.kind === 'vente'
                  ? setVente({
                      order_ref: l.ref,
                      reseller_login: l.login,
                      reseller_name: l.via ? `${l.name} (chez ${l.via_name})` : l.name,
                      me: l.me,
                      plan_name: l.plan,
                      status: l.status,
                      customer_price: l.amount,
                      gain: l.gain,
                      phone: l.phone,
                      operator: l.operator,
                      code: l.code,
                      created_at: l.at,
                      channel: l.channel,
                      split: l.split || null,
                    })
                  : setRetrait(l)
              }
            />
          ))
        )}
      </Card>
      {data && data.rows.length < data.total ? (
        <Button
          kind="secondary"
          loading={plus}
          onClick={() => {
            setPlus(true);
            charger(data.rows.length);
          }}
        >
          Voir plus ({data.total - data.rows.length})
        </Button>
      ) : null}
      <DetailVente v={vente} onClose={() => setVente(null)} showGain />
      <Sheet open={Boolean(retrait)} onClose={() => setRetrait(null)} title="Retrait de gains">
        {retrait ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <Chip tone={statut(retrait).tone}>{statut(retrait).label}</Chip>
              <span className="text-[13px] text-slate-500">{dateLongue(retrait.at)}</span>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-[14px] m-0">
              <div>
                <dt className="text-slate-500 text-[12px]">Montant</dt>
                <dd className="m-0 font-semibold">{fcfa(retrait.amount)}</dd>
              </div>
              <div>
                <dt className="text-slate-500 text-[12px]">Pour</dt>
                <dd className="m-0 font-semibold">{retrait.name}</dd>
              </div>
              <div>
                <dt className="text-slate-500 text-[12px]">Numéro</dt>
                <dd className="m-0 font-semibold">
                  {retrait.phone || '—'}
                  {retrait.operator ? ` (${retrait.operator === 'mtn' ? 'MTN' : 'Orange'})` : ''}
                </dd>
              </div>
              {retrait.via ? (
                <div>
                  <dt className="text-slate-500 text-[12px]">Chez</dt>
                  <dd className="m-0 font-semibold">{retrait.via_name}</dd>
                </div>
              ) : null}
            </dl>
            {retrait.note ? <Alert tone="amber">{retrait.note}</Alert> : null}
            <p className="m-0 text-[12px] text-slate-500">Pour valider ou refuser un retrait, va dans Compte › Argent et retraits.</p>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
