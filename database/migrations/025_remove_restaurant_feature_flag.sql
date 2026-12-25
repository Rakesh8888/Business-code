-- Remove the legacy Restaurant POS feature from the ERP database.
-- Migration 020 historically re-added the restaurant feature key after migration 013 removed it.
-- Keep unrelated ERP Trace360 terminal provenance intact.
ALTER TABLE public.tenant_feature_flags
  DROP CONSTRAINT IF EXISTS tenant_feature_flags_feature_key_check;
ALTER TABLE public.tenant_feature_flags
  ADD CONSTRAINT tenant_feature_flags_feature_key_check
  CHECK (feature_key IN ('purchases','expenses','reports','dues','staff','online_orders','trace360'));
DELETE FROM public.tenant_feature_audit WHERE feature_key = 'restaurant';
DELETE FROM public.tenant_feature_flags WHERE feature_key = 'restaurant';
