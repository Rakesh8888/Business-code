-- Owner/Admin SMS OTP login. Apply after migration 010 on TEST database.
CREATE INDEX IF NOT EXISTS login_otp_challenges_active_idx
  ON login_otp_challenges(tenant_id, phone, created_at DESC)
  WHERE consumed_at IS NULL;
