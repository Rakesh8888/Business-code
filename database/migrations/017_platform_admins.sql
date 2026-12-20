-- Explicit, separate platform-wide administrator grants. Ordinary tenant admins are not global admins.
CREATE TABLE IF NOT EXISTS public.platform_admins (
  user_id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT platform_admins_user_tenant_fk
    FOREIGN KEY (user_id, tenant_id) REFERENCES public.users(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS platform_admins_tenant_idx ON public.platform_admins(tenant_id);
