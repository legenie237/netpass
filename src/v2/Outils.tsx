// Outils avancés, directement dans la nouvelle version (remplace « Toutes les options »).
// Les modules existants (bot, retraits, clé, prix, annonces) sont repris tels quels, chacun dans sa page.
import React, { lazy, Suspense, useEffect } from 'react';
import type { PortalMe } from '../types';
import { Icon, Spinner } from './ui';
import { useSombre } from './useSombre';

const WhatsAppBotCard = lazy(() => import('../components/WhatsAppBotCard').then((m) => ({ default: m.WhatsAppBotCard })));
const WhatsAppSetupCard = lazy(() => import('../components/WhatsAppSetupCard').then((m) => ({ default: m.WhatsAppSetupCard })));
const VendorAccountCard = lazy(() => import('../components/VendorAccountCard').then((m) => ({ default: m.VendorAccountCard })));
const WithdrawalsCard = lazy(() => import('../components/WithdrawalsCard').then((m) => ({ default: m.WithdrawalsCard })));
const VendorDebtsCard = lazy(() => import('../components/VendorDebtsCard').then((m) => ({ default: m.VendorDebtsCard })));
const PayoutKeyCard = lazy(() => import('../components/PayoutKeyCard').then((m) => ({ default: m.PayoutKeyCard })));
const VendorApiKeyCard = lazy(() => import('../components/VendorApiKeyCard').then((m) => ({ default: m.VendorApiKeyCard })));
const VendorWebhookCard = lazy(() => import('../components/VendorWebhookCard').then((m) => ({ default: m.VendorWebhookCard })));
const BulkPricesPanel = lazy(() => import('../components/BulkPricesPanel').then((m) => ({ default: m.BulkPricesPanel })));
const EspaceApi = lazy(() => import('./EspaceApi').then((m) => ({ default: m.EspaceApi })));
const VerifierCode = lazy(() => import('./EspaceApi').then((m) => ({ default: m.VerifierCode })));
const MesPrix = lazy(() => import('./MesPrix').then((m) => ({ default: m.MesPrix })));
const PrixReseau = lazy(() => import('./PrixReseau').then((m) => ({ default: m.PrixReseau })));
const AnnouncePanel = lazy(() => import('../components/AnnouncePanel').then((m) => ({ default: m.AnnouncePanel })));

export type OutilId = 'geny' | 'bot' | 'argent' | 'cle' | 'prix' | 'prixreseau' | 'mesprix' | 'annonces';

export interface Outil {
  id: OutilId;
  titre: string;
  sous: string;
}

/** Outils disponibles selon le rôle */
export function outilsDe(me: PortalMe): Outil[] {
  const bot: Outil = { id: 'bot', titre: 'Bot WhatsApp', sous: 'Brancher mon WhatsApp, prix du bot, message de l’appli' };
  if (me.role === 'admin')
    return [
      { id: 'geny', titre: 'Espace API et clé de retrait', sous: 'Compte Geny, clé de retrait, webhook, vérifier un code, commandes' },
      bot,
      { id: 'argent', titre: 'Argent et retraits', sous: 'Mon compte, retraits des distributeurs, dettes des vendeurs' },
      { id: 'prixreseau', titre: 'Prix du réseau Netpass', sous: 'Le prix fixe de chaque forfait, du distributeur au revendeur' },
      { id: 'annonces', titre: 'Annonces', sous: 'Message affiché à mes revendeurs' },
    ];
  if (me.role === 'vendor')
    return [
      { id: 'cle', titre: 'Espace API et mes clés', sous: 'Clé de vente, clé de retrait, webhook : voir ou remplacer' },
      bot,
      { id: 'argent', titre: 'Argent et retraits', sous: 'Mon compte, retraits de mes distributeurs' },
      { id: 'prix', titre: 'Prix de mes revendeurs', sous: 'Changer les prix de plusieurs revendeurs d’un coup' },
      { id: 'annonces', titre: 'Annonces', sous: 'Message affiché à mes revendeurs' },
    ];
  const botRevendeur: Outil = { id: 'bot', titre: 'Bot WhatsApp', sous: 'Brancher mon WhatsApp, choisir les forfaits du bot' };
  if (me.promoted)
    return [
      botRevendeur,
      // Réseau Netpass (23/12) : prix fixes, rien à régler
      ...(me.prix_fixe ? [] : [{ id: 'prix' as const, titre: 'Prix de mes revendeurs', sous: 'Changer les prix de plusieurs revendeurs d’un coup' }]),
      { id: 'annonces', titre: 'Annonces', sous: 'Message affiché à mes revendeurs' },
    ];
  // 08/12 : un revendeur ou distributeur paie le prix fixé au-dessus de lui ; pas de « prix de vente » à régler ici
  return [botRevendeur];
}

function contenu(me: PortalMe, id: OutilId, onRefresh: () => void) {
  const base = me.role === 'admin' ? '/api/v1/portal/admin/resellers' : me.role === 'vendor' ? '/api/v1/vendor/resellers' : '/api/v1/reseller/resellers';
  switch (id) {
    case 'geny':
      return (
        <>
          <PayoutKeyCard base="/api/v1/portal/admin/payout-key" />
          <EspaceApi />
        </>
      );
    case 'bot':
      return (
        <>
          {me.role === 'admin' ? <WhatsAppSetupCard lang="fr" /> : null}
          <WhatsAppBotCard lang="fr" />
        </>
      );
    case 'argent':
      return me.role === 'admin' ? (
        <>
          <VendorAccountCard lang="fr" base="/api/v1/portal/admin/account" />
          <WithdrawalsCard lang="fr" base="/api/v1/portal/admin/withdrawals" />
          <VendorDebtsCard lang="fr" />
        </>
      ) : (
        <>
          <VendorAccountCard lang="fr" />
          <WithdrawalsCard lang="fr" />
        </>
      );
    case 'cle':
      return (
        <>
          <VendorApiKeyCard lang="fr" onChanged={onRefresh} />
          <PayoutKeyCard />
          <VendorWebhookCard lang="fr" keyConfigured={Boolean(me.vendor_key_configured)} />
        </>
      );
    case 'mesprix':
      return <MesPrix />;
    case 'prix':
      return <BulkPricesPanel lang="fr" base={base} promoted={me.role === 'reseller'} />;
    case 'prixreseau':
      return <PrixReseau />;
    case 'annonces':
      return <AnnouncePanel lang="fr" base={base} admin={me.role === 'admin'} />;
  }
}

/** Page plein écran d'un outil */
export function PageOutil({ me, outil, onClose, onRefresh }: { me: PortalMe; outil: Outil | null; onClose: () => void; onRefresh: () => void }) {
  const sombre = useSombre();
  useEffect(() => {
    if (!outil) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [outil]);
  if (!outil) return null;
  return (
    <div className="fixed inset-0 lg:left-64 z-50 bg-[#f1f5f4] flex flex-col" role="dialog" aria-modal="true" aria-label={outil.titre}>
      <header className="flex items-center gap-2 px-3 lg:px-8 py-2.5 lg:h-20 bg-white border-b border-slate-200">
        <button type="button" onClick={onClose} className="w-11 h-11 rounded-xl inline-flex items-center justify-center text-slate-700 hover:bg-slate-100" aria-label="Retour">
          <Icon name="back" />
        </button>
        <b className="text-[17px]">{outil.titre}</b>
      </header>
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-xl lg:max-w-3xl mx-auto p-3 lg:p-8 pb-10">
          <div className={outil.id === 'geny' || outil.id === 'prixreseau' ? 'flex flex-col gap-4' : sombre ? 'np-module text-white flex flex-col gap-4' : 'np-module flex flex-col gap-4'}>
            <Suspense
              fallback={
                <div className="py-10 flex justify-center">
                  <Spinner />
                </div>
              }
            >
              {contenu(me, outil.id, onRefresh)}
            </Suspense>
          </div>
          {outil.id === 'cle' && me.vendor_key_configured ? (
            <div className="mt-4">
              <Suspense fallback={null}>
                <VerifierCode />
              </Suspense>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
