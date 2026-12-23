// Annonces reçues (admin, vendeur ou distributeur), affichées sur l'accueil jusqu'à « J'ai lu »
import React, { useEffect, useState } from 'react';
import { api } from './api';
import { Button, Card } from './ui';

interface Annonce {
  id: string;
  from: string;
  text: string;
  created_at: number;
  read: boolean;
}
const LONG = 220; // au-delà, on replie avec « Lire la suite »
const JOURS = 14; // les vieilles annonces non lues ne reviennent pas
const DEPUIS = Date.UTC(2026, 11, 23) / 1000; // avant le 23/12 l'accueil n'affichait pas les annonces : ne pas ressortir les anciennes

export function AnnoncesRecues({ className = '' }: { className?: string }) {
  const [liste, setListe] = useState<Annonce[]>([]);
  const [ouverte, setOuverte] = useState('');
  useEffect(() => {
    const charger = () =>
      api<{ announcements: Annonce[] }>('/api/v1/account/announcements')
        .then((r) => setListe(r.announcements.filter((a) => !a.read && a.created_at > Math.max(DEPUIS, Date.now() / 1000 - JOURS * 86400))))
        .catch(() => undefined);
    charger();
    const h = setInterval(charger, 5 * 60 * 1000);
    return () => clearInterval(h);
  }, []);
  function lu(id: string) {
    setListe((l) => l.filter((a) => a.id !== id));
    api(`/api/v1/account/announcements/${id}/read`, { method: 'POST' }).catch(() => undefined);
  }
  if (!liste.length) return null;
  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      {liste.slice(0, 3).map((a) => {
        const replie = a.text.length > LONG && ouverte !== a.id;
        return (
          <Card key={a.id} className="px-4 py-3 flex flex-col gap-2">
            <span className="text-[12px] text-slate-500">
              Annonce de {a.from} · {new Date(a.created_at * 1000).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
            </span>
            <p className={`m-0 text-[14px] leading-snug whitespace-pre-wrap break-words ${replie ? 'line-clamp-5' : ''}`}>{a.text}</p>
            {replie ? <Button onClick={() => setOuverte(a.id)}>Lire la suite</Button> : <Button onClick={() => lu(a.id)}>J’ai lu</Button>}
          </Card>
        );
      })}
    </div>
  );
}
