-- ERP Trace360 foundation: stable branch identity, immutable invoice provenance and incident tickets.
-- Additive migration. Existing tenants receive one default branch; historical bills and staff are mapped to it.
CREATE TABLE IF NOT EXISTS public.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_code text NOT NULL,
  name text NOT NULL,
  town text NOT NULL,
  address text,
  phone text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, branch_code),
  UNIQUE (id, tenant_id)
);
CREATE INDEX IF NOT EXISTS branches_tenant_active_idx ON public.branches(tenant_id, active, branch_code);

-- Trace360 is an optional subscription-controlled module.
ALTER TABLE public.tenant_feature_flags DROP CONSTRAINT IF EXISTS tenant_feature_flags_feature_key_check;
ALTER TABLE public.tenant_feature_flags ADD CONSTRAINT tenant_feature_flags_feature_key_check
  CHECK (feature_key IN ('purchases','expenses','reports','dues','staff','restaurant','online_orders','trace360'));

-- Stable default branch for every existing tenant.
INSERT INTO public.branches(tenant_id, branch_code, name, town, address)
SELECT t.id, 'BR-001', COALESCE(NULLIF(t.name, ''), 'Main Branch'),
       COALESCE(NULLIF(t.address, ''), 'Not specified'), t.address
FROM public.tenants t
WHERE NOT EXISTS (SELECT 1 FROM public.branches b WHERE b.tenant_id = t.id);

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS branch_id uuid;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS employee_code text;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS pos_terminal_id uuid;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS branch_id uuid;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS pos_terminal_id uuid;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS pos_terminal_code text;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS bill_tracking_id text;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS bill_verification_token uuid DEFAULT gen_random_uuid();

UPDATE public.users u SET branch_id = b.id
FROM public.branches b
WHERE b.tenant_id = u.tenant_id AND b.branch_code = 'BR-001' AND u.branch_id IS NULL;

UPDATE public.sales s SET branch_id = b.id
FROM public.branches b
WHERE b.tenant_id = s.tenant_id AND b.branch_code = 'BR-001' AND s.branch_id IS NULL;

ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS branch_id uuid;
UPDATE public.purchases p SET branch_id=b.id
FROM public.branches b
WHERE b.tenant_id=p.tenant_id AND b.branch_code='BR-001' AND p.branch_id IS NULL;
ALTER TABLE public.purchases
  ADD CONSTRAINT purchases_branch_tenant_fk FOREIGN KEY (branch_id, tenant_id)
  REFERENCES public.branches(id, tenant_id);
ALTER TABLE public.purchases ALTER COLUMN branch_id SET NOT NULL;

-- Inventory is tracked per branch for Pro tenants. The legacy products.stock remains
-- the tenant-wide aggregate for backward compatibility and cross-checking.
CREATE TABLE IF NOT EXISTS public.branch_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL,
  product_id uuid NOT NULL,
  quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, branch_id, product_id),
  FOREIGN KEY (branch_id, tenant_id) REFERENCES public.branches(id, tenant_id),
  FOREIGN KEY (product_id, tenant_id) REFERENCES public.products(id, tenant_id)
);
CREATE INDEX IF NOT EXISTS branch_inventory_tenant_branch_idx
  ON public.branch_inventory(tenant_id, branch_id, product_id);

CREATE TABLE IF NOT EXISTS public.branch_stock_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  source_branch_id uuid NOT NULL,
  destination_branch_id uuid NOT NULL,
  transfer_no text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','received','rejected')),
  notes text,
  created_by uuid NOT NULL,
  received_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (tenant_id,transfer_no),
  UNIQUE (id,tenant_id),
  CHECK (source_branch_id <> destination_branch_id),
  FOREIGN KEY (source_branch_id,tenant_id) REFERENCES public.branches(id,tenant_id),
  FOREIGN KEY (destination_branch_id,tenant_id) REFERENCES public.branches(id,tenant_id),
  FOREIGN KEY (created_by,tenant_id) REFERENCES public.users(id,tenant_id),
  FOREIGN KEY (received_by,tenant_id) REFERENCES public.users(id,tenant_id)
);
CREATE TABLE IF NOT EXISTS public.branch_stock_transfer_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  transfer_id uuid NOT NULL,
  product_id uuid NOT NULL,
  product_name text NOT NULL,
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  FOREIGN KEY (transfer_id,tenant_id) REFERENCES public.branch_stock_transfers(id,tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (product_id,tenant_id) REFERENCES public.products(id,tenant_id)
);
CREATE INDEX IF NOT EXISTS branch_stock_transfers_tenant_status_idx
  ON public.branch_stock_transfers(tenant_id,status,created_at DESC);


-- Registered POS terminals make the bill's checkout device traceable.
CREATE TABLE IF NOT EXISTS public.pos_terminals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL,
  terminal_code text NOT NULL,
  label text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, branch_id, terminal_code),
  UNIQUE (id, tenant_id, branch_id),
  FOREIGN KEY (branch_id, tenant_id) REFERENCES public.branches(id, tenant_id),
  FOREIGN KEY (created_by, tenant_id) REFERENCES public.users(id, tenant_id)
);
CREATE INDEX IF NOT EXISTS pos_terminals_tenant_branch_idx
  ON public.pos_terminals(tenant_id, branch_id, active);
ALTER TABLE public.users
  ADD CONSTRAINT users_pos_terminal_branch_fk
  FOREIGN KEY (pos_terminal_id, tenant_id, branch_id)
  REFERENCES public.pos_terminals(id, tenant_id, branch_id);
ALTER TABLE public.sales
  ADD CONSTRAINT sales_pos_terminal_branch_fk
  FOREIGN KEY (pos_terminal_id, tenant_id, branch_id)
  REFERENCES public.pos_terminals(id, tenant_id, branch_id);


-- Existing stock belongs to the existing default branch; new branches start at zero.
INSERT INTO public.branch_inventory(tenant_id,branch_id,product_id,quantity)
SELECT p.tenant_id,b.id,p.id,p.stock
FROM public.products p
JOIN public.branches b ON b.tenant_id=p.tenant_id AND b.branch_code='BR-001'
ON CONFLICT(tenant_id,branch_id,product_id) DO NOTHING;


UPDATE public.sales
SET bill_tracking_id = 'TXN-' || to_char(created_at AT TIME ZONE 'UTC', 'YYYYMMDD') || '-' || upper(substr(replace(id::text, '-', ''), 1, 12))
WHERE bill_tracking_id IS NULL;

ALTER TABLE public.users
  ADD CONSTRAINT users_branch_tenant_fk FOREIGN KEY (branch_id, tenant_id)
  REFERENCES public.branches(id, tenant_id);
ALTER TABLE public.sales
  ADD CONSTRAINT sales_branch_tenant_fk FOREIGN KEY (branch_id, tenant_id)
  REFERENCES public.branches(id, tenant_id);
ALTER TABLE public.users ALTER COLUMN branch_id SET NOT NULL;
ALTER TABLE public.sales ALTER COLUMN branch_id SET NOT NULL;
ALTER TABLE public.sales ALTER COLUMN bill_tracking_id SET NOT NULL;
ALTER TABLE public.sales ALTER COLUMN bill_verification_token SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS sales_bill_tracking_id_unique_idx ON public.sales(bill_tracking_id);
CREATE UNIQUE INDEX IF NOT EXISTS sales_bill_verification_token_unique_idx ON public.sales(bill_verification_token);
CREATE INDEX IF NOT EXISTS sales_tenant_branch_date_idx ON public.sales(tenant_id, branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS users_tenant_branch_idx ON public.users(tenant_id, branch_id);

WITH numbered AS (
  SELECT id, 'EMP-' || lpad(row_number() OVER (PARTITION BY tenant_id ORDER BY created_at,id)::text,4,'0') AS code
  FROM public.users
)
UPDATE public.users u SET employee_code=n.code FROM numbered n WHERE n.id=u.id AND u.employee_code IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_tenant_employee_code_unique_idx ON public.users(tenant_id,employee_code);

CREATE OR REPLACE FUNCTION public.erp_assign_employee_code()
RETURNS trigger LANGUAGE plpgsql AS $
DECLARE next_number integer;
BEGIN
  IF NEW.employee_code IS NULL OR length(trim(NEW.employee_code))=0 THEN
    PERFORM pg_advisory_xact_lock(hashtext(NEW.tenant_id::text));
    SELECT COALESCE(MAX(substring(employee_code from 5)::integer),0)+1 INTO next_number
    FROM public.users WHERE tenant_id=NEW.tenant_id AND employee_code ~ '^EMP-[0-9]+

-- A branch assignment is part of a user's identity, not a cashier-editable billing field.
CREATE OR REPLACE FUNCTION public.erp_set_sale_provenance()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  assigned_branch uuid;
  assigned_terminal uuid;
  terminal_code_value text;
  branch_code_value text;
  trace_enabled boolean;
BEGIN
  SELECT u.branch_id,u.pos_terminal_id INTO assigned_branch,assigned_terminal
  FROM public.users u
  WHERE u.id = NEW.created_by AND u.tenant_id = NEW.tenant_id AND u.active = true;

  IF assigned_branch IS NULL THEN
    RAISE EXCEPTION 'The billing employee is not assigned to an active branch.';
  END IF;

  NEW.branch_id := assigned_branch;
  SELECT COALESCE(ts.feature_entitlements->'trace360' = 'true'::jsonb,false)
      AND COALESCE((SELECT ff.enabled FROM public.tenant_feature_flags ff WHERE ff.tenant_id=NEW.tenant_id AND ff.feature_key='trace360'),true)
    INTO trace_enabled FROM public.tenant_subscriptions ts
    WHERE ts.tenant_id=NEW.tenant_id AND ts.status IN ('active','trial')
      AND (ts.expires_at IS NULL OR ts.expires_at>now()) LIMIT 1;
  IF trace_enabled AND assigned_terminal IS NULL THEN
    RAISE EXCEPTION 'Assign an active POS terminal to this employee before billing.';
  END IF;
  IF assigned_terminal IS NOT NULL THEN
    SELECT pt.terminal_code INTO terminal_code_value FROM public.pos_terminals pt
    WHERE pt.id=assigned_terminal AND pt.tenant_id=NEW.tenant_id
      AND pt.branch_id=assigned_branch AND pt.active=true;
    IF terminal_code_value IS NULL THEN
      RAISE EXCEPTION 'The assigned POS terminal is inactive or belongs to another branch.';
    END IF;
    NEW.pos_terminal_id := assigned_terminal;
    NEW.pos_terminal_code := terminal_code_value;
  ELSE
    NEW.pos_terminal_id := NULL;
    NEW.pos_terminal_code := 'POS-DEFAULT';
  END IF;
  IF NEW.bill_verification_token IS NULL THEN
    NEW.bill_verification_token := gen_random_uuid();
  END IF;
  IF NEW.bill_tracking_id IS NULL THEN
    SELECT b.branch_code INTO branch_code_value FROM public.branches b
    WHERE b.id = assigned_branch AND b.tenant_id = NEW.tenant_id;
    NEW.bill_tracking_id := 'TXN-' || replace(branch_code_value, '-', '') || '-' ||
      to_char(COALESCE(NEW.created_at, now()) AT TIME ZONE 'UTC', 'YYYYMMDD') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS sales_set_trace360_provenance ON public.sales;
CREATE TRIGGER sales_set_trace360_provenance
BEFORE INSERT ON public.sales
FOR EACH ROW EXECUTE FUNCTION public.erp_set_sale_provenance();

-- Tickets retain immutable links to the originating branch and optional invoice.
CREATE TABLE IF NOT EXISTS public.incident_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL,
  ticket_no text NOT NULL,
  category text NOT NULL CHECK (category IN ('billing_mismatch','discount_anomaly','refund_review','stock_variance','payment_mismatch','staff_conduct','other')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','critical')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','investigating','resolved','dismissed')),
  sale_id uuid,
  title text NOT NULL CHECK (char_length(title) BETWEEN 4 AND 160),
  description text NOT NULL CHECK (char_length(description) BETWEEN 4 AND 4000),
  created_by uuid NOT NULL,
  assigned_to uuid,
  resolution_note text,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, ticket_no),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (branch_id, tenant_id) REFERENCES public.branches(id, tenant_id),
  FOREIGN KEY (sale_id, tenant_id) REFERENCES public.sales(id, tenant_id),
  FOREIGN KEY (created_by, tenant_id) REFERENCES public.users(id, tenant_id),
  FOREIGN KEY (assigned_to, tenant_id) REFERENCES public.users(id, tenant_id)
);
CREATE INDEX IF NOT EXISTS incident_tickets_tenant_status_idx ON public.incident_tickets(tenant_id, status, priority, created_at DESC);
CREATE INDEX IF NOT EXISTS incident_tickets_branch_created_idx ON public.incident_tickets(tenant_id, branch_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.tenant_discount_policies (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  max_discount_percent numeric(5,2) NOT NULL DEFAULT 20 CHECK (max_discount_percent BETWEEN 0 AND 100),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (updated_by, tenant_id) REFERENCES public.users(id, tenant_id)
);

-- Prevent changing the provenance of an existing invoice.
CREATE OR REPLACE FUNCTION public.erp_protect_sale_provenance()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.branch_id IS DISTINCT FROM OLD.branch_id
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.bill_tracking_id IS DISTINCT FROM OLD.bill_tracking_id
     OR NEW.bill_verification_token IS DISTINCT FROM OLD.bill_verification_token
     OR NEW.pos_terminal_code IS DISTINCT FROM OLD.pos_terminal_code
     OR NEW.pos_terminal_id IS DISTINCT FROM OLD.pos_terminal_id THEN
    RAISE EXCEPTION 'Invoice provenance is immutable.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sales_protect_trace360_provenance ON public.sales;
CREATE TRIGGER sales_protect_trace360_provenance
BEFORE UPDATE ON public.sales
FOR EACH ROW EXECUTE FUNCTION public.erp_protect_sale_provenance();

-- No customer PII is exposed by this public-safe verification projection.
CREATE OR REPLACE VIEW public.erp_bill_verification AS
SELECT s.bill_verification_token, s.bill_tracking_id, s.invoice_no,
       b.branch_code, b.name AS branch_name, b.town AS branch_town,
       s.grand_total, s.payment_status, s.status, s.created_at
FROM public.sales s
JOIN public.branches b ON b.id = s.branch_id AND b.tenant_id = s.tenant_id;
;
    NEW.employee_code := 'EMP-' || lpad(next_number::text,4,'0');
  END IF;
  RETURN NEW;
END $;
DROP TRIGGER IF EXISTS users_assign_employee_code ON public.users;
CREATE TRIGGER users_assign_employee_code
BEFORE INSERT ON public.users FOR EACH ROW EXECUTE FUNCTION public.erp_assign_employee_code();


-- A branch assignment is part of a user's identity, not a cashier-editable billing field.
CREATE OR REPLACE FUNCTION public.erp_set_sale_provenance()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  assigned_branch uuid;
  assigned_terminal uuid;
  terminal_code_value text;
  branch_code_value text;
  trace_enabled boolean;
BEGIN
  SELECT u.branch_id,u.pos_terminal_id INTO assigned_branch,assigned_terminal
  FROM public.users u
  WHERE u.id = NEW.created_by AND u.tenant_id = NEW.tenant_id AND u.active = true;

  IF assigned_branch IS NULL THEN
    RAISE EXCEPTION 'The billing employee is not assigned to an active branch.';
  END IF;

  NEW.branch_id := assigned_branch;
  SELECT COALESCE(ts.feature_entitlements->'trace360' = 'true'::jsonb,false)
      AND COALESCE((SELECT ff.enabled FROM public.tenant_feature_flags ff WHERE ff.tenant_id=NEW.tenant_id AND ff.feature_key='trace360'),true)
    INTO trace_enabled FROM public.tenant_subscriptions ts
    WHERE ts.tenant_id=NEW.tenant_id AND ts.status IN ('active','trial')
      AND (ts.expires_at IS NULL OR ts.expires_at>now()) LIMIT 1;
  IF trace_enabled AND assigned_terminal IS NULL THEN
    RAISE EXCEPTION 'Assign an active POS terminal to this employee before billing.';
  END IF;
  IF assigned_terminal IS NOT NULL THEN
    SELECT pt.terminal_code INTO terminal_code_value FROM public.pos_terminals pt
    WHERE pt.id=assigned_terminal AND pt.tenant_id=NEW.tenant_id
      AND pt.branch_id=assigned_branch AND pt.active=true;
    IF terminal_code_value IS NULL THEN
      RAISE EXCEPTION 'The assigned POS terminal is inactive or belongs to another branch.';
    END IF;
    NEW.pos_terminal_id := assigned_terminal;
    NEW.pos_terminal_code := terminal_code_value;
  ELSE
    NEW.pos_terminal_id := NULL;
    NEW.pos_terminal_code := 'POS-DEFAULT';
  END IF;
  IF NEW.bill_verification_token IS NULL THEN
    NEW.bill_verification_token := gen_random_uuid();
  END IF;
  IF NEW.bill_tracking_id IS NULL THEN
    SELECT b.branch_code INTO branch_code_value FROM public.branches b
    WHERE b.id = assigned_branch AND b.tenant_id = NEW.tenant_id;
    NEW.bill_tracking_id := 'TXN-' || replace(branch_code_value, '-', '') || '-' ||
      to_char(COALESCE(NEW.created_at, now()) AT TIME ZONE 'UTC', 'YYYYMMDD') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS sales_set_trace360_provenance ON public.sales;
CREATE TRIGGER sales_set_trace360_provenance
BEFORE INSERT ON public.sales
FOR EACH ROW EXECUTE FUNCTION public.erp_set_sale_provenance();

-- Tickets retain immutable links to the originating branch and optional invoice.
CREATE TABLE IF NOT EXISTS public.incident_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL,
  ticket_no text NOT NULL,
  category text NOT NULL CHECK (category IN ('billing_mismatch','discount_anomaly','refund_review','stock_variance','payment_mismatch','staff_conduct','other')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','critical')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','investigating','resolved','dismissed')),
  sale_id uuid,
  title text NOT NULL CHECK (char_length(title) BETWEEN 4 AND 160),
  description text NOT NULL CHECK (char_length(description) BETWEEN 4 AND 4000),
  created_by uuid NOT NULL,
  assigned_to uuid,
  resolution_note text,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, ticket_no),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (branch_id, tenant_id) REFERENCES public.branches(id, tenant_id),
  FOREIGN KEY (sale_id, tenant_id) REFERENCES public.sales(id, tenant_id),
  FOREIGN KEY (created_by, tenant_id) REFERENCES public.users(id, tenant_id),
  FOREIGN KEY (assigned_to, tenant_id) REFERENCES public.users(id, tenant_id)
);
CREATE INDEX IF NOT EXISTS incident_tickets_tenant_status_idx ON public.incident_tickets(tenant_id, status, priority, created_at DESC);
CREATE INDEX IF NOT EXISTS incident_tickets_branch_created_idx ON public.incident_tickets(tenant_id, branch_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.tenant_discount_policies (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  max_discount_percent numeric(5,2) NOT NULL DEFAULT 20 CHECK (max_discount_percent BETWEEN 0 AND 100),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (updated_by, tenant_id) REFERENCES public.users(id, tenant_id)
);

-- Prevent changing the provenance of an existing invoice.
CREATE OR REPLACE FUNCTION public.erp_protect_sale_provenance()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.branch_id IS DISTINCT FROM OLD.branch_id
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.bill_tracking_id IS DISTINCT FROM OLD.bill_tracking_id
     OR NEW.bill_verification_token IS DISTINCT FROM OLD.bill_verification_token
     OR NEW.pos_terminal_code IS DISTINCT FROM OLD.pos_terminal_code
     OR NEW.pos_terminal_id IS DISTINCT FROM OLD.pos_terminal_id THEN
    RAISE EXCEPTION 'Invoice provenance is immutable.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sales_protect_trace360_provenance ON public.sales;
CREATE TRIGGER sales_protect_trace360_provenance
BEFORE UPDATE ON public.sales
FOR EACH ROW EXECUTE FUNCTION public.erp_protect_sale_provenance();

-- No customer PII is exposed by this public-safe verification projection.
CREATE OR REPLACE VIEW public.erp_bill_verification AS
SELECT s.bill_verification_token, s.bill_tracking_id, s.invoice_no,
       b.branch_code, b.name AS branch_name, b.town AS branch_town,
       s.grand_total, s.payment_status, s.status, s.created_at
FROM public.sales s
JOIN public.branches b ON b.id = s.branch_id AND b.tenant_id = s.tenant_id;
