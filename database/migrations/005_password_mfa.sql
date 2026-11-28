-- Password + WhatsApp OTP as two independent login factors.
-- Apply after migrations 001-004 on the dedicated ERP test database.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS password_failed_attempts integer NOT NULL DEFAULT 0
    CHECK (password_failed_attempts BETWEEN 0 AND 5),
  ADD COLUMN IF NOT EXISTS password_locked_until timestamptz;
