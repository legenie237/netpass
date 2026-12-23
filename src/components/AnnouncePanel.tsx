import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Megaphone, Send, Trash2 } from 'lucide-react';
import type { Lang } from '../types';

interface Sent {
  id: string;
  text: string;
  created_at: number;
  to_vendors: boolean;
  to_network?: boolean;
  recipients: number;
  read: number;
}

// Envoyer un message à tous ses revendeurs (affiché dans leur application)
export function AnnouncePanel({ lang, base, admin = false }: { lang: Lang; base: string; admin?: boolean }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const url = base.replace(/\/resellers$/, '/announcements');
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Sent[] | null>(null);
  const [count, setCount] = useState({ recipients: 0, vendors: 0, network: 0 });
  // 08/12 : envoyer à tout son réseau (tous les niveaux en dessous ; admin = tout le monde)
  const [toNetwork, setToNetwork] = useState(true);
  const [text, setText] = useState('');
  const [toVendors, setToVendors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function load() {
    const d = await fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    setList(d?.announcements || []);
    setCount({ recipients: d?.recipients || 0, vendors: d?.vendors || 0, network: d?.network || 0 });
  }
  useEffect(() => {
    if (open && list === null) load();
  }, [open]);

  async function send() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, to_vendors: admin && toVendors && !toNetwork, to_network: toNetwork }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setMsg({ ok: false, text: d.error || t('Une erreur est survenue.', 'Something went wrong.') });
      else {
        setMsg({ ok: true, text: t(`Message envoyé à ${d.recipients} personne(s).`, `Message sent to ${d.recipients} people.`) });
        setText('');
        load();
      }
    } catch {
      setMsg({ ok: false, text: t('Erreur réseau.', 'Network error.') });
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    await fetch(`${url}/${id}`, { method: 'DELETE' }).catch(() => null);
    load();
  }
  const when = (ts: number) =>
    new Date(ts * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  return (
    <div className="rounded-xl border border-[#137C7C]/50 bg-[#041313]">
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full flex items-center gap-2 px-4 py-3 text-left cursor-pointer">
        <Megaphone className="w-4 h-4 text-[#19C7C8] shrink-0" />
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold">{t('Message à mon réseau', 'Message to my network')}</span>
          <span className="block text-[11px] text-[#9FC0C0]">{t('Il s’affiche dans leur application', 'It shows up in their app')}</span>
        </span>
        {open ? <ChevronUp className="w-4 h-4 text-[#9FC0C0]" /> : <ChevronDown className="w-4 h-4 text-[#9FC0C0]" />}
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-3 border-t border-[#0B3333] pt-3">
          <textarea
            value={text}
            maxLength={1500}
            rows={3}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('Ex : Nouveau forfait Semaine à 2 500 F dès demain !', 'E.g. New weekly plan at 2,500 F from tomorrow!')}
            className="w-full rounded-xl border border-[#0B3333] bg-[#061B1B] px-3 py-2.5 text-sm text-white placeholder:text-[#5E8585] focus:outline-none focus:border-[#137C7C] resize-y"
          />
          {count.network > count.recipients && (
            <div className="flex flex-wrap gap-1.5">
              {([
                [true, t(`Tout mon réseau (${count.network})`, `My whole network (${count.network})`)],
                [false, t(`Mes revendeurs directs (${count.recipients})`, `My direct resellers (${count.recipients})`)],
              ] as [boolean, string][]).map(([v, label]) => (
                <button
                  key={String(v)}
                  type="button"
                  aria-pressed={toNetwork === v}
                  onClick={() => setToNetwork(v)}
                  className={`rounded-xl px-3 py-2 text-xs font-semibold border cursor-pointer ${toNetwork === v ? 'bg-[#137C7C] border-[#137C7C] text-white' : 'border-[#0B3333] text-[#9FC0C0]'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {admin && count.vendors > 0 && !(toNetwork && count.network > count.recipients) && (
            <label className="flex items-center gap-2 text-xs text-[#9FC0C0] cursor-pointer">
              <input type="checkbox" checked={toVendors} onChange={(e) => setToVendors(e.target.checked)} className="accent-[#137C7C]" />
              {t(`Envoyer aussi aux ${count.vendors} vendeur(s)`, `Also send to the ${count.vendors} vendor(s)`)}
            </label>
          )}
          <button
            type="button"
            disabled={busy || text.trim().length < 2}
            onClick={send}
            className="w-full h-10 rounded-xl bg-[#137C7C] hover:bg-[#159595] disabled:opacity-50 text-sm font-bold text-white inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {toNetwork && count.network > count.recipients
              ? t(`Envoyer à tout mon réseau (${count.network})`, `Send to my whole network (${count.network})`)
              : t(`Envoyer à mes ${count.recipients} revendeur(s)`, `Send to my ${count.recipients} reseller(s)`)}
          </button>
          {msg && (
            <p className={`text-xs rounded-lg px-3 py-2 ${msg.ok ? 'bg-[#4ADE80]/10 text-[#7FE8A8]' : 'bg-[#D92D20]/15 text-[#FF8A8A]'}`}>{msg.text}</p>
          )}
          {list && list.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] text-[#5E8585]">{t('Messages envoyés', 'Sent messages')}</div>
              {list.map((a) => (
                <div key={a.id} className="rounded-lg bg-[#061B1B] border border-[#0B3333] p-2.5 flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-xs text-white whitespace-pre-wrap break-words">{a.text}</div>
                    <div className="text-[10px] text-[#5E8585] mt-1">
                      {when(a.created_at)} · {t('lu par', 'read by')} {a.read}/{a.recipients}
                      {a.to_network ? ` · ${t('tout le réseau', 'whole network')}` : a.to_vendors ? ` · ${t('vendeurs inclus', 'vendors included')}` : ''}
                    </div>
                  </div>
                  <button type="button" onClick={() => remove(a.id)} aria-label={t('Supprimer', 'Delete')} className="w-7 h-7 shrink-0 flex items-center justify-center text-[#FF8A8A] cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
