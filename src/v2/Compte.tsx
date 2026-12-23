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
      {(() => {
        // 15/12 : outils rangés en groupes, comme dans les réglages d'un téléphone
        const o = (id: string) => outils.find((x) => x.id === id);
        const ligneOutil = (id: string) => {
          const x = o(id);
          return x ? <Ligne key={x.id} icon={ICONE[x.id]} titre={COURT[x.id]?.[0] || x.titre} sous={COURT[x.id]?.[1] ?? x.sous} onClick={() => setOutil(x)} /> : null;
        };
        const vendre = [
          go ? <Ligne key="code" icon="search" titre="Vérifier ou recharger un code" onClick={() => go('vendre:recharger')} /> : null,
          me.role === 'reseller' ? (
            <Ligne
              key="num"
              icon="phone"
              titre="Mes numéros de paiement"
              sous={[me.phones?.mtn && `MTN ${me.phones.mtn}`, me.phones?.orange && `Orange ${me.phones.orange}`].filter(Boolean).join(' · ') || 'Aucun numéro enregistré'}
              onClick={() => setNumeros(true)}
            />
          ) : null,
          ligneOutil('bot'),
        ];
        const argent = [
          go && ((me.promoted && !me.prix_fixe) || me.retirable) && me.role === 'reseller' ? <Ligne key="monargent" icon="wallet" titre="Mon argent" sous="Mes gains et mes retraits" onClick={() => go('argent')} /> : null,
          ligneOutil('argent'),
          me.role === 'vendor' ? <Ligne key="com" icon="wallet" titre="Ma commission par forfait" sous="Ce que je gagne sur mes distributeurs" onClick={() => setCommission(true)} /> : null,
        ];
        const reseau = [ligneOutil('prixreseau'), ligneOutil('prix'), ligneOutil('mesprix'), ligneOutil('annonces')];
        const reglages = [ligneOutil('geny'), ligneOutil('cle'), <Ligne key="mdp" icon="gear" titre="Changer mon mot de passe" onClick={() => setMdp(true)} />];
        return (
          <>
            <Groupe titre="Vendre">{vendre}</Groupe>
            <Groupe titre="Mon argent">{argent}</Groupe>
            <Groupe titre="Mon réseau">{reseau}</Groupe>
            <Groupe titre="Réglages">{reglages}</Groupe>
          </>
        );
      })()}
      <ChoixTheme />
      <Button kind="danger" onClick={sortir} loading={busy} className="mt-2">
        <Icon name="logout" size={18} /> Se déconnecter
      </Button>
      {me.role === 'vendor' ? <Commission open={commission} onClose={() => setCommission(false)} /> : null}
      <MotDePasse open={mdp} onClose={() => setMdp(false)} />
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

const ICONE = { geny: 'gear', bot: 'phone', argent: 'wallet', cle: 'gear', prix: 'list', prixreseau: 'list', mesprix: 'wallet', annonces: 'share' } as const;

// Titres plus courts dans Compte (le texte complet reste dans chaque page)
const COURT: Partial<Record<string, [string, string]>> = {
  geny: ['Espace API et clé de retrait', 'Compte Geny, webhook, commandes'],
  cle: ['Espace API et mes clés', 'Clé de vente, clé de retrait, webhook'],
  bot: ['Bot WhatsApp', 'Brancher mon WhatsApp, forfaits du bot'],
  argent: ['Argent et retraits', 'Mon compte et les retraits'],
  prixreseau: ['Prix du réseau Netpass', 'Le prix fixe de chaque forfait'],
  prix: ['Prix de mes revendeurs', 'Changer plusieurs prix d’un coup'],
  annonces: ['Annonces', 'Message à mon réseau'],
};

function Groupe({ titre, children }: { titre: string; children: React.ReactNode[] }) {
  const lignes = children.filter(Boolean);
  if (!lignes.length) return null;
  return (
    <section className="flex flex-col gap-1.5">
      <h2 className="m-0 px-1 pt-1 text-[12px] font-bold tracking-wide text-slate-500 uppercase">{titre}</h2>
      <div className="np-groupe bg-white rounded-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100">{lignes}</div>
    </section>
  );
}

function Ligne({ icon, titre, sous, onClick }: { icon: 'wallet' | 'gear' | 'phone' | 'list' | 'share' | 'search'; titre: string; sous?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 min-h-14">
      <span className="flex items-center gap-3 min-w-0">
        <span className="w-9 h-9 rounded-xl bg-teal-100 text-[#0f766e] inline-flex items-center justify-center shrink-0">
          <Icon name={icon} size={19} />
        </span>
        <span className="flex flex-col min-w-0">
          <b className="text-[15px] leading-tight">{titre}</b>
          {sous ? <span className="text-[12px] text-slate-500 truncate">{sous}</span> : null}
        </span>
      </span>
      <Icon name="chevron" size={18} className="text-slate-400 shrink-0" />
    </button>
  );
}

function Commission({ open, onClose }: { open: boolean; onClose: () => void }) {
  const url = '/api/v1/vendor/commission';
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
