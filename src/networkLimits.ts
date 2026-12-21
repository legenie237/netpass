export interface NetworkLimitRule {
  distributeurs: number;
  revendeurs: number;
}

export interface NetworkLimits {
  vendeur: NetworkLimitRule;
  distributeurVendeur: NetworkLimitRule;
  distributeurAdmin: NetworkLimitRule;
  sousDistributeur: NetworkLimitRule;
}

export const DEFAULT_NETWORK_LIMITS: NetworkLimits = {
  vendeur: { distributeurs: 20, revendeurs: 50 },
  distributeurVendeur: { distributeurs: 0, revendeurs: 10 },
  distributeurAdmin: { distributeurs: 15, revendeurs: 20 },
  sousDistributeur: { distributeurs: 0, revendeurs: 10 },
};

export function normalizeNetworkLimits(value: unknown): NetworkLimits {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {
      vendeur: { ...DEFAULT_NETWORK_LIMITS.vendeur },
      distributeurVendeur: { ...DEFAULT_NETWORK_LIMITS.distributeurVendeur },
      distributeurAdmin: { ...DEFAULT_NETWORK_LIMITS.distributeurAdmin },
      sousDistributeur: { ...DEFAULT_NETWORK_LIMITS.sousDistributeur },
    };
  }
  const raw = value as Record<string, unknown>;
  const output = {} as NetworkLimits;

  for (const key of Object.keys(DEFAULT_NETWORK_LIMITS) as (keyof NetworkLimits)[]) {
    const rawRule = raw[key];
    const fallback = DEFAULT_NETWORK_LIMITS[key];
    const rule = rawRule && typeof rawRule === 'object' && !Array.isArray(rawRule)
      ? (rawRule as Record<string, unknown>)
      : {};
    output[key] = {
      distributeurs: Number.isInteger(rule.distributeurs) && Number(rule.distributeurs) >= 0
        ? Number(rule.distributeurs)
        : fallback.distributeurs,
      revendeurs: Number.isInteger(rule.revendeurs) && Number(rule.revendeurs) >= 0
        ? Number(rule.revendeurs)
        : fallback.revendeurs,
    };
  }
  output.sousDistributeur.distributeurs = 0;
  // 21/12 : les distributeurs de l'admin peuvent de nouveau avoir des sous-distributeurs
  // (ceux des vendeurs non : distributeurVendeur.distributeurs reste à 0)
  output.distributeurVendeur.distributeurs = 0;
  return output;
}

export function validateNetworkLimits(value: unknown): NetworkLimits | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const output = {} as NetworkLimits;

  for (const key of Object.keys(DEFAULT_NETWORK_LIMITS) as (keyof NetworkLimits)[]) {
    const rule = raw[key];
    if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return null;
    const record = rule as Record<string, unknown>;
    for (const field of ['distributeurs', 'revendeurs'] as const) {
      const count = record[field];
      if (!Number.isInteger(count) || Number(count) < 0 || Number(count) > 10_000) return null;
    }
    output[key] = {
      distributeurs: Number(record.distributeurs),
      revendeurs: Number(record.revendeurs),
    };
  }
  if (output.sousDistributeur.distributeurs !== 0) return null;
  output.distributeurVendeur.distributeurs = 0;
  return output;
}

export function networkLimitError(
  limit: NetworkLimitRule,
  counts: NetworkLimitRule,
  promoted: boolean,
  canHaveSubdistributors: boolean,
  distributorLabel = 'distributeurs'
): string | null {
  if (promoted && !canHaveSubdistributors && limit.distributeurs === 0) {
    return 'Vous ne pouvez pas ajouter de sous-distributeur : ajoutez un revendeur simple.';
  }
  if (promoted && counts.distributeurs >= limit.distributeurs) {
    return `Limite atteinte : ${limit.distributeurs} ${distributorLabel} au plus. Supprimez-en un ou passez-le en revendeur simple avant d’en ajouter un autre.`;
  }
  if (!promoted && counts.revendeurs >= limit.revendeurs) {
    return `Limite atteinte : ${limit.revendeurs} revendeurs simples au plus. Supprimez-en un avant d’en ajouter un autre.`;
  }
  return null;
}
