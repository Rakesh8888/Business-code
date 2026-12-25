-- Digital loyalty stamp cards for Siva Billing ERP.
-- Defaults: module OFF (feature flag), 10 stamps per card, no minimum bill threshold yet.
CREATE TABLE IF NOT EXISTS loyalty_program_settings (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  stamps_required integer NOT NULL DEFAULT 10 CHECK (stamps_required BETWEEN 2 AND 50),
  minimum_bill_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (minimum_bill_amount >= 0),
  reward_description text,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (updated_by, tenant_id) REFERENCES users(id, tenant_id)
);

CREATE TABLE IF NOT EXISTS loyalty_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  card_number integer NOT NULL CHECK (card_number > 0),
  stamp_count integer NOT NULL DEFAULT 0 CHECK (stamp_count BETWEEN 0 AND 50),
  stamps_required integer NOT NULL DEFAULT 10 CHECK (stamps_required BETWEEN 2 AND 50),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','redeemed','expired')),
  completed_at timestamptz,
  redeemed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, customer_id, card_number),
  FOREIGN KEY (customer_id, tenant_id) REFERENCES customers(id, tenant_id)
);
CREATE INDEX IF NOT EXISTS loyalty_active_cards_customer_idx
  ON loyalty_cards(tenant_id, customer_id, card_number DESC) WHERE status='active';
CREATE INDEX IF NOT EXISTS loyalty_cards_customer_history_idx
  ON loyalty_cards(tenant_id, customer_id, card_number DESC);

CREATE TABLE IF NOT EXISTS loyalty_stamp_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  card_id uuid NOT NULL,
  sale_id uuid NOT NULL,
  stamps_awarded integer NOT NULL DEFAULT 1 CHECK (stamps_awarded = 1),
  qualifying_amount numeric(14,2) NOT NULL CHECK (qualifying_amount >= 0),
  awarded_by uuid NOT NULL,
  awarded_at timestamptz NOT NULL DEFAULT now(),
  reversed_at timestamptz,
  reversal_reason text,
  FOREIGN KEY (customer_id, tenant_id) REFERENCES customers(id, tenant_id),
  FOREIGN KEY (card_id, tenant_id) REFERENCES loyalty_cards(id, tenant_id),
  FOREIGN KEY (sale_id, tenant_id) REFERENCES sales(id, tenant_id),
  FOREIGN KEY (awarded_by, tenant_id) REFERENCES users(id, tenant_id),
  UNIQUE (tenant_id, sale_id)
);
CREATE INDEX IF NOT EXISTS loyalty_stamp_events_customer_idx
  ON loyalty_stamp_events(tenant_id, customer_id, awarded_at DESC);

-- A cancelled invoice must never retain its loyalty stamp.
CREATE OR REPLACE FUNCTION reverse_loyalty_stamp_on_sale_cancel()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE stamp_event record;
DECLARE new_count integer;
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status AND NEW.status='cancelled' THEN
    FOR stamp_event IN
      SELECT id, card_id, stamps_awarded
      FROM loyalty_stamp_events
      WHERE tenant_id=NEW.tenant_id AND sale_id=NEW.id AND reversed_at IS NULL
      FOR UPDATE
    LOOP
      UPDATE loyalty_stamp_events
      SET reversed_at=now(), reversal_reason='sale_cancelled'
      WHERE id=stamp_event.id;
      UPDATE loyalty_cards
      SET stamp_count=GREATEST(0,stamp_count-stamp_event.stamps_awarded),
          status=CASE
            WHEN status='completed' AND stamp_count-stamp_event.stamps_awarded < stamps_required THEN 'active'
            ELSE status
          END,
          completed_at=CASE
            WHEN status='completed' AND stamp_count-stamp_event.stamps_awarded < stamps_required THEN NULL
            ELSE completed_at
          END
      WHERE id=stamp_event.card_id AND tenant_id=NEW.tenant_id AND status IN ('active','completed');
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS sales_reverse_loyalty_stamp ON sales;
CREATE TRIGGER sales_reverse_loyalty_stamp
AFTER UPDATE OF status ON sales
FOR EACH ROW EXECUTE FUNCTION reverse_loyalty_stamp_on_sale_cancel();

-- Feature flag is controlled only through the existing Owner/Admin module settings API.
ALTER TABLE tenant_feature_flags DROP CONSTRAINT IF EXISTS tenant_feature_flags_feature_key_check;
ALTER TABLE tenant_feature_flags ADD CONSTRAINT tenant_feature_flags_feature_key_check
  CHECK (feature_key IN ('purchases','expenses','reports','dues','staff','online_orders','trace360','loyalty'));
