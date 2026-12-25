import assert from "node:assert/strict";
import { resolveLoyaltyTier } from "../src/lib/loyalty-slabs.mjs";

// No Owner-configured slabs means no stamps at any bill value.
assert.equal(resolveLoyaltyTier(1000000, []), null);
assert.equal(resolveLoyaltyTier(1000, []), null);

// Example shop-specific rules: amounts and rewards are arbitrary Owner choices.
const custom = [
  { minimum_purchase_amount: 275, stamps_awarded: 1 },
  { minimum_purchase_amount: 1250, stamps_awarded: 2 },
  { minimum_purchase_amount: 4300, stamps_awarded: 5 },
];
for (const [amount, expected] of [[274,0],[275,1],[1249,1],[1250,2],[4299,2],[4300,5],[100000,5]]) {
  assert.equal(resolveLoyaltyTier(amount, custom)?.stamps_awarded ?? 0, expected, `custom slab at ₹${amount}`);
}
// Highest matching tier applies exactly once; it does not add lower tiers.
assert.equal(resolveLoyaltyTier(100000, custom)?.stamps_awarded, 5);
assert.equal(resolveLoyaltyTier(500, [{ minimum_purchase_amount: 1000, stamps_awarded: 1 }]), null);
assert.equal(resolveLoyaltyTier(Number.NaN, custom), null);
assert.equal(resolveLoyaltyTier(-1, custom), null);
assert.equal(resolveLoyaltyTier(1000, [{ minimum_purchase_amount: 1000, stamps_awarded: 0 }]), null);
console.log("Owner-customized loyalty slab tests passed.");
