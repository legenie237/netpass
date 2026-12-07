import React, { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, LogOut, Plus, RefreshCw, ShieldCheck, Trash2, UserCheck, UserX, X } from 'lucide-react';
import type { Lang, VendorSummary } from '../types';
import { VendorDebtsCard } from './VendorDebtsCard';

interface VendorsAdminPanelProps {
  lang: Lang;
}

function formatDate(unixSec: number | null | undefined, lang: Lang): string {
  if (!unixSec) return lang === 'en' ? 'Never' : 'Jamais';
  return new Date(unixSec * 1000).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function VendorsAdminPanel({ lang }: VendorsAdminPanelProps) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);

  const [vendors, setVendors] = useState<VendorSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [formName, setFormName] = useState('');
  const [formLogin, setFormLogin] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState('');

  const [revealed, setRevealed] = useState<{ login: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/v1/portal/admin/vendors', { headers: { Accept: 'application/json' } });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || t('Impossible de charger les vendeurs.', 'Could not load vendors.'));
      setVendors(j.vendors || []);
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    setBusy('create');
    try {
      const res = await fetch('/api/v1/portal/admin/vendors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ name: formName, login: formLogin, phone: formPhone, notes: formNotes }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || t('Création impossible.', 'Could not create vendor.'));
      setRevealed({ login: j.vendor.login, password: j.generated_password });
      setCopied(false);
      setShowForm(false);
      setFormName('');
      setFormLogin('');
      setFormPhone('');
      setFormNotes('');
      await load();
    } catch (e: any) {
      setFormError(e.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  async function update(login: string, body: Record<string, unknown>) {
    setBusy(login);
    setError('');
    try {
      const res = await fetch(`/api/v1/portal/admin/vendors/${encodeURIComponent(login)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || t('Modification impossible.', 'Update failed.'));
      if (j.generated_password) {
        setRevealed({ login, password: j.generated_password });
        setCopied(false);
      }
      await load();
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  async function logoutAll(login: string) {
    setBusy(login);
    try {
      await fetch(`/api/v1/portal/admin/vendors/${encodeURIComponent(login)}/logout-all`, { method: 'POST' });
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function remove(login: string) {
    setBusy(login);
    setError('');
    try {
      const res = await fetch(`/api/v1/portal/admin/vendors/${encodeURIComponent(login)}`, { method: 'DELETE' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || t('Suppression impossible.', 'Delete failed.'));
      setConfirmDelete(null);
      await load();
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  const inputCls =
    'w-full h-10 px-3 rounded-xl bg-[#041313] border border-[#0B3333] focus:border-[#0D9495] outline-none text-sm text-[#E9F9F8] placeholder:text-[#567777]';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">{t('Vendeurs indépendants', 'Independent vendors')}</h2>
          <p className="text-xs text-[#9FC0C0] mt-1 max-w-[560px] leading-relaxed">
            {t(
              'Chaque vendeur vend avec sa propre clé API, qu’il ajoute lui-même. Vous ne voyez jamais sa clé ni le détail de ses ventes.',
              'Each vendor sells with their own API key, which they add themselves. You never see their key or their sales details.'
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="h-10 px-3 rounded-xl bg-[#061B1B] border border-[#052F2F] text-[#9FC0C0] hover:text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            {t('Actualiser', 'Refresh')}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowForm((v) => !v);
              setFormError('');
            }}
            className="h-10 px-4 rounded-xl bg-[#137C7C] hover:brightness-105 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t('Nouveau vendeur', 'New vendor')}
          </button>
        </div>
      </div>

      <VendorDebtsCard lang={lang} />

      {revealed && (
        <div className="p-4 rounded-2xl bg-[#237C5D]/15 border border-[#4ADE80]/30 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="text-sm font-bold text-[#BCECD6]">
              {t('Accès du vendeur à transmettre (affiché une seule fois)', 'Vendor access to share (shown once)')}
            </div>
            <button type="button" onClick={() => setRevealed(null)} className="text-[#9FC0C0] hover:text-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-3 rounded-xl bg-[#041313] border border-[#0B3333] font-mono text-xs sm:text-sm space-y-1">
            <div>
              {t('Adresse', 'Address')} : <span className="text-[#5FE0E0]">{window.location.origin}</span>
            </div>
            <div>
              {t('Identifiant', 'Login')} : <span className="text-white font-bold">{revealed.login}</span>
            </div>
            <div>
              {t('Mot de passe provisoire', 'Temporary password')} :{' '}
              <span className="text-[#4ADE80] font-bold select-all">{revealed.password}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(
                `Accès vendeur Netpass\nAdresse : ${window.location.origin}\nIdentifiant : ${revealed.login}\nMot de passe : ${revealed.password}`
              );
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="px-4 py-2 rounded-xl bg-[#4ADE80] text-[#0C0A14] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? t('Copié', 'Copied') : t('Copier les accès', 'Copy access')}
          </button>
        </div>
      )}

      {showForm && (
        <form onSubmit={handleCreate} className="p-4 rounded-2xl bg-[#061B1B] border border-[#052F2F] space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="space-y-1.5 text-xs font-semibold text-[#9FC0C0]">
              <span>{t('Nom du vendeur', 'Vendor name')}</span>
              <input className={inputCls} value={formName} onChange={(e) => setFormName(e.target.value)} placeholder="Alice Wifi" />
            </label>
            <label className="space-y-1.5 text-xs font-semibold text-[#9FC0C0]">
              <span>{t('Identifiant de connexion', 'Login')}</span>
              <input
                className={inputCls}
                value={formLogin}
                onChange={(e) => setFormLogin(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                placeholder="alice"
                required
              />
            </label>
            <label className="space-y-1.5 text-xs font-semibold text-[#9FC0C0]">
              <span>{t('Téléphone (facultatif)', 'Phone (optional)')}</span>
              <input className={inputCls} value={formPhone} onChange={(e) => setFormPhone(e.target.value)} placeholder="6XXXXXXXX" />
            </label>
            <label className="space-y-1.5 text-xs font-semibold text-[#9FC0C0]">
              <span>{t('Note (facultatif)', 'Note (optional)')}</span>
              <input className={inputCls} value={formNotes} onChange={(e) => setFormNotes(e.target.value)} />
            </label>
          </div>
          {formError && <div className="text-xs text-[#FF8A8A]">{formError}</div>}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy === 'create'}
              className="h-10 px-4 rounded-xl bg-[#137C7C] hover:brightness-105 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
            >
              {busy === 'create' ? t('Création…', 'Creating…') : t('Créer le vendeur', 'Create vendor')}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="h-10 px-4 rounded-xl bg-transparent border border-[#0B3333] text-[#9FC0C0] text-xs font-semibold cursor-pointer"
            >
              {t('Annuler', 'Cancel')}
            </button>
          </div>
        </form>
      )}

      {error && <div className="p-3 rounded-xl bg-[#D92D20]/15 border border-[#FF6B6B]/30 text-xs text-[#FF8A8A]">{error}</div>}

      {loading ? (
        <div className="h-[88px] rounded-2xl geny-skeleton" />
      ) : vendors.length === 0 ? (
        <div className="p-6 rounded-2xl bg-[#061B1B] border border-[#052F2F] text-center text-sm text-[#9FC0C0]">
          {t('Aucun vendeur pour l’instant.', 'No vendors yet.')}
        </div>
      ) : (
        <div className="space-y-3">
          {vendors.map((v) => (
            <div key={v.login} className="p-4 rounded-2xl bg-[#061B1B] border border-[#052F2F] space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#19C7C8] shrink-0" />
                    <span className="font-display font-bold truncate">{v.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                        v.enabled ? 'bg-[#237C5D]/25 text-[#4ADE80]' : 'bg-[#D92D20]/20 text-[#FF8A8A]'
                      }`}
                    >
                      {v.enabled ? t('Actif', 'Active') : t('Suspendu', 'Suspended')}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                        v.api_key_configured ? 'bg-[#137C7C]/25 text-[#7FD8C8]' : 'bg-[#0B3333] text-[#9FC0C0]'
                      }`}
                    >
                      {v.api_key_configured
                        ? `${t('Clé API', 'API key')} · ${v.api_key_mode === 'live' ? t('Production', 'Live') : 'Test'}`
                        : t('Clé API : pas encore', 'API key: not yet')}
                    </span>
                  </div>
                  <div className="text-xs text-[#9FC0C0] mt-1 font-mono">@{v.login}</div>
                  <div className="text-[11px] text-[#6C9493] mt-1">
                    {t('Créé le', 'Created')} {formatDate(v.created_at, lang)} · {t('Dernière connexion', 'Last sign-in')} :{' '}
                    {formatDate(v.last_login_at, lang)} · {v.active_sessions} {t('session(s) active(s)', 'active session(s)')}
                    {v.phone ? ` · ${v.phone}` : ''}
                  </div>
                  {v.totals && (
                    <div className="text-[11px] text-[#9FC0C0] mt-1">
                      {t('Ventes réussies', 'Successful sales')} : <span className="text-white font-semibold">{v.totals.succeeded_orders}</span> ·{' '}
                      {t('Montant total', 'Total amount')} :{' '}
                      <span className="text-white font-semibold">{new Intl.NumberFormat('fr-FR').format(v.totals.revenue_fcfa)} F</span> ·{' '}
                      {t("Aujourd'hui", 'Today')} : {new Intl.NumberFormat('fr-FR').format(v.totals.today_revenue)} F
                    </div>
                  )}
                  {v.notes && <div className="text-[11px] text-[#9FC0C0] mt-1">{v.notes}</div>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy === v.login}
                    onClick={() => void update(v.login, { enabled: !v.enabled })}
                    className="h-9 px-3 rounded-xl bg-[#041313] border border-[#0B3333] text-[11.5px] font-semibold flex items-center gap-1.5 cursor-pointer hover:border-[#0D9495]"
                  >
                    {v.enabled ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                    {v.enabled ? t('Suspendre', 'Suspend') : t('Réactiver', 'Reactivate')}
                  </button>
                  <button
                    type="button"
                    disabled={busy === v.login}
                    onClick={() => void update(v.login, { reset_password: true })}
                    className="h-9 px-3 rounded-xl bg-[#041313] border border-[#0B3333] text-[11.5px] font-semibold flex items-center gap-1.5 cursor-pointer hover:border-[#0D9495]"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {t('Nouveau mot de passe', 'New password')}
                  </button>
                  <button
                    type="button"
                    disabled={busy === v.login || v.active_sessions === 0}
                    onClick={() => void logoutAll(v.login)}
                    className="h-9 px-3 rounded-xl bg-[#041313] border border-[#0B3333] text-[11.5px] font-semibold flex items-center gap-1.5 cursor-pointer hover:border-[#0D9495] disabled:opacity-50"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    {t('Déconnecter', 'Sign out')}
                  </button>
                  {confirmDelete === v.login ? (
                    <>
                      <button
                        type="button"
                        disabled={busy === v.login}
                        onClick={() => void remove(v.login)}
                        className="h-9 px-3 rounded-xl bg-[#D92D20] text-white text-[11.5px] font-bold cursor-pointer"
                      >
                        {t('Confirmer la suppression', 'Confirm delete')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(null)}
                        className="h-9 px-3 rounded-xl bg-transparent border border-[#0B3333] text-[11.5px] font-semibold cursor-pointer"
                      >
                        {t('Annuler', 'Cancel')}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(v.login)}
                      className="h-9 px-3 rounded-xl bg-[#D92D20]/15 border border-[#FF6B6B]/30 text-[#FF8A8A] text-[11.5px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {t('Supprimer', 'Delete')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
