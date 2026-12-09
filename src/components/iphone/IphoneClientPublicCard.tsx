import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  KeyRound,
  Lock,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type { Lang } from '../../types';

interface PublicCardPayload {
  display_name: string;
  template_name: string;
  operator: string;
  description: string;
  username: string;
  password: string;
  quota_gb: number;
  used_gb: number;
  used_mb: number;
  remaining_gb: number;
  usage_pct: number;
  max_login: number;
  online_sessions: number;
  expire_date: string | null;
  days_remaining: number | null;
  is_expired: boolean;
  enabled: boolean;
  status: string;
  npvt_link: string;
  locked_npvt: {
    filename: string;
    size_bytes: number;
    public_download_url: string;
  } | null;
  support_phone: string;
  whatsapp_signature: string;
}

interface Props {
  token: string;
  lang: Lang;
  onToggleLang: () => void;
}

function formatGb(val: number): string {
  const n = Number(val || 0);
  if (Math.abs(n) < 0.01) return '0 Go';
  return `${Number.isInteger(n) ? n : n.toFixed(2).replace(/\.?0+$/, '')} Go`;
}

function formatUsage(usedGb: number, usedMb: number): string {
  if (usedGb < 1 && usedMb > 0) return `${usedMb.toFixed(1).replace(/\.0$/, '')} Mo`;
  return formatGb(usedGb);
}

function formatBytes(bytes: number): string {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} o`;
  return `${(n / 1024).toFixed(1).replace(/\.0$/, '')} Ko`;
}

function formatDate(iso: string | null, lang: Lang): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function IphoneClientPublicCard({ token, lang, onToggleLang }: Props) {
  const t = (fr: string, en: string) => (lang === 'fr' ? fr : en);

  const [card, setCard] = useState<PublicCardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [qrUrl, setQrUrl] = useState('');

  async function loadCard(isRefresh = false) {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/iphone/public/card/${encodeURIComponent(token)}`, {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.card) {
        throw new Error(json?.error || t('Fiche de configuration introuvable.', 'Configuration card not found.'));
      }
      setCard(json.card as PublicCardPayload);
    } catch (err: any) {
      setError(err?.message || t('Impossible de charger cette configuration.', 'Unable to load configuration.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    void loadCard(false);
  }, [token]);

  useEffect(() => {
    let active = true;
    if (!card?.npvt_link) {
      setQrUrl('');
      return;
    }
    QRCode.toDataURL(card.npvt_link, {
      width: 240,
      margin: 2,
      color: { dark: '#0A0A0A', light: '#FFFFFF' },
    })
      .then((u) => {
        if (active) setQrUrl(u);
      })
      .catch(() => {
        if (active) setQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [card?.npvt_link]);

  async function copyField(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      window.setTimeout(() => setCopied((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  const supportDigits = card?.support_phone ? card.support_phone.replace(/[^0-9]/g, '') : '';

  return (
    <div className="np-module min-h-screen bg-[#F7F7F8] text-[#0A0A0A] flex flex-col">
      <header className="bg-white border-b border-neutral-200 px-4 sm:px-6 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#0A0A0A] text-white flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold truncate">{t('Accès iPhone · NPV Tunnel', 'iPhone Access · NPV Tunnel')}</div>
            <div className="text-[11px] text-neutral-500 truncate">{t('Fiche client sécurisée', 'Secure client card')}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadCard(true)}
            disabled={refreshing}
            className="h-8 px-2.5 rounded-md border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{t('Actualiser', 'Refresh')}</span>
          </button>
          <button
            type="button"
            onClick={onToggleLang}
            className="h-8 px-2.5 rounded-md border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{lang.toUpperCase()}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-lg mx-auto px-4 py-6 sm:py-8 space-y-4">
        {loading ? (
          <div className="border border-neutral-200 rounded-lg bg-white p-10 flex flex-col items-center gap-3 text-neutral-500">
            <div className="w-6 h-6 rounded-full border-2 border-neutral-200 border-t-[#0A0A0A] animate-spin" />
            <p className="text-xs">{t('Chargement de votre accès iPhone…', 'Loading your iPhone access…')}</p>
          </div>
        ) : error || !card ? (
          <div className="border border-neutral-200 rounded-lg bg-white p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-[#DC2626]">{error || t('Lien invalide.', 'Invalid link.')}</p>
            <button
              type="button"
              onClick={() => void loadCard(true)}
              className="h-9 px-4 rounded-lg bg-[#0A0A0A] text-white text-xs font-semibold cursor-pointer"
            >
              {t('Réessayer', 'Retry')}
            </button>
          </div>
        ) : (
          <>
            {/* Status & Quota Summary Card */}
            <section className="border border-neutral-200 rounded-lg bg-white p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="text-base font-bold text-[#0A0A0A] truncate">{card.display_name}</h1>
                  <p className="text-xs text-neutral-500 mt-0.5 truncate">
                    {card.template_name}
                    {card.operator ? ` · ${card.operator}` : ''}
                  </p>
                </div>
                <span
                  className={`text-xs font-bold shrink-0 ${
                    card.is_expired ? 'text-[#DC2626]' : card.enabled ? 'text-[#16A34A]' : 'text-[#D97706]'
                  }`}
                >
                  {card.is_expired ? t('Expiré', 'Expired') : card.enabled ? t('Actif', 'Active') : t('Suspendu', 'Suspended')}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="font-semibold text-[#0A0A0A]">
                    {formatUsage(card.used_gb, card.used_mb)} / {formatGb(card.quota_gb)}
                  </span>
                  <span className="text-neutral-500">
                    {t('Reste', 'Left')} {formatGb(card.remaining_gb)} ({Math.max(0, Math.round((100 - card.usage_pct) * 10) / 10)}%)
                  </span>
                </div>
                <div className="h-2 w-full bg-neutral-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      card.usage_pct >= 90 ? 'bg-[#DC2626]' : card.usage_pct >= 75 ? 'bg-[#D97706]' : 'bg-[#0A0A0A]'
                    }`}
                    style={{ width: `${Math.min(100, card.usage_pct)}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-neutral-100 text-xs">
                <div>
                  <div className="text-[11px] text-neutral-500">{t('Expiration', 'Expires')}</div>
                  <div className="font-mono font-semibold tabular-nums mt-0.5">{formatDate(card.expire_date, lang)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-neutral-500">{t('Jours restants', 'Days left')}</div>
                  <div className="font-mono font-semibold tabular-nums mt-0.5">
                    {card.days_remaining === null ? '—' : card.days_remaining < 0 ? '0j' : `${card.days_remaining}j`}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-neutral-500">{t('Appareils', 'Devices')}</div>
                  <div className="font-mono font-semibold tabular-nums mt-0.5">
                    {card.online_sessions}/{card.max_login}
                  </div>
                </div>
              </div>
            </section>

            {/* Step 1: Locked .npvt OR QR / npvt-ssh link */}
            <section className="border border-neutral-200 rounded-lg bg-white p-5 space-y-4">
              <div className="text-xs font-bold text-[#0A0A0A] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                <span>{t('1. Importer la configuration dans NPV Tunnel', '1. Import config into NPV Tunnel')}</span>
              </div>

              {card.locked_npvt && (
                <div className="p-3.5 rounded-lg border border-neutral-200 bg-neutral-50 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold truncate inline-flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      {card.locked_npvt.filename}
                    </span>
                    <span className="text-[11px] text-neutral-500 font-mono shrink-0">
                      {formatBytes(card.locked_npvt.size_bytes)}
                    </span>
                  </div>
                  <a
                    href={card.locked_npvt.public_download_url}
                    download={card.locked_npvt.filename}
                    className="w-full h-10 rounded-lg bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>{t('Télécharger le fichier .npvt', 'Download .npvt file')}</span>
                  </a>
                </div>
              )}

              {qrUrl && card.npvt_link && (
                <div className="flex flex-col items-center gap-2 py-1">
                  <div className="p-2.5 border border-neutral-200 rounded-lg bg-white">
                    <img src={qrUrl} alt="QR NPV Tunnel" className="w-40 h-40 block" />
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyField('npvt_link', card.npvt_link)}
                    className="w-full h-10 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copied === 'npvt_link' ? <Check className="w-4 h-4 text-[#16A34A]" /> : <Copy className="w-4 h-4" />}
                    <span>
                      {copied === 'npvt_link'
                        ? t('Lien npvt-ssh:// copié !', 'npvt-ssh:// link copied!')
                        : t('Copier le lien npvt-ssh://', 'Copy npvt-ssh:// link')}
                    </span>
                  </button>
                </div>
              )}

              {/* Step 2: SSH Credentials */}
              <div className="pt-2 border-t border-neutral-100 space-y-2.5">
                <div className="text-xs font-bold text-[#0A0A0A] flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4" />
                  <span>{t('2. Vos identifiants de connexion SSH', '2. Your SSH credentials')}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-lg border border-neutral-200 bg-neutral-50 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] text-neutral-500">{t('Utilisateur', 'Username')}</div>
                      <div className="font-mono text-xs font-bold truncate mt-0.5">{card.username}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyField('user', card.username)}
                      className="h-8 px-2.5 rounded border border-neutral-300 bg-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copied === 'user' ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copied === 'user' ? t('Copié', 'Copied') : t('Copier', 'Copy')}</span>
                    </button>
                  </div>
                  <div className="p-3 rounded-lg border border-neutral-200 bg-neutral-50 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] text-neutral-500">{t('Mot de passe', 'Password')}</div>
                      <div className="font-mono text-xs font-bold truncate mt-0.5">{card.password}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyField('pass', card.password)}
                      className="h-8 px-2.5 rounded border border-neutral-300 bg-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copied === 'pass' ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copied === 'pass' ? t('Copié', 'Copied') : t('Copier', 'Copy')}</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Step 3: iPhone Setup Instructions */}
            <section className="border border-neutral-200 rounded-lg bg-white p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold text-[#0A0A0A]">{t('Guide rapide sur iPhone', 'Quick iPhone guide')}</h2>
                <a
                  href="https://apps.apple.com/app/npv-tunnel/id1629465476"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-[#0A0A0A] hover:underline inline-flex items-center gap-1"
                >
                  <span>App Store · NPV Tunnel</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <ol className="text-xs text-neutral-600 space-y-1.5 list-decimal list-inside leading-relaxed">
                <li>{t('Installez « NPV Tunnel » depuis l’App Store sur votre iPhone.', 'Install "NPV Tunnel" from the App Store on your iPhone.')}</li>
                <li>
                  {card.locked_npvt
                    ? t(
                        'Téléchargez le fichier .npvt ci-dessus puis ouvrez NPV Tunnel -> Configs -> + -> Import from Files.',
                        'Download the .npvt file above then open NPV Tunnel -> Configs -> + -> Import from Files.'
                      )
                    : t(
                        'Copiez le lien npvt-ssh:// ci-dessus puis ouvrez NPV Tunnel -> Configs -> + -> Import from Clipboard.',
                        'Copy the npvt-ssh:// link above then open NPV Tunnel -> Configs -> + -> Import from Clipboard.'
                      )}
                </li>
                <li>{t('Renseignez votre Utilisateur et Mot de passe SSH puis appuyez sur Connect.', 'Enter your SSH Username and Password then tap Connect.')}</li>
              </ol>

              {card.whatsapp_signature && (
                <p className="text-[11px] text-neutral-500 pt-2 border-t border-neutral-100 whitespace-pre-line">
                  {card.whatsapp_signature}
                </p>
              )}

              {supportDigits && (
                <a
                  href={`https://wa.me/${supportDigits}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-10 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-[#0A0A0A] text-xs font-semibold inline-flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{t('Contacter le support WhatsApp', 'Contact WhatsApp support')}</span>
                </a>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
