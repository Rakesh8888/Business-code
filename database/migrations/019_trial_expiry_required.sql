-- A trial subscription must always expire; active subscriptions may be explicitly granted without an expiry by Platform Admin.
ALTER TABLE public.tenant_subscriptions
  ADD CONSTRAINT tenant_subscriptions_trial_requires_expiry
  CHECK (status <> 'trial' OR expires_at IS NOT NULL);
