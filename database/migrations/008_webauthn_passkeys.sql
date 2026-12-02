-- WebAuthn passkey challenge lifecycle. Apply to TEST database only.
CREATE TABLE IF NOT EXISTS auth_passkey_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('registration','authentication')),
  challenge text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  FOREIGN KEY (user_id, tenant_id) REFERENCES users(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS auth_passkey_challenges_user_idx
  ON auth_passkey_challenges(tenant_id, user_id, purpose, expires_at DESC);
CREATE INDEX IF NOT EXISTS auth_passkey_challenges_expiry_idx
  ON auth_passkey_challenges(expires_at);
