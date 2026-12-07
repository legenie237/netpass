// Supprimer un compte (revendeur, distributeur ou vendeur), avec ce que ça entraîne et ce qui reste dû
import React, { useState } from 'react';
import { api, fcfa } from './api';
import { Alert, Button } from './ui';

type Apercu = { count: number; others?: number; owed: number };

export function SupprimerCompte({ url, nom, vendeur, onFini }: { url: string; nom: string; vendeur?: boolean; onFini: () => void }) {
  const [apercu, setApercu] = useState<Apercu | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const sep = url.includes('?') ? '&' : '?';
  async function ouvrir() {
    setBusy(true);
    setErr('');
    try {
      setApercu(await api<Apercu>(`${url}${sep}dry=1`, { method: 'DELETE' }));
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function supprimer() {
    setBusy(true);
    setErr('');
    try {
      await api(`${url}${sep}${apercu && apercu.owed > 0 ? 'force=1' : 'x=1'}`, { method: 'DELETE' });
      onFini();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (!apercu)
    return (
      <>
        {err ? <Alert>{err}</Alert> : null}
        <Button kind="danger" loading={busy} onClick={ouvrir}>
          {vendeur ? 'Supprimer ce vendeur' : 'Supprimer ce compte'}
        </Button>
      </>
    );
  const autres = vendeur ? apercu.count : apercu.others || 0;
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-red-200 bg-red-50 p-3">
      <b className="text-[15px] text-red-900">Supprimer {nom} ?</b>
      <ul className="m-0 pl-5 text-[14px] text-red-900 flex flex-col gap-1">
        <li>Il ne pourra plus se connecter. On ne peut pas annuler.</li>
        {autres > 0 ? (
          <li>
            {autres} {vendeur ? 'revendeur(s) et distributeur(s) de ce vendeur' : 'compte(s) de son réseau'} seront supprimés aussi.
          </li>
        ) : null}
        <li>Les ventes déjà faites restent dans l’historique et dans les gains.</li>
      </ul>
      {apercu.owed > 0 ? (
        <Alert tone="amber">
          Attention : il reste <b>{fcfa(apercu.owed)}</b> de gains pas encore versés{vendeur ? ' à ses distributeurs' : ''}. Pour éviter un litige, payez-les d’abord dans « Argent et retraits ».
        </Alert>
      ) : null}
      {err ? <Alert>{err}</Alert> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button kind="secondary" onClick={() => setApercu(null)}>
          Annuler
        </Button>
        <Button kind="danger" loading={busy} onClick={supprimer}>
          {apercu.owed > 0 ? 'Supprimer quand même' : 'Supprimer'}
        </Button>
      </div>
    </div>
  );
}
