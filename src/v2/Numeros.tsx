// Changer les numéros d'un compte, puis copier / envoyer les informations à jour
import React, { useEffect, useState } from 'react';
import { api, copier, lienWhatsApp } from './api';
import { Alert, Button, Field, Icon, inputCls } from './ui';

export interface InfosCompte {
  name: string;
  login: string;
  role: string; // « Vendeur », « Distributeur », « Revendeur simple »
  phone: string;
  mtn?: string;
  orange?: string;
}

export function texteInfos(i: InfosCompte): string {
  const l = [`Netpass — vos informations à jour`, `Nom : ${i.name}`, `Identifiant : ${i.login}`, `Compte : ${i.role}`, `Téléphone : ${i.phone || '—'}`];
  if (i.mtn !== undefined || i.orange !== undefined) {
    l.push(`Paiement MTN MoMo : ${i.mtn || '—'}`, `Paiement Orange Money : ${i.orange || '—'}`);
  }
  l.push(`Site : ${window.location.origin}`);
  return l.join('\n');
}

/** Bloc « Copier / WhatsApp » des informations du compte */
export function PartagerInfos({ infos, titre }: { infos: InfosCompte; titre?: string }) {
  const [copie, setCopie] = useState(false);
  const texte = texteInfos(infos);
  useEffect(() => setCopie(false), [texte]);
  return (
    <div className="flex flex-col gap-2">
      {titre ? <Alert tone="green">{titre}</Alert> : null}
      <pre className="m-0 bg-slate-100 rounded-xl p-3 text-[13px] leading-relaxed whitespace-pre-wrap font-sans">{texte}</pre>
      <div className="grid grid-cols-2 gap-2">
        <Button kind="secondary" onClick={async () => setCopie(await copier(texte))}>
          <Icon name={copie ? 'check' : 'copy'} size={18} />
          {copie ? 'Copié' : 'Copier'}
        </Button>
        <a href={lienWhatsApp(texte, infos.phone)} target="_blank" rel="noreferrer" className="min-h-12 rounded-xl font-semibold text-[15px] inline-flex items-center justify-center gap-2 bg-[#16a34a] text-white">
          <Icon name="share" size={18} /> WhatsApp
        </a>
      </div>
    </div>
  );
}

/**
 * Formulaire « Changer le numéro ».
 * url : route PUT du compte. paiement : afficher aussi les numéros MTN / Orange (revendeurs).
 */
export function ChangerNumero({
  url,
  infos,
  paiement,
  onSaved,
}: {
  url: string;
  infos: InfosCompte;
  paiement?: boolean;
  onSaved: (nouvelles: InfosCompte) => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [tel, setTel] = useState(infos.phone || '');
  const [mtn, setMtn] = useState(infos.mtn || '');
  const [orange, setOrange] = useState(infos.orange || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    setOuvert(false);
    setErr('');
    setTel(infos.phone || '');
    setMtn(infos.mtn || '');
    setOrange(infos.orange || '');
  }, [infos.login, infos.phone, infos.mtn, infos.orange]);

  async function enregistrer() {
    setBusy(true);
    setErr('');
    try {
      const body: any = { phone: tel.trim() };
      if (paiement) body.payment_phones = { mtn: mtn.trim(), orange: orange.trim() };
      const r = await api<any>(url, { method: 'PUT', body });
      const rec = r.reseller || r.vendor || {};
      onSaved({
        ...infos,
        phone: rec.phone ?? tel.trim(),
        ...(paiement ? { mtn: rec.payment_phones?.mtn ?? mtn.trim(), orange: rec.payment_phones?.orange ?? orange.trim() } : {}),
      });
      setOuvert(false);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!ouvert) {
    return (
      <Button kind="secondary" onClick={() => setOuvert(true)}>
        <Icon name="phone" size={18} /> Changer le numéro
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-3">
      <Field label="Téléphone (WhatsApp)">
        <input className={inputCls} inputMode="tel" value={tel} onChange={(e) => setTel(e.target.value)} placeholder="Ex. 677000000" />
      </Field>
      {paiement ? (
        <>
          <Field label="Numéro de paiement MTN MoMo" hint="Laisser vide s’il n’en a pas">
            <input className={inputCls} inputMode="tel" value={mtn} onChange={(e) => setMtn(e.target.value)} placeholder="Ex. 670000000" />
          </Field>
          <Field label="Numéro de paiement Orange Money" hint="Laisser vide s’il n’en a pas">
            <input className={inputCls} inputMode="tel" value={orange} onChange={(e) => setOrange(e.target.value)} placeholder="Ex. 690000000" />
          </Field>
        </>
      ) : null}
      {err ? <Alert>{err}</Alert> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button kind="secondary" onClick={() => setOuvert(false)}>
          Annuler
        </Button>
        <Button loading={busy} onClick={enregistrer}>
          Enregistrer
        </Button>
      </div>
    </div>
  );
}
