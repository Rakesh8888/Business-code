-- CA review and sign-off evidence for retention/legal-hold decisions.
CREATE TABLE IF NOT EXISTS public.retention_ca_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  hold_id uuid NOT NULL,
  ca_name text NOT NULL,
  ca_registration_number text NOT NULL,
  review_status text NOT NULL CHECK (review_status IN ('approved','changes_requested','rejected')),
  review_notes text NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  recorded_by uuid NOT NULL,
  FOREIGN KEY (hold_id, tenant_id) REFERENCES public.legal_holds(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (recorded_by, tenant_id) REFERENCES public.users(id, tenant_id),
  CHECK (length(trim(ca_name)) BETWEEN 2 AND 160),
  CHECK (length(trim(ca_registration_number)) BETWEEN 2 AND 40),
  CHECK (length(trim(review_notes)) BETWEEN 2 AND 2000)
);
CREATE INDEX IF NOT EXISTS retention_ca_reviews_tenant_hold_idx
  ON public.retention_ca_reviews(tenant_id, hold_id, reviewed_at DESC);
CREATE OR REPLACE FUNCTION public.prevent_retention_ca_review_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'CA review evidence is append-only and cannot be changed or deleted';
END;
$$;
DROP TRIGGER IF EXISTS retention_ca_reviews_no_mutation ON public.retention_ca_reviews;
CREATE TRIGGER retention_ca_reviews_no_mutation
BEFORE UPDATE OR DELETE ON public.retention_ca_reviews
FOR EACH ROW EXECUTE FUNCTION public.prevent_retention_ca_review_mutation();
