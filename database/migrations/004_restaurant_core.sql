-- SIVA Restaurant POS foundation.
-- Apply only after migrations 001-003 on a dedicated test database.
-- This migration creates the data model only; it does not activate public bookings or payments.

CREATE TABLE IF NOT EXISTS restaurant_settings (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  currency char(3) NOT NULL DEFAULT 'INR',
  default_slot_minutes integer NOT NULL DEFAULT 90 CHECK (default_slot_minutes BETWEEN 15 AND 360),
  unpaid_hold_minutes integer NOT NULL DEFAULT 5 CHECK (unpaid_hold_minutes BETWEEN 1 AND 30),
  arrival_grace_minutes integer NOT NULL DEFAULT 15 CHECK (arrival_grace_minutes BETWEEN 0 AND 120),
  require_deposit boolean NOT NULL DEFAULT true,
  deposit_mode text NOT NULL DEFAULT 'fixed' CHECK (deposit_mode IN ('fixed','percentage','full_prepayment','none')),
  deposit_fixed_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (deposit_fixed_amount >= 0),
  deposit_percent numeric(5,2) NOT NULL DEFAULT 30 CHECK (deposit_percent BETWEEN 0 AND 100),
  cancellation_policy jsonb NOT NULL DEFAULT '{"free_cancel_before_minutes":120,"refund_before_prep":true,"no_show_fee_enabled":false}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS restaurant_tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  table_code text NOT NULL,
  display_name text,
  seating_capacity integer NOT NULL CHECK (seating_capacity BETWEEN 1 AND 100),
  area_name text,
  qr_token_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, table_code),
  UNIQUE (tenant_id, qr_token_hash)
);

CREATE TABLE IF NOT EXISTS restaurant_menu_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS restaurant_menu_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  category_id uuid,
  name text NOT NULL,
  description text,
  image_url text,
  item_code text,
  price numeric(14,2) NOT NULL CHECK (price >= 0),
  tax_rate numeric(5,2) NOT NULL DEFAULT 0 CHECK (tax_rate BETWEEN 0 AND 100),
  food_type text NOT NULL DEFAULT 'other' CHECK (food_type IN ('veg','non_veg','vegan','egg','other')),
  preparation_minutes integer NOT NULL DEFAULT 15 CHECK (preparation_minutes BETWEEN 0 AND 240),
  kitchen_station text NOT NULL DEFAULT 'main',
  available boolean NOT NULL DEFAULT true,
  track_ingredients boolean NOT NULL DEFAULT false,
  ingredients jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (category_id, tenant_id) REFERENCES restaurant_menu_categories(id, tenant_id)
);

CREATE TABLE IF NOT EXISTS restaurant_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  table_id uuid NOT NULL,
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  party_size integer NOT NULL CHECK (party_size BETWEEN 1 AND 100),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN ('payment_hold','pending_payment','confirmed','checked_in','completed','cancelled','expired','no_show','rejected')),
  booking_channel text NOT NULL DEFAULT 'web' CHECK (booking_channel IN ('web','app','staff','phone','walk_in')),
  hold_expires_at timestamptz,
  arrival_grace_until timestamptz,
  deposit_required numeric(14,2) NOT NULL DEFAULT 0 CHECK (deposit_required >= 0),
  deposit_paid numeric(14,2) NOT NULL DEFAULT 0 CHECK (deposit_paid >= 0),
  total_preorder_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (total_preorder_amount >= 0),
  cancellation_policy_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  customer_notes text,
  cancellation_reason text,
  checked_in_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (table_id, tenant_id) REFERENCES restaurant_tables(id, tenant_id),
  CHECK (ends_at > starts_at),
  CHECK (deposit_paid <= deposit_required),
  CHECK (status NOT IN ('payment_hold','pending_payment') OR hold_expires_at IS NOT NULL)
);

-- Serialize reservations for a given table and prevent overlapping active bookings.
CREATE OR REPLACE FUNCTION siva_guard_restaurant_reservation_overlap()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM restaurant_tables
   WHERE id = NEW.table_id AND tenant_id = NEW.tenant_id
   FOR UPDATE;

  IF NEW.status IN ('payment_hold','pending_payment','confirmed','checked_in')
     AND (NEW.status NOT IN ('payment_hold','pending_payment') OR NEW.hold_expires_at IS NULL OR NEW.hold_expires_at > now()) THEN
    IF EXISTS (
      SELECT 1 FROM restaurant_reservations r
       WHERE r.tenant_id = NEW.tenant_id
         AND r.table_id = NEW.table_id
         AND r.id <> NEW.id
         AND r.starts_at < NEW.ends_at
         AND r.ends_at > NEW.starts_at
         AND r.status IN ('payment_hold','pending_payment','confirmed','checked_in')
         AND (r.status NOT IN ('payment_hold','pending_payment') OR r.hold_expires_at IS NULL OR r.hold_expires_at > now())
    ) THEN
      RAISE EXCEPTION 'This table is already reserved for the selected time.'
        USING ERRCODE = '23P01';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS restaurant_reservation_no_overlap ON restaurant_reservations;
CREATE TRIGGER restaurant_reservation_no_overlap
BEFORE INSERT OR UPDATE OF table_id, starts_at, ends_at, status, hold_expires_at
ON restaurant_reservations
FOR EACH ROW EXECUTE FUNCTION siva_guard_restaurant_reservation_overlap();

CREATE TABLE IF NOT EXISTS restaurant_table_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  table_id uuid NOT NULL,
  reservation_id uuid,
  session_token_hash text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closing','closed')),
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  opened_by uuid,
  closed_by uuid,
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, session_token_hash),
  FOREIGN KEY (table_id, tenant_id) REFERENCES restaurant_tables(id, tenant_id),
  FOREIGN KEY (reservation_id, tenant_id) REFERENCES restaurant_reservations(id, tenant_id),
  FOREIGN KEY (opened_by, tenant_id) REFERENCES users(id, tenant_id),
  FOREIGN KEY (closed_by, tenant_id) REFERENCES users(id, tenant_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS restaurant_one_open_session_per_table_idx
  ON restaurant_table_sessions(tenant_id, table_id) WHERE status IN ('open','closing');

CREATE TABLE IF NOT EXISTS restaurant_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  order_no text NOT NULL,
  table_id uuid,
  table_session_id uuid,
  reservation_id uuid,
  customer_name text,
  customer_phone text,
  order_source text NOT NULL DEFAULT 'table_qr'
    CHECK (order_source IN ('preorder','table_qr','waiter','counter','takeaway','delivery')),
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('draft','awaiting_approval','submitted','accepted','preparing','partially_ready','ready','served','cancelled','rejected')),
  subtotal numeric(14,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  tax_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax_total >= 0),
  discount numeric(14,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  grand_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (grand_total >= 0),
  requested_arrival_at timestamptz,
  estimated_ready_at timestamptz,
  approved_by uuid,
  approved_at timestamptz,
  customer_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, order_no),
  FOREIGN KEY (table_id, tenant_id) REFERENCES restaurant_tables(id, tenant_id),
  FOREIGN KEY (table_session_id, tenant_id) REFERENCES restaurant_table_sessions(id, tenant_id),
  FOREIGN KEY (reservation_id, tenant_id) REFERENCES restaurant_reservations(id, tenant_id),
  FOREIGN KEY (approved_by, tenant_id) REFERENCES users(id, tenant_id)
);

CREATE TABLE IF NOT EXISTS restaurant_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  order_id uuid NOT NULL,
  menu_item_id uuid,
  item_name_snapshot text NOT NULL,
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
  unit_price numeric(14,2) NOT NULL CHECK (unit_price >= 0),
  tax_rate numeric(5,2) NOT NULL DEFAULT 0 CHECK (tax_rate BETWEEN 0 AND 100),
  line_total numeric(14,2) NOT NULL CHECK (line_total >= 0),
  modifiers jsonb NOT NULL DEFAULT '[]'::jsonb,
  special_instructions text,
  item_status text NOT NULL DEFAULT 'queued'
    CHECK (item_status IN ('queued','accepted','preparing','ready','served','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (order_id, tenant_id) REFERENCES restaurant_orders(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (menu_item_id, tenant_id) REFERENCES restaurant_menu_items(id, tenant_id)
);

CREATE TABLE IF NOT EXISTS restaurant_kitchen_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  order_id uuid NOT NULL,
  ticket_no text NOT NULL,
  kitchen_station text NOT NULL DEFAULT 'main',
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','accepted','preparing','ready','served','void')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','rush')),
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  ready_at timestamptz,
  served_at timestamptz,
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, ticket_no),
  FOREIGN KEY (order_id, tenant_id) REFERENCES restaurant_orders(id, tenant_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS restaurant_kitchen_ticket_items (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  ticket_id uuid NOT NULL,
  order_item_id uuid NOT NULL,
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (tenant_id, ticket_id, order_item_id),
  FOREIGN KEY (ticket_id, tenant_id) REFERENCES restaurant_kitchen_tickets(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (order_item_id, tenant_id) REFERENCES restaurant_order_items(id, tenant_id)
);

CREATE TABLE IF NOT EXISTS restaurant_waiter_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  table_session_id uuid NOT NULL,
  request_type text NOT NULL DEFAULT 'waiter' CHECK (request_type IN ('waiter','water','bill','extra_plate','assistance','other')),
  note text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','acknowledged','resolved','cancelled')),
  assigned_to uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  acknowledged_at timestamptz,
  resolved_at timestamptz,
  FOREIGN KEY (table_session_id, tenant_id) REFERENCES restaurant_table_sessions(id, tenant_id),
  FOREIGN KEY (assigned_to, tenant_id) REFERENCES users(id, tenant_id)
);

CREATE TABLE IF NOT EXISTS restaurant_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  reservation_id uuid,
  order_id uuid,
  payment_kind text NOT NULL CHECK (payment_kind IN ('deposit','prepayment','balance','refund')),
  method text NOT NULL CHECK (method IN ('upi','cash','card','bank','other')),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'pending_verification'
    CHECK (status IN ('pending_verification','verified','rejected','refund_pending','refunded')),
  reference_no text,
  proof_note text,
  verified_by uuid,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (reservation_id, tenant_id) REFERENCES restaurant_reservations(id, tenant_id),
  FOREIGN KEY (order_id, tenant_id) REFERENCES restaurant_orders(id, tenant_id),
  FOREIGN KEY (verified_by, tenant_id) REFERENCES users(id, tenant_id),
  CHECK (reservation_id IS NOT NULL OR order_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS restaurant_reservations_tenant_slot_idx
  ON restaurant_reservations(tenant_id, starts_at, ends_at);
CREATE INDEX IF NOT EXISTS restaurant_reservations_table_slot_idx
  ON restaurant_reservations(tenant_id, table_id, starts_at, ends_at);
CREATE INDEX IF NOT EXISTS restaurant_menu_items_available_idx
  ON restaurant_menu_items(tenant_id, available, sort_order);
CREATE INDEX IF NOT EXISTS restaurant_orders_tenant_created_idx
  ON restaurant_orders(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS restaurant_orders_kitchen_status_idx
  ON restaurant_orders(tenant_id, status, created_at);
CREATE INDEX IF NOT EXISTS restaurant_kitchen_tickets_station_status_idx
  ON restaurant_kitchen_tickets(tenant_id, kitchen_station, status, created_at);
CREATE INDEX IF NOT EXISTS restaurant_waiter_calls_open_idx
  ON restaurant_waiter_calls(tenant_id, status, created_at);
CREATE INDEX IF NOT EXISTS restaurant_payments_tenant_status_idx
  ON restaurant_payments(tenant_id, status, created_at DESC);
