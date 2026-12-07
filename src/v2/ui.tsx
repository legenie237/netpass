// Briques visuelles de la nouvelle interface (clair, turquoise, grands boutons pour le téléphone)
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

export const C = { teal: '#0f766e', tealDark: '#115e59', tealSoft: '#ccfbf1', ink: '#0f172a', muted: '#475569', line: '#e2e8f0', bg: '#f1f5f4' };

type IconName = 'home' | 'cart' | 'list' | 'users' | 'wallet' | 'gear' | 'plus' | 'refresh' | 'back' | 'copy' | 'share' | 'logout' | 'check' | 'x' | 'search' | 'phone' | 'devices' | 'chevron' | 'bell';
const PATHS: Record<IconName, string> = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  cart: 'M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6 M9 20h.01 M17 20h.01',
  list: 'M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M22 21v-2a4 4 0 0 0-3-3.9 M16 3.1a4 4 0 0 1 0 7.8',
  wallet: 'M20 7H5a2 2 0 0 1 0-4h13v4 M3 5v14a2 2 0 0 0 2 2h15V7 M16 14h.01',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  plus: 'M12 5v14 M5 12h14',
  refresh: 'M21 12a9 9 0 1 1-2.6-6.4L21 8 M21 3v5h-5',
  back: 'M15 18l-6-6 6-6',
  copy: 'M9 9h11v11H9z M5 15H4V4h11v1',
  share: 'M4 12v8h16v-8 M12 3v13 M7 8l5-5 5 5',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9',
  check: 'M20 6 9 17l-5-5',
  x: 'M18 6 6 18 M6 6l12 12',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16 M21 21l-4.3-4.3',
  phone: 'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z M11 18h2',
  devices: 'M4 6h12v9H4z M2 19h16 M18 9h4v10h-4z',
  chevron: 'M9 18l6-6-6-6',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9 M13.7 21a2 2 0 0 1-3.4 0',
};
export function Icon({ name, size = 22, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      {PATHS[name].split(' M').map((d, i) => (
        <path key={i} d={i ? 'M' + d : d} />
      ))}
    </svg>
  );
}

export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`bg-white rounded-2xl border border-slate-200 ${className}`}>{children}</div>;
}

export function Button({
  children,
  onClick,
  kind = 'primary',
  disabled,
  type = 'button',
  className = '',
  loading,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
  loading?: boolean;
}) {
  const k = {
    primary: 'bg-[#0f766e] text-white hover:bg-[#115e59] disabled:bg-slate-300',
    secondary: 'bg-white text-slate-900 border border-slate-300 hover:bg-slate-50 disabled:text-slate-400',
    danger: 'bg-white text-red-700 border border-red-200 hover:bg-red-50',
    ghost: 'bg-transparent text-[#0f766e] hover:bg-teal-50',
  }[kind];
  return (
    <button type={type} onClick={onClick} disabled={disabled || loading} className={`min-h-12 px-4 rounded-xl font-semibold text-[15px] inline-flex items-center justify-center gap-2 transition-colors ${k} ${className}`}>
      {loading ? <Spinner small /> : null}
      {children}
    </button>
  );
}

export function Spinner({ small }: { small?: boolean }) {
  return <span className={`inline-block rounded-full border-2 border-current border-t-transparent animate-spin ${small ? 'w-4 h-4' : 'w-7 h-7 text-[#0f766e]'}`} aria-label="Chargement" />;
}

export function Chip({ children, tone = 'gray' }: { children: React.ReactNode; tone?: 'green' | 'amber' | 'red' | 'gray' | 'teal' }) {
  const t = { green: 'bg-green-100 text-green-800', amber: 'bg-amber-100 text-amber-800', red: 'bg-red-100 text-red-800', gray: 'bg-slate-100 text-slate-700', teal: 'bg-teal-100 text-teal-800' }[tone];
  return <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${t}`}>{children}</span>;
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold text-slate-700">{label}</span>
      {children}
      {hint ? <span className="text-[12px] text-slate-500">{hint}</span> : null}
    </label>
  );
}
export const inputCls = 'h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-[16px] text-slate-900 outline-none focus:border-[#0f766e] focus:ring-2 focus:ring-teal-100';

export function Alert({ children, tone = 'red' }: { children: React.ReactNode; tone?: 'red' | 'green' | 'amber' | 'teal' }) {
  const t = { red: 'bg-red-50 text-red-800 border-red-200', green: 'bg-green-50 text-green-800 border-green-200', amber: 'bg-amber-50 text-amber-900 border-amber-200', teal: 'bg-teal-50 text-teal-900 border-teal-200' }[tone];
  return <div role={tone === 'red' ? 'alert' : 'status'} className={`rounded-xl border px-3.5 py-2.5 text-[14px] ${t}`}>{children}</div>;
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Fermer" className="absolute inset-0 bg-slate-900/45" onClick={onClose} />
      <div className="relative w-full sm:max-w-md lg:max-w-xl max-h-[92vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl p-5 pb-8 lg:p-7 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="m-0 text-[20px] font-bold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="w-11 h-11 -mr-2 rounded-full inline-flex items-center justify-center text-slate-500 hover:bg-slate-100">
            <Icon name="x" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Empty({ title, text }: { title: string; text?: string }) {
  return (
    <div className="text-center py-10 px-4 text-slate-500">
      <p className="m-0 font-semibold text-slate-700">{title}</p>
      {text ? <p className="m-0 mt-1 text-[14px]">{text}</p> : null}
    </div>
  );
}

export function Segments<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string }[] }) {
  return (
    <div className="flex gap-1 bg-slate-200 rounded-xl p-1" role="tablist">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          role="tab"
          aria-selected={value === it.id}
          onClick={() => onChange(it.id)}
          className={`flex-1 min-h-10 rounded-lg text-[13px] font-semibold ${value === it.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

export function statutVente(status: string, code?: string | null): { label: string; tone: 'green' | 'amber' | 'red' | 'gray' } {
  if (status === 'succeeded') return code ? { label: 'Code livré', tone: 'green' } : { label: 'Code en attente', tone: 'amber' };
  if (status === 'pending') return { label: 'Paiement en cours', tone: 'amber' };
  if (status === 'refunded') return { label: 'Remboursé', tone: 'gray' };
  return { label: 'Échouée', tone: 'red' };
}
