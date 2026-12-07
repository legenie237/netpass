import React, { useEffect, useState } from 'react';
import { MessageCircle, CheckCircle2, Info, Copy, RefreshCw, Trash2, Save } from 'lucide-react';
import type { Lang } from '../types';

interface WaAdmin {
  configured: boolean;
  vault_ready: boolean;
  webhook_url: string;
  local_address: boolean;
  phone_number_id?: string;
  display_phone?: string;
  verified_name?: string;
  token_last4?: string;
  secret_set?: boolean;
  verify_token?: string;
  check?: string;
  checked_at?: number;
  bot_sales: number;
}

const btn = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 cursor-pointer';
const field = 'w-full rounded-xl bg-[#041313] border border-[#0B3333] px-3 py-2.5 text-sm font-mono';

// Admin : message « application à jour » que le bot envoie après chaque code et sur *appli*
function BotAppMessageCard({ lang }: { lang: Lang }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [msg, setMsg] = useState<string | null>(null);
  const [def, setDef] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => {
    fetch('/api/v1/portal/admin/bot-app-message')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setMsg(d.message);
          setDef(d.default);
        }
      })
      .catch(() => {});
  }, []);
  if (msg === null) return null;
  async function save(value: string) {
    setBusy(true);
    setNote('');
    try {
      const r = await fetch('/api/v1/portal/admin/bot-app-message', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: value }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return setNote(d.error || t('Erreur.', 'Error.'));
      setMsg(d.message);
      setNote(value.trim() ? t('Enregistré : le bot enverra ce message.', 'Saved.') : t('Enregistré : le bot n’enverra plus de lien.', 'Saved: no link will be sent.'));
    } catch {
      setNote(t('Connexion impossible. Réessayez.', 'Connection failed.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-3">
      <div className="flex items-center gap-2 font-semibold">
        <MessageCircle className="w-5 h-5 text-[#25D366]" />
        {t('Liens de l’application (bot WhatsApp)', 'App links (WhatsApp bot)')}
      </div>
      <p className="text-sm text-[#9FC0C0]">
        {t(
          'Le bot envoie ce message juste après chaque code, et quand un client tape *appli*. Changez les liens ici quand une nouvelle version sort. Laissez vide pour ne rien envoyer.',
          'The bot sends this right after each code and when a customer types *appli*. Leave empty to send nothing.'
        )}
      </p>
      <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={7} maxLength={1500} className={`${field} font-sans`} />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => save(msg)} className={`${btn} bg-[#137C7C] text-white hover:brightness-110`}>
          <Save className="w-4 h-4" />
          {t('Enregistrer', 'Save')}
        </button>
        <button type="button" disabled={busy} onClick={() => setMsg(def)} className={`${btn} border border-[#0B3333] text-[#9FC0C0] hover:bg-[#0B3333]`}>
          <RefreshCw className="w-4 h-4" />
          {t('Remettre le message par défaut', 'Reset to default')}
        </button>
      </div>
      {note && <p className="text-sm text-[#7FD8C8]">{note}</p>}
    </section>
  );
}

export function WhatsAppSetupCard({ lang }: { lang: Lang }) {
  return (
    <>
      <WhatsAppNumberCard lang={lang} />
      <BotAppMessageCard lang={lang} />
    </>
  );
}

// Admin : branche le numéro WhatsApp officiel de Netpass (WhatsApp Cloud API de Meta)
function WhatsAppNumberCard({ lang }: { lang: Lang }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [s, setS] = useState<WaAdmin | null>(null);
  const [form, setForm] = useState({ phone_number_id: '', display_phone: '', access_token: '', app_secret: '' });
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function apply(d: WaAdmin) {
    setS(d);
    setForm({ phone_number_id: d.phone_number_id || '', display_phone: d.display_phone || '', access_token: '', app_secret: '' });
  }
  useEffect(() => {
    fetch('/api/v1/portal/admin/whatsapp')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && apply(d))
      .catch(() => {});
  }, []);

  async function call(method: string, url: string, body: any, okText: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(d.error || t('Une erreur est survenue.', 'Something went wrong.'));
        return;
      }
      apply(d);
      setEdit(false);
      setNotice(okText);
    } catch {
      setError(t('Connexion impossible. Réessayez.', 'Connection failed. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function copy(v: string) {
    try {
      await navigator.clipboard.writeText(v);
      setNotice(t('Copié.', 'Copied.'));
    } catch {
      // le texte reste sélectionnable
    }
  }

  if (!s) return null;
  const showForm = !s.configured || edit;
  const checkText: Record<string, string> = {
    ok: t('Meta a confirmé le numéro.', 'Meta confirmed the number.'),
    unverified: t('Meta n’a pas répondu, réessayez « Vérifier » plus tard.', 'Meta did not answer, try “Check” later.'),
    token_rejected: t('Meta refuse le jeton : collez-en un nouveau.', 'Meta rejects the token: paste a new one.'),
    number_not_found: t('Meta ne trouve plus ce numéro.', 'Meta cannot find this number.'),
  };

  return (
    <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-4">
      <div className="flex items-center gap-2 font-semibold">
        <MessageCircle className="w-5 h-5 text-[#25D366]" />
        {t('Numéro WhatsApp Netpass (bot)', 'Netpass WhatsApp number (bot)')}
      </div>
      <p className="text-sm text-[#9FC0C0]">
        {t(
          'Un seul numéro pour tout Netpass. Chaque vendeur et revendeur reçoit un lien qui ouvre ce numéro avec son code : le bot montre ses forfaits, encaisse par Mobile Money avec la bonne clé et envoie le code au client.',
          'One number for all of Netpass. Each vendor and reseller gets a link that opens this number with their code: the bot shows their plans, collects Mobile Money with the right key and sends the code to the customer.'
        )}
      </p>

      {!s.vault_ready && (
        <p className="flex items-start gap-2 text-sm text-[#F2C27B]">
          <Info className="w-4 h-4 mt-0.5 shrink-0" />
          {t('La clé maître du serveur manque : impossible de garder le jeton chiffré.', 'The server master key is missing: the token cannot be stored encrypted.')}
        </p>
      )}

      {s.configured && (
        <div className="rounded-xl bg-[#041313] border border-[#0B3333] p-3 space-y-1.5 text-sm">
          <div className="flex items-center gap-2">
            {s.check === 'ok' ? <CheckCircle2 className="w-4 h-4 text-[#7FE3A6]" /> : <Info className="w-4 h-4 text-amber-300" />}
            <span>{checkText[s.check || 'unverified'] || checkText.unverified}</span>
          </div>
          <div className="text-[#9FC0C0]">
            {t('Numéro :', 'Number:')} <span className="font-mono text-white">+{s.display_phone}</span>
            {s.verified_name ? ` · ${s.verified_name}` : ''}
          </div>
          <div className="text-[#9FC0C0]">
            {t('Jeton :', 'Token:')} <span className="font-mono">••••{s.token_last4}</span> · {t('ventes par le bot :', 'bot sales:')} {s.bot_sales}
          </div>
        </div>
      )}

      {showForm && (
        <div className="space-y-3">
          <ol className="text-xs text-[#9FC0C0] list-decimal pl-4 space-y-1">
            <li>{t('Dans Meta (developers.facebook.com), ouvrez votre application, rubrique WhatsApp > Configuration de l’API.', 'In Meta (developers.facebook.com), open your app, WhatsApp > API Setup.')}</li>
            <li>{t('Copiez l’« Identifiant du numéro de téléphone » et le numéro lui-même.', 'Copy the “Phone number ID” and the number itself.')}</li>
            <li>{t('Créez un jeton permanent (Utilisateur système dans le Business Manager) et copiez la « Clé secrète » de l’application (Paramètres > Général).', 'Create a permanent token (System user in Business Manager) and copy the app “App secret” (Settings > Basic).')}</li>
          </ol>
          <label className="block space-y-1">
            <span className="text-xs text-[#6C9493]">{t('Identifiant du numéro de téléphone', 'Phone number ID')}</span>
            <input className={field} inputMode="numeric" value={form.phone_number_id} onChange={(e) => setForm({ ...form, phone_number_id: e.target.value })} />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#6C9493]">{t('Numéro WhatsApp avec l’indicatif (ex : 237690000000)', 'WhatsApp number with country code (e.g. 237690000000)')}</span>
            <input className={field} inputMode="numeric" value={form.display_phone} onChange={(e) => setForm({ ...form, display_phone: e.target.value })} />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#6C9493]">
              {t('Jeton d’accès permanent', 'Permanent access token')}
              {s.configured ? t(' (laisser vide pour garder l’actuel)', ' (leave empty to keep the current one)') : ''}
            </span>
            <input className={field} type="password" autoComplete="off" value={form.access_token} onChange={(e) => setForm({ ...form, access_token: e.target.value })} />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#6C9493]">
              {t('Clé secrète de l’application', 'App secret')}
              {s.secret_set ? t(' (laisser vide pour garder l’actuelle)', ' (leave empty to keep the current one)') : ''}
            </span>
            <input className={field} type="password" autoComplete="off" value={form.app_secret} onChange={(e) => setForm({ ...form, app_secret: e.target.value })} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || !s.vault_ready}
              onClick={() => {
                const body: any = { phone_number_id: form.phone_number_id.trim(), display_phone: form.display_phone.trim() };
                if (form.access_token.trim()) body.access_token = form.access_token.trim();
                if (form.app_secret.trim()) body.app_secret = form.app_secret.trim();
                call('PUT', '/api/v1/portal/admin/whatsapp', body, t('Numéro enregistré. Faites maintenant l’étape « Webhook » ci-dessous dans Meta.', 'Number saved. Now do the “Webhook” step below in Meta.'));
              }}
              className={`${btn} bg-[#137C7C] text-white hover:bg-[#159595]`}
            >
              <Save className="w-4 h-4" />
              {t('Enregistrer et vérifier', 'Save and check')}
            </button>
            {edit && (
              <button type="button" onClick={() => setEdit(false)} className={`${btn} border border-[#0B3333] text-[#9FC0C0] hover:bg-[#0B3333]`}>
                {t('Annuler', 'Cancel')}
              </button>
            )}
          </div>
        </div>
      )}

      {s.configured && !edit && (
        <>
          <div className="space-y-2">
            <div className="text-sm font-semibold">{t('Webhook à coller dans Meta (WhatsApp > Configuration)', 'Webhook to paste in Meta (WhatsApp > Configuration)')}</div>
            {s.local_address && (
              <p className="text-xs text-[#F2C27B]">{t('Adresse locale : Meta ne pourra pas l’appeler. Faites cette étape sur le site en ligne.', 'Local address: Meta cannot reach it. Do this step on the live site.')}</p>
            )}
            {[
              { label: t('URL de rappel', 'Callback URL'), value: s.webhook_url },
              { label: t('Jeton de vérification', 'Verify token'), value: s.verify_token || '' },
            ].map((x) => (
              <div key={x.label}>
                <div className="text-xs text-[#6C9493] mb-1">{x.label}</div>
                <div className="flex gap-2">
                  <div className="flex-1 min-w-0 rounded-xl bg-[#041313] border border-[#0B3333] px-3 py-2 text-xs font-mono break-all">{x.value}</div>
                  <button type="button" onClick={() => copy(x.value)} className="shrink-0 w-10 rounded-xl border border-[#0B3333] flex items-center justify-center text-[#9FC0C0] cursor-pointer" aria-label={t('Copier', 'Copy')}>
                    <Copy className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
            <p className="text-xs text-[#6C9493]">{t('Puis cochez l’abonnement au champ « messages ».', 'Then subscribe to the “messages” field.')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => call('POST', '/api/v1/portal/admin/whatsapp/check', null, t('Vérification faite.', 'Checked.'))} className={`${btn} border border-[#0B3333] text-[#9FC0C0] hover:bg-[#0B3333]`}>
              <RefreshCw className="w-4 h-4" />
              {t('Vérifier', 'Check')}
            </button>
            <button type="button" onClick={() => setEdit(true)} className={`${btn} border border-[#0B3333] text-[#9FC0C0] hover:bg-[#0B3333]`}>
              {t('Modifier', 'Edit')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => call('DELETE', '/api/v1/portal/admin/whatsapp', null, t('Numéro débranché : le bot ne répond plus.', 'Number removed: the bot no longer answers.'))}
              className={`${btn} border border-[#5A2323] text-[#F19A9A] hover:bg-[#2A1111]`}
            >
              <Trash2 className="w-4 h-4" />
              {t('Débrancher', 'Disconnect')}
            </button>
          </div>
        </>
      )}
      {error && <p className="text-sm text-[#F19A9A]">{error}</p>}
      {notice && !error && <p className="text-sm text-[#7FD8C8]">{notice}</p>}
    </section>
  );
}
