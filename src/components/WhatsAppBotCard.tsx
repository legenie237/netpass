import React, { useEffect, useState } from 'react';
import { KeyRound, MessageCircle, Copy, Share2, Download, CheckCircle2, Info, PowerOff, Power, Save, Smartphone, RefreshCw, Trash2, QrCode, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import type { Lang } from '../types';

interface BotPlan {
  id: string;
  name: string;
  desc: string;
  price: number;
  default: number;
  min: number;
  max: number;
  hidden: boolean;
}
interface BotState {
  available: boolean;
  display_phone: string;
  code: string;
  link: string | null;
  enabled: boolean;
  can_set_prices: boolean;
  prices_note?: 'reseller';
  status: 'ready' | 'off' | 'closed' | 'unknown';
  stats: { sales: number; revenue: number; attempts: number };
  plans: BotPlan[];
  direct?: boolean;
  plans_error?: boolean;
  netpass_available?: boolean;
  netpass_link?: string | null;
  own_allowed?: boolean;
  qr_allowed?: boolean;
  qr?: { status: string; phone?: string; name?: string };
  own?: {
    configured: boolean;
    vault_ready?: boolean;
    display_phone?: string;
    verified_name?: string;
    phone_number_id?: string;
    token_last4?: string;
    check?: string;
    verify_token?: string;
    webhook_url?: string;
    local_address?: boolean;
  };
}

interface QrState {
  status: 'disconnected' | 'starting' | 'qr' | 'code' | 'connected' | 'reconnecting';
  method?: 'code';
  pair_code?: string;
  pair_phone?: string;
  phone?: string;
  name?: string;
  reason?: string;
  qr_svg?: string;
}

const btn = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 cursor-pointer';
const fmt = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} F`;

// Brancher son propre WhatsApp en scannant un QR code (comme WhatsApp Web)
function QrLinkBox({ lang, onChange }: { lang: Lang; onChange: () => void }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [qr, setQr] = useState<QrState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [askPhone, setAskPhone] = useState(false);
  const [phone, setPhone] = useState('');
  const prev = React.useRef<string>('');

  async function refresh() {
    try {
      const r = await fetch('/api/v1/bot/qr-link', { cache: 'no-store' });
      if (!r.ok) return;
      const d: QrState = await r.json();
      setQr(d);
      if (prev.current && prev.current !== d.status && (d.status === 'connected' || d.status === 'disconnected')) onChange();
      prev.current = d.status;
    } catch {
      // réessai au prochain tour
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  useEffect(() => {
    if (!qr || !['qr', 'code', 'starting', 'reconnecting'].includes(qr.status)) return;
    const id = setInterval(refresh, 2000);
    return () => clearInterval(id);
  }, [qr?.status]);

  async function act(method: 'POST' | 'DELETE', withPhone?: string) {
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/v1/bot/qr-link', withPhone ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: withPhone }) } : { method });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(d.error || t('Une erreur est survenue.', 'Something went wrong.'));
        return;
      }
      if (method === 'POST') {
        setAskPhone(false);
        setQr(d);
        prev.current = d.status;
      } else {
        await refresh();
        onChange();
      }
    } catch {
      setError(t('Connexion impossible. Réessayez.', 'Connection failed. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (!qr) return null;
  const outline = `${btn} border border-[#0B3333] text-[#9FC0C0] hover:bg-[#0B3333]`;

  return (
    <div className="rounded-xl border border-[#25D366]/30 bg-[#041313] p-4 space-y-3">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <QrCode className="w-4 h-4 text-[#25D366]" />
        {t('Brancher mon WhatsApp', 'Connect my WhatsApp')}
      </div>

      {qr.status === 'connected' && (
        <>
          <div className="flex items-start gap-2 text-sm">
            <CheckCircle2 className="w-4 h-4 mt-0.5 text-[#7FE3A6] shrink-0" />
            <span>
              {t('Branché : le bot répond à vos clients sur', 'Connected: the bot answers your customers on')} <span className="font-mono font-bold text-white">+{qr.phone}</span>
              {qr.name ? ` (${qr.name})` : ''}.
            </span>
          </div>
          <p className="text-xs text-[#9FC0C0]">
            {t(
              'Gardez ce téléphone allumé avec internet de temps en temps. Si vous répondez vous-même à un client, le bot se tait 1 heure dans cette conversation.',
              'Keep this phone on and online from time to time. If you reply to a customer yourself, the bot stays quiet for 1 hour in that chat.'
            )}
          </p>
          <button type="button" disabled={busy} onClick={() => act('DELETE')} className={`${btn} border border-[#5A2323] text-[#F19A9A] hover:bg-[#2A1111]`}>
            <Trash2 className="w-4 h-4" />
            {t('Débrancher mon WhatsApp', 'Disconnect my WhatsApp')}
          </button>
        </>
      )}

      {qr.status === 'reconnecting' && (
        <p className="flex items-center gap-2 text-sm text-[#9FC0C0]">
          <Loader2 className="w-4 h-4 animate-spin" />
          {t('Reconnexion à votre WhatsApp', 'Reconnecting to your WhatsApp')} {qr.phone ? `(+${qr.phone})` : ''}…
        </p>
      )}

      {(qr.status === 'code' || (qr.method === 'code' && qr.status === 'starting')) && (
        <div className="space-y-3 text-sm">
          <div className="rounded-xl bg-white px-4 py-3 text-center">
            {qr.pair_code ? (
              <span className="font-mono text-3xl font-bold tracking-[0.2em] text-[#041313] select-all">{qr.pair_code}</span>
            ) : (
              <Loader2 className="w-8 h-8 animate-spin text-[#137C7C] mx-auto" />
            )}
          </div>
          <p className="text-xs text-[#9FC0C0]">
            {t('Code pour le numéro', 'Code for number')} <span className="font-mono text-white">+{qr.pair_phone}</span>
          </p>
          <ol className="list-decimal pl-5 space-y-1 text-[#CFEDEC]">
            <li>{t('Ouvrez WhatsApp sur le téléphone de ce numéro (une notification peut aussi apparaître).', 'Open WhatsApp on this number’s phone (a notification may also appear).')}</li>
            <li>{t('Touchez ⋮ (Android) ou Réglages (iPhone), puis « Appareils connectés » > « Connecter un appareil ».', 'Tap ⋮ (Android) or Settings (iPhone), then “Linked devices” > “Link a device”.')}</li>
            <li>{t('Touchez « Connecter avec le numéro de téléphone à la place » en bas, puis tapez ce code.', 'Tap “Link with phone number instead” at the bottom, then type this code.')}</li>
          </ol>
          <p className="text-xs text-[#6C9493]">{t('Le code est valable environ 2 minutes.', 'The code is valid for about 2 minutes.')}</p>
          <button type="button" disabled={busy} onClick={() => act('DELETE')} className={outline}>
            {t('Annuler', 'Cancel')}
          </button>
        </div>
      )}

      {qr.method !== 'code' && (qr.status === 'qr' || qr.status === 'starting') && (
        <div className="grid sm:grid-cols-[auto_1fr] gap-4 items-start">
          <div className="w-52 h-52 rounded-xl bg-white p-1 flex items-center justify-center mx-auto">
            {qr.qr_svg ? (
              <div className="w-full h-full [&>svg]:w-full [&>svg]:h-full" dangerouslySetInnerHTML={{ __html: qr.qr_svg }} />
            ) : (
              <Loader2 className="w-8 h-8 animate-spin text-[#137C7C]" />
            )}
          </div>
          <div className="space-y-2 text-sm">
            <ol className="list-decimal pl-5 space-y-1 text-[#CFEDEC]">
              <li>{t('Ouvrez WhatsApp sur le téléphone du numéro à brancher.', 'Open WhatsApp on the phone of the number to connect.')}</li>
              <li>{t('Touchez ⋮ (Android) ou Réglages (iPhone), puis « Appareils connectés ».', 'Tap ⋮ (Android) or Settings (iPhone), then “Linked devices”.')}</li>
              <li>{t('Touchez « Connecter un appareil » et scannez ce QR code.', 'Tap “Link a device” and scan this QR code.')}</li>
            </ol>
            <p className="text-xs text-[#6C9493]">{t('Le QR code change toutes les 20 secondes environ, c’est normal.', 'The QR code changes about every 20 seconds, that’s normal.')}</p>
            <button type="button" disabled={busy} onClick={() => act('DELETE')} className={outline}>
              {t('Annuler', 'Cancel')}
            </button>
          </div>
        </div>
      )}

      {qr.status === 'disconnected' && (
        <>
          {qr.reason === 'logged_out' && <p className="text-sm text-[#F2C27B]">{t('Votre WhatsApp a été débranché depuis le téléphone. Rebranchez-le pour que le bot réponde de nouveau.', 'Your WhatsApp was disconnected from the phone. Connect it again.')}</p>}
          {qr.reason === 'connect_failed' && <p className="text-sm text-[#F2C27B]">{t('Le serveur n’a pas pu joindre WhatsApp. Réessayez dans une minute ; si ça continue, prévenez l’administrateur.', 'The server could not reach WhatsApp. Try again in a minute.')}</p>}
          {qr.reason === 'code_expired' && <p className="text-sm text-[#F2C27B]">{t('Le code a expiré avant d’être saisi. Recommencez.', 'The code expired before being entered. Try again.')}</p>}
          {qr.reason === 'pair_failed' && <p className="text-sm text-[#F2C27B]">{t('WhatsApp n’a pas donné de code pour ce numéro. Vérifiez le numéro (avec l’indicatif) ou utilisez le QR code.', 'WhatsApp gave no code for this number. Check the number or use the QR code.')}</p>}
          {qr.reason === 'qr_expired' && <p className="text-sm text-[#F2C27B]">{t('Le QR code a expiré avant d’être scanné. Recommencez.', 'The QR code expired before being scanned. Try again.')}</p>}
          <p className="text-sm text-[#9FC0C0]">
            {t(
              'Branchez votre WhatsApp comme WhatsApp Web, avec un QR code ou un code à taper : le bot répondra à vos clients sur votre propre numéro, 24h/24. Aucun compte Meta à créer.',
              'Connect your WhatsApp like WhatsApp Web, with a QR code or a code to type: the bot will answer your customers on your own number, 24/7. No Meta account needed.'
            )}
          </p>
          <p className="flex items-start gap-2 text-xs text-[#F2C27B]">
            <Info className="w-4 h-4 shrink-0" />
            <span>
              {t(
                'Conseil : utilisez un numéro réservé à la vente (de préférence avec WhatsApp Business), pas votre numéro personnel. Le bot répond à tous les messages privés reçus sur ce numéro, et WhatsApp peut bloquer un numéro qui envoie beaucoup de messages automatiques.',
                'Tip: use a number dedicated to sales (ideally WhatsApp Business), not your personal number. The bot answers every private message on it, and WhatsApp may block a number sending many automated messages.'
              )}
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => act('POST')} className={`${btn} bg-[#25D366] text-[#041313] hover:brightness-105`}>
              {busy && !askPhone ? <Loader2 className="w-4 h-4 animate-spin" /> : <QrCode className="w-4 h-4" />}
              {t('Afficher le QR code', 'Show the QR code')}
            </button>
            <button type="button" disabled={busy} onClick={() => setAskPhone(!askPhone)} className={outline}>
              <KeyRound className="w-4 h-4" />
              {t('Me connecter avec un code', 'Connect with a code')}
            </button>
          </div>
          {askPhone && (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (phone.trim()) act('POST', phone.trim());
              }}
            >
              <label className="block text-xs text-[#9FC0C0]">
                {t('Numéro WhatsApp à brancher (avec l’indicatif, ex. 237 6XX XX XX XX)', 'WhatsApp number to connect (with country code, e.g. 237 6XX XX XX XX)')}
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="237 6XX XX XX XX"
                  className="flex-1 min-w-[12rem] rounded-xl border border-[#0B3333] bg-[#020B0B] px-3 py-2.5 text-sm font-mono text-white outline-none focus:border-[#25D366]"
                />
                <button type="submit" disabled={busy || !phone.trim()} className={`${btn} bg-[#25D366] text-[#041313] hover:brightness-105`}>
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                  {t('Recevoir mon code', 'Get my code')}
                </button>
              </div>
            </form>
          )}
        </>
      )}
      {error && <p className="text-sm text-[#F19A9A]">{error}</p>}
    </div>
  );
}

// Carte « Mon bot WhatsApp » : lien et QR code à partager, forfaits affichés, prix (vendeur / admin), marche-arrêt
export function WhatsAppBotCard({ lang }: { lang: Lang }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const [state, setState] = useState<BotState | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [hidden, setHidden] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refused, setRefused] = useState<string[]>([]);
  const [qrOk, setQrOk] = useState(true);
  const [qrKey, setQrKey] = useState(0);
  const [ownOpen, setOwnOpen] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [ownForm, setOwnForm] = useState({ phone_number_id: '', display_phone: '', access_token: '', app_secret: '' });

  async function load() {
    try {
      const r = await fetch('/api/v1/bot/me');
      if (!r.ok) return;
      const d: BotState = await r.json();
      setState(d);
      setHidden(d.plans.filter((p) => p.hidden).map((p) => p.id));
      const p: Record<string, string> = {};
      for (const x of d.plans) p[x.id] = String(x.price);
      setPrices(p);
      setOwnForm({ phone_number_id: d.own?.phone_number_id || '', display_phone: d.own?.display_phone || '', access_token: '', app_secret: '' });
      setQrKey((k) => k + 1);
      setQrOk(true);
    } catch {
      // réessai au prochain affichage
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function save(body: any, okText: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fetch('/api/v1/bot/me', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(d.error || t('Une erreur est survenue.', 'Something went wrong.'));
        return;
      }
      const refused: { plan_id: string; value: number | null }[] = Array.isArray(d.refused) ? d.refused : [];
      setRefused(refused.map((x) => x.plan_id));
      await load();
      if (refused.length) {
        // On remet dans la case le prix tapé, pour que le vendeur le corrige
        setPrices((cur) => {
          const nx = { ...cur };
          for (const x of refused) if (x.value !== null) nx[x.plan_id] = String(x.value);
          return nx;
        });
        setError(d.error || t('Certains prix sont refusés.', 'Some prices were refused.'));
      } else setNotice(okText);
    } catch {
      setError(t('Connexion impossible. Réessayez.', 'Connection failed. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  function savePlans() {
    const body: any = { hidden };
    if (state?.can_set_prices) {
      const out: Record<string, number | null> = {};
      for (const p of state.plans) {
        const v = Number(String(prices[p.id] || '').replace(/[\s.,\u00a0\u202f]/g, ''));
        out[p.id] = !v || v === p.default ? null : v;
      }
      body.prices = out;
    }
    save(body, t('Forfaits du bot enregistrés.', 'Bot plans saved.'));
  }

  async function copy(v?: string | null) {
    const val = v || state?.link;
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setNotice(t('Copié.', 'Copied.'));
    } catch {
      setNotice(val);
    }
  }

  async function ownCall(method: string, url: string, body: any, okText: string) {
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
      setOwnOpen(false);
      setNotice(okText);
      await load();
    } catch {
      setError(t('Connexion impossible. Réessayez.', 'Connection failed. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (!state) return null;

  const shareText = state.link
    ? `${t('Achetez vos forfaits internet chez moi sur WhatsApp, 24h/24, paiement MTN MoMo ou Orange Money :', 'Buy your internet plans from me on WhatsApp, 24/7, pay with MTN MoMo or Orange Money:')} ${state.link}`
    : '';

  // Les prix du bot se règlent avant même de brancher WhatsApp (05/12)
  const plansBlock = (
    <>
          {state.plans.length > 0 && (
            <div className="space-y-2">
              <div className="text-sm font-semibold">{t('Forfaits proposés par le bot', 'Plans offered by the bot')}</div>
              {state.can_set_prices && state.prices_note === 'reseller' && (
                <p className="text-xs text-[#6C9493]">
                  {t('Mettez vos propres prix pour le bot. Le minimum est le prix fixé par votre vendeur : vous ne pouvez pas descendre en dessous. Ce que vous ajoutez au-dessus est votre gain, à retirer dans « Argent ».', 'Set your own bot prices. The minimum is the price set by your seller. What you add on top is your gain, withdrawable in “Money”.')}
                </p>
              )}
              {!state.can_set_prices && (
                <p className="text-xs text-[#6C9493]">
                  {t('Le bot vend au prix fixé pour votre réseau, le même que dans « Vendre ». Décochez un forfait pour le cacher.', 'The bot sells at the price set for your network. Untick a plan to hide it.')}
                </p>
              )}
              <div className="divide-y divide-[#0B3333] rounded-xl border border-[#0B3333]">
                {state.plans.map((p) => {
                  const shown = !hidden.includes(p.id);
                  return (
                    <div key={p.id} className="flex items-center gap-3 px-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={shown}
                        onChange={(e) => setHidden((h) => (e.target.checked ? h.filter((x) => x !== p.id) : [...h, p.id]))}
                        className="w-4 h-4 accent-[#137C7C] cursor-pointer"
                        aria-label={t('Afficher ce forfait', 'Show this plan')}
                      />
                      <div className="min-w-0 flex-1">
                        <div className={`text-sm font-semibold truncate ${shown ? '' : 'text-[#6C9493] line-through'}`}>{p.name}</div>
                        <div className={`text-xs ${refused.includes(p.id) ? 'text-[#F19A9A] font-semibold' : 'text-[#6C9493]'}`}>
                          {p.desc}
                          {state.can_set_prices && ` · ${t('entre', 'between')} ${fmt(p.min)} ${t('et', 'and')} ${fmt(p.max)}`}
                        </div>
                      </div>
                      {state.can_set_prices ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            inputMode="numeric"
                            aria-label={`${t('Prix de', 'Price of')} ${p.name}`}
                            aria-invalid={refused.includes(p.id) || undefined}
                            value={prices[p.id] ?? ''}
                            onChange={(e) => {
                              setPrices((x) => ({ ...x, [p.id]: e.target.value }));
                              setRefused((r) => r.filter((id) => id !== p.id));
                            }}
                            className={`w-24 rounded-lg bg-[#041313] border px-2 py-1.5 text-sm text-right tabular-nums ${refused.includes(p.id) ? 'border-[#F19A9A] ring-2 ring-[#F19A9A]/60' : 'border-[#0B3333]'}`}
                          />
                          <span className="text-xs text-[#6C9493]">F</span>
                        </div>
                      ) : (
                        <div className="text-sm font-bold tabular-nums">{fmt(p.price)}</div>
                      )}
                    </div>
                  );
                })}
              </div>
              {error && refused.length ? <p className="text-sm text-[#F19A9A]">{error}</p> : null}
              <button type="button" disabled={busy} onClick={savePlans} className={`${btn} bg-[#137C7C] text-white hover:bg-[#159595]`}>
                <Save className="w-4 h-4" />
                {t('Enregistrer', 'Save')}
              </button>
            </div>
          )}
          {state.plans_error && <p className="text-xs text-[#F2C27B]">{t('Catalogue momentanément indisponible.', 'Catalog temporarily unavailable.')}</p>}
    </>
  );
  return (
    <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <MessageCircle className="w-5 h-5 text-[#25D366]" />
          {t('Mon bot WhatsApp', 'My WhatsApp bot')}
        </div>
        {state.available && (
          <span
            className={`text-xs font-semibold rounded-full px-2.5 py-1 ${
              state.status === 'ready' ? 'bg-[#25D366]/15 text-[#7FE3A6]' : state.status === 'off' ? 'bg-[#0B3333] text-[#9FC0C0]' : 'bg-amber-400/10 text-amber-200'
            }`}
          >
            {state.status === 'ready' ? t('En marche', 'On') : state.status === 'off' ? t('Coupé', 'Off') : t('Pas prêt', 'Not ready')}
          </span>
        )}
      </div>
      <p className="text-sm text-[#9FC0C0]">
        {t(
          'Vos clients vous écrivent sur WhatsApp. Le bot leur montre vos forfaits et vos prix, prend leur numéro MTN MoMo ou Orange Money, lance le paiement et leur envoie le code, 24h/24. Chaque vente compte pour vous, comme sur votre page de vente.',
          'Your customers message you on WhatsApp. The bot shows your plans and prices, takes their MTN MoMo or Orange Money number, starts the payment and sends the code, 24/7. Every sale counts for you, just like on your sales page.'
        )}
      </p>

      {state.qr_allowed && <QrLinkBox lang={lang} onChange={load} />}

      {!state.available ? (
        <p className="flex items-start gap-2 text-sm text-[#F2C27B]">
          <Info className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            {state.plans.length
              ? t('Réglez vos prix maintenant : ils seront prêts dès que vous brancherez votre WhatsApp ci-dessus. Votre lien à partager apparaîtra ensuite ici.', 'Set your prices now: they will be ready as soon as you connect WhatsApp above.')
              : t('Branchez votre WhatsApp ci-dessus : votre lien à partager et vos réglages apparaîtront ici.', 'Connect your WhatsApp above: your link to share and your settings will show here.')}
          </span>
        </p>
      ) : null}
      {!state.available ? (
        plansBlock
      ) : (
        <>
          {state.status === 'closed' && (
            <p className="flex items-start gap-2 text-sm text-[#F2C27B]">
              <Info className="w-4 h-4 mt-0.5 shrink-0" />
              <span>
                {t(
                  'Votre compte ne peut pas encore vendre en paiement direct (clé API absente, compte suspendu ou mode direct coupé). Les clients recevront un message d’excuse.',
                  'Your account cannot sell with direct payment yet (no API key, suspended account or direct mode off). Customers will get an apology message.'
                )}
              </span>
            </p>
          )}

          {state.link && (
            <div className="grid sm:grid-cols-[1fr_auto] gap-4 items-start">
              <div className="space-y-3 min-w-0">
                <div>
                  <div className="text-xs text-[#6C9493] mb-1">{t('Votre lien à partager', 'Your link to share')}</div>
                  <div className="rounded-xl bg-[#041313] border border-[#0B3333] px-3 py-2.5 text-xs font-mono text-[#CFEDEC] break-all">{state.link}</div>
                </div>
                {(state.own?.configured || state.qr?.status === 'connected' || state.qr?.status === 'reconnecting') && state.netpass_link && (
                  <div className="text-xs text-[#6C9493]">
                    {t('Ce lien ouvre votre propre numéro. Le lien Netpass reste aussi valable :', 'This link opens your own number. The Netpass link also still works:')}{' '}
                    <button type="button" onClick={() => copy(state.netpass_link)} className="font-semibold text-[#19BDBD] hover:text-white cursor-pointer">
                      {t('copier le lien Netpass', 'copy the Netpass link')}
                    </button>
                  </div>
                )}
                <div className="text-xs text-[#9FC0C0]">
                  {t('Votre code vendeur :', 'Your vendor code:')} <span className="font-mono font-bold text-white">{state.code}</span>
                  {' · '}
                  {t('Numéro du bot :', 'Bot number:')} <span className="font-mono text-white">+{state.display_phone}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => copy()} className={`${btn} bg-[#137C7C] text-white hover:bg-[#159595]`}>
                    <Copy className="w-4 h-4" />
                    {t('Copier le lien', 'Copy link')}
                  </button>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                    target="_blank"
                    rel="noreferrer"
                    className={`${btn} border border-[#0B3333] text-[#9FC0C0] hover:bg-[#0B3333]`}
                  >
                    <Share2 className="w-4 h-4" />
                    {t('Partager sur WhatsApp', 'Share on WhatsApp')}
                  </a>
                </div>
              </div>
              {qrOk && (
                <div className="flex flex-col items-center gap-2">
                  <img
                    src={`/api/v1/bot/qr.svg?v=${qrKey}`}
                    alt={t('QR code de votre bot', 'Your bot QR code')}
                    onError={() => setQrOk(false)}
                    className="w-36 h-36 rounded-xl bg-white p-1"
                  />
                  <a href="/api/v1/bot/qr.svg?download=1" className="text-xs font-semibold text-[#19BDBD] hover:text-white inline-flex items-center gap-1">
                    <Download className="w-3.5 h-3.5" />
                    {t('Télécharger le QR code', 'Download QR code')}
                  </a>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-xl bg-[#041313] border border-[#0B3333] p-3">
              <div className="text-lg font-bold tabular-nums">{state.stats.sales}</div>
              <div className="text-xs text-[#6C9493]">{t('ventes par le bot', 'bot sales')}</div>
            </div>
            <div className="rounded-xl bg-[#041313] border border-[#0B3333] p-3">
              <div className="text-lg font-bold tabular-nums">{fmt(state.stats.revenue)}</div>
              <div className="text-xs text-[#6C9493]">{t('encaissés par le bot', 'collected by the bot')}</div>
            </div>
          </div>

          {plansBlock}

          <div className="flex flex-wrap gap-2 pt-1">
            {state.enabled ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => save({ enabled: false }, t('Bot coupé : vos clients seront invités à vous contacter.', 'Bot turned off.'))}
                className={`${btn} border border-[#0B3333] text-[#9FC0C0] hover:bg-[#0B3333]`}
              >
                <PowerOff className="w-4 h-4" />
                {t('Couper mon bot', 'Turn off my bot')}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => save({ enabled: true }, t('Bot remis en marche.', 'Bot turned on.'))}
                className={`${btn} bg-[#25D366] text-[#041313] hover:brightness-105`}
              >
                <Power className="w-4 h-4" />
                {t('Remettre mon bot en marche', 'Turn my bot on')}
              </button>
            )}
          </div>
        </>
      )}

      {state.own_allowed && state.own && !state.own.configured && !advanced && (
        <button type="button" onClick={() => setAdvanced(true)} className="inline-flex items-center gap-1 text-xs font-semibold text-[#6C9493] hover:text-white cursor-pointer">
          <ChevronDown className="w-3.5 h-3.5" />
          {t('Option avancée : numéro WhatsApp Business officiel (Meta)', 'Advanced: official WhatsApp Business number (Meta)')}
        </button>
      )}
      {state.own_allowed && state.own && (state.own.configured || advanced) && (
        <div className="rounded-xl border border-[#0B3333] bg-[#041313] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-sm font-semibold">
            <span className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#25D366]" />
              {t('Numéro WhatsApp Business officiel (Meta)', 'Official WhatsApp Business number (Meta)')}
            </span>
            {!state.own.configured && (
              <button type="button" onClick={() => setAdvanced(false)} className="text-[#6C9493] hover:text-white cursor-pointer" aria-label={t('Fermer', 'Close')}>
                <ChevronUp className="w-4 h-4" />
              </button>
            )}
          </div>
          {state.own.configured ? (
            <>
              <div className="text-sm space-y-1">
                <div className="flex items-center gap-2">
                  {state.own.check === 'ok' ? <CheckCircle2 className="w-4 h-4 text-[#7FE3A6]" /> : <Info className="w-4 h-4 text-amber-300" />}
                  <span>
                    {state.own.check === 'ok'
                      ? t('Meta a confirmé votre numéro.', 'Meta confirmed your number.')
                      : state.own.check === 'token_rejected'
                        ? t('Meta refuse votre jeton : collez-en un nouveau.', 'Meta rejects your token: paste a new one.')
                        : t('Meta n’a pas encore confirmé, appuyez sur « Vérifier ».', 'Not confirmed by Meta yet, press “Check”.')}
                  </span>
                </div>
                <div className="text-[#9FC0C0]">
                  {t('Numéro :', 'Number:')} <span className="font-mono text-white">+{state.own.display_phone}</span>
                  {state.own.verified_name ? ` · ${state.own.verified_name}` : ''}
                </div>
              </div>
              <div className="space-y-2">
                <div className="text-xs text-[#9FC0C0]">{t('À coller dans Meta (WhatsApp > Configuration > Webhook), puis abonnez-vous à « messages » :', 'Paste in Meta (WhatsApp > Configuration > Webhook), then subscribe to “messages”:')}</div>
                {state.own.local_address && <p className="text-xs text-[#F2C27B]">{t('Adresse locale : faites cette étape sur le site en ligne.', 'Local address: do this step on the live site.')}</p>}
                {[
                  { label: t('URL de rappel', 'Callback URL'), value: state.own.webhook_url || '' },
                  { label: t('Jeton de vérification', 'Verify token'), value: state.own.verify_token || '' },
                ].map((x) => (
                  <div key={x.label}>
                    <div className="text-xs text-[#6C9493] mb-1">{x.label}</div>
                    <div className="flex gap-2">
                      <div className="flex-1 min-w-0 rounded-xl bg-[#061B1B] border border-[#0B3333] px-3 py-2 text-xs font-mono break-all">{x.value}</div>
                      <button type="button" onClick={() => copy(x.value)} className="shrink-0 w-10 rounded-xl border border-[#0B3333] flex items-center justify-center text-[#9FC0C0] cursor-pointer" aria-label={t('Copier', 'Copy')}>
                        <Copy className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {!ownOpen && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => ownCall('POST', '/api/v1/bot/own-number/check', null, t('Vérification faite.', 'Checked.'))} className={`${btn} border border-[#0B3333] text-[#9FC0C0] hover:bg-[#0B3333]`}>
                    <RefreshCw className="w-4 h-4" />
                    {t('Vérifier', 'Check')}
                  </button>
                  <button type="button" onClick={() => setOwnOpen(true)} className={`${btn} border border-[#0B3333] text-[#9FC0C0] hover:bg-[#0B3333]`}>
                    {t('Modifier', 'Edit')}
                  </button>
                  <button type="button" disabled={busy} onClick={() => ownCall('DELETE', '/api/v1/bot/own-number', null, t('Votre numéro est débranché : vos clients passent par le numéro Netpass.', 'Your number is disconnected.'))} className={`${btn} border border-[#5A2323] text-[#F19A9A] hover:bg-[#2A1111]`}>
                    <Trash2 className="w-4 h-4" />
                    {t('Débrancher', 'Disconnect')}
                  </button>
                </div>
              )}
            </>
          ) : (
            !ownOpen && (
              <>
                <p className="text-xs text-[#9FC0C0]">
                  {t(
                    'Vous pouvez aussi faire répondre le bot sur votre propre numéro WhatsApp Business. Il faut une puce dédiée (sans WhatsApp dessus), un compte Meta Business et une application Meta : demandez le guide à votre administrateur.',
                    'The bot can also answer on your own WhatsApp Business number. You need a dedicated SIM (without WhatsApp on it), a Meta Business account and a Meta app: ask your administrator for the guide.'
                  )}
                </p>
                <button type="button" onClick={() => setOwnOpen(true)} className={`${btn} border border-[#0B3333] text-[#9FC0C0] hover:bg-[#0B3333]`}>
                  <Smartphone className="w-4 h-4" />
                  {t('Brancher mon propre numéro', 'Connect my own number')}
                </button>
              </>
            )
          )}
          {ownOpen && (
            <div className="space-y-3">
              {[
                { k: 'phone_number_id', label: t('Identifiant du numéro de téléphone (Meta)', 'Phone number ID (Meta)'), type: 'text' },
                { k: 'display_phone', label: t('Votre numéro avec l’indicatif (ex : 237677000000)', 'Your number with country code (e.g. 237677000000)'), type: 'text' },
                { k: 'access_token', label: t('Jeton d’accès permanent', 'Permanent access token') + (state.own.configured ? t(' (vide = garder l’actuel)', ' (empty = keep current)') : ''), type: 'password' },
                { k: 'app_secret', label: t('Clé secrète de l’application', 'App secret') + (state.own.configured ? t(' (vide = garder l’actuelle)', ' (empty = keep current)') : ''), type: 'password' },
              ].map((f) => (
                <label key={f.k} className="block space-y-1">
                  <span className="text-xs text-[#6C9493]">{f.label}</span>
                  <input
                    type={f.type}
                    autoComplete="off"
                    value={(ownForm as any)[f.k]}
                    onChange={(e) => setOwnForm({ ...ownForm, [f.k]: e.target.value })}
                    className="w-full rounded-xl bg-[#061B1B] border border-[#0B3333] px-3 py-2.5 text-sm font-mono"
                  />
                </label>
              ))}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const body: any = { phone_number_id: ownForm.phone_number_id.trim(), display_phone: ownForm.display_phone.trim() };
                    if (ownForm.access_token.trim()) body.access_token = ownForm.access_token.trim();
                    if (ownForm.app_secret.trim()) body.app_secret = ownForm.app_secret.trim();
                    ownCall('PUT', '/api/v1/bot/own-number', body, t('Numéro enregistré. Collez maintenant l’URL et le jeton de vérification dans Meta.', 'Number saved. Now paste the URL and verify token in Meta.'));
                  }}
                  className={`${btn} bg-[#137C7C] text-white hover:bg-[#159595]`}
                >
                  <Save className="w-4 h-4" />
                  {t('Enregistrer et vérifier', 'Save and check')}
                </button>
                <button type="button" onClick={() => setOwnOpen(false)} className={`${btn} border border-[#0B3333] text-[#9FC0C0] hover:bg-[#0B3333]`}>
                  {t('Annuler', 'Cancel')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {error && <p className="text-sm text-[#F19A9A]">{error}</p>}
      {notice && !error && (
        <p className="flex items-center gap-1.5 text-sm text-[#7FD8C8]">
          <CheckCircle2 className="w-4 h-4" />
          {notice}
        </p>
      )}
    </section>
  );
}
