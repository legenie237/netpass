// Petit guide au premier lancement de la nouvelle version (15/12). Vu une fois par téléphone.
import React, { useState } from 'react';
import type { PortalMe } from '../types';
import { Icon } from './ui';

const CLE = 'np_guide_c_vu';

export function guideDejaVu(): boolean {
  try {
    return window.localStorage.getItem(CLE) === '1';
  } catch {
    return true;
  }
}

export function Guide({ me, onFini }: { me: PortalMe; onFini: () => void }) {
  const gere = me.role !== 'reseller' || Boolean(me.promoted);
  const pages: { icon: 'cart' | 'users' | 'gear' | 'home'; titre: string; texte: string }[] = [
    { icon: 'home', titre: 'Bienvenue dans le nouveau Netpass', texte: 'Plus simple, plus rapide. Voici les 3 choses à savoir.' },
    { icon: 'cart', titre: 'Vendre en 2 touches', texte: 'Sur l’accueil, touchez un forfait puis « Payer ». Le bouton « Vendre » reste toujours en bas à droite.' },
    gere
      ? { icon: 'users', titre: 'Votre réseau sous la main', texte: 'Cherchez un revendeur par son nom ou son numéro, ajoutez-en un en un geste, voyez qui vend le plus.' }
      : { icon: 'users', titre: 'Vos ventes en un coup d’œil', texte: 'L’accueil montre vos ventes du jour et la courbe de la semaine. Le détail est dans « Ventes ».' },
    { icon: 'gear', titre: 'Tout est rangé dans Compte', texte: 'Bot WhatsApp, argent, prix, annonces et réglages sont classés par groupes. Le mode clair se choisit dans « Apparence ».' },
  ];
  const [i, setI] = useState(0);
  function fini() {
    try {
      window.localStorage.setItem(CLE, '1');
    } catch {
      // sans importance
    }
    onFini();
  }
  const p = pages[i];
  const dernier = i === pages.length - 1;
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-3" role="dialog" aria-modal="true" aria-label="Guide de la nouvelle version">
      <div className="np-guide w-full max-w-md bg-base-100 rounded-box p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <span className="w-14 h-14 rounded-box bg-gradient-to-br from-teal-400 to-[#0f766e] text-white inline-flex items-center justify-center">
            <Icon name={p.icon} size={28} />
          </span>
          <button type="button" onClick={fini} className="min-h-10 px-3 text-sm font-semibold text-base-content/70">
            Passer
          </button>
        </div>
        <div className="flex flex-col gap-2 min-h-[120px]">
          <h2 className="m-0 text-2xl font-bold leading-tight text-base-content">{p.titre}</h2>
          <p className="m-0 text-base text-base-content/75 leading-relaxed">{p.texte}</p>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="flex gap-1.5" aria-label={`Étape ${i + 1} sur ${pages.length}`}>
            {pages.map((_, k) => (
              <span key={k} className={`h-2 rounded-full transition-all ${k === i ? 'w-6 bg-primary' : 'w-2 bg-base-300'}`} />
            ))}
          </span>
          <button type="button" onClick={() => (dernier ? fini() : setI(i + 1))} className="min-h-12 px-6 rounded-field bg-primary text-primary-content font-semibold text-base">
            {dernier ? 'C’est parti' : 'Suivant'}
          </button>
        </div>
      </div>
    </div>
  );
}
