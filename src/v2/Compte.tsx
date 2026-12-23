// Mon compte : commission du vendeur, outils (bot, argent, clé, prix, annonces), mot de passe, déconnexion
import React, { useEffect, useState } from 'react';
import type { PortalMe } from '../types';
import { api } from './api';
import { Alert, Button, Card, Field, Icon, Sheet, inputCls } from './ui';
import { PageOutil, outilsDe, type Outil } from './Outils';
import { choisirTheme, lireTheme, type Theme } from './theme';

export function Compte({ me, onRefresh, onDeconnecte, ouvrir, go }: { me: PortalMe; onRefresh: () => void; onDeconnecte: () => void; ouvrir?: string | null; go?: (t: string) => void }) {
  const [numeros, setNumeros] = useState(false);
  const outils = outilsDe(me);
  const [outil, setOutil] = useState<Outil | null>(() => outils.find((o) => o.id === ouvrir) || null);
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
        ];
        const reseau = [ligneOutil('prixreseau'), ligneOutil('mesprix'), ligneOutil('annonces')];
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

const ICONE = { geny: 'gear', bot: 'phone', argent: 'wallet', cle: 'gear', prixreseau: 'list', mesprix: 'wallet', annonces: 'share' } as const;

// Titres plus courts dans Compte (le texte complet reste dans chaque page)
const COURT: Partial<Record<string, [string, string]>> = {
  geny: ['Espace API et clé de retrait', 'Compte Geny, webhook, commandes'],
  cle: ['Espace API et mes clés', 'Clé de vente, clé de retrait, webhook'],
  bot: ['Bot WhatsApp', 'Brancher mon WhatsApp, forfaits du bot'],
  argent: ['Argent et retraits', 'Mon compte et les retraits'],
  prixreseau: ['Prix du réseau Netpass', 'Le prix fixe de chaque forfait'],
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
