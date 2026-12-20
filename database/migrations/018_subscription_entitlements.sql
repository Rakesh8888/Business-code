-- Central subscription and entitlement control. Additive: existing shops remain unchanged until assigned a subscription.
CREATE TABLE IF NOT EXISTS public.tenant_subscriptions (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  plan_key text NOT NULL CHECK (plan_key IN ('basic','standard','premium')),
  status text NOT NULL DEFAULT 'trial' CHECK (status IN ('trial','active','past_due','suspended','expired')),
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  feature_entitlements jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(feature_entitlements) = 'object'),
  updated_by uuid REFERENCES public.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at IS NULL OR expires_at > starts_at)
);
CREATE INDEX IF NOT EXISTS tenant_subscriptions_status_expiry_idx
  ON public.tenant_subscriptions(status, expires_at);

CREATE TABLE IF NOT EXISTS public.tenant_subscription_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL REFERENCES public.users(id),
  event_type text NOT NULL CHECK (event_type IN ('plan_assigned','status_changed','entitlements_changed','payment_verified','payment_rejected')),
  before_data jsonb,
  after_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tenant_subscription_events_tenant_created_idx
  ON public.tenant_subscription_events(tenant_id, created_at DESC);

-- Manual UTR reconciliation only. No card/UPI PIN data is stored and pending payments never activate access.
CREATE TABLE IF NOT EXISTS public.tenant_subscription_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  plan_key text NOT NULL CHECK (plan_key IN ('basic','standard','premium')),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  payment_method text NOT NULL CHECK (payment_method IN ('upi','bank_transfer')),
  reference_no text NOT NULL CHECK (char_length(reference_no) BETWEEN 6 AND 80),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected')),
  submitted_by uuid NOT NULL REFERENCES public.users(id),
  verified_by uuid REFERENCES public.users(id),
  verified_at timestamptz,
  admin_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, reference_no),
  CHECK ((status = 'verified' AND verified_by IS NOT NULL AND verified_at IS NOT NULL) OR status <> 'verified')
);
CREATE UNIQUE INDEX IF NOT EXISTS tenant_subscription_payments_reference_unique_idx
  ON public.tenant_subscription_payments(reference_no);
CREATE INDEX IF NOT EXISTS tenant_subscription_payments_status_created_idx
  ON public.tenant_subscription_payments(status, created_at DESC);
