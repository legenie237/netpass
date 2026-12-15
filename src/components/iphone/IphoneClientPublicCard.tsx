import React, { useEffect, useState } from 'react';
import { Globe, RefreshCw, Smartphone } from 'lucide-react';
import type { Lang } from '../../types';
import { IphoneUsageMeter } from './IphoneUsageMeter';

interface PublicCardPayload {
  display_name: string;
  quota_gb: number;
  used_gb: number;
  used_mb: number;
  remaining_gb: number;
  usage_pct: number;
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

export function IphoneClientPublicCard({ token, lang, onToggleLang }: Props) {
  const t = (fr: string, en: string) => (lang === 'fr' ? fr : en);
  const [card, setCard] = useState<PublicCardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        throw new Error(json?.error || t('Lien de consommation introuvable.', 'Usage link not found.'));
      }
      setCard(json.card as PublicCardPayload);
    } catch (err: any) {
      setError(err?.message || t('Impossible de charger votre consommation.', 'Unable to load your usage.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    void loadCard(false);
  }, [token]);

  return (
    <div className="np-module min-h-screen bg-[#F7F7F8] text-[#0A0A0A] flex flex-col">
      <header className="bg-white border-b border-neutral-200 px-4 sm:px-6 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-white border border-neutral-300 text-[#0A0A0A] flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold truncate">{t('Ma consommation internet', 'My data usage')}</div>
            <div className="text-[11px] text-neutral-500 truncate">{t('Suivi de consommation', 'Usage tracking')}</div>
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

      <main className="flex-1 w-full max-w-lg mx-auto px-4 py-6 sm:py-8">
        {loading ? (
          <div className="border border-neutral-200 rounded-lg bg-white p-10 flex flex-col items-center gap-3 text-neutral-500">
            <div className="w-6 h-6 rounded-full border-2 border-neutral-200 border-t-[#0A0A0A] animate-spin" />
            <p className="text-xs">{t('Chargement de votre consommation…', 'Loading your usage…')}</p>
          </div>
        ) : error || !card ? (
          <div className="border border-neutral-200 rounded-lg bg-white p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-[#DC2626]">{error || t('Lien invalide.', 'Invalid link.')}</p>
            <button
              type="button"
              onClick={() => void loadCard(true)}
              className="h-9 px-4 rounded-lg border border-neutral-300 bg-white text-[#0A0A0A] text-xs font-semibold cursor-pointer"
            >
              {t('Réessayer', 'Retry')}
            </button>
          </div>
        ) : (
          <section className="border border-neutral-200 rounded-lg bg-white p-5 space-y-4">
            <h1 className="text-base font-bold text-[#0A0A0A] truncate">{card.display_name}</h1>
            <IphoneUsageMeter
              label={t('Votre consommation internet', 'Your data usage')}
              usedLabel={formatUsage(card.used_gb, card.used_mb)}
              quotaLabel={formatGb(card.quota_gb)}
              percent={card.usage_pct}
              remainingLabel={t('Il vous reste', 'Remaining')}
              remainingValue={formatGb(card.remaining_gb)}
              warningLabel={t('À surveiller', 'Monitor usage')}
              criticalLabel={t('Presque épuisé', 'Almost used')}
              prominent
            />
          </section>
        )}
      </main>
    </div>
  );
}
