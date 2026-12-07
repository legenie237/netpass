import React, { useState } from 'react';
import { Check, Eye, EyeOff, KeyRound, Loader2, UserRound, X } from 'lucide-react';
import type { Lang } from '../types';

interface AccountSettingsModalProps {
  lang: Lang;
  login: string;
  currentName: string;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}

type Feedback = { kind: 'ok' | 'error'; text: string } | null;

export function AccountSettingsModal({ lang, login, currentName, onClose, onChanged }: AccountSettingsModalProps) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);

  const [name, setName] = useState(currentName || '');
  const [savingName, setSavingName] = useState(false);
  const [nameMsg, setNameMsg] = useState<Feedback>(null);

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<Feedback>(null);

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setNameMsg(null);
    const clean = name.replace(/\s+/g, ' ').trim();
    if (clean.length < 2 || clean.length > 60) {
      setNameMsg({ kind: 'error', text: t('Le nom doit faire entre 2 et 60 caractères.', 'Name must be 2 to 60 characters.') });
      return;
    }
    setSavingName(true);
    try {
      const r = await fetch('/api/v1/account/name', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: clean }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || t('Échec de l’enregistrement.', 'Could not save.'));
      setName(d.name || clean);
      setNameMsg({ kind: 'ok', text: t('Nom enregistré.', 'Name saved.') });
      await onChanged();
    } catch (err: any) {
      setNameMsg({ kind: 'error', text: err?.message || t('Erreur réseau.', 'Network error.') });
    } finally {
      setSavingName(false);
    }
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    if (!currentPw) {
      setPwMsg({ kind: 'error', text: t('Tapez votre mot de passe actuel.', 'Enter your current password.') });
      return;
    }
    if (newPw.length < 8) {
      setPwMsg({ kind: 'error', text: t('Le nouveau mot de passe doit faire au moins 8 caractères.', 'New password must be at least 8 characters.') });
      return;
    }
    if (newPw !== confirmPw) {
      setPwMsg({ kind: 'error', text: t('Les deux nouveaux mots de passe ne sont pas identiques.', 'The two new passwords do not match.') });
      return;
    }
    setSavingPw(true);
    try {
      const r = await fetch('/api/v1/account/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ current_password: currentPw, new_password: newPw }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || t('Échec du changement.', 'Could not change password.'));
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      setPwMsg({
        kind: 'ok',
        text: t(
          'Mot de passe changé. Vos autres appareils ont été déconnectés.',
          'Password changed. Your other devices were signed out.'
        ),
      });
    } catch (err: any) {
      setPwMsg({ kind: 'error', text: err?.message || t('Erreur réseau.', 'Network error.') });
    } finally {
      setSavingPw(false);
    }
  }

  const input =
    'w-full h-11 px-3 rounded-xl bg-[#041313] border border-[#0B3333] focus:border-[#159595] outline-none text-sm text-white placeholder:text-[#567777]';

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#020D0D]/85 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[440px] max-h-[92dvh] overflow-y-auto bg-[#061B1B] border border-[#137C7C]/50 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-5 text-white"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold">{t('Mon compte', 'My account')}</h3>
            <p className="text-xs text-[#9FC0C0] mt-0.5">
              {t('Identifiant', 'Login')} : <span className="font-mono text-[#19C7C8]">{login}</span>{' '}
              <span className="text-[#567777]">({t('ne change pas', 'cannot change')})</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Fermer', 'Close')}
            className="w-9 h-9 shrink-0 rounded-xl border border-[#0B3333] flex items-center justify-center text-[#9FC0C0] hover:bg-[#041313] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={saveName} className="rounded-2xl border border-[#0B3333] bg-[#041313]/60 p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <UserRound className="w-4 h-4 text-[#19C7C8]" />
            {t('Nom affiché', 'Display name')}
          </div>
          <input
            className={input}
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('Votre nom ou celui de votre boutique', 'Your name or shop name')}
          />
          {nameMsg && <Msg fb={nameMsg} />}
          <button
            type="submit"
            disabled={savingName}
            className="w-full h-11 rounded-xl bg-[#137C7C] hover:bg-[#159595] disabled:opacity-60 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {savingName ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            {t('Enregistrer le nom', 'Save name')}
          </button>
        </form>

        <form onSubmit={savePassword} className="rounded-2xl border border-[#0B3333] bg-[#041313]/60 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <KeyRound className="w-4 h-4 text-[#19C7C8]" />
              {t('Changer mon mot de passe', 'Change my password')}
            </div>
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="text-[11px] text-[#9FC0C0] inline-flex items-center gap-1 cursor-pointer"
            >
              {showPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showPw ? t('Masquer', 'Hide') : t('Afficher', 'Show')}
            </button>
          </div>
          <input
            className={input}
            type={showPw ? 'text' : 'password'}
            autoComplete="current-password"
            value={currentPw}
            onChange={(e) => setCurrentPw(e.target.value)}
            placeholder={t('Mot de passe actuel', 'Current password')}
          />
          <input
            className={input}
            type={showPw ? 'text' : 'password'}
            autoComplete="new-password"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            placeholder={t('Nouveau mot de passe (8 min.)', 'New password (8+ chars)')}
          />
          <input
            className={input}
            type={showPw ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirmPw}
            onChange={(e) => setConfirmPw(e.target.value)}
            placeholder={t('Retapez le nouveau mot de passe', 'Repeat new password')}
          />
          {pwMsg && <Msg fb={pwMsg} />}
          <button
            type="submit"
            disabled={savingPw}
            className="w-full h-11 rounded-xl bg-[#137C7C] hover:bg-[#159595] disabled:opacity-60 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {savingPw ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
            {t('Changer le mot de passe', 'Change password')}
          </button>
          <p className="text-[11px] text-[#567777]">
            {t(
              'Après le changement, vos autres appareils seront déconnectés. Cet appareil reste connecté.',
              'After the change, your other devices are signed out. This device stays signed in.'
            )}
          </p>
        </form>
      </div>
    </div>
  );
}

function Msg({ fb }: { fb: { kind: 'ok' | 'error'; text: string } }) {
  return (
    <div
      className={`text-xs rounded-lg px-3 py-2 ${
        fb.kind === 'ok' ? 'bg-[#4ADE80]/10 text-[#7FE8A8]' : 'bg-[#D92D20]/15 text-[#FF8A8A]'
      }`}
    >
      {fb.text}
    </div>
  );
}
