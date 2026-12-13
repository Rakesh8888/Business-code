-- SIVA ERP: reversible business actions and cashier cash shifts.
-- Apply only to the dedicated TEST database before deploying the Test Worker.
ALTER TABLE sales
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'completed'
    CHECK (status IN ('completed','cancelled')),
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid,
  ADD COLUMN IF NOT EXISTS cancellation_reason text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sales_cancelled_by_tenant_fk'
      AND conrelid = 'sales'::regclass
  ) THEN
    ALTER TABLE sales
      ADD CONSTRAINT sales_cancelled_by_tenant_fk
      FOREIGN KEY (cancelled_by, tenant_id) REFERENCES users(id, tenant_id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS sale_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  sale_id uuid NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  payment_method text NOT NULL CHECK (payment_method IN ('cash','upi','card','bank','other')),
  reference_no text,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'paid' CHECK (status IN ('paid')),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (sale_id, tenant_id) REFERENCES sales(id, tenant_id),
  FOREIGN KEY (created_by, tenant_id) REFERENCES users(id, tenant_id)
);
CREATE INDEX IF NOT EXISTS sale_refunds_tenant_date_idx ON sale_refunds(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sale_refunds_sale_idx ON sale_refunds(tenant_id, sale_id);

CREATE TABLE IF NOT EXISTS cashier_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  opening_cash numeric(14,2) NOT NULL CHECK (opening_cash >= 0),
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  cash_received numeric(14,2),
  cash_refunded numeric(14,2),
  expected_cash numeric(14,2),
  counted_cash numeric(14,2),
  variance numeric(14,2),
  close_note text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  FOREIGN KEY (user_id, tenant_id) REFERENCES users(id, tenant_id),
  CHECK (
    (status = 'open' AND closed_at IS NULL AND counted_cash IS NULL)
    OR
    (status = 'closed' AND closed_at IS NOT NULL AND counted_cash IS NOT NULL
      AND cash_received IS NOT NULL AND cash_refunded IS NOT NULL
      AND expected_cash IS NOT NULL AND variance IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS cashier_one_open_shift_per_user_idx
  ON cashier_shifts(tenant_id, user_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS cashier_shifts_tenant_opened_idx
  ON cashier_shifts(tenant_id, opened_at DESC);
