// Mon compte : commission du vendeur, outils (bot, argent, clé, prix, annonces), mot de passe, déconnexion
import React, { useEffect, useState } from 'react';
import type { PortalMe } from '../types';
import { api, fcfa } from './api';
import { Alert, Button, Card, Field, Icon, Sheet, Spinner, inputCls } from './ui';
import { PageOutil, outilsDe, type Outil } from './Outils';
import { choisirTheme, lireTheme, type Theme } from './theme';

export function Compte({ me, onRefresh, onDeconnecte, ouvrir, go }: { me: PortalMe; onRefresh: () => void; onDeconnecte: () => void; ouvrir?: string | null; go?: (t: string) => void }) {
  const [numeros, setNumeros] = useState(false);
  const outils = outilsDe(me);
  const [outil, setOutil] = useState<Outil | null>(() => outils.find((o) => o.id === ouvrir) || null);
  const [commission, setCommission] = useState(false);
  const [mdp, setMdp] = useState(false);
  const [limites, setLimites] = useState(false);
  const [busy, setBusy] = useState(false);
  const role = me.role === 'admin' ? 'Administrateur' : me.role === 'vendor' ? 'Vendeur' : me.promoted ? 'Distributeur' : 'Revendeur';
  async function sortir() {
    setBusy(true);
    try {
      await api('/api/v1/portal/logout', { body: {} });
    } catch {
      // on sort quand même
    }
    onDeconnecte();
  }
  return (
    <div className="flex flex-col gap-3">
      <Card className="p-4 flex items-center gap-3">
        <span className="w-12 h-12 rounded-full bg-teal-100 text-[#0f766e] font-bold text-[18px] inline-flex items-center justify-center">{(me.name || me.login || '?').slice(0, 1).toUpperCase()}</span>
        <span className="flex flex-col">
          <b className="text-[17px]">{me.name}</b>
          <span className="text-[13px] text-slate-500">
            {role} · <span className="font-mono">{me.login}</span>
          </span>
        </span>
      </Card>
      {me.role === 'vendor' || me.role === 'admin' ? <Ligne icon="wallet" titre="Ma commission par forfait" sous="Ce que vous gagnez sur chaque vente de vos distributeurs" onClick={() => setCommission(true)} /> : null}
      {me.role === 'admin' ? <Ligne icon="list" titre="Limites du réseau" sous="Nombre maximum de distributeurs et de revendeurs pour tout le monde" onClick={() => setLimites(true)} /> : null}
      {go ? <Ligne icon="search" titre="Vérifier ou recharger un code" sous="Voir ce qu’il reste sur un code et le recharger" onClick={() => go('vendre:recharger')} /> : null}
      {me.role === 'reseller' ? (
        <Ligne
          icon="phone"
          titre="Mes numéros de paiement"
          sous={[me.phones?.mtn && `MTN ${me.phones.mtn}`, me.phones?.orange && `Orange ${me.phones.orange}`].filter(Boolean).join(' · ') || 'Aucun numéro enregistré'}
          onClick={() => setNumeros(true)}
        />
      ) : null}
      {outils.map((o) => (
        <Ligne key={o.id} icon={ICONE[o.id]} titre={o.titre} sous={o.sous} onClick={() => setOutil(o)} />
      ))}
      <ChoixTheme />
      <Ligne icon="phone" titre="Changer mon mot de passe" onClick={() => setMdp(true)} />
      <Button kind="danger" onClick={sortir} loading={busy} className="mt-2">
        <Icon name="logout" size={18} /> Se déconnecter
      </Button>
      <Commission me={me} open={commission} onClose={() => setCommission(false)} />
      <MotDePasse open={mdp} onClose={() => setMdp(false)} />
      {me.role === 'admin' ? <LimitesReseau open={limites} onClose={() => setLimites(false)} /> : null}
      {me.role === 'reseller' ? <MesNumeros me={me} open={numeros} onClose={() => setNumeros(false)} onSaved={onRefresh} /> : null}
      <PageOutil me={me} outil={outil} onClose={() => setOutil(null)} onRefresh={onRefresh} />
    </div>
  );
}

function ChoixTheme() {
  const [t, setT] = useState<Theme>(lireTheme());
  const choix: { id: Theme; label: string }[] = [
    { id: 'clair', label: 'Clair' },
    { id: 'sombre', label: 'Sombre' },
    { id: 'auto', label: 'Comme mon téléphone' },
  ];
  return (
    <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3.5 flex flex-col gap-2.5">
      <b className="text-[15px]">Apparence du site</b>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Apparence du site">
        {choix.map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={t === c.id}
            onClick={() => {
              setT(c.id);
              choisirTheme(c.id);
            }}
            className={`min-h-12 rounded-xl px-2 text-[13px] font-semibold leading-tight ${t === c.id ? 'border-2 border-[#0f766e] bg-teal-50 text-[#0f766e]' : 'border border-slate-300 bg-white text-slate-700'}`}
          >
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const ICONE = { geny: 'gear', bot: 'phone', argent: 'wallet', cle: 'gear', prix: 'list', mesprix: 'wallet', annonces: 'share' } as const;

function Ligne({ icon, titre, sous, onClick }: { icon: 'wallet' | 'gear' | 'phone' | 'list' | 'share' | 'search'; titre: string; sous?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="text-left bg-white rounded-2xl border border-slate-200 px-4 py-3.5 flex items-center justify-between gap-3 min-h-16">
      <span className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-teal-100 text-[#0f766e] inline-flex items-center justify-center shrink-0">
          <Icon name={icon} size={20} />
        </span>
        <span className="flex flex-col">
          <b className="text-[15px]">{titre}</b>
          {sous ? <span className="text-[12px] text-slate-500">{sous}</span> : null}
        </span>
      </span>
      <Icon name="chevron" size={18} className="text-slate-400 shrink-0" />
    </button>
  );
}

function Commission({ me, open, onClose }: { me: PortalMe; open: boolean; onClose: () => void }) {
  const url = me.role === 'admin' ? '/api/v1/portal/admin/commission' : '/api/v1/vendor/commission';
  const [d, setD] = useState<any>(null);
  const [def, setDef] = useState('');
  const [plans, setPlans] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!open) return;
    setOk(false);
    setErr('');
    api<any>(url)
      .then((r) => {
        setD(r);
        setDef(r.default === null ? '' : String(r.default));
        setPlans(Object.fromEntries(Object.entries(r.plans || {}).map(([k, v]) => [k, String(v)])));
      })
      .catch((e) => setErr(e.message));
  }, [open]);
  async function enregistrer() {
    setBusy(true);
    setErr('');
    try {
      await api(url, { method: 'PUT', body: { default: def === '' ? null : Number(def), plans: Object.fromEntries(Object.entries(plans).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v)])) } });
      setOk(true);
      setD(await api(url));
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  const montant = (id: string) => (plans[id] !== undefined && plans[id] !== '' ? Number(plans[id]) : def !== '' ? Number(def) : null);
  return (
    <Sheet open={open} onClose={onClose} title="Ma commission par forfait">
      <p className="m-0 text-[14px] text-slate-600">
        Vous êtes le fournisseur de votre réseau, comme Geny. Sur chaque forfait vendu par un distributeur (ou ses revendeurs), vous touchez ce montant. Le distributeur ne peut jamais vendre sous le prix fournisseur.
      </p>
      {!d && !err ? (
        <div className="py-6 flex justify-center">
          <Spinner />
        </div>
      ) : null}
      {d ? (
        <>
          <Field label="Même montant pour tous les forfaits (F)" hint="Laissez vide pour garder l’ancien calcul (prix de base par distributeur).">
            <input className={inputCls} inputMode="numeric" value={def} onChange={(e) => setDef(e.target.value.replace(/\D/g, ''))} placeholder="Ex. 100" />
          </Field>
          {d.catalog?.length ? (
            <div className="flex flex-col">
              <span className="text-[13px] font-semibold text-slate-700 pb-1">Montant propre à un forfait (facultatif)</span>
              {d.catalog.map((p: any) => {
                const m = montant(p.id);
                return (
                  <div key={p.id} className="flex items-center justify-between gap-3 py-2.5 border-t border-slate-100">
                    <span className="flex flex-col min-w-0">
                      <b className="text-[14px] truncate">{p.name}</b>
                      <span className="text-[12px] text-slate-500">
                        Geny {fcfa(p.wholesale_price)}
                        {m !== null ? ` · prix fournisseur ${fcfa(Math.min(Math.max(p.wholesale_price + m, p.min_price ?? 0), p.max_price))}` : ''}
                      </span>
                    </span>
                    <input
                      className="h-11 w-24 rounded-xl border border-slate-300 px-2.5 text-right text-[15px]"
                      inputMode="numeric"
                      aria-label={`Commission sur ${p.name}`}
                      placeholder={def || '—'}
                      value={plans[p.id] ?? ''}
                      onChange={(e) => setPlans((x) => ({ ...x, [p.id]: e.target.value.replace(/\D/g, '') }))}
                    />
                  </div>
                );
              })}
            </div>
          ) : null}
        </>
      ) : null}
      {ok ? <Alert tone="green">Enregistré. Les prochaines ventes de vos distributeurs utiliseront ces montants.</Alert> : null}
      {err ? <Alert>{err}</Alert> : null}
      <Button onClick={enregistrer} loading={busy} disabled={!d}>
        Enregistrer
      </Button>
    </Sheet>
  );
}

function MotDePasse({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  async function changer() {
    setErr('');
    if (b.length < 8) return setErr('Le nouveau mot de passe doit avoir au moins 8 caractères.');
    setBusy(true);
    try {
      await api('/api/v1/account/password', { body: { current_password: a, new_password: b } });
      setOk(true);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  function fermer() {
    setA('');
    setB('');
    setOk(false);
    setErr('');
    onClose();
  }
  return (
    <Sheet open={open} onClose={fermer} title="Changer mon mot de passe">
      {ok ? (
        <>
          <Alert tone="green">Mot de passe changé.</Alert>
          <Button onClick={fermer}>Terminé</Button>
        </>
      ) : (
        <>
          <Field label="Mot de passe actuel">
            <input className={inputCls} type="password" autoComplete="current-password" value={a} onChange={(e) => setA(e.target.value)} />
          </Field>
          <Field label="Nouveau mot de passe">
            <input className={inputCls} type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} />
          </Field>
          {err ? <Alert>{err}</Alert> : null}
          <Button onClick={changer} loading={busy}>
            Changer
          </Button>
        </>
      )}
    </Sheet>
  );
}

const chiffres9 = (v: string) => {
  const d = v.replace(/\D/g, '').replace(/^(00)?237/, '');
  return /^6\d{8}$/.test(d) ? d : '';
};

function MesNumeros({ me, open, onClose, onSaved }: { me: PortalMe; open: boolean; onClose: () => void; onSaved: () => void }) {
  const [mtn, setMtn] = useState('');
  const [orange, setOrange] = useState('');
  const [mdp, setMdp] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!open) return;
    setMtn(me.phones?.mtn || '');
    setOrange(me.phones?.orange || '');
    setMdp('');
    setErr('');
    setOk(false);
  }, [open]);
  async function enregistrer() {
    setErr('');
    if (mtn.trim() && !chiffres9(mtn)) return setErr('Le numéro MTN doit avoir 9 chiffres et commencer par 6.');
    if (orange.trim() && !chiffres9(orange)) return setErr('Le numéro Orange doit avoir 9 chiffres et commencer par 6.');
    if (!chiffres9(mtn) && !chiffres9(orange)) return setErr('Gardez au moins un numéro.');
    if (!mdp) return setErr('Tapez votre mot de passe pour confirmer.');
    setBusy(true);
    try {
      await api('/api/v1/portal/phones/change', { body: { mtn: chiffres9(mtn) || undefined, orange: chiffres9(orange) || undefined, password: mdp } });
      setOk(true);
      onSaved();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Mes numéros de paiement">
      {ok ? (
        <div className="flex flex-col gap-3">
          <Alert tone="teal">C’est enregistré. Vos ventes et vos retraits utiliseront ces numéros. Votre responsable a été prévenu.</Alert>
          <Button onClick={onClose}>Fermer</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-[14px] text-slate-600">Ces numéros servent à payer vos ventes et à recevoir vos retraits. Pour votre sécurité, votre mot de passe est demandé, vous pouvez les changer une fois par semaine, et votre responsable est prévenu.</p>
          <Field label="Numéro MTN MoMo">
            <input className={inputCls} type="tel" inputMode="numeric" value={mtn} onChange={(e) => setMtn(e.target.value)} placeholder="6XX XX XX XX" />
          </Field>
          <Field label="Numéro Orange Money">
            <input className={inputCls} type="tel" inputMode="numeric" value={orange} onChange={(e) => setOrange(e.target.value)} placeholder="6XX XX XX XX" />
          </Field>
          <Field label="Mon mot de passe">
            <input className={inputCls} type="password" autoComplete="current-password" value={mdp} onChange={(e) => setMdp(e.target.value)} />
          </Field>
          {err ? <Alert>{err}</Alert> : null}
          <Button onClick={enregistrer} loading={busy}>
            Enregistrer mes numéros
          </Button>
        </div>
      )}
    </Sheet>
  );
}

// 10/12 : l'admin choisit le nombre maximum de distributeurs et de revendeurs de chaque niveau
type Cat = 'vendeur' | 'distributeur' | 'distributeurAdmin' | 'sousDistributeur';
type Champ = 'distributeurs' | 'revendeurs';
const GROUPES: { cat: Cat; titre: string; sous: string; champs: { id: Champ; label: string }[] }[] = [
  { cat: 'vendeur', titre: 'Chaque vendeur', sous: 'Ce qu’un vendeur peut ajouter sous lui', champs: [{ id: 'distributeurs', label: 'Distributeurs au maximum' }, { id: 'revendeurs', label: 'Revendeurs simples au maximum' }] },
  { cat: 'distributeur', titre: 'Distributeur d’un vendeur', sous: 'Il n’a pas de sous-distributeur', champs: [{ id: 'revendeurs', label: 'Revendeurs au maximum' }] },
  { cat: 'distributeurAdmin', titre: 'Mes distributeurs (admin)', sous: 'Vos propres distributeurs', champs: [{ id: 'distributeurs', label: 'Sous-distributeurs au maximum' }, { id: 'revendeurs', label: 'Revendeurs au maximum' }] },
  { cat: 'sousDistributeur', titre: 'Sous-distributeur', sous: 'Sous un de vos distributeurs', champs: [{ id: 'revendeurs', label: 'Revendeurs au maximum' }] },
];
function LimitesReseau({ open, onClose }: { open: boolean; onClose: () => void }) {
  const url = '/api/v1/portal/admin/limites';
  const [val, setVal] = useState<Record<string, string>>({});
  const [defaut, setDefaut] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  function remplir(r: any) {
    const v: Record<string, string> = {};
    for (const g of GROUPES) for (const c of g.champs) v[`${g.cat}.${c.id}`] = String(r.limites?.[g.cat]?.[c.id] ?? '');
    setVal(v);
    setDefaut(r.defaut || null);
  }
  useEffect(() => {
    if (!open) return;
    setOk(false);
    setErr('');
    api<any>(url).then(remplir).catch((e) => setErr(e.message));
  }, [open]);
  async function enregistrer() {
    setBusy(true);
    setErr('');
    setOk(false);
    try {
      const limites: Record<string, Record<string, number>> = {};
      for (const g of GROUPES)
        for (const c of g.champs) {
          const t = (val[`${g.cat}.${c.id}`] || '').trim();
          if (t === '') continue;
          (limites[g.cat] ||= {})[c.id] = Number(t);
        }
      remplir(await api(url, { method: 'PUT', body: { limites } }));
      setOk(true);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Limites du réseau">
      <p className="m-0 text-[14px] text-slate-600">
        Choisissez combien de distributeurs et de revendeurs chacun peut ajouter. Le changement compte tout de suite pour tout le monde. Les comptes déjà créés restent : si vous baissez un nombre, seuls les nouveaux ajouts sont bloqués.
      </p>
      {!defaut && !err ? <Spinner /> : null}
      {defaut
        ? GROUPES.map((g) => (
            <Card key={g.cat} className="p-3.5 flex flex-col gap-3">
              <span className="flex flex-col">
                <b className="text-[15px]">{g.titre}</b>
                <span className="text-[12px] text-slate-500">{g.sous}</span>
              </span>
              {g.champs.map((c) => (
                <Field key={c.id} label={c.label} hint={`Par défaut : ${defaut?.[g.cat]?.[c.id] ?? '?'}`}>
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    value={val[`${g.cat}.${c.id}`] ?? ''}
                    onChange={(e) => setVal({ ...val, [`${g.cat}.${c.id}`]: e.target.value.replace(/[^0-9]/g, '') })}
                    aria-label={`${g.titre} : ${c.label}`}
                  />
                </Field>
              ))}
            </Card>
          ))
        : null}
      {err ? <Alert>{err}</Alert> : null}
      {ok ? <Alert tone="green">C’est enregistré. Les nouvelles limites comptent déjà.</Alert> : null}
      <Button onClick={enregistrer} loading={busy} disabled={!defaut}>
        Enregistrer
      </Button>
    </Sheet>
  );
}
