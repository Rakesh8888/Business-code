-- Tenant-scoped bug reporting and release notices. Additive; no existing ERP data is modified.
CREATE TABLE IF NOT EXISTS public.bug_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  reporter_user_id uuid NOT NULL REFERENCES public.users(id),
  title text NOT NULL CHECK (char_length(title) BETWEEN 5 AND 160),
  description text NOT NULL CHECK (char_length(description) BETWEEN 10 AND 5000),
  category text NOT NULL DEFAULT 'other' CHECK (category IN ('billing','inventory','cashier','login','reports','other')),
  severity text NOT NULL DEFAULT 'normal' CHECK (severity IN ('low','normal','high','critical')),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','triaged','in_progress','fixed','released','closed','reopened')),
  app_version text,
  page_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bug_reports_id_tenant_unique UNIQUE (id, tenant_id)
);
CREATE INDEX IF NOT EXISTS bug_reports_tenant_status_created_idx
  ON public.bug_reports (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS bug_reports_tenant_reporter_created_idx
  ON public.bug_reports (tenant_id, reporter_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.bug_report_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  bug_report_id uuid NOT NULL,
  actor_user_id uuid NOT NULL REFERENCES public.users(id),
  event_type text NOT NULL CHECK (event_type IN ('created','status_changed','admin_note')),
  safe_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (bug_report_id, tenant_id) REFERENCES public.bug_reports(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS bug_report_events_tenant_report_created_idx
  ON public.bug_report_events (tenant_id, bug_report_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.erp_releases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  version text NOT NULL CHECK (char_length(version) BETWEEN 1 AND 40),
  channel text NOT NULL DEFAULT 'stable' CHECK (channel IN ('test','stable')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
  release_notes text NOT NULL CHECK (char_length(release_notes) BETWEEN 5 AND 4000),
  commit_sha text,
  published_by uuid NOT NULL REFERENCES public.users(id),
  published_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, channel, version)
);
CREATE INDEX IF NOT EXISTS erp_releases_tenant_channel_published_idx
  ON public.erp_releases (tenant_id, channel, published_at DESC);
