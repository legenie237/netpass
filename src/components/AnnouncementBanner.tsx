import React, { useEffect, useState } from 'react';
import { Check, Megaphone } from 'lucide-react';
import type { Lang } from '../types';

interface Item {
  id: string;
  from: string;
  text: string;
  created_at: number;
  read: boolean;
}

// Messages reçus de son vendeur (ou de l'admin), affichés jusqu'à « J'ai lu »
export function AnnouncementBanner({ lang }: { lang: Lang }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [items, setItems] = useState<Item[]>([]);

  async function load() {
    const d = await fetch('/api/v1/account/announcements').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    setItems((d?.announcements || []).filter((a: Item) => !a.read));
  }
  useEffect(() => {
    load();
    const h = setInterval(load, 5 * 60 * 1000);
    return () => clearInterval(h);
  }, []);

  async function markRead(id: string) {
    setItems((l) => l.filter((a) => a.id !== id));
    await fetch(`/api/v1/account/announcements/${id}/read`, { method: 'POST' }).catch(() => null);
  }
  if (!items.length) return null;
  const when = (ts: number) =>
    new Date(ts * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  return (
    <div className="space-y-2">
      {items.slice(0, 3).map((a) => (
        <div key={a.id} className="rounded-2xl border border-[#19C7C8]/60 bg-[#0B3333]/60 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs text-[#19C7C8] font-semibold">
            <Megaphone className="w-4 h-4" />
            {t('Message de', 'Message from')} {a.from} · <span className="font-normal text-[#9FC0C0]">{when(a.created_at)}</span>
          </div>
          <div className="text-sm text-white whitespace-pre-wrap break-words">{a.text}</div>
          <button
            type="button"
            onClick={() => markRead(a.id)}
            className="h-8 px-3 rounded-lg bg-[#137C7C] hover:bg-[#159595] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            {t('J’ai lu', 'Got it')}
          </button>
        </div>
      ))}
    </div>
  );
}
