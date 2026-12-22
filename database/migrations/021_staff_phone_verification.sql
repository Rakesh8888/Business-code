-- SIVA ERP: one-time, short-lived SMS verification for staff mobile assignment.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS phone_verified_at timestamptz;

CREATE TABLE IF NOT EXISTS public.staff_phone_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_by uuid NOT NULL,
  phone text NOT NULL,
  otp_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  expires_at timestamptz NOT NULL,
  locked_until timestamptz,
  verified_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (created_by, tenant_id) REFERENCES public.users(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS staff_phone_verifications_lookup_idx
  ON public.staff_phone_verifications(tenant_id, created_by, phone, created_at DESC);

CREATE INDEX IF NOT EXISTS staff_phone_verifications_pending_idx
  ON public.staff_phone_verifications(tenant_id, phone, expires_at)
  WHERE consumed_at IS NULL;
