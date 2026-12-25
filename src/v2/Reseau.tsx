// Mon réseau : distributeurs et revendeurs simples, ajout en une fiche, réglages rapides
import React, { useEffect, useState } from 'react';
import type { PortalMe } from '../types';
import { api, copier, fcfa, heure, lienWhatsApp } from './api';
import { Vendeurs } from './Vendeurs';
import { GainsReseau, PrixRevendeur } from './Gains';
import { ChangerNumero, PartagerInfos, texteInfos, type InfosCompte } from './Numeros';
import { Alert, Button, Card, Chip, Empty, Field, Icon, Segments, Sheet, Spinner, inputCls } from './ui';
import { SupprimerCompte } from './Supprimer';
import { Classement } from './Classement';

interface Limites {
  distributeurs: number;
  revendeurs: number;
  nb_distributeurs: number;
  nb_revendeurs: number;
}

interface Revendeur {
  login: string;
  name: string;
  phone: string;
  enabled: boolean;
  promoted: boolean;
  children_count: number;
  last_login_at: number | null;
  earnings?: { earned: number; paid: number; pending: number; available: number };
  network?: { sales: number; revenue: number; margin: number };
  stats: { succeeded_orders: number; revenue_fcfa: number; margin_fcfa: number };
  payment_phones?: { mtn?: string; orange?: string; locked_at?: number | null };
}

function base(me: PortalMe) {
  if (me.role === 'admin') return '/api/v1/portal/admin/resellers';
  if (me.role === 'vendor') return '/api/v1/vendor/resellers';
  return '/api/v1/reseller/resellers';
}

export function Reseau({ me, ouvrirAjout, onAjoutOuvert, rechercheInitiale = '' }: { me: PortalMe; ouvrirAjout?: boolean; onAjoutOuvert?: () => void; rechercheInitiale?: string }) {
  const estDistrib = me.role === 'reseller';
  const fixe = me.role === 'admin'; // ses comptes directs paient le prix fixe Netpass
  const [liste, setListe] = useState<Revendeur[] | null>(null);
  const [err, setErr] = useState('');
  const [onglet, setOnglet] = useState<'vendeurs' | 'distrib' | 'simples'>(estDistrib ? 'simples' : me.role === 'admin' && !rechercheInitiale ? 'vendeurs' : 'distrib');
  const [ajout, setAjout] = useState(false);
  const [choisi, setChoisi] = useState<Revendeur | null>(null);
  const [q, setQ] = useState(rechercheInitiale);
  const [gains, setGains] = useState(false);
  const [classement, setClassement] = useState(false);
  const [limites, setLimites] = useState<Limites | null>(null);

  async function charger() {
    setErr('');
    try {
      const r = await api<{ resellers: Revendeur[]; limites?: Limites | null }>(base(me));
      setLimites(r.limites || null);
      // Au premier chargement, ouvrir l'onglet qui contient quelqu'un
      if (liste === null && (me.role !== 'admin' || rechercheInitiale) && !r.resellers.some((x) => x.promoted) && r.resellers.length) setOnglet('simples');
      setListe(r.resellers);
    } catch (e: any) {
      setErr(e.message);
      setListe([]);
    }
  }
  useEffect(() => {
    charger();
  }, []);
  useEffect(() => {
    if (ouvrirAjout) {
      setAjout(true);
      onAjoutOuvert?.();
    }
  }, [ouvrirAjout]);

  const distribs = (liste || []).filter((r) => r.promoted);
  const simples = (liste || []).filter((r) => !r.promoted);
  const montres = (estDistrib || q.trim() ? liste || [] : onglet === 'distrib' ? distribs : simples).filter(
    (r) => !q.trim() || `${r.name} ${r.login} ${r.phone}`.toLowerCase().includes(q.trim().toLowerCase())
  );

  return (
    <div className="flex flex-col gap-4">
      {!estDistrib ? (
        <Segments
          value={onglet}
          onChange={setOnglet}
          items={[
            ...(me.role === 'admin' ? [{ id: 'vendeurs' as const, label: 'Vendeurs' }] : []),
            { id: 'distrib' as const, label: me.role === 'admin' ? `Distrib. (${distribs.length})` : `Distributeurs (${distribs.length})` },
            { id: 'simples' as const, label: me.role === 'admin' ? `Simples (${simples.length})` : `Revendeurs simples (${simples.length})` },
          ]}
        />
      ) : null}
      {onglet === 'vendeurs' ? <Vendeurs /> : (<>
      <label className="h-12 rounded-field border border-base-content/20 bg-base-100 px-3 flex items-center gap-2 focus-within:border-primary">
        <Icon name="search" size={18} className="text-base-content/60 shrink-0" />
        <input type="search" className="w-full h-full bg-transparent outline-none text-base text-base-content" placeholder="Chercher un nom ou un numéro" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher dans mon réseau" />
      </label>
      {q.trim() && !estDistrib ? <p className="m-0 text-xs text-base-content/70">Résultats dans tout mon réseau (distributeurs et revendeurs simples).</p> : null}
      {q.trim() ? null : (<>
      <p className="m-0 text-sm text-base-content/75">
        {fixe
          ? onglet === 'distrib'
            ? 'Ils paient le prix fixe Netpass (Compte › Prix du réseau Netpass). Chacun fixe les prix de ses revendeurs et gagne la différence.'
            : 'Ils paient le prix fixe Netpass (Compte › Prix du réseau Netpass). Toute la marge au-dessus de Geny est pour vous.'
          : estDistrib
          ? 'Ils paient le prix que vous fixez. Vous gagnez la différence.'
          : onglet === 'distrib'
            ? 'Chacun paie le prix que vous lui fixez. Il gagne sur ses revendeurs.'
            : 'Ils paient juste le forfait. Toute la marge est pour vous.'}
      </p>
      {limites ? (
        <div className="grid grid-cols-2 gap-2.5">
          {[
            { n: limites.nb_distributeurs, max: limites.distributeurs, label: estDistrib ? 'sous-distributeurs' : 'distributeurs' },
            { n: limites.nb_revendeurs, max: limites.revendeurs, label: 'revendeurs simples' },
          ]
            .filter((x) => x.max > 0)
            .map((x) => (
              <div key={x.label} className="flex flex-col gap-1.5 text-xs">
                <span className={x.n >= x.max ? 'text-warning' : 'text-base-content/75'}>
                  <b className="np-chiffres text-lg text-base-content">
                    {x.n} / {x.max}
                  </b>{' '}
                  {x.label}
                  {x.n > x.max ? ` · limite ${x.max} : comptes déjà créés gardés, plus d’ajout` : x.n === x.max ? ' · complet' : ''}
                </span>
                <progress className={`progress mt-auto ${x.n >= x.max ? 'progress-warning' : 'progress-primary'}`} value={Math.min(x.n, x.max)} max={x.max} aria-label={x.label} />
              </div>
            ))}
        </div>
      ) : null}
      <Card className="overflow-hidden divide-y divide-base-300">
        <button type="button" onClick={() => setClassement(true)} className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 min-h-16">
          <span className="flex flex-col">
            <b className="text-base leading-snug">Classement des revendeurs</b>
            <span className="text-xs text-base-content/75">Qui vend le plus dans mon réseau</span>
          </span>
          <Icon name="chevron" size={18} className="text-base-content/60 shrink-0" />
        </button>
        {!estDistrib && onglet === 'distrib' ? (
          <button type="button" onClick={() => setGains(true)} className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 min-h-16">
            <span className="flex flex-col">
              <b className="text-base leading-snug">Ce que je gagne sur mes distributeurs</b>
              <span className="text-xs text-base-content/75">Distributeur par distributeur, et sur chacun de leurs revendeurs</span>
            </span>
            <Icon name="chevron" size={18} className="text-base-content/60 shrink-0" />
          </button>
        ) : null}
      </Card>
      <Classement open={classement} onClose={() => setClassement(false)} />
      </>)}
      {err ? <Alert>{err}</Alert> : null}
      {liste === null ? (
        <div className="py-10 flex justify-center">
          <Spinner />
        </div>
      ) : montres.length === 0 ? (
        <Card>
          {q.trim() ? <Empty title="Personne ne correspond" text="Essayez une autre partie du nom ou du numéro." /> : <Empty title="Personne ici pour l’instant" text="Ajoutez quelqu’un avec le bouton ci-dessous." />}
        </Card>
      ) : (
        <div className="bg-base-100 border border-base-300 rounded-box overflow-hidden divide-y divide-base-300">
          {montres.map((r) => (
            <button key={r.login} type="button" onClick={() => setChoisi(r)} className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 min-h-17 hover:bg-base-content/5">
              <span className="flex items-center gap-3 min-w-0">
                <span className={`w-10 h-10 shrink-0 rounded-full inline-flex items-center justify-center font-bold ${r.promoted ? 'bg-accent/15 text-accent' : 'bg-base-300 text-base-content'}`}>{(r.name || r.login).slice(0, 1).toUpperCase()}</span>
                <span className="flex flex-col min-w-0">
                  <b className="text-base truncate">{r.name}</b>
                  <span className="text-xs text-base-content/70 truncate">
                    {r.stats.succeeded_orders} ventes{r.promoted && r.children_count ? ` · ${r.children_count} revendeurs` : ''}
                    {!r.enabled ? ' · bloqué' : ''}
                  </span>
                </span>
              </span>
              <span className="flex flex-col items-end shrink-0">
                {r.promoted && r.earnings ? (
                  <>
                    <b className="np-chiffres text-base">{fcfa(estDistrib ? r.earnings.earned : r.earnings.available + (r.earnings.pending || 0))}</b>
                    <span className="text-xs text-base-content/70">{estDistrib ? 'ses gains' : 'à lui verser'}</span>
                  </>
                ) : (
                  <>
                    <b className="np-chiffres text-base">{fcfa(r.stats.margin_fcfa)}</b>
                    <span className="text-xs text-base-content/70">{estDistrib ? 'mon gain' : 'ma marge'}</span>
                  </>
                )}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="sticky bottom-16 lg:bottom-0 z-10 -mx-4 px-4 pt-6 pb-3 bg-gradient-to-t from-base-200 from-70% to-transparent">
        <Button className="w-full min-h-14 text-lg" onClick={() => setAjout(true)}>
          <Icon name="plus" /> Ajouter quelqu’un
        </Button>
      </div>
      </>)}
      <Ajouter me={me} limites={limites} open={ajout} defaultDistrib={!estDistrib && onglet === 'distrib'} onClose={() => setAjout(false)} onCree={charger} />
      <Fiche me={me} limites={limites} r={choisi} onClose={() => setChoisi(null)} onChange={charger} />
      <Sheet open={gains} onClose={() => setGains(false)} title="Mes gains sur mon réseau">
        {gains ? <GainsReseau url={me.role === 'admin' ? '/api/v1/portal/admin/network-gains' : '/api/v1/vendor/network-gains'} /> : null}
      </Sheet>
    </div>
  );
}

function Ajouter({ me, limites, open, onClose, onCree, defaultDistrib }: { me: PortalMe; limites: Limites | null; open: boolean; onClose: () => void; onCree: () => void; defaultDistrib: boolean }) {
  const [nom, setNom] = useState('');
  const [tel, setTel] = useState('');
  const [distrib, setDistrib] = useState(defaultDistrib);
  const [mdp, setMdp] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [cree, setCree] = useState<{ login: string; password: string; name: string; phone: string } | null>(null);
  const [copie, setCopie] = useState(false);
  // Seuls les distributeurs de l'admin peuvent nommer des sous-distributeurs (limite renvoyée par le serveur)
  const peutDistrib = me.role !== 'reseller' || (limites?.distributeurs ?? 0) > 0; // 21/12 : distributeurs de l'admin seulement
  const motDistrib = me.role === 'reseller' ? 'Sous-distributeur' : 'Distributeur';
  useEffect(() => {
    if (open) {
      setDistrib(defaultDistrib);
      setErr('');
    }
  }, [open]);
  function fermer() {
    setNom('');
    setTel('');
    setMdp('');
    setCree(null);
    setCopie(false);
    onClose();
  }
  async function creer() {
    setErr('');
    if (nom.trim().length < 2) return setErr('Indiquez le nom de la personne.');
    if (mdp && mdp.trim().length < 6) return setErr('Le mot de passe doit avoir au moins 6 caractères (ou laissez vide).');
    setBusy(true);
    try {
      const r = await api<any>(base(me), { body: { name: nom.trim(), phone: tel.trim(), ...(mdp.trim() ? { password: mdp.trim() } : {}), ...(peutDistrib && distrib ? { promoted: true } : {}) } });
      setCree({ login: r.reseller.login, password: r.generated_password, name: r.reseller.name, phone: r.reseller.phone });
      onCree();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  const texte = cree ? `Bonjour ${cree.name}, voici votre accès Netpass :\nSite : ${window.location.origin}\nIdentifiant : ${cree.login}\nMot de passe : ${cree.password}` : '';
  return (
    <Sheet open={open} onClose={fermer} title={cree ? 'Compte créé' : 'Ajouter quelqu’un'}>
      {cree ? (
        <>
          <Alert tone="green">Le compte de {cree.name} est prêt. Envoyez-lui ses accès.</Alert>
          <div className="bg-base-200 rounded-field p-3 text-base flex flex-col gap-1">
            <span>
              Identifiant : <b className="font-mono">{cree.login}</b>
            </span>
            <span>
              Mot de passe : <b className="font-mono">{cree.password}</b>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button kind="secondary" onClick={async () => setCopie(await copier(texte))}>
              <Icon name="copy" size={18} />
              {copie ? 'Copié' : 'Copier'}
            </Button>
            <a href={lienWhatsApp(texte, cree.phone)} target="_blank" rel="noreferrer" className="min-h-12 rounded-field font-semibold text-base inline-flex items-center justify-center gap-2 bg-[#15803d] text-white">
              <Icon name="share" size={18} /> WhatsApp
            </a>
          </div>
          <Button onClick={fermer}>Terminé</Button>
        </>
      ) : (
        <>
          <Field label="Nom">
            <input className={inputCls} value={nom} onChange={(e) => setNom(e.target.value)} autoComplete="off" placeholder="Ex. Marie Ngo" />
          </Field>
          <Field label="Téléphone (WhatsApp)">
            <input className={inputCls} type="tel" inputMode="numeric" value={tel} onChange={(e) => setTel(e.target.value)} placeholder="6XX XX XX XX" />
          </Field>
          {peutDistrib ? (
            <div className="grid grid-cols-2 gap-2">
              {[
                { v: false, t: 'Revendeur simple', s: 'paie juste le forfait' },
                { v: true, t: motDistrib, s: 'gagne et retire' },
              ].map((o) => (
                <button
                  key={String(o.v)}
                  type="button"
                  onClick={() => setDistrib(o.v)}
                  aria-pressed={distrib === o.v}
                  className={`min-h-16 rounded-field px-2 flex flex-col items-center justify-center gap-0.5 text-sm font-semibold ${distrib === o.v ? 'border-2 border-primary bg-primary/10' : 'border border-base-content/20 bg-base-100'}`}
                >
                  {o.t}
                  <span className="text-xs font-normal text-base-content/70">{o.s}</span>
                </button>
              ))}
            </div>
          ) : null}
          <Field label="Mot de passe (facultatif)" hint="Laissez vide : Netpass en crée un pour vous.">
            <input className={inputCls} value={mdp} onChange={(e) => setMdp(e.target.value)} autoComplete="new-password" />
          </Field>
          <p className="m-0 text-sm text-base-content/75 bg-base-200 rounded-field px-3 py-2.5">L’identifiant est créé tout seul à partir du nom (ex. marie.ngo).</p>
          {err ? <Alert>{err}</Alert> : null}
          <Button onClick={creer} loading={busy}>
            Créer le compte
          </Button>
        </>
      )}
    </Sheet>
  );
}

function Fiche({ me, limites, r, onClose, onChange }: { me: PortalMe; limites: Limites | null; r: Revendeur | null; onClose: () => void; onChange: () => void }) {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [mdp, setMdp] = useState('');
  const [modif, setModif] = useState<InfosCompte | null>(null);
  const [copieInfos, setCopieInfos] = useState(false);
  const [prix, setPrix] = useState(false);
  useEffect(() => {
    setPrix(false);
    setErr('');
    setMdp('');
    setModif(null);
    setCopieInfos(false);
  }, [r?.login]);
  if (!r) return null;
  const infos: InfosCompte = modif || {
    name: r.name,
    login: r.login,
    role: r.promoted ? 'Distributeur' : 'Revendeur simple',
    phone: r.phone || '',
    mtn: r.payment_phones?.mtn || '',
    orange: r.payment_phones?.orange || '',
  };
  async function maj(body: any, quoi: string) {
    setBusy(quoi);
    setErr('');
    try {
      const res = await api<any>(`${base(me)}/${encodeURIComponent(r!.login)}`, { method: 'PUT', body });
      if (res.generated_password) setMdp(res.generated_password);
      onChange();
      if (quoi !== 'mdp') onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  }
  const peutPromouvoir = me.role !== 'reseller' || (limites?.distributeurs ?? 0) > 0; // 21/12 : distributeurs de l'admin seulement
  const motDistrib = me.role === 'reseller' ? 'sous-distributeur' : 'distributeur';
  const fixe = me.role === 'admin';
  if (prix)
    return (
      <Sheet open={Boolean(r)} onClose={onClose} title={`Prix de ${r.name}`}>
        <PrixRevendeur url={`${base(me)}/${encodeURIComponent(r.login)}`} nom={r.name} promoted={r.promoted} onFini={() => setPrix(false)} />
      </Sheet>
    );
  return (
    <Sheet open={Boolean(r)} onClose={onClose} title={r.name}>
      <div className="flex items-center gap-2 flex-wrap">
        <Chip tone={r.promoted ? 'amber' : 'gray'}>{r.promoted ? (me.role === 'reseller' ? 'Sous-distributeur' : 'Distributeur') : 'Revendeur simple'}</Chip>
        <Chip tone={r.enabled ? 'green' : 'red'}>{r.enabled ? 'Actif' : 'Bloqué'}</Chip>
        <span className="text-sm text-base-content/70 font-mono">{r.login}</span>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm m-0">
        <div>
          <dt className="text-xs text-base-content/70">Ventes réussies</dt>
          <dd className="m-0 font-semibold">{r.stats.succeeded_orders}</dd>
        </div>
        <div>
          <dt className="text-xs text-base-content/70">Encaissé</dt>
          <dd className="m-0 font-semibold">{fcfa(r.stats.revenue_fcfa)}</dd>
        </div>
        {r.promoted && r.earnings ? (
          <>
            <div>
              <dt className="text-xs text-base-content/70">Ses gains</dt>
              <dd className="m-0 font-semibold">{fcfa(r.earnings.earned)}</dd>
            </div>
            {me.role !== 'reseller' ? (
              <div>
                <dt className="text-xs text-base-content/70">Reste à lui verser</dt>
                <dd className="m-0 font-semibold text-warning">
                  {fcfa(r.earnings.available + (r.earnings.pending || 0))}
                  {r.earnings.pending ? <span className="block text-xs font-normal text-base-content/70">dont {fcfa(r.earnings.pending)} demandés en retrait</span> : null}
                </dd>
              </div>
            ) : null}
          </>
        ) : null}
        <div>
          <dt className="text-xs text-base-content/70">Téléphone</dt>
          <dd className="m-0 font-semibold">{infos.phone || '—'}</dd>
        </div>
        <div>
          <dt className="text-xs text-base-content/70">Paiement MTN</dt>
          <dd className="m-0 font-semibold">{infos.mtn || '—'}</dd>
        </div>
        <div>
          <dt className="text-xs text-base-content/70">Paiement Orange</dt>
          <dd className="m-0 font-semibold">{infos.orange || '—'}</dd>
        </div>
        <div>
          <dt className="text-xs text-base-content/70">Dernière connexion</dt>
          <dd className="m-0 font-semibold">{r.last_login_at ? heure(r.last_login_at) : 'jamais'}</dd>
        </div>
      </dl>
      {mdp ? (
        <Alert tone="green">
          Nouveau mot de passe : <b className="font-mono">{mdp}</b>
        </Alert>
      ) : null}
      {modif ? <PartagerInfos infos={modif} titre="Numéros changés. Envoyez-lui ses informations à jour." /> : null}
      {err ? <Alert>{err}</Alert> : null}
      <div className="flex flex-col gap-2">
        {fixe ? null : <Button onClick={() => setPrix(true)}>Modifier ses prix</Button>}
        <ChangerNumero
          url={`${base(me)}/${encodeURIComponent(r.login)}`}
          infos={infos}
          paiement
          onSaved={(n) => {
            setModif(n);
            onChange();
          }}
        />
        {!modif ? (
          <Button
            kind="secondary"
            onClick={async () => {
              await copier(texteInfos(infos));
              setCopieInfos(true);
            }}
          >
            <Icon name={copieInfos ? 'check' : 'copy'} size={18} />
            {copieInfos ? 'Informations copiées' : 'Copier ses informations'}
          </Button>
        ) : null}
        <Button kind="secondary" loading={busy === 'mdp'} onClick={() => maj({ reset_password: true }, 'mdp')}>
          Nouveau mot de passe
        </Button>
        {peutPromouvoir ? (
          <Button kind="secondary" loading={busy === 'promo'} onClick={() => maj({ promoted: !r.promoted }, 'promo')}>
            {r.promoted ? 'Passer en revendeur simple' : `Passer en ${motDistrib}`}
          </Button>
        ) : null}
        <Button kind={r.enabled ? 'danger' : 'primary'} loading={busy === 'bloc'} onClick={() => maj({ enabled: !r.enabled }, 'bloc')}>
          {r.enabled ? 'Bloquer ce compte' : 'Débloquer ce compte'}
        </Button>
        <SupprimerCompte
          url={`${base(me)}/${encodeURIComponent(r.login)}`}
          nom={r.name}
          onFini={() => {
            onChange();
            onClose();
          }}
        />
      </div>
    </Sheet>
  );
}
