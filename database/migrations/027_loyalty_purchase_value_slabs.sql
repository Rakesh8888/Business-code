-- Replace linear spend-per-stamp math with Owner/Admin-configured amount slabs.
ALTER TABLE loyalty_program_settings RENAME COLUMN amount_per_stamp TO legacy_amount_per_stamp;
ALTER TABLE loyalty_stamp_events RENAME COLUMN amount_per_stamp TO tier_minimum_amount;

CREATE TABLE IF NOT EXISTS loyalty_stamp_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  minimum_purchase_amount numeric(14,2) NOT NULL CHECK (minimum_purchase_amount > 0),
  stamps_awarded integer NOT NULL CHECK (stamps_awarded BETWEEN 1 AND 50),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, minimum_purchase_amount)
);
CREATE INDEX IF NOT EXISTS loyalty_stamp_tiers_lookup_idx
  ON loyalty_stamp_tiers(tenant_id, minimum_purchase_amount DESC);
