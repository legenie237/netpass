// Briques visuelles de la nouvelle interface (clair, turquoise, grands boutons pour le téléphone)
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

export const C = { teal: '#0f766e', tealDark: '#115e59', tealSoft: '#ccfbf1', ink: '#0f172a', muted: '#475569', line: '#e2e8f0', bg: '#f1f5f4' };

type IconName = 'home' | 'cart' | 'list' | 'users' | 'wallet' | 'gear' | 'plus' | 'refresh' | 'back' | 'copy' | 'share' | 'logout' | 'check' | 'x' | 'search' | 'phone' | 'devices' | 'chevron' | 'bell' | 'key' | 'lock' | 'chat' | 'megaphone' | 'tag' | 'percent';
const PATHS: Record<IconName, string> = {
  key: 'M15.5 7.5l3 3L22 7l-3-3 M21 2l-9.6 9.6 M7.5 21a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11',
  lock: 'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z M7 11V7a5 5 0 0 1 10 0v4',
  chat: 'M7.9 20A9 9 0 1 0 4 16.1L2 22z',
  megaphone: 'M3 11l18-5v12L3 14z M11.6 16.8a3 3 0 1 1-5.8-1.6',
  tag: 'M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z M7.5 7.5h.01',
  percent: 'M19 5L5 19 M6.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5 M17.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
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
  return <div className={`bg-base-100 rounded-box border border-base-300 ${className}`}>{children}</div>;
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
  const k = { primary: 'btn-primary', secondary: 'bg-base-100 border-base-content/20', danger: 'btn-error btn-outline', ghost: 'btn-ghost text-primary' }[kind];
  return (
    <button type={type} onClick={onClick} disabled={disabled || loading} className={`btn h-auto min-h-12 px-4 text-base ${k} ${className}`}>
      {loading ? <Spinner small /> : null}
      {children}
    </button>
  );
}

export function Spinner({ small }: { small?: boolean }) {
  return <span className={`loading loading-spinner ${small ? 'loading-xs' : 'loading-lg text-primary'}`} aria-label="Chargement" />;
}

export function Chip({ children, tone = 'gray' }: { children: React.ReactNode; tone?: 'green' | 'amber' | 'red' | 'gray' | 'teal' }) {
  const t = { green: 'badge-success', amber: 'badge-warning', red: 'badge-error', gray: 'badge-ghost', teal: 'badge-primary' }[tone];
  return <span className={`badge badge-sm font-semibold whitespace-nowrap ${tone === 'gray' ? '' : 'badge-soft'} ${t}`}>{children}</span>;
}

/** État en une ligne : un point de couleur et le mot, plus discret qu'une pastille répétée sur chaque ligne */
export function Etat({ children, tone = 'gray' }: { children: React.ReactNode; tone?: 'green' | 'amber' | 'red' | 'gray' }) {
  const t = { green: 'status-success', amber: 'status-warning', red: 'status-error', gray: 'status-neutral' }[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs whitespace-nowrap ${tone === 'red' ? 'text-error' : tone === 'amber' ? 'text-warning' : 'text-base-content/70'}`}>
      <span className={`status ${t}`} aria-hidden="true" />
      {children}
    </span>
  );
}

export function Field({ label, children, hint, grand }: { label: string; children: React.ReactNode; hint?: string; grand?: boolean }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className={grand ? 'text-lg font-bold pb-1' : 'text-sm font-semibold text-base-content/85'}>{label}</span>
      {children}
      {hint ? <span className="text-xs text-base-content/70">{hint}</span> : null}
    </label>
  );
}
export const inputCls = 'input h-12 w-full text-base focus:border-primary focus:outline-primary';

export function Alert({ children, tone = 'red' }: { children: React.ReactNode; tone?: 'red' | 'green' | 'amber' | 'teal' }) {
  const t = { red: 'alert-error', green: 'alert-success', amber: 'alert-warning', teal: 'alert-info' }[tone];
  return <div role={tone === 'red' ? 'alert' : 'status'} className={`alert alert-soft px-4 py-3 text-sm ${t}`}><span>{children}</span></div>;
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
    <div className="np-police fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Fermer" className="absolute inset-0 bg-black/55" onClick={onClose} />
      <div className="relative w-full sm:max-w-md lg:max-w-xl max-h-[92vh] overflow-y-auto bg-base-100 text-base-content rounded-t-3xl sm:rounded-box p-5 pb-8 lg:p-7 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="m-0 text-xl font-bold text-base-content">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="w-11 h-11 -mr-2 rounded-full inline-flex items-center justify-center text-base-content/70 hover:bg-base-200">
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
    <div className="text-center py-10 px-4 text-base-content/70">
      <p className="m-0 font-semibold text-base-content/85">{title}</p>
      {text ? <p className="m-0 mt-1 text-sm">{text}</p> : null}
    </div>
  );
}

export function Segments<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string }[] }) {
  return (
    <div className="tabs tabs-box flex-nowrap w-full bg-base-300/60" role="tablist">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          role="tab"
          aria-selected={value === it.id}
          onClick={() => onChange(it.id)}
          className={`tab flex-1 h-auto min-h-10 px-2 text-sm font-semibold leading-tight ${value === it.id ? 'tab-active bg-base-content! text-base-100!' : 'text-base-content/75'}`}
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
