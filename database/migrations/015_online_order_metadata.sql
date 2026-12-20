-- Store the origin and marketplace reference for manually entered online orders.
-- Existing bills remain walk-in by default; this is additive and tenant-safe.
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS order_channel text NOT NULL DEFAULT 'walk_in',
  ADD COLUMN IF NOT EXISTS marketplace text,
  ADD COLUMN IF NOT EXISTS marketplace_order_id text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_order_channel_check' AND conrelid = 'public.sales'::regclass) THEN
    ALTER TABLE public.sales ADD CONSTRAINT sales_order_channel_check
      CHECK (order_channel IN ('walk_in', 'online'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_marketplace_check' AND conrelid = 'public.sales'::regclass) THEN
    ALTER TABLE public.sales ADD CONSTRAINT sales_marketplace_check
      CHECK (marketplace IS NULL OR marketplace IN ('blinkit', 'amazon', 'swiggy_instamart', 'bigbasket', 'zepto', 'other'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_order_channel_marketplace_check' AND conrelid = 'public.sales'::regclass) THEN
    ALTER TABLE public.sales ADD CONSTRAINT sales_order_channel_marketplace_check
      CHECK (
        (order_channel = 'walk_in' AND marketplace IS NULL AND marketplace_order_id IS NULL)
        OR (order_channel = 'online' AND marketplace IS NOT NULL)
      );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS sales_marketplace_order_unique_idx
  ON public.sales (tenant_id, marketplace, marketplace_order_id)
  WHERE marketplace_order_id IS NOT NULL;
