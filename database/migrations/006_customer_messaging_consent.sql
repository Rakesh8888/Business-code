-- Customer messaging consent, audit trail and WhatsApp opt-out.
-- Apply after migrations 001-005 on the dedicated Siva ERP test database.
CREATE TABLE IF NOT EXISTS customer_messaging_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id uuid,
  phone_e164 text NOT NULL,
  whatsapp_bill_consent boolean NOT NULL DEFAULT false,
  whatsapp_marketing_consent boolean NOT NULL DEFAULT false,
  bill_consent_at timestamptz,
  marketing_consent_at timestamptz,
  marketing_opted_out_at timestamptz,
  consent_source text NOT NULL DEFAULT 'pos',
  notice_version text NOT NULL DEFAULT '2026-11-30-v1',
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, phone_e164),
  FOREIGN KEY (customer_id, tenant_id) REFERENCES customers(id, tenant_id)
);
CREATE TABLE IF NOT EXISTS customer_consent_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id uuid,
  sale_id uuid,
  phone_e164 text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('whatsapp_bill','whatsapp_marketing')),
  action text NOT NULL CHECK (action IN ('granted','revoked')),
  source text NOT NULL CHECK (source IN ('pos','whatsapp_stop','admin','customer_request')),
  actor_user_id uuid,
  notice_version text NOT NULL DEFAULT '2026-11-30-v1',
  provider_message_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (customer_id, tenant_id) REFERENCES customers(id, tenant_id),
  FOREIGN KEY (sale_id, tenant_id) REFERENCES sales(id, tenant_id),
  FOREIGN KEY (actor_user_id, tenant_id) REFERENCES users(id, tenant_id)
);
CREATE TABLE IF NOT EXISTS marketing_suppression_list (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  phone_e164 text NOT NULL,
  reason text NOT NULL DEFAULT 'STOP',
  source text NOT NULL DEFAULT 'whatsapp',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, phone_e164)
);
CREATE TABLE IF NOT EXISTS whatsapp_inbound_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  provider_message_id text NOT NULL,
  phone_e164 text NOT NULL,
  message_type text NOT NULL,
  command text,
  received_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, provider_message_id)
);
CREATE INDEX IF NOT EXISTS customer_messaging_tenant_phone_idx
  ON customer_messaging_preferences(tenant_id, phone_e164);
CREATE INDEX IF NOT EXISTS customer_consent_events_tenant_phone_date_idx
  ON customer_consent_events(tenant_id, phone_e164, created_at DESC);
CREATE INDEX IF NOT EXISTS marketing_suppression_tenant_phone_idx
  ON marketing_suppression_list(tenant_id, phone_e164);

-- Each ERP tenant can connect its own WhatsApp Business sender.
CREATE TABLE IF NOT EXISTS whatsapp_business_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  phone_number_id text NOT NULL UNIQUE,
  waba_id text,
  display_phone_number text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id)
);
CREATE INDEX IF NOT EXISTS whatsapp_business_accounts_tenant_active_idx
  ON whatsapp_business_accounts(tenant_id, active);

CREATE INDEX IF NOT EXISTS customer_consent_events_tenant_sale_idx ON customer_consent_events(tenant_id, sale_id) WHERE sale_id IS NOT NULL;
