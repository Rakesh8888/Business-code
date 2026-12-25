export type LoyaltyTier = { minimum_purchase_amount: number; stamps_awarded: number };
export function resolveLoyaltyTier(purchaseAmount: number, configuredTiers: LoyaltyTier[]): LoyaltyTier | null;
