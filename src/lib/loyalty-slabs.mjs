export type LoyaltyTier = { minimum_purchase_amount: number; stamps_awarded: number };
const DEFAULT_TIERS: LoyaltyTier[] = [
  { minimum_purchase_amount: 1000, stamps_awarded: 1 },
  { minimum_purchase_amount: 10000, stamps_awarded: 2 },
];
/** Select exactly one highest qualifying slab; custom slabs replace defaults. */
export function resolveLoyaltyTier(purchaseAmount: number, configuredTiers: LoyaltyTier[]): LoyaltyTier | null {
  if (!Number.isFinite(purchaseAmount) || purchaseAmount < 0) return null;
  const tiers = configuredTiers.length ? configuredTiers : DEFAULT_TIERS;
  return [...tiers].filter(tier => Number.isFinite(Number(tier.minimum_purchase_amount)) && Number(tier.minimum_purchase_amount) > 0 && Number.isInteger(Number(tier.stamps_awarded)) && Number(tier.stamps_awarded) >= 1 && Number(tier.stamps_awarded) <= 50)
    .sort((a, b) => Number(b.minimum_purchase_amount) - Number(a.minimum_purchase_amount))
    .find(tier => purchaseAmount >= Number(tier.minimum_purchase_amount)) ?? null;
}
