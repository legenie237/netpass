// Tableau de bord admin (Netpass 2027) : tout Netpass en un coup d'œil.
// Vendeurs = totaux seulement (jamais leurs clients, codes ni gains).
import React, { useEffect, useState } from 'react';
import { api, copier, fcfa, heure } from './api';
import { ChangerNumero, PartagerInfos, texteInfos, type InfosCompte } from './Numeros';
import { downloadPdf } from '../components/downloadPdf';
import { csvDate } from '../components/downloadCsv';
import { Alert, Card, Chip, Icon, Segments, Sheet, Spinner } from './ui';
import { MonArgentResume } from './MonArgentResume';
import { Comptoir, RechercheReseau } from './Comptoir';

type Periode = 'today' | 'd7' | 'd30';
type Jours = 7 | 30 | 90;

interface Vendeur {
  login: string;
  name: string;
  enabled: boolean;
  sales: number;
  revenue: number;
  last_sale_at: number;
  resellers: number;
  resellers_active: number;
}
interface Stats {
  days: number;
  periods: Record<'today' | 'd7' | 'd30' | 'all', { sales: number; revenue: number; mine_sales: number; mine_revenue: number; my_gain: number }>;
  series: { date: string; sales: number; revenue: number; mine_sales: number }[];
  accounts: {
    vendors: number;
    vendors_enabled: number;
    vendors_active: number;
    vendors_new: number;
    resellers: number;
    resellers_mine: number;
    resellers_vendors: number;
    resellers_active: number;
    resellers_new: number;
  };
  vendors: Vendeur[];
  my_resellers: { login: string; name: string; sales: number; revenue: number; gain: number; me: boolean }[];
  plans: { plan_name: string; sales: number; revenue: number }[];
}
interface Dette {
  login: string;
  name: string;
  paused: boolean;
  owed: number;
  withdrawals: { id: string; amount: number }[];
}

const nb = (n: number) => n.toLocaleString('fr-FR');

export function AdminAccueil({ go }: { go: (tab: string) => void }) {
  const [jours, setJours] = useState<Jours>(30);
  const [stats, setStats] = useState<Stats | null>(null);
  const [dettes, setDettes] = useState<Dette[] | null>(null);
  const [p, setP] = useState<Periode>('today');
  const [err, setErr] = useState('');
  const [tous, setTous] = useState(false);
  const [vendeur, setVendeur] = useState<Vendeur | null>(null);
  const [tels, setTels] = useState<Record<string, string>>({});

  useEffect(() => {
    setErr('');
    api<Stats>(`/api/v1/portal/admin/global-stats?days=${jours}`)
      .then(setStats)
      .catch((e) => setErr(e.message));
  }, [jours]);
  useEffect(() => {
    api<{ vendors: { login: string; phone: string }[] }>('/api/v1/portal/admin/vendors')
      .then((r) => setTels(Object.fromEntries(r.vendors.map((v) => [v.login, v.phone || '']))))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    api<{ vendors: Dette[] }>('/api/v1/portal/admin/vendor-debts')
      .then((r) => setDettes(r.vendors))
      .catch(() => setDettes([]));
  }, []);

  const per = stats?.periods[p];
  const titre = { today: 'Aujourd’hui', d7: '7 derniers jours', d30: '30 derniers jours' }[p];
  const nowSec = Date.now() / 1000;
  const endormis = stats ? stats.vendors.filter((v) => v.enabled && (!v.last_sale_at || nowSec - v.last_sale_at > 7 * 86400)) : [];
  const enPause = (dettes || []).filter((d) => d.paused);
  const retraits = (dettes || []).reduce((s, d) => s + d.withdrawals.length, 0);
  const retraitsMontant = (dettes || []).reduce((s, d) => s + d.withdrawals.reduce((a, w) => a + w.amount, 0), 0);
  const detteDe = (login: string) => (dettes || []).find((d) => d.login === login);
  const vendeurs = stats ? (tous ? stats.vendors : stats.vendors.slice(0, 5)) : [];
  const maxVendeur = Math.max(1, ...(stats?.vendors || []).map((v) => v.revenue));

  return (
    <div className="flex flex-col gap-4">
      {/* Tout Netpass */}
      <div className="np-banniere rounded-3xl bg-gradient-to-br from-[#14b8a6] via-[#0f766e] to-[#134e4a] text-white p-5 flex flex-col gap-4 shadow-lg shadow-teal-900/20">
        <div className="flex items-center justify-between text-[14px] text-teal-100">
          <span>{titre}</span>
          <span>Tout Netpass</span>
        </div>
        {per ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col">
                <b className="text-[30px] leading-tight">{nb(per.sales)}</b>
                <span className="text-[13px] text-teal-100">forfaits vendus</span>
              </div>
              <div className="flex flex-col">
                <b className="text-[30px] leading-tight">{fcfa(per.revenue)}</b>
                <span className="text-[13px] text-teal-100">encaissé</span>
              </div>
            </div>
            <div className="rounded-2xl bg-white/10 px-3.5 py-3 grid grid-cols-2 gap-3">
              <div className="flex flex-col">
                <span className="text-[12px] text-teal-100">Mon réseau direct</span>
                <b className="text-[16px]">{nb(per.mine_sales)} ventes</b>
              </div>
              <div className="flex flex-col">
                <span className="text-[12px] text-teal-100">Mes gains</span>
                <b className="text-[16px]">{fcfa(per.my_gain)}</b>
              </div>
            </div>
          </>
        ) : (
          <div className="py-3">
            <Spinner />
          </div>
        )}
      </div>
      <Segments<Periode>
        value={p}
        onChange={setP}
        items={[
          { id: 'today', label: 'Aujourd’hui' },
          { id: 'd7', label: '7 jours' },
          { id: 'd30', label: '30 jours' },
        ]}
      />
      {err ? <Alert>{err}</Alert> : null}
      {/* À faire (15/12) : ce qui demande une action, en premier */}
      {dettes && stats ? (
        retraits || enPause.length || endormis.length ? (
          <Card className="px-4 py-3 border-amber-200">
            <h2 className="m-0 pb-1 text-[16px] font-bold">À faire</h2>
            {retraits ? (
              <Ligne tone="amber" titre={`${retraits} retrait${retraits > 1 ? 's' : ''} en attente`} texte={`${fcfa(retraitsMontant)} dus par des vendeurs à leurs distributeurs`} action="Voir" onAction={() => go('compte:argent')} />
            ) : null}
            {enPause.length ? (
              <Ligne tone="red" titre={`${enPause.length} vendeur${enPause.length > 1 ? 's' : ''} en pause`} texte={enPause.map((d) => d.name).join(', ')} action="Voir" onAction={() => go('reseau')} />
            ) : null}
            {endormis.length ? (
              <Ligne tone="gray" titre={`${endormis.length} vendeur${endormis.length > 1 ? 's' : ''} sans vente depuis 7 jours`} texte={endormis.slice(0, 4).map((v) => v.name).join(', ') + (endormis.length > 4 ? '…' : '')} action="Voir" onAction={() => go('reseau')} />
            ) : null}
          </Card>
        ) : (
          <Card className="px-4 py-3 flex items-center gap-3">
            <span className="w-9 h-9 rounded-full bg-green-100 text-green-700 inline-flex items-center justify-center shrink-0">
              <Icon name="check" size={20} />
            </span>
            <span className="text-[14px] font-semibold">Rien à faire pour le moment. Tout va bien.</span>
          </Card>
        )
      ) : null}
      <RechercheReseau go={go} texte="Chercher un revendeur" />
      <Comptoir go={go} max={3} />
      <MonArgentResume role="admin" go={go} />

      {/* Courbe */}
      {stats ? (
        <Card className="px-4 py-3">
          <div className="flex items-center justify-between pb-2">
            <h2 className="m-0 text-[16px] font-bold">Ventes par jour</h2>
            <span className="text-[12px] text-slate-500">{jours} jours</span>
          </div>
          <Barres series={stats.series} />
        </Card>
      ) : null}

      {/* Comptes */}
      {stats ? (
        <div className="grid grid-cols-2 gap-2.5">
          <Compte titre="Vendeurs" total={stats.accounts.vendors} actifs={stats.accounts.vendors_active} nouveaux={stats.accounts.vendors_new} />
          <Compte titre="Revendeurs" total={stats.accounts.resellers} actifs={stats.accounts.resellers_active} nouveaux={stats.accounts.resellers_new} />
        </div>
      ) : null}

      {/* Classement des vendeurs */}
      <Card className="px-4 py-3">
        <div className="flex items-center justify-between gap-2 pb-2">
          <h2 className="m-0 text-[16px] font-bold">Classement des vendeurs</h2>
          {stats && stats.vendors.length ? (
            <button
              type="button"
              onClick={() =>
                downloadPdf(
                  `netpass-classement-vendeurs-${jours}j`,
                  `Classement des vendeurs - ${jours} derniers jours`,
                  ['Rang', 'Vendeur', 'Identifiant', 'Ventes', 'Encaissé (F)', 'Revendeurs', 'Dernière vente'],
                  stats.vendors.map((v, i) => [i + 1, v.name + (v.enabled ? '' : ' (suspendu)'), v.login, v.sales, Math.round(v.revenue), v.resellers, v.last_sale_at ? csvDate(v.last_sale_at) : 'aucune']),
                )
              }
              className="h-9 px-3 rounded-full border border-slate-200 text-[13px] font-semibold text-[#0f766e]">
              PDF
            </button>
          ) : null}
        </div>
        <Segments<string>
          value={String(jours)}
          onChange={(v) => setJours(Number(v) as Jours)}
          items={[
            { id: '7', label: '7 jours' },
            { id: '30', label: '30 jours' },
            { id: '90', label: '90 jours' },
          ]}
        />
        {!stats ? (
          <div className="py-6 flex justify-center">
            <Spinner />
          </div>
        ) : stats.vendors.length === 0 ? (
          <p className="text-[14px] text-slate-500 py-3 m-0">Pas encore de vendeur.</p>
        ) : (
          <div className="pt-1">
            {vendeurs.map((v, i) => (
              <button key={v.login} type="button" onClick={() => setVendeur(v)} className="w-full text-left flex flex-col gap-1.5 py-2.5 border-t border-slate-100 first:border-t-0">
                <span className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2.5 min-w-0">
                    {i < 3 && !tous ? (
                      <span className="w-7 h-7 shrink-0 text-[19px] inline-flex items-center justify-center" aria-label={`${i + 1}e`}>{['🥇', '🥈', '🥉'][i]}</span>
                    ) : (
                      <span className="w-7 h-7 shrink-0 rounded-full bg-slate-100 text-slate-700 text-[13px] font-bold inline-flex items-center justify-center">{i + 1}</span>
                    )}
                    <span className="flex flex-col min-w-0">
                      <span className="truncate text-[14px] font-semibold">{v.name}</span>
                      {!v.enabled ? <span className="text-[11px] font-semibold text-red-700">Suspendu</span> : detteDe(v.login)?.paused ? <span className="text-[11px] font-semibold text-red-700">Ventes en pause</span> : null}
                    </span>
                  </span>
                  <span className="text-[13px] text-slate-600 whitespace-nowrap">
                    {nb(v.sales)} · <b className="text-slate-900">{fcfa(v.revenue)}</b>
                  </span>
                </span>
                <span className="ml-[38px] h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <span className="block h-full bg-[#0f766e] rounded-full" style={{ width: `${Math.max(2, (v.revenue / maxVendeur) * 100)}%` }} />
                </span>
              </button>
            ))}
            {stats.vendors.length > 5 ? (
              <button type="button" onClick={() => setTous(!tous)} className="w-full min-h-10 text-[13px] font-semibold text-[#0f766e] border-t border-slate-100">
                {tous ? 'Voir moins' : `Voir les ${stats.vendors.length} vendeurs`}
              </button>
            ) : null}
          </div>
        )}
      </Card>

      {/* Forfaits */}
      {stats?.plans.length ? (
        <Card className="px-4 py-3">
          <h2 className="m-0 pb-1 text-[16px] font-bold">Forfaits les plus vendus ({jours} j)</h2>
          {stats.plans.slice(0, 5).map((pl) => (
            <div key={pl.plan_name} className="flex items-center justify-between gap-3 py-2.5 border-t border-slate-100 first:border-t-0">
              <span className="truncate text-[14px] font-semibold">{pl.plan_name}</span>
              <span className="text-[13px] text-slate-600 whitespace-nowrap">
                {nb(pl.sales)} · <b className="text-slate-900">{fcfa(pl.revenue)}</b>
              </span>
            </div>
          ))}
        </Card>
      ) : null}

      {/* Mon réseau direct */}
      {stats?.my_resellers.length ? (
        <Card className="px-4 py-3">
          <div className="flex items-center justify-between pb-1">
            <h2 className="m-0 text-[16px] font-bold">Mes revendeurs ({jours} j)</h2>
            <button type="button" onClick={() => go('reseau')} className="min-h-10 text-[13px] font-semibold text-[#0f766e]">
              Mon réseau
            </button>
          </div>
          {stats.my_resellers.slice(0, 5).map((r) => (
            <div key={r.login} className="flex items-center justify-between gap-3 py-2.5 border-t border-slate-100 first:border-t-0">
              <span className="truncate text-[14px] font-semibold">{r.name}</span>
              <span className="text-[13px] text-slate-600 whitespace-nowrap">
                {nb(r.sales)} ventes · <b className="text-slate-900">{fcfa(r.gain)}</b>
              </span>
            </div>
          ))}
        </Card>
      ) : null}


      <Sheet open={Boolean(vendeur)} onClose={() => setVendeur(null)} title={vendeur?.name || ''}>
        {vendeur ? (
          <FicheVendeur v={vendeur} jours={jours} dette={detteDe(vendeur.login)} phone={tels[vendeur.login] || ''} onPhone={(t) => setTels({ ...tels, [vendeur.login]: t })} />
        ) : null}
      </Sheet>
    </div>
  );
}

function Ligne({ tone, titre, texte, action, onAction }: { tone: 'amber' | 'red' | 'gray'; titre: string; texte: string; action?: string; onAction?: () => void }) {
  const dot = { amber: 'bg-amber-500', red: 'bg-red-500', gray: 'bg-slate-400' }[tone];
  return (
    <div className="flex gap-3 py-2.5 border-t border-slate-100 first:border-t-0">
      <span className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${dot}`} />
      <span className="flex flex-col min-w-0 flex-1">
        <b className="text-[14px]">{titre}</b>
        <span className="text-[13px] text-slate-600">{texte}</span>
      </span>
      {action && onAction ? (
        <button type="button" onClick={onAction} className="self-center h-9 px-3.5 rounded-full bg-teal-50 border border-teal-200 text-[13px] font-semibold text-[#0f766e] shrink-0">
          {action}
        </button>
      ) : null}
    </div>
  );
}

function Compte({ titre, total, actifs, nouveaux }: { titre: string; total: number; actifs: number; nouveaux: number }) {
  return (
    <Card className="px-4 py-3 flex flex-col gap-1">
      <span className="text-[13px] text-slate-500">{titre}</span>
      <b className="text-[24px] leading-tight">{nb(total)}</b>
      <span className="text-[12px] text-slate-600">
        <b className="text-[#0f766e]">{nb(actifs)}</b> ont vendu cette semaine
      </span>
      <span className="text-[12px] text-slate-600">{nouveaux ? `+${nb(nouveaux)} nouveaux en 30 j` : 'Aucun nouveau en 30 j'}</span>
    </Card>
  );
}

function Barres({ series }: { series: { date: string; sales: number }[] }) {
  const max = Math.max(1, ...series.map((s) => s.sales));
  const total = series.reduce((a, s) => a + s.sales, 0);
  const moy = Math.round(total / Math.max(1, series.length));
  const meilleur = series.reduce((b, s) => (s.sales > b.sales ? s : b), series[0] || { date: '', sales: 0 });
  const jour = (d: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '');
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-end gap-[2px] h-28" role="img" aria-label={`Ventes par jour, ${total} au total`}>
        {series.map((s) => (
          <span key={s.date} title={`${jour(s.date)} : ${s.sales} ventes`} className="flex-1 rounded-t-[3px] bg-[#0f766e]" style={{ height: `${Math.max(2, (s.sales / max) * 100)}%`, opacity: s.sales ? 1 : 0.25 }} />
        ))}
      </div>
      <div className="flex justify-between text-[11px] text-slate-500">
        <span>{jour(series[0]?.date || '')}</span>
        <span>{jour(series[series.length - 1]?.date || '')}</span>
      </div>
      <div className="flex gap-2 flex-wrap text-[12px] text-slate-700">
        <span className="bg-slate-100 rounded-lg px-2.5 py-1">{nb(moy)} ventes / jour en moyenne</span>
        {meilleur?.sales ? <span className="bg-slate-100 rounded-lg px-2.5 py-1">Meilleur jour : {jour(meilleur.date)} ({nb(meilleur.sales)})</span> : null}
      </div>
    </div>
  );
}

function FicheVendeur({ v, jours, dette, phone, onPhone }: { v: Vendeur; jours: number; dette?: Dette; phone: string; onPhone: (t: string) => void }) {
  const [modif, setModif] = useState<InfosCompte | null>(null);
  const [copie, setCopie] = useState(false);
  useEffect(() => {
    setModif(null);
    setCopie(false);
  }, [v.login]);
  const infos: InfosCompte = modif || { name: v.name, login: v.login, role: 'Vendeur', phone };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2 flex-wrap">
        {v.enabled ? <Chip tone="green">Actif</Chip> : <Chip tone="red">Suspendu</Chip>}
        {dette?.paused ? <Chip tone="red">Ventes en pause</Chip> : null}
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Case label={`Ventes (${jours} j)`} valeur={nb(v.sales)} />
        <Case label={`Encaissé (${jours} j)`} valeur={fcfa(v.revenue)} />
        <Case label="Revendeurs" valeur={nb(v.resellers)} />
        <Case label="Ont vendu cette semaine" valeur={nb(v.resellers_active)} />
      </div>
      <p className="m-0 text-[13px] text-slate-600">
        Téléphone : <b className="text-slate-900">{infos.phone || '—'}</b>
        <br />
        Dernière vente : {v.last_sale_at ? heure(v.last_sale_at) : 'aucune'}
      </p>
      {dette && dette.withdrawals.length ? (
        <Alert tone="amber">
          {dette.withdrawals.length} retrait{dette.withdrawals.length > 1 ? 's' : ''} en attente pour ses distributeurs ({fcfa(dette.withdrawals.reduce((a, w) => a + w.amount, 0))}).
        </Alert>
      ) : null}
      {modif ? <PartagerInfos infos={modif} titre="Numéro changé. Envoyez-lui ses informations à jour." /> : null}
      <div className="flex flex-col gap-2">
        <ChangerNumero
          url={`/api/v1/portal/admin/vendors/${encodeURIComponent(v.login)}`}
          infos={infos}
          onSaved={(n) => {
            setModif(n);
            onPhone(n.phone);
          }}
        />
        {!modif ? (
          <button
            type="button"
            onClick={async () => setCopie(await copier(texteInfos(infos)))}
            className="min-h-12 px-4 rounded-xl font-semibold text-[15px] inline-flex items-center justify-center gap-2 bg-white text-slate-900 border border-slate-300"
          >
            <Icon name={copie ? 'check' : 'copy'} size={18} />
            {copie ? 'Informations copiées' : 'Copier ses informations'}
          </button>
        ) : null}
      </div>
      <p className="m-0 text-[12px] text-slate-500 flex items-center gap-1.5">
        <Icon name="check" size={14} /> Vous voyez seulement ses totaux : ses clients, codes et gains restent privés.
      </p>
    </div>
  );
}

function Case({ label, valeur }: { label: string; valeur: string }) {
  return (
    <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5 flex flex-col">
      <span className="text-[12px] text-slate-500">{label}</span>
      <b className="text-[17px]">{valeur}</b>
    </div>
  );
}

