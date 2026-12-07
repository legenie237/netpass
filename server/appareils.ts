// Appareils connectés sur un code Geny (POST /codes/lookup → balance.devices_online, devices, device_limit).
// Geny limite /codes/lookup à 60 appels par minute et par clé : on garde chaque réponse 60 s.

export interface Appareil {
  nom: string;
  systeme: string;
  version_appli: string;
  active_le: number | null;
  vu_le: number | null;
}
export interface EtatAppareils {
  en_ligne: number; // appareils qui font tourner le code en ce moment
  limite: number | null; // illimité payant : appareils permis à la fois (null sinon)
  liste: Appareil[];
  statut: string; // unused | active | expired | used_up
  lu_le: number;
}

export type AppelGeny = (route: string, corps: unknown) => Promise<any>;

const cache = new Map<string, EtatAppareils>();
const DUREE_CACHE = 60_000;

const nombre = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const texte = (v: unknown) => (typeof v === 'string' ? v.slice(0, 80) : '');

export function lireReponse(rep: any, maintenant = Date.now()): EtatAppareils {
  const b = rep?.balance ?? {};
  const liste: Appareil[] = Array.isArray(b.devices)
    ? b.devices.slice(0, 20).map((d: any) => ({
        nom: texte(d?.name),
        systeme: texte(d?.system),
        version_appli: texte(d?.app_version),
        active_le: nombre(d?.activated_at),
        vu_le: nombre(d?.last_seen),
      }))
    : [];
  return { en_ligne: nombre(b.devices_online) ?? 0, limite: nombre(b.device_limit), liste, statut: texte(b.status), lu_le: maintenant };
}

// cle = identifiant du compte Geny utilisé (vendeur ou admin) + code, pour ne jamais mélanger deux réseaux
export async function appareilsDuCode(appel: AppelGeny, compteGeny: string, code: string, maintenant = Date.now()): Promise<EtatAppareils> {
  const cle = compteGeny + '|' + code;
  const vu = cache.get(cle);
  if (vu && maintenant - vu.lu_le < DUREE_CACHE) return vu;
  const etat = lireReponse(await appel('/codes/lookup', { code }), maintenant);
  cache.set(cle, etat);
  if (cache.size > 5000) cache.delete(cache.keys().next().value!);
  return etat;
}
