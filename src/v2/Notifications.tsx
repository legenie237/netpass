// Notifications du site : cloche dans l'en-tête, liste, et alertes du téléphone quand le site est ouvert
import React, { useEffect, useRef, useState } from 'react';
import { api, heure } from './api';
import { Button, Empty, Icon, Sheet } from './ui';

interface Notif {
  id: string;
  at: number;
  kind: 'vente' | 'retrait' | 'reseau' | 'annonce' | 'alerte';
  title: string;
  text: string;
  tab?: string;
}

const lire = (k: string): string[] => {
  try {
    return JSON.parse(localStorage.getItem(k) || '[]');
  } catch {
    return [];
  }
};
const ecrire = (k: string, v: string[]) => {
  try {
    localStorage.setItem(k, JSON.stringify(v.slice(-300)));
  } catch {}
};
const peutAlerter = () => typeof window !== 'undefined' && 'Notification' in window;

const COULEUR: Record<Notif['kind'], string> = {
  vente: 'bg-success/15 text-success',
  retrait: 'bg-warning/15 text-warning',
  reseau: 'bg-primary/15 text-primary',
  annonce: 'bg-base-200 text-base-content/85',
  alerte: 'bg-error/15 text-error',
};

export function Cloche({ login, go }: { login: string; go: (t: string) => void }) {
  const cleVu = `np_notif_vu_${login}`;
  const cleAlerte = `np_notif_alerte_${login}`;
  const [liste, setListe] = useState<Notif[]>([]);
  const [vus, setVus] = useState<string[]>(() => lire(cleVu));
  const [ouvert, setOuvert] = useState(false);
  const [permission, setPermission] = useState<string>(peutAlerter() ? Notification.permission : 'unsupported');
  const premier = useRef(true);

  async function charger() {
    try {
      const r = await api<{ notifications: Notif[] }>('/api/v1/notifications');
      setListe(r.notifications);
      const deja = new Set(lire(cleAlerte));
      const nouvelles = r.notifications.filter((n) => !deja.has(n.id));
      // Au premier chargement : pas d'alerte pour l'ancien, seulement pour ce qui arrive ensuite
      if (!premier.current && peutAlerter() && Notification.permission === 'granted') {
        for (const n of nouvelles.slice(0, 3)) {
          try {
            new Notification(n.title, { body: n.text, icon: '/netpass-192.png', tag: n.id });
          } catch {}
        }
      }
      premier.current = false;
      ecrire(cleAlerte, [...deja, ...nouvelles.map((n) => n.id)]);
    } catch {
      // réseau : on réessaie au prochain tour
    }
  }
  useEffect(() => {
    charger();
    const t = setInterval(charger, 60000);
    const f = () => document.visibilityState === 'visible' && charger();
    document.addEventListener('visibilitychange', f);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', f);
    };
  }, []);

  const nonLues = liste.filter((n) => !vus.includes(n.id)).length;
  function toutLu() {
    const v = [...new Set([...vus, ...liste.map((n) => n.id)])];
    setVus(v);
    ecrire(cleVu, v);
  }
  async function activer() {
    if (!peutAlerter()) return;
    const p = await Notification.requestPermission();
    setPermission(p);
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setOuvert(true)}
        aria-label={nonLues ? `Notifications, ${nonLues} nouvelles` : 'Notifications'}
        className="relative w-11 h-11 rounded-full inline-flex items-center justify-center text-base-content/85 hover:bg-base-200"
      >
        <Icon name="bell" size={22} />
        {nonLues ? (
          <span className="absolute top-1 right-1 min-w-5 h-5 px-1 rounded-full bg-error text-error-content text-xs font-bold inline-flex items-center justify-center">{nonLues > 9 ? '9+' : nonLues}</span>
        ) : null}
      </button>
      <Sheet
        open={ouvert}
        onClose={() => {
          setOuvert(false);
          toutLu();
        }}
        title="Notifications"
      >
        {permission === 'default' ? (
          <div className="rounded-box bg-primary/10 border border-primary/30 p-3 flex flex-col gap-2">
            <b className="text-sm">Recevoir les alertes sur ce téléphone</b>
            <span className="text-sm text-base-content/75">Une alerte s’affiche dès qu’il se passe quelque chose, tant que Netpass est ouvert (même en arrière-plan).</span>
            <Button onClick={activer}>Activer les alertes</Button>
          </div>
        ) : permission === 'denied' ? (
          <p className="m-0 text-xs text-base-content/70">Les alertes sont bloquées pour ce site dans les réglages du navigateur.</p>
        ) : null}
        {liste.length === 0 ? (
          <Empty title="Rien de nouveau" text="Les ventes de votre réseau, les retraits et les annonces s’afficheront ici." />
        ) : (
          <div className="flex flex-col">
            {liste.map((n) => {
              const neuf = !vus.includes(n.id);
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    setOuvert(false);
                    toutLu();
                    if (n.tab) go(n.tab);
                  }}
                  className="text-left flex items-start gap-3 py-3 border-t border-base-300 first:border-t-0"
                >
                  <span className={`w-9 h-9 shrink-0 rounded-full inline-flex items-center justify-center ${COULEUR[n.kind]}`}>
                    <Icon name={n.kind === 'vente' ? 'cart' : n.kind === 'retrait' ? 'wallet' : n.kind === 'reseau' ? 'users' : 'bell'} size={17} />
                  </span>
                  <span className="flex flex-col min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <b className="text-sm">{n.title}</b>
                      <span className="text-xs text-base-content/70 shrink-0">{heure(n.at)}</span>
                    </span>
                    <span className="text-sm text-base-content/75">{n.text}</span>
                  </span>
                  {neuf ? <span className="w-2.5 h-2.5 mt-2 rounded-full bg-primary shrink-0" aria-label="nouveau" /> : null}
                </button>
              );
            })}
          </div>
        )}
      </Sheet>
    </>
  );
}
