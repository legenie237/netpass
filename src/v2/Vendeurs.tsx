// Admin : les vendeurs (créer, suspendre, nouveau mot de passe, numéro, copier leurs accès)
// Totaux seulement : jamais leurs clients, codes ni gains.
import React, { useEffect, useState } from 'react';
import { api, copier, fcfa, heure, lienWhatsApp } from './api';
import { ChangerNumero, PartagerInfos, texteInfos, type InfosCompte } from './Numeros';
import { SupprimerCompte } from './Supprimer';
import { Alert, Button, Card, Chip, Empty, Field, Icon, Sheet, Spinner, inputCls } from './ui';

interface Vendeur {
  login: string;
  name: string;
  phone: string;
  enabled: boolean;
  notes: string;
  created_at: number;
  last_login_at: number | null;
  active_sessions: number;
  api_key_configured: boolean;
  api_key_mode: string | null;
  totals: { succeeded_orders: number; revenue_fcfa: number; today_revenue: number };
}

export function Vendeurs() {
  const [liste, setListe] = useState<Vendeur[] | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [ajout, setAjout] = useState(false);
  const [choisi, setChoisi] = useState<Vendeur | null>(null);
  async function charger() {
    try {
      const r = await api<{ vendors: Vendeur[] }>('/api/v1/portal/admin/vendors');
      setListe(r.vendors);
      setChoisi((c) => (c ? r.vendors.find((v) => v.login === c.login) || null : c));
    } catch (e: any) {
      setErr(e.message);
      setListe([]);
    }
  }
  useEffect(() => {
    charger();
  }, []);
  const montres = (liste || [])
    .filter((v) => !q.trim() || `${v.name} ${v.login} ${v.phone}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => Number(b.enabled) - Number(a.enabled) || b.totals.revenue_fcfa - a.totals.revenue_fcfa);
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-sm text-base-content/75">Chaque vendeur vend avec sa propre clé Geny. Vous voyez seulement ses totaux.</p>
      {(liste?.length || 0) > 6 ? <input className={inputCls} type="search" placeholder="Chercher un vendeur" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher un vendeur" /> : null}
      {err ? <Alert>{err}</Alert> : null}
      {liste === null ? (
        <div className="py-10 flex justify-center">
          <Spinner />
        </div>
      ) : montres.length === 0 ? (
        <Card>
          <Empty title="Pas encore de vendeur" text="Ajoutez-en un avec le bouton ci-dessous." />
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {montres.map((v) => (
            <button key={v.login} type="button" onClick={() => setChoisi(v)} className="text-left bg-base-100 rounded-box border border-base-300 px-3.5 py-3 flex items-center justify-between gap-3 min-h-16">
              <span className="flex items-center gap-3 min-w-0">
                <span className={`w-10 h-10 shrink-0 rounded-full inline-flex items-center justify-center font-bold ${v.enabled ? 'bg-primary/15 text-primary' : 'bg-error/15 text-error'}`}>{(v.name || v.login).slice(0, 1).toUpperCase()}</span>
                <span className="flex flex-col min-w-0">
                  <b className="text-base truncate">{v.name}</b>
                  <span className="text-xs text-base-content/70 truncate">
                    {v.totals.succeeded_orders} ventes{!v.enabled ? ' · suspendu' : !v.api_key_configured ? ' · sans clé' : ''}
                  </span>
                </span>
              </span>
              <span className="flex flex-col items-end shrink-0">
                <b className="text-sm">{fcfa(v.totals.revenue_fcfa)}</b>
                <span className="text-xs text-base-content/70">encaissé</span>
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="sticky bottom-[76px] lg:bottom-4 z-10 pt-1 pb-2">
        <Button className="w-full min-h-14 text-base shadow-lg" onClick={() => setAjout(true)}>
          <Icon name="plus" /> Ajouter un vendeur
        </Button>
      </div>
      <AjouterVendeur open={ajout} onClose={() => setAjout(false)} onCree={charger} />
      <FicheVendeur v={choisi} onClose={() => setChoisi(null)} onChange={charger} />
    </div>
  );
}

const identifiantDe = (nom: string) =>
  nom
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 30);

function AjouterVendeur({ open, onClose, onCree }: { open: boolean; onClose: () => void; onCree: () => void }) {
  const [nom, setNom] = useState('');
  const [login, setLogin] = useState('');
  const [loginTouche, setLoginTouche] = useState(false);
  const [tel, setTel] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [cree, setCree] = useState<{ login: string; name: string; phone: string; password: string } | null>(null);
  const [copie, setCopie] = useState(false);
  function fermer() {
    setNom('');
    setLogin('');
    setLoginTouche(false);
    setTel('');
    setErr('');
    setCree(null);
    setCopie(false);
    onClose();
  }
  async function creer() {
    setBusy(true);
    setErr('');
    try {
      const l = (loginTouche ? login : identifiantDe(nom)).trim().toLowerCase();
      const r = await api<any>('/api/v1/portal/admin/vendors', { body: { login: l, name: nom.trim(), phone: tel.trim() } });
      setCree({ login: r.vendor.login, name: r.vendor.name, phone: r.vendor.phone, password: r.generated_password });
      onCree();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  const texte = cree ? `Bonjour ${cree.name}, voici votre accès vendeur Netpass :\nSite : ${window.location.origin}\nIdentifiant : ${cree.login}\nMot de passe : ${cree.password}\nÀ la première connexion, ajoutez votre clé API Geny dans Compte.` : '';
  return (
    <Sheet open={open} onClose={fermer} title={cree ? 'Vendeur créé' : 'Ajouter un vendeur'}>
      {cree ? (
        <>
          <Alert tone="green">Le compte de {cree.name} est prêt. Envoyez-lui ses accès (le mot de passe ne sera plus affiché).</Alert>
          <pre className="m-0 bg-base-200 rounded-field p-3 text-sm leading-relaxed whitespace-pre-wrap font-sans">{texte}</pre>
          <div className="grid grid-cols-2 gap-2">
            <Button kind="secondary" onClick={async () => setCopie(await copier(texte))}>
              <Icon name={copie ? 'check' : 'copy'} size={18} />
              {copie ? 'Copié' : 'Copier'}
            </Button>
            <a href={lienWhatsApp(texte, cree.phone)} target="_blank" rel="noreferrer" className="min-h-12 rounded-field font-semibold text-base inline-flex items-center justify-center gap-2 bg-[#15803d] text-white">
              <Icon name="share" size={18} /> WhatsApp
            </a>
          </div>
          <Button onClick={fermer}>Terminé</Button>
        </>
      ) : (
        <>
          <Field label="Nom de la boutique ou du vendeur">
            <input className={inputCls} value={nom} onChange={(e) => setNom(e.target.value)} autoComplete="off" placeholder="Ex. Boutique Akwa" />
          </Field>
          <Field label="Identifiant de connexion" hint="Lettres, chiffres, point ou tiret">
            <input
              className={inputCls}
              value={loginTouche ? login : identifiantDe(nom)}
              onChange={(e) => {
                setLoginTouche(true);
                setLogin(e.target.value);
              }}
              autoComplete="off"
              autoCapitalize="none"
              placeholder="ex. boutique.akwa"
            />
          </Field>
          <Field label="Téléphone (WhatsApp)">
            <input className={inputCls} inputMode="tel" value={tel} onChange={(e) => setTel(e.target.value)} placeholder="Ex. 677000000" />
          </Field>
          {err ? <Alert>{err}</Alert> : null}
          <Button loading={busy} disabled={!nom.trim()} onClick={creer}>
            Créer le vendeur
          </Button>
        </>
      )}
    </Sheet>
  );
}

function FicheVendeur({ v, onClose, onChange }: { v: Vendeur | null; onClose: () => void; onChange: () => void }) {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [mdp, setMdp] = useState('');
  const [modif, setModif] = useState<InfosCompte | null>(null);
  const [copie, setCopie] = useState(false);
  const [confirme, setConfirme] = useState(false);
  useEffect(() => {
    setErr('');
    setMdp('');
    setModif(null);
    setCopie(false);
    setConfirme(false);
  }, [v?.login]);
  if (!v) return null;
  const infos: InfosCompte = modif || { name: v.name, login: v.login, role: 'Vendeur', phone: v.phone || '' };
  async function action(quoi: string, f: () => Promise<any>) {
    setBusy(quoi);
    setErr('');
    try {
      const r = await f();
      if (r?.generated_password) setMdp(r.generated_password);
      onChange();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  }
  const url = `/api/v1/portal/admin/vendors/${encodeURIComponent(v.login)}`;
  const texteMdp = mdp ? `Bonjour ${v.name}, voici votre nouveau mot de passe Netpass :\nSite : ${window.location.origin}\nIdentifiant : ${v.login}\nMot de passe : ${mdp}` : '';
  return (
    <Sheet open={Boolean(v)} onClose={onClose} title={v.name}>
      <div className="flex items-center gap-2 flex-wrap">
        <Chip tone={v.enabled ? 'green' : 'red'}>{v.enabled ? 'Actif' : 'Suspendu'}</Chip>
        <Chip tone={v.api_key_configured ? (v.api_key_mode === 'test' ? 'amber' : 'teal') : 'gray'}>
          {v.api_key_configured ? (v.api_key_mode === 'test' ? 'Clé de test' : 'Clé Geny OK') : 'Sans clé Geny'}
        </Chip>
        <span className="text-sm text-base-content/70 font-mono">{v.login}</span>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm m-0">
        <div>
          <dt className="text-xs text-base-content/70">Ventes réussies</dt>
          <dd className="m-0 font-semibold">{v.totals.succeeded_orders}</dd>
        </div>
        <div>
          <dt className="text-xs text-base-content/70">Encaissé</dt>
          <dd className="m-0 font-semibold">{fcfa(v.totals.revenue_fcfa)}</dd>
        </div>
        <div>
          <dt className="text-xs text-base-content/70">Aujourd’hui</dt>
          <dd className="m-0 font-semibold">{fcfa(v.totals.today_revenue)}</dd>
        </div>
        <div>
          <dt className="text-xs text-base-content/70">Téléphone</dt>
          <dd className="m-0 font-semibold">{infos.phone || '—'}</dd>
        </div>
        <div>
          <dt className="text-xs text-base-content/70">Dernière connexion</dt>
          <dd className="m-0 font-semibold">{v.last_login_at ? heure(v.last_login_at) : 'jamais'}</dd>
        </div>
        <div>
          <dt className="text-xs text-base-content/70">Appareils connectés</dt>
          <dd className="m-0 font-semibold">{v.active_sessions}</dd>
        </div>
      </dl>
      {mdp ? <PartagerInfosTexte texte={texteMdp} phone={infos.phone} titre="Nouveau mot de passe créé. Envoyez-le-lui (il ne sera plus affiché)." /> : null}
      {modif ? <PartagerInfos infos={modif} titre="Numéro changé. Envoyez-lui ses informations à jour." /> : null}
      {err ? <Alert>{err}</Alert> : null}
      <div className="flex flex-col gap-2">
        <ChangerNumero
          url={url}
          infos={infos}
          onSaved={(n) => {
            setModif(n);
            onChange();
          }}
        />
        {!modif ? (
          <Button kind="secondary" onClick={async () => setCopie(await copier(texteInfos(infos)))}>
            <Icon name={copie ? 'check' : 'copy'} size={18} />
            {copie ? 'Informations copiées' : 'Copier ses informations'}
          </Button>
        ) : null}
        <Button kind="secondary" loading={busy === 'mdp'} onClick={() => action('mdp', () => api(url, { method: 'PUT', body: { reset_password: true } }))}>
          Nouveau mot de passe
        </Button>
        {v.active_sessions ? (
          <Button kind="secondary" loading={busy === 'out'} onClick={() => action('out', () => api(`${url}/logout-all`, { body: {} }))}>
            Le déconnecter de ses appareils
          </Button>
        ) : null}
        {v.enabled && !confirme ? (
          <Button kind="danger" onClick={() => setConfirme(true)}>
            Suspendre ce vendeur
          </Button>
        ) : v.enabled ? (
          <div className="flex flex-col gap-2 rounded-box border border-error/35 bg-error/10 p-3">
            <p className="m-0 text-sm text-error">Ses revendeurs et distributeurs ne pourront plus vendre tant qu’il est suspendu. On peut le réactiver ensuite.</p>
            <div className="grid grid-cols-2 gap-2">
              <Button kind="secondary" onClick={() => setConfirme(false)}>
                Annuler
              </Button>
              <Button kind="danger" loading={busy === 'bloc'} onClick={() => action('bloc', () => api(url, { method: 'PUT', body: { enabled: false } }))}>
                Suspendre
              </Button>
            </div>
          </div>
        ) : (
          <Button loading={busy === 'bloc'} onClick={() => action('bloc', () => api(url, { method: 'PUT', body: { enabled: true } }))}>
            Réactiver ce vendeur
          </Button>
        )}
        <SupprimerCompte
          url={url}
          nom={v.name}
          vendeur
          onFini={() => {
            onChange();
            onClose();
          }}
        />
      </div>
    </Sheet>
  );
}

function PartagerInfosTexte({ texte, phone, titre }: { texte: string; phone: string; titre: string }) {
  const [copie, setCopie] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <Alert tone="green">{titre}</Alert>
      <pre className="m-0 bg-base-200 rounded-field p-3 text-sm leading-relaxed whitespace-pre-wrap font-sans">{texte}</pre>
      <div className="grid grid-cols-2 gap-2">
        <Button kind="secondary" onClick={async () => setCopie(await copier(texte))}>
          <Icon name={copie ? 'check' : 'copy'} size={18} />
          {copie ? 'Copié' : 'Copier'}
        </Button>
        <a href={lienWhatsApp(texte, phone)} target="_blank" rel="noreferrer" className="min-h-12 rounded-field font-semibold text-base inline-flex items-center justify-center gap-2 bg-[#15803d] text-white">
          <Icon name="share" size={18} /> WhatsApp
        </a>
      </div>
    </div>
  );
}
