// Page de connexion Netpass 2027
import { ReglePub } from './ReglePub';
import React, { useState } from 'react';
import { api, APPLIS } from './api';
import { Alert, Button, Field, inputCls } from './ui';

export function Connexion({ onConnecte }: { onConnecte: () => void }) {
  const [login, setLogin] = useState('');
  const [mdp, setMdp] = useState('');
  const [voir, setVoir] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function entrer(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (!login.trim() || !mdp) return setErr('Entrez votre identifiant et votre mot de passe.');
    setBusy(true);
    try {
      await api('/api/v1/portal/login', { body: { login: login.trim().toLowerCase(), password: mdp } });
      onConnecte();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="min-h-screen bg-base-200 flex flex-col" style={{ fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' }}>
      <div className="bg-primary text-primary-content px-6 pt-14 pb-10">
        <div className="max-w-sm mx-auto flex flex-col gap-3">
          <img src="/netpass-192.png" alt="" width={56} height={56} className="rounded-box bg-base-100" />
          <h1 className="m-0 text-3xl font-bold">Netpass</h1>
          <p className="m-0 text-primary-content/80 text-base">Votre pass internet. En Mobile Money.</p>
        </div>
      </div>
      <form onSubmit={entrer} className="max-w-sm w-full mx-auto px-6 -mt-5">
        <div className="bg-base-100 rounded-box border border-base-300 p-5 flex flex-col gap-4 shadow-sm">
          <h2 className="m-0 text-lg font-bold text-base-content">Connexion</h2>
          <Field label="Identifiant">
            <input className={inputCls} autoComplete="username" autoCapitalize="none" spellCheck={false} value={login} onChange={(e) => setLogin(e.target.value)} />
          </Field>
          <Field label="Mot de passe">
            <div className="relative">
              <input className={`${inputCls} pr-20`} type={voir ? 'text' : 'password'} autoComplete="current-password" value={mdp} onChange={(e) => setMdp(e.target.value)} />
              <button type="button" onClick={() => setVoir((v) => !v)} className="absolute right-1 top-1/2 -translate-y-1/2 min-h-10 px-3 text-sm font-semibold text-primary">
                {voir ? 'Cacher' : 'Voir'}
              </button>
            </div>
          </Field>
          {err ? <Alert>{err}</Alert> : null}
          <Button type="submit" loading={busy} className="min-h-14 text-base">
            Se connecter
          </Button>
          <p className="m-0 text-sm text-base-content/70 text-center">Mot de passe oublié ? Demandez-en un nouveau à votre vendeur.</p>
        </div>
      </form>
      <div className="max-w-sm w-full mx-auto px-6 mt-4">
        <ReglePub />
      </div>
      <section className="max-w-sm w-full mx-auto px-6 mt-6 mb-10 flex flex-col gap-2.5" aria-labelledby="titre-applis">
        <h2 id="titre-applis" className="m-0 text-sm font-bold tracking-wide uppercase text-base-content/70">
          Télécharger l’application
        </h2>
        {APPLIS.map((a) => (
          <a
            key={a.nom}
            href={a.chemin}
            download={a.fichier}
            className="flex items-center gap-3 min-h-[60px] px-4 py-2.5 rounded-box bg-base-100 border border-base-300 text-base-content shadow-sm active:scale-[0.99]"
          >
            <span className="flex-none w-10 h-10 rounded-field bg-primary text-primary-content inline-flex items-center justify-center text-lg" aria-hidden="true">
              ↓
            </span>
            <span className="flex flex-col leading-tight">
              <b className="text-base">Appli Netpass · {a.nom}</b>
              <span className="text-xs text-base-content/70">{a.detail}</span>
            </span>
          </a>
        ))}
      </section>
    </div>
  );
}
