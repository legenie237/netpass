import React, { useEffect, useState } from 'react';
import { Zap, Send, PowerOff, CheckCircle2, Info } from 'lucide-react';
import type { Lang } from '../types';

interface HookState {
  active: boolean;
  url: string | null;
  local_address: boolean;
}

const btn = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50';

export function VendorWebhookCard({ lang, keyConfigured }: { lang: Lang; keyConfigured: boolean }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [state, setState] = useState<HookState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    fetch('/api/v1/vendor/webhook')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setState(d))
      .catch(() => {});
  }, [keyConfigured]);

  async function call(method: 'POST' | 'DELETE', url: string, okText: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fetch(url, { method });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(d.error || t('Une erreur est survenue.', 'Something went wrong.'));
        return;
      }
      if (typeof d.active === 'boolean') setState(d);
      setNotice(okText);
    } catch {
      setError(t('Connexion impossible. Réessayez.', 'Connection failed. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (!keyConfigured || !state) return null;

  return (
    <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-3">
      <div className="flex items-center gap-2 font-semibold">
        <Zap className="w-5 h-5 text-[#159595]" />
        {t('Confirmation instantanée des paiements', 'Instant payment confirmation')}
      </div>
      <p className="text-sm text-[#9FC0C0]">
        {t(
          'Avec le webhook, le fournisseur prévient Netpass dès qu’un client a payé : le code s’affiche tout de suite. Sans webhook, Netpass vérifie lui-même les paiements toutes les quelques secondes.',
          'With the webhook, the provider tells Netpass as soon as a customer has paid, so the code shows immediately. Without it, Netpass checks payments itself every few seconds.'
        )}
      </p>

      {state.active ? (
        <p className="flex items-start gap-2 text-sm text-[#7FD8C8]">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{t('Activé. Chaque message est vérifié avec votre propre secret, gardé chiffré.', 'Enabled. Every message is checked with your own secret, kept encrypted.')}</span>
        </p>
      ) : state.local_address ? (
        <p className="flex items-start gap-2 text-sm text-[#F2C27B]">
          <Info className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            {t(
              'Disponible une fois le site en ligne avec une adresse https publique. En attendant, les paiements sont confirmés par la vérification automatique.',
              'Available once the site is online with a public https address. Until then, payments are confirmed by the automatic check.'
            )}
          </span>
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {!state.active && !state.local_address && (
          <button
            type="button"
            disabled={busy}
            onClick={() => call('POST', '/api/v1/vendor/webhook', t('Webhook activé.', 'Webhook enabled.'))}
            className={`${btn} bg-[#137C7C] text-white hover:bg-[#159595]`}
          >
            <Zap className="w-4 h-4" />
            {t('Activer', 'Enable')}
          </button>
        )}
        {state.active && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => call('POST', '/api/v1/vendor/webhook/test', t('Message de test envoyé.', 'Test message sent.'))}
              className={`${btn} border border-[#0B3333] text-[#9FC0C0] hover:bg-[#0B3333]`}
            >
              <Send className="w-4 h-4" />
              {t('Envoyer un test', 'Send a test')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => call('DELETE', '/api/v1/vendor/webhook', t('Webhook désactivé.', 'Webhook disabled.'))}
              className={`${btn} border border-[#0B3333] text-[#9FC0C0] hover:bg-[#0B3333]`}
            >
              <PowerOff className="w-4 h-4" />
              {t('Désactiver', 'Disable')}
            </button>
          </>
        )}
      </div>
      {error && <p className="text-sm text-[#F19A9A]">{error}</p>}
      {notice && !error && <p className="text-sm text-[#7FD8C8]">{notice}</p>}
    </section>
  );
}
