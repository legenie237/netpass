// « Mon argent » sur l'accueil : gagné, déjà retiré, reste — pour le distributeur, le vendeur et l'admin
import React, { useEffect, useState } from 'react';
import { api, fcfa } from './api';
import { Card, Spinner } from './ui';

type Role = 'distributeur' | 'vendeur' | 'admin';

export function MonArgentResume({ role, go }: { role: Role; go: (tab: string) => void }) {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    const url = role === 'distributeur' ? '/api/v1/account/earnings' : role === 'admin' ? '/api/v1/portal/admin/mon-argent' : '/api/v1/vendor/mon-argent';
    api(url)
      .then(setD)
      .catch((e) => setErr(e.message || 'Impossible de lire votre argent pour le moment.'));
  }, [role]);

  let gagne = 0;
  let retire = 0;
  let reste = 0;
  if (d && role === 'distributeur') {
    gagne = d.earned;
    retire = d.paid;
    reste = d.available + d.pending;
  } else if (d) {
    gagne = d.gagne;
    retire = d.retire;
    reste = d.reste;
  }
  return (
    <Card className="px-4 py-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-lg font-bold">Mon argent</h2>
        <span className="text-xs text-base-content/70">{role === 'distributeur' ? 'depuis le début' : 'chez Geny, depuis le début'}</span>
      </div>
      {!d ? (
        err ? (
          <p className="m-0 text-sm text-base-content/70">{err}</p>
        ) : (
          <div className="py-2 flex justify-center">
            <Spinner />
          </div>
        )
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Case titre="Gagné" valeur={gagne} />
            <Case titre="Déjà retiré" valeur={retire} />
            <Case titre="Reste" valeur={reste} fort />
          </div>
          <p className="m-0 text-xs text-base-content/70 text-center">
            Gagné {fcfa(gagne)} − déjà retiré {fcfa(retire)} = reste {fcfa(reste)}
          </p>
          {role === 'distributeur' ? (
            <>
              {d.pending ? (
                <Detail k="Retrait en cours (dans le reste)" v={d.pending} />
              ) : null}
              <Detail k="Je peux retirer maintenant" v={d.available} vert />
              <button
                type="button"
                onClick={() => go('argent')}
                className="min-h-12 rounded-field bg-primary text-primary-content font-semibold text-base"
              >
                Retirer
              </button>
            </>
          ) : (
            <>
              {d.verse_reseau || d.du_reseau ? (
                <div className="flex flex-col rounded-field bg-base-200 px-3 py-1">
                  <Detail k="Dont retiré par moi" v={d.retire_par_moi} />
                  <Detail k="Dont versé à mes distributeurs" v={d.verse_reseau_par_geny} />
                  {d.verse_reseau > d.verse_reseau_par_geny ? <Detail k="Payé à la main à mes distributeurs" v={d.verse_reseau - d.verse_reseau_par_geny} /> : null}
                  <Detail k="Encore dû à mes distributeurs" v={d.du_reseau} />
                  <Detail k="À moi dans le reste" v={d.libre} vert />
                </div>
              ) : null}
              <p className="m-0 text-xs text-base-content/70">
                Vos gains restent sur votre compte Geny. Pour retirer, ouvrez Geny puis « Retirer mes gains ».
                {d.partiel ? ' Relevé très long : seuls les mouvements les plus récents sont comptés.' : ''}
              </p>
            </>
          )}
        </>
      )}
    </Card>
  );
}

function Case({ titre, valeur, fort }: { titre: string; valeur: number; fort?: boolean }) {
  return (
    <div className={`rounded-field px-2.5 py-2.5 flex flex-col gap-0.5 ${fort ? 'bg-primary/10' : 'bg-base-200'}`}>
      <span className="text-xs text-base-content/70">{titre}</span>
      <b className={`np-chiffres text-base leading-tight ${fort ? 'text-primary' : ''}`}>{fcfa(valeur)}</b>
    </div>
  );
}

function Detail({ k, v, vert }: { k: string; v: number; vert?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="text-base-content/75">{k}</span>
      <b className={vert ? 'text-primary' : ''}>{fcfa(v)}</b>
    </div>
  );
}
