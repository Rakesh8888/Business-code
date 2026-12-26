-- Voice-generated sales are retried safely after network loss or duplicated model tool calls.
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS idempotency_key text;
CREATE UNIQUE INDEX IF NOT EXISTS sales_tenant_idempotency_key_uq
  ON public.sales(tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
