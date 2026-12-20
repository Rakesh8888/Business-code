-- Add Online Orders as an optional, tenant-scoped module.
-- It is OFF by default in application logic; each business can enable it independently.
-- Restaurant POS remains removed.
ALTER TABLE public.tenant_feature_flags
  DROP CONSTRAINT IF EXISTS tenant_feature_flags_feature_key_check;

ALTER TABLE public.tenant_feature_flags
  ADD CONSTRAINT tenant_feature_flags_feature_key_check
  CHECK (feature_key IN ('purchases','expenses','reports','dues','staff','online_orders'));
