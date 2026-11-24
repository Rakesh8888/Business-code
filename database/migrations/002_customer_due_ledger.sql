-- Customer due ledger and payment receipts.
-- Apply after 001_initial.sql on the same dedicated database.
CREATE UNIQUE INDEX IF NOT EXISTS sales_id_tenant_unique_idx ON sales(id, tenant_id);
CREATE TABLE IF NOT EXISTS sale_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  sale_id uuid NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  payment_method text NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash','upi','card','bank','other')),
  reference_no text,
  received_by uuid,
  received_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (sale_id, tenant_id) REFERENCES sales(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (received_by, tenant_id) REFERENCES users(id, tenant_id)
);
CREATE INDEX IF NOT EXISTS sale_payments_tenant_date_idx ON sale_payments(tenant_id, received_at DESC);
CREATE INDEX IF NOT EXISTS sale_payments_sale_idx ON sale_payments(tenant_id, sale_id);
