import React, { useEffect, useState } from 'react';
import { KeyRound, Lock, RefreshCw, Trash2, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { Lang } from '../types';

type KeyCheck = 'ok' | 'ip_not_allowed' | 'suspended' | 'rejected' | 'unverified';
interface KeyState {
  configured: boolean;
  last4?: string;
  mode?: 'live' | 'test';
  added_at?: number;
  check?: KeyCheck;
  checked_at?: number;
  vault_ready?: boolean;
}

const input =
  'w-full rounded-xl border border-[#0B3333] bg-[#041313] px-3 py-2.5 text-sm text-white placeholder:text-[#5E8585] focus:outline-none focus:border-[#137C7C]';
const btn =
  'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50';

export function VendorApiKeyCard({ lang, onChanged }: { lang: Lang; onChanged?: () => void }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [state, setState] = useState<KeyState | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    const r = await fetch('/api/v1/vendor/api-key').catch(() => null);
    if (r?.ok) setState(await r.json());
  }
  useEffect(() => {
    load();
  }, []);

  function resetForm() {
    setApiKey('');
    setPassword('');
    setEditing(false);
    setConfirmDelete(false);
  }

  async function call(method: 'PUT' | 'DELETE' | 'POST', url: string, body?: object) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(data.error || t('Une erreur est survenue.', 'Something went wrong.'));
        return null;
      }
      setState(data);
      if (method !== 'POST') onChanged?.();
      return data;
    } catch {
      setError(t('Connexion impossible. Réessayez.', 'Connection failed. Try again.'));
      return null;
    } finally {
      setBusy(false);
      setPassword('');
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const data = await call('PUT', '/api/v1/vendor/api-key', { api_key: apiKey.trim(), password });
    if (data) {
      resetForm();
      setNotice(t('Clé enregistrée et chiffrée.', 'Key saved and encrypted.'));
    }
  }

  async function remove(e: React.FormEvent) {
    e.preventDefault();
    const data = await call('DELETE', '/api/v1/vendor/api-key', { password });
    if (data) {
      resetForm();
      setNotice(t('Clé supprimée.', 'Key removed.'));
    }
  }

  async function recheck() {
    const data = await call('POST', '/api/v1/vendor/api-key/check');
    if (data) setNotice(t('Vérification faite.', 'Check done.'));
  }

  const checkText: Record<KeyCheck, string> = {
    ok: t('Clé acceptée par le fournisseur.', 'Key accepted by the provider.'),
    ip_not_allowed: t(
      "Clé enregistrée, mais l'adresse IP du serveur Netpass n'est pas autorisée. Ajoutez-la dans les adresses IP autorisées de votre espace API, puis cliquez sur « Revérifier ».",
      "Key saved, but the Netpass server IP is not allowed. Add it to the allowed IP addresses in your API area, then click “Check again”."
    ),
    suspended: t('Le fournisseur indique que ce compte est suspendu ou désactivé.', 'The provider says this account is suspended or disabled.'),
    rejected: t('Le fournisseur refuse maintenant cette clé. Enregistrez une nouvelle clé.', 'The provider now rejects this key. Save a new key.'),
    unverified: t(
      "Clé enregistrée, mais le fournisseur n'a pas pu être joint pour la vérifier. Cliquez sur « Revérifier » plus tard.",
      'Key saved, but the provider could not be reached to check it. Click “Check again” later.'
    ),
  };
  const good = state?.check === 'ok';

  return (
    <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-4">
      <div className="flex items-center gap-2 font-semibold">
        <KeyRound className="w-5 h-5 text-[#159595]" />
        {t('Votre clé de vente (clé API)', 'Your sales API key')}
      </div>

      {!state ? (
        <div className="h-5 w-40 rounded bg-[#0B3333] animate-pulse" />
      ) : state.vault_ready === false && !state.configured ? (
        <p className="text-sm text-[#F2C27B]">
          {t(
            "Le coffre des clés n'est pas encore activé sur le serveur. Prévenez l'administrateur.",
            'The key vault is not enabled on the server yet. Tell the administrator.'
          )}
        </p>
      ) : state.configured ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-base tracking-wider">
              gk_{state.mode}_••••••••{state.last4}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                state.mode === 'live' ? 'bg-[#137C7C] text-white' : 'bg-[#0B3333] text-[#9FC0C0]'
              }`}
            >
              {state.mode === 'live' ? t('Production', 'Live') : t('Test', 'Test')}
            </span>
          </div>
          <p className={`flex items-start gap-2 text-sm ${good ? 'text-[#7FD8C8]' : 'text-[#F2C27B]'}`}>
            {good ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> : <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />}
            <span>{state.check ? checkText[state.check] : ''}</span>
          </p>
          <p className="text-xs text-[#9FC0C0]">
            {t(
              'Pour votre sécurité, la clé complète ne sera plus jamais affichée, ni à vous ni à l’administrateur.',
              'For your security, the full key will never be shown again, neither to you nor to the administrator.'
            )}
          </p>
          {!editing && !confirmDelete && (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={recheck} className={`${btn} border border-[#0B3333] text-[#9FC0C0] hover:bg-[#0B3333]`}>
                <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
                {t('Revérifier', 'Check again')}
              </button>
              <button type="button" onClick={() => setEditing(true)} className={`${btn} border border-[#0B3333] text-[#9FC0C0] hover:bg-[#0B3333]`}>
                <KeyRound className="w-4 h-4" />
                {t('Remplacer la clé', 'Replace key')}
              </button>
              <button type="button" onClick={() => setConfirmDelete(true)} className={`${btn} border border-[#5A1E1E] text-[#F19A9A] hover:bg-[#2A1010]`}>
                <Trash2 className="w-4 h-4" />
                {t('Supprimer', 'Remove')}
              </button>
            </div>
          )}
        </div>
      ) : (
        <p className="text-sm text-[#9FC0C0]">
          {t(
            'Collez ici la clé API de votre propre compte fournisseur. Elle est chiffrée dès son arrivée et ne sera plus jamais affichée, ni à vous ni à l’administrateur.',
            'Paste the API key of your own provider account here. It is encrypted on arrival and never shown again, neither to you nor to the administrator.'
          )}
        </p>
      )}

      {state && (editing || (!state.configured && state.vault_ready !== false)) && (
        <form onSubmit={save} className="space-y-3" autoComplete="off">
          <input
            className={`${input} font-mono`}
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="gk_test_… / gk_live_…"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            aria-label={t('Clé API', 'API key')}
          />
          <input
            className={input}
            type="password"
            autoComplete="current-password"
            placeholder={t('Votre mot de passe Netpass', 'Your Netpass password')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-label={t('Mot de passe', 'Password')}
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !apiKey.trim() || !password} className={`${btn} bg-[#137C7C] text-white hover:bg-[#159595]`}>
              <Lock className="w-4 h-4" />
              {busy ? t('Vérification…', 'Checking…') : t('Enregistrer la clé', 'Save key')}
            </button>
            {editing && (
              <button type="button" onClick={resetForm} className={`${btn} text-[#9FC0C0] hover:bg-[#0B3333]`}>
                {t('Annuler', 'Cancel')}
              </button>
            )}
          </div>
        </form>
      )}

      {confirmDelete && (
        <form onSubmit={remove} className="space-y-3 rounded-xl border border-[#5A1E1E] bg-[#1A0B0B] p-4">
          <p className="text-sm text-[#F19A9A]">
            {t('Supprimer la clé ? Vous ne pourrez plus vendre tant qu’une nouvelle clé n’est pas enregistrée.', 'Remove the key? You will not be able to sell until a new key is saved.')}
          </p>
          <input
            className={input}
            type="password"
            autoComplete="current-password"
            placeholder={t('Votre mot de passe Netpass', 'Your Netpass password')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !password} className={`${btn} bg-[#9B2C2C] text-white hover:bg-[#B33636]`}>
              <Trash2 className="w-4 h-4" />
              {t('Oui, supprimer', 'Yes, remove')}
            </button>
            <button type="button" onClick={resetForm} className={`${btn} text-[#9FC0C0] hover:bg-[#0B3333]`}>
              {t('Annuler', 'Cancel')}
            </button>
          </div>
        </form>
      )}

      {error && <p className="text-sm text-[#F19A9A]">{error}</p>}
      {notice && !error && <p className="text-sm text-[#7FD8C8]">{notice}</p>}
    </section>
  );
}
