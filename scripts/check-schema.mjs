import { readFileSync } from "node:fs";

const initial = readFileSync(new URL("../database/migrations/001_initial.sql", import.meta.url), "utf8");
const ledger = readFileSync(new URL("../database/migrations/002_customer_due_ledger.sql", import.meta.url), "utf8");
const otp = readFileSync(new URL("../database/migrations/003_mobile_whatsapp_otp.sql", import.meta.url), "utf8");
const password = readFileSync(new URL("../database/migrations/005_password_mfa.sql", import.meta.url), "utf8");
const messaging = readFileSync(new URL("../database/migrations/006_customer_messaging_consent.sql", import.meta.url), "utf8");
const security = readFileSync(new URL("../database/migrations/007_enterprise_security_foundation.sql", import.meta.url), "utf8");
const passkeys = readFileSync(new URL("../database/migrations/008_webauthn_passkeys.sql", import.meta.url), "utf8");
const features = readFileSync(new URL("../database/migrations/009_feature_controls.sql", import.meta.url), "utf8");
const audit = readFileSync(new URL("../database/migrations/010_append_only_audit_logs.sql", import.meta.url), "utf8");
const smsOtp = readFileSync(new URL("../database/migrations/011_sms_otp_login.sql", import.meta.url), "utf8");
const salesLifecycle = readFileSync(new URL("../database/migrations/012_sales_cancellation_refunds_cashier_shifts.sql", import.meta.url), "utf8");
const restaurantRemoval = readFileSync(new URL("../database/migrations/013_remove_restaurant_pos.sql", import.meta.url), "utf8");
const restaurantFeatureCleanup = readFileSync(new URL("../database/migrations/025_remove_restaurant_feature_flag.sql", import.meta.url), "utf8");
const onlineOrders = readFileSync(new URL("../database/migrations/014_online_orders_feature.sql", import.meta.url), "utf8");
const onlineOrderMetadata = readFileSync(new URL("../database/migrations/015_online_order_metadata.sql", import.meta.url), "utf8");
const bugReports = readFileSync(new URL("../database/migrations/016_bug_reports_and_releases.sql", import.meta.url), "utf8");
const platformAdmin = readFileSync(new URL("../database/migrations/017_platform_admins.sql", import.meta.url), "utf8");
const subscriptions = readFileSync(new URL("../database/migrations/018_subscription_entitlements.sql", import.meta.url), "utf8");
const trialExpiry = readFileSync(new URL("../database/migrations/019_trial_expiry_required.sql", import.meta.url), "utf8");
const trace360 = readFileSync(new URL("../database/migrations/020_erp_trace360_foundation.sql", import.meta.url), "utf8");
const staffPhone = readFileSync(new URL("../database/migrations/021_staff_phone_verification.sql", import.meta.url), "utf8");
const retention = readFileSync(new URL("../database/migrations/022_legal_hold_storage_cost_manager.sql", import.meta.url), "utf8");
const retentionCA = readFileSync(new URL("../database/migrations/023_retention_ca_review_signoff.sql", import.meta.url), "utf8");
const gstFY = readFileSync(new URL("../database/migrations/024_gst_financial_year_mapping.sql", import.meta.url), "utf8");
const loyalty = readFileSync(new URL("../database/migrations/026_digital_loyalty_stamp_cards.sql", import.meta.url), "utf8");
const loyaltySlabs = readFileSync(new URL("../database/migrations/027_loyalty_purchase_value_slabs.sql", import.meta.url), "utf8");
const checks = [
  ["Owner-configured loyalty purchase slabs", loyaltySlabs, [
    "RENAME COLUMN amount_per_stamp TO legacy_amount_per_stamp",
    "RENAME COLUMN amount_per_stamp TO tier_minimum_amount",
    "CREATE TABLE IF NOT EXISTS loyalty_stamp_tiers",
    "minimum_purchase_amount numeric(14,2) NOT NULL CHECK (minimum_purchase_amount > 0)",
    "stamps_awarded integer NOT NULL CHECK (stamps_awarded BETWEEN 1 AND 50)",
    "UNIQUE (tenant_id, minimum_purchase_amount)",
  ]],
  ["digital loyalty stamp cards", loyalty, [
    "CREATE TABLE IF NOT EXISTS loyalty_program_settings",
    "stamps_required integer NOT NULL DEFAULT 10",
    "amount_per_stamp numeric(14,2) NOT NULL DEFAULT 1000",
    "CREATE TABLE IF NOT EXISTS loyalty_cards",
    "CREATE TABLE IF NOT EXISTS loyalty_stamp_events",
    "UNIQUE (tenant_id, sale_id, card_id)",
    "reverse_loyalty_stamp_on_sale_cancel",
    "'loyalty'",
  ]],
  ["GST financial year mapping", gstFY, [
    "ADD COLUMN IF NOT EXISTS document_date date",
    "CREATE TABLE IF NOT EXISTS public.gst_financial_years",
    "annual_return_due_date date NOT NULL",
    "prevent_gst_financial_year_overlap",
    "gst_financial_year_no_overlap",
    "sales_tenant_document_date_idx",
    "purchases_tenant_document_date_idx",
  ]],
  ["Legal hold and storage cost manager", retention, [
    "CREATE TABLE IF NOT EXISTS public.legal_holds",
    "CREATE TABLE IF NOT EXISTS public.legal_hold_records",
    "CREATE TABLE IF NOT EXISTS public.storage_cost_entries",
    "extended_deadline date",
    "prevent_retention_evidence_mutation",
    "legal_hold_records_no_mutation",
    "storage_cost_entries_no_mutation",
    "legal_holds_no_delete",
    "prevent_held_gst_record_change",
    "legal_hold_guard_sales",
    "legal_hold_guard_purchases",
    "legal_hold_guard_expenses",
  ]],
  ["CA review sign-off evidence", retentionCA, [
    "CREATE TABLE IF NOT EXISTS public.retention_ca_reviews",
    "review_status text NOT NULL CHECK (review_status IN ('approved','changes_requested','rejected'))",
    "retention_ca_reviews_no_mutation",
    "prevent_retention_ca_review_mutation",
    "FOREIGN KEY (hold_id, tenant_id) REFERENCES public.legal_holds(id, tenant_id) ON DELETE RESTRICT",
  ]],
  ["Staff mobile verification", staffPhone, ["ADD COLUMN IF NOT EXISTS phone_verified_at", "CREATE TABLE IF NOT EXISTS public.staff_phone_verifications", "attempts BETWEEN 0 AND 3", "verified_at", "consumed_at"]],
  ["Trace360 branch, stock, POS and incident schema", trace360, ["CREATE TABLE IF NOT EXISTS public.branches", "CREATE TABLE IF NOT EXISTS public.branch_inventory", "CREATE TABLE IF NOT EXISTS public.pos_terminals", "CREATE TABLE IF NOT EXISTS public.incident_tickets", "CREATE TABLE IF NOT EXISTS public.tenant_discount_policies", "CREATE TABLE IF NOT EXISTS public.branch_stock_transfers", "CREATE TABLE IF NOT EXISTS public.branch_stock_transfer_items", "erp_set_sale_provenance", "erp_protect_sale_provenance", "erp_assign_employee_code", "employee_code text", "trace360"]],
  ["append-only audit logs", audit, [
    "CREATE TABLE IF NOT EXISTS audit_logs",
    "CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()",
    "CREATE TRIGGER audit_logs_no_update BEFORE UPDATE OR DELETE ON audit_logs",
  ]],
  ["sales lifecycle and cashier shifts", salesLifecycle, [
    "ADD COLUMN IF NOT EXISTS status text",
    "CREATE TABLE IF NOT EXISTS sale_refunds",
    "CREATE TABLE IF NOT EXISTS cashier_shifts",
    "cashier_one_open_shift_per_user_idx",
  ]],
  ["initial schema", initial, [
    "UNIQUE (id, tenant_id)",
    "FOREIGN KEY (purchase_id, tenant_id) REFERENCES purchases(id, tenant_id) ON DELETE CASCADE",
    "FOREIGN KEY (product_id, tenant_id) REFERENCES products(id, tenant_id)",
    "unit_cost numeric(14,2) NOT NULL CHECK (unit_cost >= 0)",
    "purchase_items_tenant_purchase_idx",
  ]],
  ["customer due ledger", ledger, [
    "CREATE TABLE IF NOT EXISTS sale_payments",
    "tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE",
    "sale_id uuid NOT NULL",
    "amount numeric(14,2) NOT NULL CHECK (amount > 0)",
    "FOREIGN KEY (sale_id, tenant_id) REFERENCES sales(id, tenant_id)",
    "FOREIGN KEY (received_by, tenant_id) REFERENCES users(id, tenant_id)",
    "sale_payments_tenant_date_idx",
  ]],
  ["mobile WhatsApp OTP", otp, [
    "ALTER TABLE users ALTER COLUMN email DROP NOT NULL",
    "ADD COLUMN IF NOT EXISTS phone text",
    "users_tenant_phone_unique_idx",
    "CREATE TABLE IF NOT EXISTS login_otp_challenges",
    "expires_at timestamptz NOT NULL",
    "attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3)",
    "locked_until timestamptz",
  ]],
  ["customer messaging consent", messaging, [
    "CREATE TABLE IF NOT EXISTS customer_messaging_preferences",
    "CREATE TABLE IF NOT EXISTS customer_consent_events",
    "sale_id uuid",
    "FOREIGN KEY (sale_id, tenant_id) REFERENCES sales(id, tenant_id)",
    "CREATE TABLE IF NOT EXISTS marketing_suppression_list",
    "CREATE TABLE IF NOT EXISTS whatsapp_inbound_messages",
    "CREATE TABLE IF NOT EXISTS whatsapp_business_accounts",
    "UNIQUE (tenant_id, phone_e164)",
  ]],
  ["password MFA", password, [
    "password_failed_attempts integer NOT NULL DEFAULT 0",
    "password_locked_until timestamptz",
  ]],
  ["enterprise security foundation", security, [
    "CREATE TABLE IF NOT EXISTS auth_sessions",
    "token_hash text NOT NULL UNIQUE",
    "revoked_at timestamptz",
    "CREATE TABLE IF NOT EXISTS auth_security_events",
    "CREATE TABLE IF NOT EXISTS auth_recovery_codes",
    "CREATE TABLE IF NOT EXISTS auth_passkeys",
    "CREATE TABLE IF NOT EXISTS owner_setup_invites",
    "expires_at timestamptz NOT NULL",
    "CREATE TABLE IF NOT EXISTS auth_rate_limits",
    "ADD COLUMN IF NOT EXISTS mfa_enabled boolean NOT NULL DEFAULT false",
  ]],
  ["SMS OTP login", smsOtp, ["login_otp_challenges_active_idx", "consumed_at IS NULL"]],
  ["optional feature controls", features, [
    "CREATE TABLE IF NOT EXISTS tenant_feature_flags",
    "feature_key text NOT NULL",
    "enabled boolean NOT NULL DEFAULT true",
    "CREATE TABLE IF NOT EXISTS tenant_feature_audit",
    "old_enabled boolean NOT NULL",
    "new_enabled boolean NOT NULL",
  ]],
  ["WebAuthn passkey challenges", passkeys, [
    "CREATE TABLE IF NOT EXISTS auth_passkey_challenges",
    "purpose IN ('registration','authentication')",
    "challenge text NOT NULL UNIQUE",
    "expires_at timestamptz NOT NULL",
    "consumed_at timestamptz",
  ]],
  ["restaurant POS removal", restaurantRemoval, [
    "DROP TABLE IF EXISTS",
    "restaurant_waiter_calls",
    "restaurant_settings",
  ]],
  ["restaurant POS feature exclusion", restaurantFeatureCleanup, [
    "DROP CONSTRAINT IF EXISTS tenant_feature_flags_feature_key_check",
    "DELETE FROM public.tenant_feature_flags WHERE feature_key = 'restaurant'",
    "DELETE FROM public.tenant_feature_audit WHERE feature_key = 'restaurant'",
    "CHECK (feature_key IN ('purchases','expenses','reports','dues','staff','online_orders','trace360'))",
  ]],
  ["tenant-scoped online orders module", onlineOrders, [
    "DROP CONSTRAINT IF EXISTS tenant_feature_flags_feature_key_check",
    "ADD CONSTRAINT tenant_feature_flags_feature_key_check",
    "'online_orders'",
  ]],
  ["online order metadata", onlineOrderMetadata, [
    "ADD COLUMN IF NOT EXISTS order_channel text NOT NULL DEFAULT 'walk_in'",
    "ADD COLUMN IF NOT EXISTS marketplace text",
    "ADD COLUMN IF NOT EXISTS marketplace_order_id text",
    "sales_marketplace_order_unique_idx",
    "'swiggy_instamart'",
  ]],
  ["platform admin access mapping", platformAdmin, [
    "CREATE TABLE IF NOT EXISTS public.platform_admins",
    "FOREIGN KEY (user_id, tenant_id) REFERENCES public.users(id, tenant_id) ON DELETE CASCADE",
    "platform_admins_tenant_idx",
  ]],
  ["trial subscriptions require expiry", trialExpiry, ["tenant_subscriptions_trial_requires_expiry", "status <> 'trial' OR expires_at IS NOT NULL"]],
  ["platform subscriptions and entitlements", subscriptions, [
    "CREATE TABLE IF NOT EXISTS public.tenant_subscriptions",
    "feature_entitlements jsonb NOT NULL",
    "CREATE TABLE IF NOT EXISTS public.tenant_subscription_events",
    "CREATE TABLE IF NOT EXISTS public.tenant_subscription_payments",
    "status IN ('pending','verified','rejected')",
    "UNIQUE (tenant_id, reference_no)",
    "tenant_subscription_payments_reference_unique_idx",
  ]],
  ["tenant-scoped bug reports and releases", bugReports, [
    "CREATE TABLE IF NOT EXISTS public.bug_reports",
    "CREATE TABLE IF NOT EXISTS public.bug_report_events",
    "CREATE TABLE IF NOT EXISTS public.erp_releases",
    "FOREIGN KEY (bug_report_id, tenant_id) REFERENCES public.bug_reports(id, tenant_id)",
    "UNIQUE (tenant_id, channel, version)",
  ]],

];
const failures = [];
for (const [label, source, required] of checks) {
  for (const fragment of required) {
    if (!source.includes(fragment)) failures.push(label + ": missing " + fragment);
  }
}
if (!initial.includes("CREATE UNIQUE INDEX IF NOT EXISTS sales_id_tenant_unique_idx ON sales(id, tenant_id);")) failures.push("initial schema: sales composite unique index missing");
const salesIndexPos = initial.indexOf("CREATE UNIQUE INDEX IF NOT EXISTS sales_id_tenant_unique_idx ON sales(id, tenant_id);");
const saleItemsPos = initial.indexOf("CREATE TABLE IF NOT EXISTS sale_items");
if (salesIndexPos < 0 || saleItemsPos < 0 || salesIndexPos > saleItemsPos) failures.push("initial schema: sales composite unique index must precede sale_items");
if (ledger.includes("CREATE UNIQUE INDEX IF NOT EXISTS sales_id_tenant_unique_idx")) failures.push("customer due ledger: sales composite index must not be duplicated");
if (ledger.includes("FOREIGN KEY (sale_id) REFERENCES sales(id)")) failures.push("customer due ledger: unsafe single-column sale foreign key found");
if (initial.includes("purchase_id uuid NOT NULL REFERENCES purchases(id)")) failures.push("initial schema: unsafe single-column purchase foreign key found");
if (trace360.includes("'restaurant'")) failures.push("Trace360 migration: Restaurant POS must not be re-enabled as an ERP feature");
if (failures.length) {
  console.error("Database schema guard failed:\
" + failures.join("\
"));
  process.exit(1);
}
console.log("Database schema guard passed: tenant-scoped ERP data, payments, cashier shifts, security foundation, digital loyalty stamp cards, standalone Restaurant POS exclusion, optional Online Orders, bug reports/releases and Platform Admin access mapping are present.");
