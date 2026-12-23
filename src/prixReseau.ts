// 23/12 : prix fixes du réseau Netpass (distributeurs, sous-distributeurs et revendeurs, chez l'admin comme chez les vendeurs).
// Tout le monde paie le même montant ; chacun ajoute sa marge auprès de son client. Les vendeurs eux-mêmes ne sont pas concernés.
// Prix de départ demandés par Ngangni, par nom de forfait ; l'admin peut les changer dans Compte > Prix du réseau Netpass.
export const PRIX_RESEAU_DEPART: Record<string, number> = {
  'pass flash': 150,
  'nuit blanche': 600,
  'pass journee': 400,
  'pass week-end': 700,
  'pass semaine eco': 700,
  'pass semaine max': 1500,
  'pass mensuel decouverte': 3225,
  'pass mensuel standard': 7200,
};

export function cleForfait(nom: unknown): string {
  return String(nom || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[‐‑–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export function prixReseauDepart(nom: unknown): number | null {
  return PRIX_RESEAU_DEPART[cleForfait(nom)] ?? null;
}
