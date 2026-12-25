// Vendre un forfait : choisir, numéro, opérateur, payer, puis le code s'affiche
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PortalMe } from '../types';
import { api, ApiError, copier, duree, fcfa, lienWhatsApp, octets, texteApplis } from './api';
import { Alert, Button, Card, Field, Icon, Segments, Spinner, inputCls } from './ui';
import { derniersNumeros, joliNumero, retenirNumero } from './Comptoir';

interface Plan {
  id: string;
  name: string;
  quota_bytes: number | null;
  duration_value: number;
  duration_unit: string;
  device_limit: number | null;
  price_fcfa: number;
  free: boolean;
  modes: string[];
}
interface Operator {
  id: 'mtn' | 'orange';
  name: string;
  short?: string;
  prefixes?: string[];
}
type Etape = 'choix' | 'otp' | 'attente' | 'fini' | 'echec';
type Mode = 'nouveau' | 'recharge';
interface Lookup {
  rechargeable?: boolean;
  balance?: { plan_name?: string; status?: string; remaining_bytes?: number | null; expires_at?: number | null; devices_online?: number; device_limit?: number | null };
  plans?: { id: string; effect?: string }[];
}
const ETATS: Record<string, string> = { unused: 'Pas encore utilisé', active: 'En cours', expired: 'Expiré', used_up: 'Épuisé' };
const EFFETS: Record<string, string> = { stack: 's’ajoute à ce qui reste', renew: 'renouvelle le forfait', replace: 'remplace le forfait actuel', start: 'démarre maintenant' };
const dateCourte = (s?: number | null) => (s ? new Date(s * 1000).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');

const norm9 = (v: string) => {
  const d = v.replace(/\D/g, '').replace(/^(00)?237/, '');
  return /^6\d{8}$/.test(d) ? d : '';
};

// 25/12 : la vente en attente est gardée sur ce téléphone. Si la page se recharge pendant que la personne valide
// sur son téléphone (appli fermée, appel, code USSD), on reprend le suivi et le code s'affiche quand même.
const CLE_ATTENTE = 'np_vente_en_cours';
interface EnAttente {
  ref: string;
  login: string;
  t: number;
  recharge?: string;
}
function lireAttente(login: string): EnAttente | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(CLE_ATTENTE) || 'null');
    return v && typeof v.ref === 'string' && v.login === login && Date.now() - v.t < 45 * 60_000 ? v : null;
  } catch {
    return null;
  }
}
function garderAttente(v: EnAttente | null) {
  try {
    if (v) window.localStorage.setItem(CLE_ATTENTE, JSON.stringify(v));
    else window.localStorage.removeItem(CLE_ATTENTE);
  } catch {
    // sans importance : la vente reste dans « Mes ventes »
  }
}
const RATEE = ['failed', 'expired', 'refunded'];
const nomOp = (o: string) => (o === 'orange' ? 'Orange Money' : 'MTN MoMo');
const codeOp = (o: string) => (o === 'orange' ? '#150#' : '*126#');

export function Vendre({ me, onPhonesSaved, recharger = false, planInitial = '' }: { me: PortalMe; onPhonesSaved: () => void; recharger?: boolean; planInitial?: string }) {
  const [mode, setMode] = useState<Mode>(recharger ? 'recharge' : 'nouveau');
  const [code, setCode] = useState('');
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [cherche, setCherche] = useState(false);
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [ops, setOps] = useState<Operator[]>([]);
  const [err, setErr] = useState('');
  const [planId, setPlanId] = useState(planInitial);
  // Forfait choisi depuis l'accueil : la liste reste repliée, on va droit au paiement
  const [replie, setReplie] = useState(Boolean(planInitial) && !recharger);
  const [recents] = useState<string[]>(() => derniersNumeros());
  const [tel, setTel] = useState('');
  const [op, setOp] = useState<'mtn' | 'orange' | ''>('');
  const [busy, setBusy] = useState(false);
  const [etape, setEtape] = useState<Etape>('choix');
  const [order, setOrder] = useState<any>(null);
  const [otp, setOtp] = useState('');
  const [copie, setCopie] = useState(false);
  const poll = useRef<number | null>(null);
  const verifier = useRef<(() => void) | null>(null);
  const isReseller = me.role === 'reseller';
  const locked = me.phones || null;

  async function charger(force = false) {
    setErr('');
    try {
      const c = await api<any>(`/api/shop/catalog${force ? '?refresh=1' : ''}`);
      const list: Plan[] = (c.plans || []).filter((p: Plan) => !p.free || p.price_fcfa === 0);
      setPlans(list);
      setOps(c.operators || []);
      if (list.length && (!planId || !list.some((p) => p.id === planId))) {
        setPlanId(list.find((p) => !p.free)?.id || list[0].id);
        setReplie(false);
      }
    } catch (e: any) {
      setErr(e.message);
      setPlans([]);
    }
  }
  useEffect(() => {
    charger();
    let parti = false;
    const garde = lireAttente(me.login || '');
    if (garde) {
      api<any>(`/api/shop/orders/${encodeURIComponent(garde.ref)}`)
        .then((o) => {
          if (parti || poll.current) return;
          if (RATEE.includes(o.status)) return garderAttente(null);
          if (garde.recharge) {
            setMode('recharge');
            setCode(garde.recharge);
          }
          setOrder(o);
          setOp(o.customer?.operator === 'orange' ? 'orange' : 'mtn');
          if (o.customer?.phone) setTel(o.customer.phone);
          if (o.status === 'succeeded') return terminer();
          setEtape(o.payment?.requires_otp ? 'otp' : 'attente');
          if (!o.payment?.requires_otp) suivre(garde.ref, o.order_token);
        })
        .catch(() => undefined);
    }
    // Retour sur la page après la validation du paiement : on vérifie tout de suite
    const retour = () => {
      if (document.visibilityState === 'visible') verifier.current?.();
    };
    document.addEventListener('visibilitychange', retour);
    return () => {
      parti = true;
      document.removeEventListener('visibilitychange', retour);
      arreter();
    };
  }, []);

  // Revendeur : il paie avec son numéro verrouillé de l'opérateur choisi
  useEffect(() => {
    if (!isReseller || !locked) return;
    if (!op) setOp(locked.mtn ? 'mtn' : locked.orange ? 'orange' : '');
  }, [isReseller, locked?.mtn, locked?.orange]);
  useEffect(() => {
    if (isReseller && locked && op) setTel((op === 'mtn' ? locked.mtn : locked.orange) || '');
  }, [op, isReseller]);

  // Vendeur ou admin : l'opérateur est deviné d'après le numéro
  useEffect(() => {
    if (isReseller) return;
    const n = norm9(tel);
    if (!n) return;
    const found = ops.find((o) => (o.prefixes || []).some((p) => n.startsWith(String(p).replace(/^237/, ''))));
    if (found) setOp(found.id);
    else if (n.startsWith('64')) setOp('orange'); // la liste de Geny peut ne citer que 640
  }, [tel, ops, isReseller]);

  // Recharge : seuls les forfaits que Geny accepte sur ce code
  const effets = useMemo(() => new Map((lookup?.plans || []).map((p) => [p.id, p.effect || ''])), [lookup]);
  const visibles = useMemo(() => (mode === 'recharge' ? (plans || []).filter((p) => effets.has(p.id) && !(p.free || p.price_fcfa === 0)) : plans || []), [plans, mode, effets]);
  useEffect(() => {
    if (mode === 'recharge' && visibles.length && !visibles.some((p) => p.id === planId)) setPlanId(visibles[0].id);
  }, [mode, visibles]);
  const plan = useMemo(() => visibles.find((p) => p.id === planId) || null, [visibles, planId]);

  async function verifierCode(e?: React.FormEvent) {
    e?.preventDefault();
    const c = code.trim().replace(/^geny-/i, 'GENY-');
    if (!c) return setErr('Collez ou tapez le code du client.');
    setCherche(true);
    setErr('');
    setLookup(null);
    try {
      setLookup(await api<Lookup>('/api/shop/codes/lookup', { body: { code: c } }));
    } catch (e: any) {
      setErr(String(e.message || 'Code introuvable.').replace(/application Geny/g, 'application de connexion'));
    } finally {
      setCherche(false);
    }
  }
  const gratuit = Boolean(plan && (plan.free || plan.price_fcfa === 0));

  function arreter() {
    if (poll.current) window.clearTimeout(poll.current);
    poll.current = null;
    verifier.current = null;
  }
  function terminer() {
    arreter();
    garderAttente(null);
    setEtape('fini');
  }
  // Suivi du paiement. Un paiement refusé s'affiche tout de suite ; l'opérateur peut encore le confirmer en retard,
  // donc on continue à regarder quelques minutes et le code s'affiche si le paiement passe finalement.
  function suivre(ref: string, token: string, essai = 0, rates = 0) {
    let lance = false;
    const regarder = async () => {
      if (lance) return;
      lance = true;
      if (poll.current) window.clearTimeout(poll.current);
      const tour = poll.current;
      let ratee = rates > 0;
      try {
        const o = await api<any>(`/api/shop/orders/${encodeURIComponent(ref)}`, { headers: { 'X-Order-Token': token } });
        if (poll.current !== tour) return; // la personne est revenue en arrière
        setOrder((prev: any) => ({ ...prev, ...o, order_token: token }));
        if (o.status === 'succeeded') return terminer();
        ratee = RATEE.includes(o.status);
        setEtape(ratee ? 'echec' : 'attente');
        if (ratee) garderAttente(null);
        if (ratee && o.final) return arreter();
      } catch {
        // coupure internet : on réessaie
        if (poll.current !== tour) return;
      }
      if (ratee ? rates < 12 : essai < 400) suivre(ref, token, essai + 1, ratee ? rates + 1 : 0);
      else arreter();
    };
    verifier.current = regarder;
    poll.current = window.setTimeout(regarder, rates ? 15_000 : essai < 20 ? 3000 : essai < 120 ? 6000 : 10_000);
  }

  async function payer() {
    setErr('');
    if (!plan) return setErr('Choisissez un forfait.');
    if (mode === 'recharge' && !lookup) return setErr('Vérifiez d’abord le code à recharger.');
    const n = norm9(tel);
    if (!gratuit && !n) return setErr('Entrez un numéro à 9 chiffres qui commence par 6.');
    if (!gratuit && !op) return setErr('Choisissez MTN MoMo ou Orange Money.');
    setBusy(true);
    try {
      const topup = mode === 'recharge' ? code.trim().replace(/^geny-/i, 'GENY-') : undefined;
      const o = await api<any>('/api/shop/orders', { body: { plan_id: plan.id, mode: 'direct', customer: { phone: n, operator: op || undefined }, ...(topup ? { topup_code: topup } : {}) } });
      setOrder(o);
      if (!isReseller && n) retenirNumero(n);
      garderAttente({ ref: o.order_ref, login: me.login || '', t: Date.now(), ...(topup ? { recharge: topup } : {}) });
      if (o.status === 'succeeded') terminer();
      else if (o.payment?.requires_otp) setEtape('otp');
      else {
        setEtape('attente');
        suivre(o.order_ref, o.order_token);
      }
    } catch (e: any) {
      if (e instanceof ApiError && e.data?.order) {
        setOrder(e.data.order);
        setEtape('echec');
      }
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function envoyerOtp() {
    if (!order) return;
    setBusy(true);
    setErr('');
    try {
      const o = await api<any>(`/api/shop/orders/${encodeURIComponent(order.order_ref)}/otp`, { body: { otp: otp.trim() }, headers: { 'X-Order-Token': order.order_token } });
      setOrder((p: any) => ({ ...p, ...o }));
      if (o.status === 'succeeded') terminer();
      else {
        setEtape('attente');
        suivre(order.order_ref, order.order_token);
      }
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  function recommencer() {
    arreter();
    garderAttente(null);
    setEtape('choix');
    setOrder(null);
    setOtp('');
    setErr('');
    setCopie(false);
    if (!isReseller) setTel('');
    setLookup(null);
    setCode('');
  }

  if (isReseller && me.phones_required) return <NumerosPaiement onSaved={onPhonesSaved} />;

  if (etape === 'fini' && order) {
    const rechargeOk = mode === 'recharge';
    if (rechargeOk && !order.code) order.code = code.trim().replace(/^geny-/i, 'GENY-');
    const texte = (rechargeOk ? `Votre code Netpass ${order.code} a été rechargé (${order.plan_name || plan?.name || ''}).` : `Votre code Netpass (${order.plan_name || plan?.name || ''}) : ${order.code}`) + texteApplis();
    return (
      <div className="flex flex-col gap-4">
        <Card className="p-5 flex flex-col gap-3 items-center text-center">
          <span className="w-14 h-14 rounded-full bg-success/15 text-success inline-flex items-center justify-center">
            <Icon name="check" size={30} />
          </span>
          <h2 className="m-0 text-xl font-bold">{rechargeOk ? 'Code rechargé' : 'Paiement réussi'}</h2>
          <p className="m-0 text-base-content/75">{order.plan_name || plan?.name}</p>
          <div className="w-full font-mono text-xl tracking-wide bg-base-200 rounded-field px-3 py-3 break-all select-all">{order.code || 'Votre code est dans « Mes ventes »'}</div>
          <div className="grid grid-cols-2 gap-2 w-full">
            <Button
              kind="secondary"
              onClick={async () => {
                setCopie(await copier(order.code));
              }}
            >
              <Icon name="copy" size={18} />
              {copie ? 'Copié' : 'Copier'}
            </Button>
            <a href={lienWhatsApp(texte, isReseller ? undefined : tel)} target="_blank" rel="noreferrer" className="min-h-12 rounded-field font-semibold text-base inline-flex items-center justify-center gap-2 bg-[#15803d] text-white">
              <Icon name="share" size={18} />
              WhatsApp
            </a>
          </div>
        </Card>
        <Button onClick={recommencer}>{rechargeOk ? 'Recharger un autre code' : 'Nouvelle vente'}</Button>
      </div>
    );
  }

  if (etape === 'attente' || etape === 'otp' || etape === 'echec') {
    return (
      <div className="flex flex-col gap-4">
        <Card className="p-5 flex flex-col gap-3">
          {etape === 'attente' ? (
            <>
              <div className="flex items-center gap-3">
                <Spinner />
                <h2 className="m-0 text-lg font-bold">En attente du paiement</h2>
              </div>
              <p className="m-0 text-base-content/75">
                Validez le paiement de <b>{fcfa(order?.customer_price ?? plan?.price_fcfa)}</b> sur le téléphone {norm9(tel) ? <b>{norm9(tel)}</b> : null} ({nomOp(op)}). Le code s’affiche ici tout seul.
              </p>
              <p className="m-0 text-sm text-base-content/75">
                Rien ne s’affiche sur le téléphone ? Composez <b>{codeOp(op)}</b> et validez le paiement en attente. Vérifiez aussi que le solde suffit.
              </p>
              <p className="m-0 text-sm text-base-content/70">Si vous quittez cette page après avoir payé, le code sera dans « Mes ventes ».</p>
              {order?.payment?.otp_instruction ? <Alert tone="teal">{order.payment.otp_instruction}</Alert> : null}
            </>
          ) : etape === 'otp' ? (
            <>
              <h2 className="m-0 text-lg font-bold">Code de confirmation</h2>
              <p className="m-0 text-base-content/75">{order?.payment?.otp_instruction || 'Entrez le code reçu par SMS pour confirmer le paiement.'}</p>
              <input className={inputCls} inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={(e) => setOtp(e.target.value)} aria-label="Code de confirmation" />
              <Button onClick={envoyerOtp} loading={busy} disabled={!otp.trim()}>
                Confirmer
              </Button>
            </>
          ) : (
            <>
              <h2 className="m-0 text-lg font-bold text-error">Paiement non abouti</h2>
              <p className="m-0 text-base-content/75">{order?.failure?.message || err || 'Le paiement a été refusé ou n’a pas été validé à temps.'}</p>
              <ul className="m-0 pl-5 text-sm text-base-content/75 flex flex-col gap-1">
                <li>
                  Vérifiez que le solde {nomOp(op)} couvre <b>{fcfa(order?.customer_price ?? plan?.price_fcfa)}</b> et les frais.
                </li>
                <li>
                  Au prochain essai, validez vite avec votre code secret. Si rien ne s’affiche, composez <b>{codeOp(op)}</b>.
                </li>
                <li>Si l’argent est quand même parti, ne payez pas une deuxième fois : le code arrivera dans « Mes ventes » dès que l’opérateur confirme.</li>
              </ul>
            </>
          )}
          {err && etape !== 'echec' ? <Alert>{err}</Alert> : null}
        </Card>
        <Button kind="secondary" onClick={recommencer}>
          {etape === 'echec' ? 'Réessayer' : 'Annuler et revenir'}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Segments<Mode>
        value={mode}
        onChange={(m) => {
          setMode(m);
          setErr('');
        }}
        items={[
          { id: 'nouveau', label: 'Nouveau code' },
          { id: 'recharge', label: 'Recharger / vérifier' },
        ]}
      />
      {mode === 'recharge' ? (
        <section className="flex flex-col gap-2.5">
          <h2 className="m-0 text-lg font-bold">Code du client</h2>
          <form onSubmit={verifierCode} className="flex gap-2">
            <input className={`${inputCls} font-mono`} placeholder="GENY-XXXX-XXXX" value={code} onChange={(e) => { setCode(e.target.value); setLookup(null); }} autoCapitalize="characters" aria-label="Code à vérifier ou recharger" />
            <Button type="submit" loading={cherche} className="shrink-0 px-4">
              Vérifier
            </Button>
          </form>
          {lookup?.balance ? (
            <Card className="p-3.5 grid grid-cols-2 gap-2 text-sm">
              <Info t="Forfait" v={lookup.balance.plan_name || '—'} />
              <Info t="État" v={ETATS[lookup.balance.status || ''] || lookup.balance.status || '—'} />
              <Info t="Reste" v={lookup.balance.remaining_bytes === undefined ? '—' : octets(lookup.balance.remaining_bytes)} />
              <Info t="Expire" v={dateCourte(lookup.balance.expires_at)} />
              {lookup.balance.devices_online !== undefined ? <Info t="Appareils en ligne" v={`${lookup.balance.devices_online}${lookup.balance.device_limit ? ` / ${lookup.balance.device_limit}` : ''}`} /> : null}
            </Card>
          ) : null}
          {lookup && !visibles.length && plans !== null ? <Alert tone="amber">Ce code ne peut pas être rechargé pour le moment.</Alert> : null}
        </section>
      ) : null}
      {mode === 'recharge' && !(lookup && visibles.length) ? (
        err ? <Alert>{err}</Alert> : null
      ) : (
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-8 lg:items-start">
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h2 className="m-0 text-lg font-bold">{mode === 'recharge' ? '1. Choisissez la recharge' : replie ? '1. Forfait choisi' : '1. Choisissez le forfait'}</h2>
          <button type="button" onClick={() => charger(true)} className="min-h-10 px-2 text-sm font-semibold text-primary inline-flex items-center gap-1">
            <Icon name="refresh" size={16} /> Actualiser
          </button>
        </div>
        {plans === null ? (
          <div className="py-8 flex justify-center">
            <Spinner />
          </div>
        ) : replie && plan && mode === 'nouveau' ? (
          <div className="flex items-center justify-between gap-3 px-4 py-3.5 min-h-16 rounded-box bg-base-100 border-2 border-primary">
            <span className="flex flex-col gap-0.5 min-w-0">
              <b className="text-base text-base-content">{plan.name}</b>
              <span className="text-sm text-base-content/75">
                {octets(plan.quota_bytes)} · {duree(plan.duration_value, plan.duration_unit)} · <b className="text-primary">{fcfa(plan.price_fcfa)}</b>
              </span>
            </span>
            <button type="button" onClick={() => setReplie(false)} className="min-h-10 px-3 rounded-field border border-base-content/20 text-sm font-semibold text-base-content/85 shrink-0">
              Changer
            </button>
          </div>
        ) : plans.length === 0 ? (
          <Alert tone="amber">{err || 'Aucun forfait disponible pour le moment.'}</Alert>
        ) : (
          <div className="grid grid-cols-2 xl:grid-cols-3 gap-2.5">
            {visibles.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPlanId(p.id)}
                aria-pressed={p.id === planId}
                className={`np-tuile relative text-left flex flex-col justify-between gap-1.5 px-3.5 py-3 min-h-24 rounded-box border transition-colors ${p.id === planId ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'border-base-300 bg-base-100'}`}
              >
                <span className="flex flex-col gap-0.5">
                  <b className={`text-base leading-tight text-base-content ${p.id === planId ? 'pr-6' : ''}`}>{p.name}</b>
                  <span className="text-xs text-base-content/75">
                    {octets(p.quota_bytes)} · {duree(p.duration_value, p.duration_unit)}
                    {p.device_limit ? <span className="block">{`${p.device_limit} appareil${p.device_limit > 1 ? 's' : ''}`}</span> : null}
                  </span>
                  {mode === 'recharge' && EFFETS[effets.get(p.id) || ''] ? <span className="text-xs text-primary font-semibold">{EFFETS[effets.get(p.id) || '']}</span> : null}
                </span>
                <b className="np-chiffres text-xl leading-none text-primary whitespace-nowrap">{p.free || p.price_fcfa === 0 ? 'Gratuit' : fcfa(p.price_fcfa)}</b>
                {p.id === planId ? (
                  <span className="absolute top-2.5 right-2.5 w-5 h-5 rounded-full bg-primary text-primary-content inline-flex items-center justify-center" aria-hidden="true">
                    <Icon name="check" size={13} />
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        )}
      </section>

      <div className="flex flex-col gap-5 lg:sticky lg:top-24 lg:bg-base-100 lg:border lg:border-base-300 lg:rounded-box lg:p-6">
      {!gratuit ? (
        <>
          <section className="flex flex-col gap-2.5">
            <h2 className="m-0 text-lg font-bold">2. Payer avec</h2>
            <div className="grid grid-cols-2 gap-2.5">
              {(['mtn', 'orange'] as const).map((id) => {
                const dispo = !isReseller || Boolean(locked?.[id]);
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={!dispo}
                    onClick={() => setOp(id)}
                    aria-pressed={op === id}
                    className={`min-h-13 py-3 px-2 rounded-field font-semibold text-base lg:text-sm whitespace-nowrap inline-flex items-center justify-center gap-2 border disabled:opacity-40 ${op === id ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'border-base-content/20 bg-base-100'}`}
                  >
                    <span className={`w-3 h-3 rounded-full shrink-0 ${id === 'mtn' ? 'bg-[#ffcb05]' : 'bg-[#ff7900]'}`} aria-hidden="true" />
                    {id === 'mtn' ? 'MTN MoMo' : 'Orange Money'}
                  </button>
                );
              })}
            </div>
          </section>
          <section className="flex flex-col gap-2.5">
            {isReseller ? (
              <p className="m-0 text-sm text-base-content/75">
                Paiement depuis votre numéro {op === 'orange' ? 'Orange' : 'MTN'} : <b className="text-base-content">{tel || '—'}</b>
              </p>
            ) : (
              <Field grand label="3. Numéro qui paie">
                <input className={inputCls} type="tel" inputMode="numeric" autoComplete="tel" placeholder="6XX XX XX XX" value={tel} onChange={(e) => setTel(e.target.value)} />
                {recents.length ? (
                  <span className="flex flex-wrap gap-1.5 pt-2" aria-label="Derniers numéros">
                    {recents.map((n) => (
                      <button key={n} type="button" onClick={() => setTel(n)} aria-pressed={norm9(tel) === n} className={`h-9 px-3 rounded-full text-sm font-semibold ${norm9(tel) === n ? 'bg-primary text-primary-content' : 'bg-base-100 border border-base-content/20 text-base-content/85'}`}>
                        {joliNumero(n)}
                      </button>
                    ))}
                  </span>
                ) : null}
              </Field>
            )}
          </section>
        </>
      ) : null}

      <div className="sticky bottom-16 lg:static z-10 -mx-4 px-4 pt-6 pb-3 bg-gradient-to-t from-base-200 from-70% to-transparent lg:m-0 lg:p-0 lg:bg-none">
        {/* Le message reste collé au bouton : il ne peut plus passer dessous sans être vu */}
        {err ? <div className="mb-3 rounded-box bg-base-100"><Alert>{err}</Alert></div> : null}
        <Button className="w-full min-h-14 text-lg" onClick={payer} loading={busy} disabled={!plan}>
          {plan ? (gratuit ? 'Obtenir le code' : `${mode === 'recharge' ? 'Recharger pour' : 'Payer'} ${fcfa(plan.price_fcfa)}`) : 'Choisissez un forfait'}
        </Button>
      </div>
      </div>
      </div>
      )}
    </div>
  );
}

function Info({ t, v }: { t: string; v: string }) {
  return (
    <div className="bg-base-200 rounded-field px-3 py-2 flex flex-col">
      <span className="text-xs text-base-content/70">{t}</span>
      <b className="text-sm break-words">{v}</b>
    </div>
  );
}

function NumerosPaiement({ onSaved }: { onSaved: () => void }) {
  const [mtn, setMtn] = useState('');
  const [orange, setOrange] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function enregistrer() {
    setErr('');
    if (!norm9(mtn) && !norm9(orange)) return setErr('Entrez au moins un numéro à 9 chiffres qui commence par 6.');
    setBusy(true);
    try {
      await api('/api/v1/portal/phones', { body: { mtn: norm9(mtn) || undefined, orange: norm9(orange) || undefined } });
      onSaved();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="p-5 flex flex-col gap-4">
      <h2 className="m-0 text-lg font-bold">Vos numéros de paiement</h2>
      <p className="m-0 text-base-content/75 text-sm">Vous paierez les forfaits avec ces numéros. Vous pourrez les changer plus tard dans Compte, avec votre mot de passe.</p>
      <Field label="Numéro MTN MoMo">
        <input className={inputCls} type="tel" inputMode="numeric" value={mtn} onChange={(e) => setMtn(e.target.value)} placeholder="6XX XX XX XX" />
      </Field>
      <Field label="Numéro Orange Money">
        <input className={inputCls} type="tel" inputMode="numeric" value={orange} onChange={(e) => setOrange(e.target.value)} placeholder="6XX XX XX XX" />
      </Field>
      {err ? <Alert>{err}</Alert> : null}
      <Button onClick={enregistrer} loading={busy}>
        Enregistrer mes numéros
      </Button>
    </Card>
  );
}
