-- GST financial-year master and explicit document dates.
-- Existing transactions stay NULL: created_at is not a legal document-date substitute.
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS document_date date;
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS document_date date;

CREATE TABLE IF NOT EXISTS public.gst_financial_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  financial_year text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  annual_return_due_date date NOT NULL,
  due_date_basis text NOT NULL CHECK (due_date_basis IN ('official_notification','standard_due_date','ca_confirmed','other')),
  due_date_reference text NOT NULL,
  confirmed_by text,
  notes text,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, financial_year),
  FOREIGN KEY (created_by, tenant_id) REFERENCES public.users(id, tenant_id),
  CHECK (start_date = make_date(EXTRACT(YEAR FROM start_date)::int, 4, 1)),
  CHECK (end_date = (start_date + interval '1 year - 1 day')::date),
  CHECK (annual_return_due_date > end_date),
  CHECK (length(trim(financial_year)) BETWEEN 7 AND 9),
  CHECK (length(trim(due_date_reference)) BETWEEN 3 AND 500),
  CHECK (due_date_basis <> 'ca_confirmed' OR length(trim(coalesce(confirmed_by,''))) >= 2)
);
CREATE INDEX IF NOT EXISTS gst_financial_years_tenant_dates_idx
  ON public.gst_financial_years(tenant_id, start_date, end_date);

CREATE OR REPLACE FUNCTION public.prevent_gst_financial_year_overlap() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.gst_financial_years f
    WHERE f.tenant_id=NEW.tenant_id AND f.id<>NEW.id
      AND daterange(f.start_date,f.end_date,'[]') && daterange(NEW.start_date,NEW.end_date,'[]')
  ) THEN
    RAISE EXCEPTION 'Financial year date range overlaps an existing year';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS gst_financial_year_no_overlap ON public.gst_financial_years;
CREATE TRIGGER gst_financial_year_no_overlap
BEFORE INSERT OR UPDATE ON public.gst_financial_years
FOR EACH ROW EXECUTE FUNCTION public.prevent_gst_financial_year_overlap();

CREATE INDEX IF NOT EXISTS sales_tenant_document_date_idx ON public.sales(tenant_id,document_date);
CREATE INDEX IF NOT EXISTS purchases_tenant_document_date_idx ON public.purchases(tenant_id,document_date);
CREATE INDEX IF NOT EXISTS expenses_tenant_spent_on_idx ON public.expenses(tenant_id,spent_on);
