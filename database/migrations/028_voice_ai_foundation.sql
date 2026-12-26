-- Voice AI access is explicitly enabled per tenant; no tenant gets paid voice access by default.
CREATE TABLE IF NOT EXISTS public.tenant_voice_ai_access (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  access_mode text NOT NULL DEFAULT 'disabled' CHECK (access_mode IN ('disabled','demo','paid')),
  monthly_session_limit integer NOT NULL DEFAULT 0 CHECK (monthly_session_limit BETWEEN 0 AND 100000),
  max_session_seconds integer NOT NULL DEFAULT 300 CHECK (max_session_seconds BETWEEN 30 AND 3600),
  allowed_modules text[] NOT NULL DEFAULT ARRAY['billing']::text[],
  expires_at timestamptz,
  updated_by uuid REFERENCES public.users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((enabled = false AND access_mode = 'disabled') OR (enabled = true AND access_mode IN ('demo','paid')))
);
CREATE INDEX IF NOT EXISTS tenant_voice_ai_access_enabled_idx
  ON public.tenant_voice_ai_access(enabled, access_mode, expires_at);

-- Session records support abuse controls and usage reconciliation. Audio is not stored.
CREATE TABLE IF NOT EXISTS public.voice_ai_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id),
  provider text NOT NULL DEFAULT 'gemini_live',
  provider_interaction_id text,
  access_mode text NOT NULL CHECK (access_mode IN ('demo','paid')),
  module_key text NOT NULL CHECK (module_key IN ('billing','restaurant','hotel','retail','crm','erp')),
  status text NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','connected','completed','failed','expired')),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  reported_audio_seconds integer NOT NULL DEFAULT 0 CHECK (reported_audio_seconds BETWEEN 0 AND 3600),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS voice_ai_sessions_tenant_created_idx
  ON public.voice_ai_sessions(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS voice_ai_sessions_user_created_idx
  ON public.voice_ai_sessions(user_id, created_at DESC);
