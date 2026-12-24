-- Legal retention, scoped legal holds and storage-cost tracking.
CREATE TABLE IF NOT EXISTS public.legal_holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  case_reference text NOT NULL,
  authority text NOT NULL,
  description text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending_review','released')),
  annual_return_due_date date NOT NULL,
  ordinary_deadline date NOT NULL,
  final_disposal_date date,
  extended_deadline date,
  started_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz,
  released_by uuid,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (created_by, tenant_id) REFERENCES public.users(id, tenant_id),
  FOREIGN KEY (released_by, tenant_id) REFERENCES public.users(id, tenant_id),
  CHECK ((final_disposal_date IS NULL AND extended_deadline IS NULL) OR
         (final_disposal_date IS NOT NULL AND extended_deadline IS NOT NULL)),
  CHECK ((status <> 'released') OR released_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS legal_holds_tenant_status_idx
  ON public.legal_holds(tenant_id, status, ordinary_deadline);

CREATE TABLE IF NOT EXISTS public.legal_hold_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  hold_id uuid NOT NULL,
  record_type text NOT NULL,
  record_id text NOT NULL,
  record_category text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (hold_id, tenant_id) REFERENCES public.legal_holds(id, tenant_id) ON DELETE CASCADE,
  UNIQUE (tenant_id, hold_id, record_type, record_id)
);
CREATE INDEX IF NOT EXISTS legal_hold_records_lookup_idx
  ON public.legal_hold_records(tenant_id, record_type, record_id);

CREATE TABLE IF NOT EXISTS public.storage_cost_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  hold_id uuid,
  period_start date NOT NULL,
  period_end date NOT NULL,
  storage_tier text NOT NULL CHECK (storage_tier IN ('hot','cool','archive','backup','other')),
  provider text NOT NULL,
  bytes_stored bigint NOT NULL DEFAULT 0 CHECK (bytes_stored >= 0),
  amount numeric(14,2) NOT NULL CHECK (amount >= 0),
  currency char(3) NOT NULL DEFAULT 'INR',
  cost_basis text NOT NULL CHECK (cost_basis IN ('actual_invoice','allocated','estimate')),
  invoice_reference text,
  notes text,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (hold_id, tenant_id) REFERENCES public.legal_holds(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (created_by, tenant_id) REFERENCES public.users(id, tenant_id),
  CHECK (period_end >= period_start)
);
CREATE INDEX IF NOT EXISTS storage_cost_entries_tenant_period_idx
  ON public.storage_cost_entries(tenant_id, period_start DESC, period_end DESC);
CREATE INDEX IF NOT EXISTS storage_cost_entries_hold_idx
  ON public.storage_cost_entries(tenant_id, hold_id, period_start DESC);

-- Preserve legal-hold scope and cost evidence; changes are recorded as new audit events.
CREATE OR REPLACE FUNCTION prevent_retention_evidence_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Retention evidence is append-only and cannot be changed or deleted';
END;
$$;
DROP TRIGGER IF EXISTS legal_hold_records_no_mutation ON public.legal_hold_records;
CREATE TRIGGER legal_hold_records_no_mutation BEFORE UPDATE OR DELETE ON public.legal_hold_records
FOR EACH ROW EXECUTE FUNCTION prevent_retention_evidence_mutation();
DROP TRIGGER IF EXISTS storage_cost_entries_no_mutation ON public.storage_cost_entries;
CREATE TRIGGER storage_cost_entries_no_mutation BEFORE UPDATE OR DELETE ON public.storage_cost_entries
FOR EACH ROW EXECUTE FUNCTION prevent_retention_evidence_mutation();
DROP TRIGGER IF EXISTS legal_holds_no_delete ON public.legal_holds;
CREATE TRIGGER legal_holds_no_delete BEFORE DELETE ON public.legal_holds
FOR EACH ROW EXECUTE FUNCTION prevent_retention_evidence_mutation();

-- Enforce active legal holds on GST source records. Record IDs are source-table UUIDs.
CREATE OR REPLACE FUNCTION public.prevent_held_gst_record_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.legal_hold_records r
    JOIN public.legal_holds h ON h.id=r.hold_id AND h.tenant_id=r.tenant_id
    WHERE r.tenant_id=OLD.tenant_id
      AND r.record_type=TG_TABLE_NAME
      AND r.record_id=OLD.id::text
      AND h.status <> 'released'
  ) THEN
    RAISE EXCEPTION 'This GST record is under an active legal hold and cannot be changed or deleted';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS legal_hold_guard_sales ON public.sales;
CREATE TRIGGER legal_hold_guard_sales BEFORE UPDATE OR DELETE ON public.sales FOR EACH ROW EXECUTE FUNCTION public.prevent_held_gst_record_change();
DROP TRIGGER IF EXISTS legal_hold_guard_sale_items ON public.sale_items;
CREATE TRIGGER legal_hold_guard_sale_items BEFORE UPDATE OR DELETE ON public.sale_items FOR EACH ROW EXECUTE FUNCTION public.prevent_held_gst_record_change();
DROP TRIGGER IF EXISTS legal_hold_guard_purchases ON public.purchases;
CREATE TRIGGER legal_hold_guard_purchases BEFORE UPDATE OR DELETE ON public.purchases FOR EACH ROW EXECUTE FUNCTION public.prevent_held_gst_record_change();
DROP TRIGGER IF EXISTS legal_hold_guard_purchase_items ON public.purchase_items;
CREATE TRIGGER legal_hold_guard_purchase_items BEFORE UPDATE OR DELETE ON public.purchase_items FOR EACH ROW EXECUTE FUNCTION public.prevent_held_gst_record_change();
DROP TRIGGER IF EXISTS legal_hold_guard_sale_payments ON public.sale_payments;
CREATE TRIGGER legal_hold_guard_sale_payments BEFORE UPDATE OR DELETE ON public.sale_payments FOR EACH ROW EXECUTE FUNCTION public.prevent_held_gst_record_change();
DROP TRIGGER IF EXISTS legal_hold_guard_sale_refunds ON public.sale_refunds;
CREATE TRIGGER legal_hold_guard_sale_refunds BEFORE UPDATE OR DELETE ON public.sale_refunds FOR EACH ROW EXECUTE FUNCTION public.prevent_held_gst_record_change();
DROP TRIGGER IF EXISTS legal_hold_guard_expenses ON public.expenses;
CREATE TRIGGER legal_hold_guard_expenses BEFORE UPDATE OR DELETE ON public.expenses FOR EACH ROW EXECUTE FUNCTION public.prevent_held_gst_record_change();
