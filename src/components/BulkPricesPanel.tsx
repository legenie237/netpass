import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, ChevronUp, Coins, Search } from 'lucide-react';
import type { Lang } from '../types';
import { PartsEditor, computePrices, fcfa, partsFromPrices, pricesFromParts, type PartPlan, type Parts } from './PartsEditor';

const btn = 'inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer';
const CHIPS = [50, 100, 150, 200];
interface Pick {
  login: string;
  name: string;
  promoted?: boolean;
  parent?: string | null;
}
type Kind = 'all' | 'simple' | 'promoted';
type Who = 'all' | 'distrib' | 'simple' | 'pick';

// « Prix pour tous » : prix Geny + ma part + part du revendeur, appliqué à tous ses revendeurs (et aux futurs)
export function BulkPricesPanel({
  lang,
  base,
  promoted = false,
  onApplied,
}: {
  lang: Lang;
  base: string; // ex. /api/v1/vendor/resellers
  promoted?: boolean;
  onApplied?: () => void;
}) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);
  const url = `${base}-prices`;
  const [open, setOpen] = useState(false);
  const [plans, setPlans] = useState<PartPlan[] | null>(null);
  const [count, setCount] = useState(0);
  const [parts, setParts] = useState<Parts>({});
  const [me, setMe] = useState('');
  const [them, setThem] = useState('');
  const [myBase, setMyBase] = useState<Record<string, number>>({});
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Pour qui : tous (et les futurs) ou seulement les revendeurs cochés
  // 07/12 : un prix général par rang (vendeur/admin) : distributeurs ou revendeurs simples
  const [who, setWho] = useState<Who>(promoted ? 'all' : 'distrib');
  const [people, setPeople] = useState<Pick[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<Kind>('all');
  const [warn, setWarn] = useState<{ zero_me: string[]; zero_them: string[] }>({
    zero_me: [],
    zero_them: [],
  });

  // Ce que le forfait vous coûte : prix Geny (vendeur, admin) ou votre propre prix de base (revendeur promu)
  const costOf =
    (mb: Record<string, number>) =>
    (p: PartPlan): number | null =>
      promoted ? (mb[p.id] ?? null) : typeof p.wholesale_fcfa === 'number' ? p.wholesale_fcfa : null;
  const cost = costOf(myBase);
  const floor = (p: PartPlan) => (promoted ? myBase[p.id] : undefined);

  const rangQS = (w: Who) => (w === 'distrib' || w === 'simple' ? `?rang=${w}` : '');
  async function load(w: Who = who) {
    const [g, c, a, l] = await Promise.all([
      fetch(url + rangQS(w))
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('/api/shop/catalog')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      promoted
        ? fetch('/api/v1/account/prices')
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),
      fetch(base)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);
    // Seulement ses revendeurs directs (pas ceux de ses revendeurs promus)
    setPeople(((l?.resellers || []) as Pick[]).filter((r) => promoted || !r.parent));
    const list = ((c?.plans || []) as PartPlan[]).filter((p) => !p.free && p.price_fcfa > 0);
    const mb: Record<string, number> = {};
    for (const p of a?.plans || []) mb[p.id] = p.base;
    setMyBase(mb);
    setPlans(list);
    setCount(g?.resellers || 0);
    setWarn({
      zero_me: g?.warnings?.zero_me || [],
      zero_them: g?.warnings?.zero_them || [],
    });
    const pr = partsFromPrices(list, costOf(mb), g?.base_prices || {}, g?.custom_prices || {}, (p) => (promoted ? mb[p.id] : undefined));
    setParts(pr);
    const first = list.find((p) => pr[p.id]);
    if (first) {
      setMe(pr[first.id].me);
      setThem(pr[first.id].them);
    }
  }
  useEffect(() => {
    load();
  }, []);

  // Les deux montants simples s'appliquent à tous les forfaits
  function setAll(nextMe: string, nextThem: string) {
    setMe(nextMe);
    setThem(nextThem);
    setConfirm(false);
    setMsg(null);
    if (!plans) return;
    const p: Parts = {};
    for (const pl of plans) if (cost(pl) !== null) p[pl.id] = { me: nextMe, them: nextThem };
    setParts(p);
  }

  async function apply() {
    if (!confirm) {
      setConfirm(true);
      return;
    }
    const { base: b } = pricesFromParts(plans || [], cost, parts, floor);
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          who === 'pick'
            ? { base_prices: b, logins: picked }
            : {
                base_prices: b,
                ...(who === 'distrib' || who === 'simple' ? { rang: who } : {}),
                ...(Number(me) > 0 ? { my_part: Number(me) } : {}),
              }
        ),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok)
        setMsg({
          ok: false,
          text: d.error || t('Une erreur est survenue.', 'Something went wrong.'),
        });
      else {
        setMsg({
          ok: true,
          text: t(`Prix appliqués à ${d.updated} revendeur(s).`, `Prices applied to ${d.updated} reseller(s).`),
        });
        onApplied?.();
        if (who === 'pick') setPicked([]);
        else load();
      }
    } catch {
      setMsg({ ok: false, text: t('Erreur réseau.', 'Network error.') });
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }

  const names = (l: string[]) => (l.length > 3 ? `${l.slice(0, 3).join(', ')}…` : l.join(', '));
  const ex = plans?.find((p) => cost(p) !== null && parts[p.id]);
  const exR = ex ? computePrices(ex, cost(ex)!, Number(parts[ex.id].me) || 0, 0, floor(ex)) : null;
  const ready = Object.values(parts).some((v) => v.me !== '') && (who !== 'pick' || picked.length > 0);
  const n = who === 'pick' ? picked.length : count;
  const qq = q.trim().toLowerCase();
  const shown = people.filter(
    (r) =>
      (kind === 'all' || (kind === 'promoted' ? r.promoted : !r.promoted)) &&
      (!qq || r.login.toLowerCase().includes(qq) || (r.name || '').toLowerCase().includes(qq))
  );
  const toggle = (l: string) => {
    setConfirm(false);
    setPicked((p) => (p.includes(l) ? p.filter((x) => x !== l) : [...p, l]));
  };
  const chip = (on: boolean) => `${btn} border ${on ? 'bg-[#137C7C] border-[#137C7C] text-white' : 'border-[#0B3333] text-[#9FC0C0]'}`;

  const chipRow = (value: string, onPick: (v: string) => void, label: string) => (
    <div className="space-y-1.5">
      <div className="text-[11px] text-[#9FC0C0]">{label}</div>
      <div className="flex flex-wrap items-center gap-1.5">
        {CHIPS.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => onPick(String(g))}
            className={`${btn} border ${value === String(g) ? 'bg-[#137C7C] border-[#137C7C] text-white' : 'border-[#137C7C] text-[#19C7C8]'}`}
          >
            +{fcfa(g)}
          </button>
        ))}
        <input
          className="w-24 rounded-xl border border-[#0B3333] bg-[#061B1B] px-2 py-2 text-xs text-white placeholder:text-[#5E8585] focus:outline-none focus:border-[#137C7C]"
          inputMode="numeric"
          aria-label={label}
          placeholder={t('Autre…', 'Other…')}
          value={CHIPS.map(String).includes(value) ? '' : value}
          onChange={(e) => onPick(e.target.value.replace(/[^0-9]/g, ''))}
        />
      </div>
    </div>
  );

  return (
    <div className="rounded-xl border border-[#137C7C]/50 bg-[#041313] p-4 space-y-3">
      <div className="flex items-start gap-2">
        <Coins className="w-5 h-5 text-[#19C7C8] shrink-0" />
        <div className="min-w-0">
          <div className="text-sm font-bold">{t('Prix de mes revendeurs', 'My resellers’ prices')}</div>
          <div className="text-[11px] text-[#9FC0C0]">
            {promoted
              ? t(
                  'Choisissez ce que vous gagnez en plus de votre prix. Vos revendeurs paient ce prix pour chaque forfait.',
                  'Choose what you earn on top of your price. Your resellers pay this price for each plan.'
                )
              : t(
                  'Choisissez ce que vous gagnez en plus du prix Geny, avec un prix pour vos distributeurs et un autre pour vos revendeurs simples. Chacun fixe ensuite son propre prix client.',
                  'Choose what you earn on top of the Geny price. Your resellers pay this price; your distributors also set their own customer price.'
                )}
          </div>
        </div>
      </div>
      {warn.zero_me.length > 0 && (
        <div className="flex gap-2 rounded-lg bg-[#D92D20]/15 border border-[#FF6B6B]/40 px-3 py-2 text-xs text-[#FFD0D0]">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#FF8A8A]" />
          <span>
            {t(
              `${warn.zero_me.length} revendeur(s) ne vous rapportent rien sur au moins un forfait (${names(warn.zero_me)}). Choisissez votre part ci-dessous puis cliquez « Appliquer ».`,
              `${warn.zero_me.length} reseller(s) earn you nothing on at least one plan (${names(warn.zero_me)}). Pick your cut below, then click “Apply”.`
            )}
          </span>
        </div>
      )}
      {warn.zero_them.length > 0 && (
        <div className="flex gap-2 rounded-lg bg-amber-400/10 border border-amber-400/30 px-3 py-2 text-xs text-amber-100">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-300" />
          <span>
            {t(
              `${warn.zero_them.length} distributeur(s) ne gagnent rien sur au moins un forfait (${names(warn.zero_them)}) : leur prix client est égal à ce qu’ils paient. Dites-leur de monter leur prix dans Compte › « Mes prix de vente ».`,
              `${warn.zero_them.length} reseller(s) earn nothing on at least one plan (${names(warn.zero_them)}): their customer price equals what they pay. Ask them to raise it in “My money”.`
            )}
          </span>
        </div>
      )}
      {plans === null ? (
        <div className="h-16 rounded-xl bg-[#0B3333] animate-pulse" />
      ) : plans.length === 0 ? (
        <p className="text-sm text-[#9FC0C0]">{t('Aucun forfait disponible pour le moment.', 'No plan available right now.')}</p>
      ) : (
        <>
          {chipRow(me, (v) => setAll(v, ''), t('Je gagne, sur chaque forfait vendu :', 'I earn, on each plan sold:'))}
          {ex && exR && (
            <div className="rounded-lg bg-[#061B1B] border border-[#0B3333] px-3 py-2 text-xs space-y-0.5">
              <div className="text-[#9FC0C0]">
                {t('Exemple', 'Example')} : {ex.name}
              </div>
              <div className="text-white leading-relaxed">
                {promoted ? t('Je paie', 'I pay') : 'Geny'} {fcfa(cost(ex)!)} +{' '}
                <b className={exR.me > 0 ? 'text-[#5FE0E0]' : 'text-[#FF8A8A]'}>
                  {t('vous', 'you')} {fcfa(exR.me)}
                </b>{' '}
                = {t('votre revendeur paie', 'your reseller pays')} <b>{fcfa(exR.base)}</b>
              </div>
              <div className="text-[#9FC0C0]">
                {promoted
                  ? t('Vos revendeurs paient ce prix. Ils peuvent vendre plus cher et garder la différence.', 'Your resellers pay this price. They can sell higher and keep the difference.')
                  : t(
                      'Il paie ce prix. Il peut choisir un prix client plus haut et garder la différence. Un prix fixé pour une personne précise (fiche du revendeur) passe toujours avant.',
                      'A simple reseller pays this price. A distributor chooses their own customer price and keeps the difference.'
                    )}
              </div>
            </div>
          )}
          {(people.length > 0 || !promoted) && (
            <div className="space-y-2">
              <div className="text-[11px] text-[#9FC0C0]">{t('Pour qui ?', 'For whom?')}</div>
              <div className="flex flex-wrap gap-1.5">
                {(promoted
                  ? ([['all', t('Tous mes revendeurs', 'All my resellers')]] as [Who, string][])
                  : ([
                      ['distrib', t('Mes distributeurs', 'My distributors')],
                      ['simple', t('Mes revendeurs simples', 'My simple resellers')],
                    ] as [Who, string][])
                ).map(([w, label]) => (
                  <button
                    key={w}
                    type="button"
                    aria-pressed={who === w}
                    onClick={() => {
                      setWho(w);
                      setConfirm(false);
                      setMsg(null);
                      load(w);
                    }}
                    className={chip(who === w)}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={who === 'pick'}
                  onClick={() => {
                    setWho('pick');
                    setConfirm(false);
                  }}
                  className={chip(who === 'pick')}
                >
                  {t('Choisir des personnes', 'Pick people')}
                </button>
              </div>
              {who === 'pick' && (
                <div className="rounded-lg border border-[#0B3333] bg-[#061B1B] p-2 space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#5E8585] absolute left-2.5 top-2.5" />
                    <input
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      aria-label={t('Rechercher un revendeur', 'Search a reseller')}
                      placeholder={t('Rechercher un nom ou @identifiant…', 'Search a name or @login…')}
                      className="w-full pl-8 pr-2 py-2 rounded-lg bg-[#041313] border border-[#0B3333] text-xs text-white placeholder:text-[#5E8585] focus:outline-none focus:border-[#137C7C]"
                    />
                  </div>
                  {!promoted && (
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ['all', t('Tous', 'All')],
                          ['simple', t('Simples', 'Simple')],
                          ['promoted', t('Distributeurs', 'Distributors')],
                        ] as [Kind, string][]
                      ).map(([k, label]) => (
                        <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`${chip(kind === k)} py-1`}>
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="max-h-56 overflow-y-auto divide-y divide-[#0B3333]">
                    {shown.length === 0 ? (
                      <p className="text-xs text-[#5E8585] py-2">{t('Aucun revendeur trouvé.', 'No reseller found.')}</p>
                    ) : (
                      shown.map((r) => {
                        const on = picked.includes(r.login);
                        return (
                          <button
                            key={r.login}
                            type="button"
                            role="checkbox"
                            aria-checked={on}
                            onClick={() => toggle(r.login)}
                            className="w-full flex items-center gap-2 py-2 text-left cursor-pointer"
                          >
                            <span
                              className={`w-5 h-5 shrink-0 rounded-md border flex items-center justify-center ${on ? 'bg-[#137C7C] border-[#137C7C]' : 'border-[#5E8585]'}`}
                            >
                              {on && <Check className="w-3.5 h-3.5 text-white" />}
                            </span>
                            <span className="min-w-0 flex-1 text-xs">
                              <span className="text-white break-words">{r.name || r.login}</span> <span className="text-[#5E8585] font-mono">@{r.login}</span>
                            </span>
                            {r.promoted && <span className="text-[10px] font-bold text-[#FFD166] shrink-0">{t('DISTRIBUTEUR', 'DISTRIBUTOR')}</span>}
                          </button>
                        );
                      })
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#9FC0C0]">
                    <span>
                      {picked.length} {t('choisi(s)', 'picked')}
                    </span>
                    <span className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirm(false);
                          setPicked(Array.from(new Set([...picked, ...shown.map((r) => r.login)])));
                        }}
                        className="underline cursor-pointer"
                      >
                        {t('Tout cocher', 'Check all')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirm(false);
                          setPicked([]);
                        }}
                        className="underline cursor-pointer"
                      >
                        {t('Tout décocher', 'Uncheck all')}
                      </button>
                    </span>
                  </div>
                  <p className="text-[11px] text-[#5E8585]">
                    {t(
                      'Prix rien qu’à eux : seuls les revendeurs cochés changent, et le prix général ne l’écrasera plus.',
                      'Only checked resellers change. Others and future resellers keep their prices.'
                    )}
                  </p>
                </div>
              )}
            </div>
          )}
          <button
            type="button"
            disabled={busy || !ready}
            onClick={apply}
            className={`${btn} w-full py-2.5 text-sm text-white ${confirm ? 'bg-[#D97706] hover:bg-[#B45309]' : 'bg-[#137C7C] hover:bg-[#159595]'}`}
          >
            {who === 'pick' && n === 0
              ? t('Cochez au moins un revendeur', 'Check at least one reseller')
              : n === 0
                ? t('Enregistrer pour mes futurs revendeurs', 'Save for my future resellers')
                : confirm
                  ? t(`Confirmer : appliquer à ${n} revendeur(s)`, `Confirm: apply to ${n} reseller(s)`)
                  : who === 'pick'
                    ? t(`Appliquer aux ${n} revendeur(s) choisi(s)`, `Apply to the ${n} picked reseller(s)`)
                    : who === 'distrib'
                      ? t(`Appliquer à mes ${count} distributeur(s)`, `Apply to my ${count} distributor(s)`)
                      : who === 'simple'
                        ? t(`Appliquer à mes ${count} revendeur(s) simple(s)`, `Apply to my ${count} simple reseller(s)`)
                        : t(`Appliquer à mes ${count} revendeur(s)`, `Apply to my ${count} reseller(s)`)}
          </button>
          {msg && <p className={`text-xs rounded-lg px-3 py-2 ${msg.ok ? 'bg-[#4ADE80]/10 text-[#7FE8A8]' : 'bg-[#D92D20]/15 text-[#FF8A8A]'}`}>{msg.text}</p>}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="w-full flex items-center gap-2 text-left text-xs text-[#9FC0C0] hover:text-white cursor-pointer"
          >
            <span className="flex-1">{t('Montants différents selon le forfait', 'Different amounts per plan')}</span>
            {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {open && (
            <div className="border-t border-[#0B3333] pt-3">
              <PartsEditor
                lang={lang}
                plans={plans}
                cost={cost}
                floor={floor}
                promoted={promoted}
                parts={parts}
                onChange={(id, v) => {
                  setConfirm(false);
                  setMe('');
                  setThem('');
                  setParts((d) => ({ ...d, [id]: v }));
                }}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
