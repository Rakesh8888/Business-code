-- Tenant-scoped optional module controls. Core billing, products and authentication are deliberately not toggleable.
CREATE TABLE IF NOT EXISTS tenant_feature_flags (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  feature_key text NOT NULL CHECK (feature_key IN ('purchases','expenses','reports','dues','staff','restaurant')),
  enabled boolean NOT NULL DEFAULT true,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, feature_key),
  FOREIGN KEY (updated_by, tenant_id) REFERENCES users(id, tenant_id)
);
CREATE TABLE IF NOT EXISTS tenant_feature_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  feature_key text NOT NULL,
  old_enabled boolean NOT NULL,
  new_enabled boolean NOT NULL,
  changed_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (changed_by, tenant_id) REFERENCES users(id, tenant_id)
);
CREATE INDEX IF NOT EXISTS tenant_feature_audit_tenant_date_idx
  ON tenant_feature_audit(tenant_id, created_at DESC);
