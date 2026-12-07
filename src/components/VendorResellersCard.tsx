import React, { useEffect, useState } from 'react';
import { Award, Copy, Check, KeyRound, Monitor, Pause, Play, Plus, Search, Smartphone, Tag, Trash2, Users } from 'lucide-react';
import type { Lang } from '../types';
import { BulkPricesPanel } from './BulkPricesPanel';
import { DistributorCheck } from './DistributorsCard';
import { AnnouncePanel } from './AnnouncePanel';
import { PartsEditor, partsFromPrices, pricesFromParts, type Parts } from './PartsEditor';

interface ResellerRow {
  login: string;
  name: string;
  enabled: boolean;
  custom_prices: Record<string, number>;
  base_prices?: Record<string, number>;
  earnings?: {
    earned: number;
    paid: number;
    pending: number;
    available: number;
  };
  payment_phones?: { mtn?: string; orange?: string; locked_at?: number | null };
  last_login_at: number | null;
  promoted?: boolean;
  parent?: string | null;
  parent_name?: string | null;
  children_count?: number;
  network?: { sales: number; revenue: number; margin: number };
  devices?: { label: string; type: string; last_seen_at: number | null }[];
  stats?: {
    total_orders: number;
    succeeded_orders: number;
    revenue_fcfa: number;
    margin_fcfa: number;
  };
}

interface PlanRow {
  id: string;
  name: string;
  price_fcfa: number;
  free?: boolean;
  wholesale_fcfa?: number;
  customer_price?: { min?: number; max?: number; default?: number } | null;
}

const input =
  'w-full rounded-xl border border-[#0B3333] bg-[#041313] px-3 py-2.5 text-sm text-white placeholder:text-[#5E8585] focus:outline-none focus:border-[#137C7C]';
const btn = 'inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer';
const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0))} F`;

type CardMode = 'vendor' | 'promoted';

export function VendorResellersCard({ lang, keyConfigured, mode = 'vendor' }: { lang: Lang; keyConfigured: boolean; mode?: CardMode }) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const base = mode === 'promoted' ? '/api/v1/reseller/resellers' : '/api/v1/vendor/resellers';
  const ago = (ts: number) => {
    const m = Math.max(0, Math.round((Date.now() / 1000 - ts) / 60));
    if (m < 2) return t('en ligne', 'online');
    if (m < 60) return t(`il y a ${m} min`, `${m} min ago`);
    const h = Math.round(m / 60);
    if (h < 24) return t(`il y a ${h} h`, `${h} h ago`);
    return t(`il y a ${Math.round(h / 24)} j`, `${Math.round(h / 24)} d ago`);
  };
  const [list, setList] = useState<ResellerRow[] | null>(null);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newLogin, setNewLogin] = useState('');
  const [newDistributor, setNewDistributor] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [secret, setSecret] = useState<{
    login: string;
    password: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pricesFor, setPricesFor] = useState<string | null>(null);
  const [partsDraft, setPartsDraft] = useState<Parts>({});
  // Revendeur promu : son propre prix de base (plancher pour ses revendeurs)
  const [myBase, setMyBase] = useState<Record<string, number>>({});
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  // Recherche + séparation revendeurs simples / promus / ceux de mes promus
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'all' | 'simple' | 'promoted' | 'sub'>('all');

  const qq = q.trim().toLowerCase();
  const visible = (list || []).filter(
    (r) =>
      (kind === 'all' || (kind === 'simple' && !r.promoted && !r.parent) || (kind === 'promoted' && r.promoted) || (kind === 'sub' && Boolean(r.parent))) &&
      (!qq || r.login.toLowerCase().includes(qq) || (r.name || '').toLowerCase().includes(qq))
  );

  async function load() {
    const r = await fetch(base).catch(() => null);
    if (r?.ok) setList((await r.json()).resellers || []);
  }
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    if (!keyConfigured) return;
    fetch('/api/shop/catalog')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setPlans((d.plans || []).filter((p: PlanRow) => !p.free)))
      .catch(() => {});
    if (mode === 'promoted') {
      fetch('/api/v1/account/prices')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!d) return;
          const m: Record<string, number> = {};
          for (const p of d.plans || []) m[p.id] = p.base;
          setMyBase(m);
        })
        .catch(() => {});
    }
  }, [keyConfigured]);

  async function call(method: string, url: string, body?: object) {
    setBusy(true);
    setError('');
    try {
      const r = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(d.error || t('Une erreur est survenue.', 'Something went wrong.'));
        return null;
      }
      return d;
    } catch {
      setError(t('Erreur réseau.', 'Network error.'));
      return null;
    } finally {
      setBusy(false);
    }
  }

  // Identifiant tiré du nom si le vendeur ne l'a pas rempli (« Paul Douala » → « pauldouala »)
  const slug = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .replace(/^[._-]+/, '')
      .slice(0, 40);
  const effLogin = (newLogin.trim().toLowerCase() || slug(newName)).replace(/^[._-]+/, '');

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const login = effLogin;
    const d = await call('POST', base, {
      name: newName.trim() || login,
      login,
      modes: { direct: true, wallet: false },
      ...(mode === 'vendor' && newDistributor ? { promoted: true } : {}),
    });
    if (d) {
      setSecret({ login, password: d.generated_password });
      setNewDistributor(false);
      setNewName('');
      setNewLogin('');
      setShowCreate(false);
      load();
    }
  }

  async function toggle(r: ResellerRow) {
    if (
      await call('PUT', `${base}/${encodeURIComponent(r.login)}`, {
        enabled: !r.enabled,
      })
    )
      load();
  }

  async function togglePromoted(r: ResellerRow) {
    if (
      await call('PUT', `${base}/${encodeURIComponent(r.login)}`, {
        promoted: !r.promoted,
      })
    )
      load();
  }

  async function resetPassword(r: ResellerRow) {
    const d = await call('PUT', `${base}/${encodeURIComponent(r.login)}`, {
      reset_password: true,
    });
    if (d?.generated_password) setSecret({ login: r.login, password: d.generated_password });
  }

  async function remove(r: ResellerRow) {
    if (confirmDelete !== r.login) {
      setConfirmDelete(r.login);
      return;
    }
    setConfirmDelete(null);
    if (await call('DELETE', `${base}/${encodeURIComponent(r.login)}`)) load();
  }

  // Ce que coûte un forfait : prix Geny (vendeur) ou son propre prix de base (revendeur promu)
  const planCost = (p: PlanRow): number | null =>
    mode === 'promoted' ? (myBase[p.id] ?? null) : typeof p.wholesale_fcfa === 'number' ? p.wholesale_fcfa : null;
  const planFloor = (p: PlanRow) => (mode === 'promoted' ? myBase[p.id] : undefined);

  function openPrices(r: ResellerRow) {
    if (pricesFor === r.login) {
      setPricesFor(null);
      return;
    }
    setPartsDraft(partsFromPrices(plans, planCost, r.base_prices || {}, r.custom_prices || {}, planFloor, true));
    setPricesFor(r.login);
  }

  async function savePrices(r: ResellerRow) {
    const { base: bases } = pricesFromParts(plans, planCost, partsDraft, planFloor);
    if (
      await call('PUT', `${base}/${encodeURIComponent(r.login)}`, {
        base_prices: bases,
      })
    ) {
      setPricesFor(null);
      load();
    }
  }

  async function copySecret() {
    if (!secret) return;
    const text = `${t('Adresse', 'Address')} : ${window.location.origin}\n${t('Identifiant', 'Login')} : ${secret.login}\n${t('Mot de passe', 'Password')} : ${secret.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // copie impossible : le texte reste affiché
    }
  }

  return (
    <section className="rounded-2xl border border-[#0B3333] bg-[#061B1B] p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <Users className="w-5 h-5 text-[#159595]" />
          {t('Mes revendeurs', 'My resellers')}
          {list && <span className="text-xs text-[#9FC0C0] font-normal">({list.length})</span>}
        </div>
        <button type="button" onClick={() => setShowCreate((v) => !v)} className={`${btn} bg-[#137C7C] hover:bg-[#159595] text-white`}>
          <Plus className="w-4 h-4" />
          {t('Ajouter', 'Add')}
        </button>
      </div>

      {!keyConfigured && (
        <p className="text-xs rounded-lg bg-amber-400/10 text-amber-200 px-3 py-2">
          {t('Branchez d’abord votre clé API : vos revendeurs vendent avec votre clé.', 'Connect your API key first: your resellers sell with your key.')}
        </p>
      )}

      {error && <p className="text-xs rounded-lg bg-[#D92D20]/15 text-[#FF8A8A] px-3 py-2">{error}</p>}


      {secret && (
        <div className="rounded-xl border border-[#137C7C] bg-[#041313] p-4 space-y-2">
          <div className="text-sm font-semibold">{t('Accès du revendeur', 'Reseller access')}</div>
          <div className="text-xs text-[#9FC0C0]">
            {t(
              'Ce mot de passe ne sera plus affiché. Copiez-le et transmettez-le au revendeur.',
              'This password will not be shown again. Copy it and send it to the reseller.'
            )}
          </div>
          <div className="font-mono text-sm break-all">
            {secret.login} · <span className="text-[#19C7C8]">{secret.password}</span>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={copySecret} className={`${btn} bg-[#137C7C] text-white`}>
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? t('Copié', 'Copied') : t('Copier', 'Copy')}
            </button>
            <button type="button" onClick={() => setSecret(null)} className={`${btn} border border-[#0B3333] text-[#9FC0C0]`}>
              {t('J’ai noté', 'Done')}
            </button>
          </div>
        </div>
      )}

      {showCreate && (
        <form onSubmit={create} className="rounded-xl border border-[#0B3333] bg-[#041313] p-4 space-y-3">
          <input
            className={input}
            value={newName}
            maxLength={80}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t('Nom du revendeur', 'Reseller name')}
          />
          <input
            className={input}
            value={newLogin}
            maxLength={40}
            onChange={(e) => {
              setNewLogin(slug(e.target.value));
              setError('');
            }}
            placeholder={
              newName.trim() && slug(newName)
                ? `${t('Identifiant', 'Login')} : ${slug(newName)}`
                : t('Identifiant de connexion (ex : paul237)', 'Login (e.g. paul237)')
            }
          />
          {effLogin.length > 0 && effLogin.length < 3 && (
            <p className="text-[11px] text-amber-200">
              {t('L’identifiant doit avoir au moins 3 lettres ou chiffres.', 'The login needs at least 3 letters or digits.')}
            </p>
          )}
          {mode === 'vendor' && <DistributorCheck lang={lang} checked={newDistributor} onChange={setNewDistributor} />}
          {error && <p className="text-xs rounded-lg bg-[#D92D20]/15 text-[#FF8A8A] px-3 py-2">{error}</p>}
          <button type="submit" disabled={busy || effLogin.length < 3} className={`${btn} w-full py-2.5 bg-[#137C7C] hover:bg-[#159595] text-white text-sm`}>
            {t('Créer le revendeur', 'Create reseller')}
          </button>
        </form>
      )}

      {keyConfigured && <BulkPricesPanel lang={lang} base={base} promoted={mode === 'promoted'} onApplied={load} />}
      <AnnouncePanel lang={lang} base={base} />

      {list === null ? (
        <div className="h-16 rounded-xl bg-[#0B3333] animate-pulse" />
      ) : list.length === 0 ? (
        <p className="text-sm text-[#9FC0C0]">{t('Aucun revendeur pour le moment.', 'No resellers yet.')}</p>
      ) : (
        <div className="space-y-3">
          {(() => {
            const n = {
              all: list.length,
              simple: list.filter((r) => !r.promoted && !r.parent).length,
              promoted: list.filter((r) => r.promoted).length,
              sub: list.filter((r) => r.parent).length,
            };
            const opts: ['all' | 'simple' | 'promoted' | 'sub', string][] = [
              ['all', t('Tous', 'All')],
              ['simple', t('Simples', 'Simple')],
              ['promoted', t('Distributeurs', 'Distributors')],
            ];
            if (mode === 'vendor' && n.sub > 0) opts.push(['sub', t('De mes distributeurs', 'Under my distributors')]);
            return (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#5E8585] absolute left-3 top-3" />
                  <input
                    className={`${input} pl-9`}
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    aria-label={t('Rechercher un revendeur', 'Search a reseller')}
                    placeholder={t('Rechercher un nom ou @identifiant…', 'Search a name or @login…')}
                  />
                </div>
                {mode === 'vendor' && (
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('Type de revendeur', 'Reseller type')}>
                    {opts.map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={kind === k}
                        onClick={() => setKind(k)}
                        className={`${btn} border ${kind === k ? 'bg-[#137C7C] border-[#137C7C] text-white' : 'border-[#0B3333] text-[#9FC0C0]'}`}
                      >
                        {label} <span className="opacity-70">{n[k]}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
          {visible.length === 0 && <p className="text-sm text-[#9FC0C0]">{t('Aucun revendeur ne correspond.', 'No matching reseller.')}</p>}
          {visible.map((r) => (
            <div key={r.login} className="rounded-xl border border-[#0B3333] bg-[#041313] p-3 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold truncate">{r.name}</div>
                  <div className="text-xs text-[#9FC0C0] font-mono">@{r.login}</div>
                  {r.devices && r.devices.length > 0 ? (
                    r.devices.map((d) => (
                      <div key={d.label} className="text-[11px] text-[#9FC0C0] mt-0.5 flex items-center gap-1 min-w-0">
                        {d.type === 'desktop' ? <Monitor className="w-3 h-3 shrink-0" /> : <Smartphone className="w-3 h-3 shrink-0" />}
                        <span className="truncate">{d.label}</span>
                        {d.last_seen_at ? <span className="text-[#5E8585] shrink-0">· {ago(d.last_seen_at)}</span> : null}
                      </div>
                    ))
                  ) : (
                    <div className="text-[11px] text-[#5E8585] mt-0.5">{t('Pas connecté', 'Not signed in')}</div>
                  )}
                  {r.promoted && (
                    <div className="text-[11px] text-[#FFD166] mt-0.5">
                      {t('Distributeur', 'Distributor')}
                      {r.children_count ? ` · ${r.children_count} ${t('revendeur(s)', 'reseller(s)')}` : ''}
                    </div>
                  )}
                  {r.network && (r.children_count || r.network.sales > 0) ? (
                    <div className="text-[11px] text-[#9FC0C0] mt-0.5">
                      {t('Son réseau', 'Their network')} : {r.network.sales} {t('vente(s)', 'sale(s)')} · {fcfa(r.network.revenue)} ·{' '}
                      <span className="text-[#7FD8C8]">+{fcfa(r.network.margin)}</span>
                    </div>
                  ) : null}
                  {r.parent && mode === 'vendor' && (
                    <div className="text-[11px] text-[#9FC0C0] mt-0.5">
                      {t('Sous-revendeur de', 'Sub-reseller of')} {r.parent_name || r.parent}
                    </div>
                  )}
                </div>
                <span className={`text-[11px] rounded-full px-2 py-0.5 ${r.enabled ? 'bg-[#4ADE80]/10 text-[#7FE8A8]' : 'bg-amber-400/10 text-amber-200'}`}>
                  {r.enabled ? t('Actif', 'Active') : t('Suspendu', 'Suspended')}
                </span>
              </div>
              <div className={`grid ${mode === 'vendor' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'} gap-2 text-center`}>
                <Mini label={t('Ventes', 'Sales')} value={String(r.stats?.succeeded_orders || 0)} />
                <Mini label={t('Encaissé', 'Collected')} value={fcfa(r.stats?.revenue_fcfa || 0)} />
                <Mini
                  label={mode === 'promoted' ? t('Votre part', 'Your share') : t('Votre gain', 'Your profit')}
                  value={fcfa(r.stats?.margin_fcfa || 0)}
                  accent
                />
                {mode === 'vendor' && (
                  <Mini label={t('Ses gains à payer', 'Owed to them')} value={fcfa((r.earnings?.available || 0) + (r.earnings?.pending || 0))} />
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || !plans.length}
                  onClick={() => openPrices(r)}
                  className={`${btn} border border-[#0B3333] text-[#E9F9F8]`}
                >
                  <Tag className="w-3.5 h-3.5" />
                  {t('Prix', 'Prices')}
                </button>
                {mode === 'vendor' && !r.parent && (
                  <button type="button" disabled={busy} onClick={() => togglePromoted(r)} className={`${btn} border border-[#0B3333] text-[#FFD166]`}>
                    <Award className="w-3.5 h-3.5" />
                    {r.promoted ? t('Retirer distributeur', 'Remove distributor') : t('Faire distributeur', 'Make distributor')}
                  </button>
                )}
                <button type="button" disabled={busy} onClick={() => toggle(r)} className={`${btn} border border-[#0B3333] text-[#E9F9F8]`}>
                  {r.enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {r.enabled ? t('Suspendre', 'Suspend') : t('Réactiver', 'Reactivate')}
                </button>
                <button type="button" disabled={busy} onClick={() => resetPassword(r)} className={`${btn} border border-[#0B3333] text-[#E9F9F8]`}>
                  <KeyRound className="w-3.5 h-3.5" />
                  {t('Nouveau mot de passe', 'New password')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => remove(r)}
                  className={`${btn} border ${confirmDelete === r.login ? 'border-[#FF6B6B] bg-[#D92D20]/20' : 'border-[#0B3333]'} text-[#FF8A8A]`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {confirmDelete === r.login ? t('Confirmer la suppression', 'Confirm delete') : t('Supprimer', 'Delete')}
                </button>
              </div>
              {pricesFor === r.login && (
                <div className="space-y-2 border-t border-[#0B3333] pt-3">
                  <p className="text-[11px] text-[#9FC0C0]">
                    {t(
                      'Pour chaque forfait : ce que vous gagnez (Moi +). Ce revendeur fixe lui-même son prix client et garde la différence.',
                      'For each plan: what you earn (Me +). This reseller sets their own customer price and keeps the difference.'
                    )}
                  </p>
                  <PartsEditor
                    lang={lang}
                    plans={plans}
                    cost={planCost}
                    floor={planFloor}
                    promoted={mode === 'promoted'}
                    parts={partsDraft}
                    onChange={(id, v) => setPartsDraft((d) => ({ ...d, [id]: v }))}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => savePrices(r)}
                    className={`${btn} w-full py-2.5 bg-[#137C7C] hover:bg-[#159595] text-white text-sm`}
                  >
                    {t('Enregistrer les prix', 'Save prices')}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <p className="text-[11px] text-[#5E8585]">
        {mode === 'promoted'
          ? t(
              'Vous voyez les ventes et les codes de vos revendeurs. Votre part = ce qu’ils paient moins ce que vous payez.',
              'You see your resellers’ sales and codes. Your share = their base price minus yours.'
            )
          : t(
              'Vos revendeurs vendent avec votre clé API. Leurs ventes s’ajoutent aux vôtres et vous seul les voyez en détail. « Faire distributeur » permet à un revendeur de créer ses propres revendeurs : c’est lui qui les gère, vous voyez seulement le total de son réseau.',
              'Your resellers sell with your API key. Their sales add to yours and only you see the details. “Make distributor” lets a reseller create resellers: they manage them, you only see their network’s total.'
            )}
      </p>
    </section>
  );
}

function Mini({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-lg bg-[#061B1B] px-2 py-1.5">
      <div className="text-[10px] text-[#9FC0C0]">{label}</div>
      <div className={`text-xs font-bold ${accent ? 'text-[#7FD8C8]' : 'text-white'}`}>{value}</div>
    </div>
  );
}
