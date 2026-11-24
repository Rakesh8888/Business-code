# SIVA Billing ERP setup and deployment

## Current verified status
- GitHub Actions schema check, TypeScript typecheck and production build pass on the verified source commit.
- Vercel project `siva-billing-erp` is linked to this private repository.
- The deployed sign-in page responds with HTTP 200.
- `SESSION_SECRET` is configured as a sensitive server-side Vercel environment variable.
- `/api/health` currently responds with HTTP 503 because no PostgreSQL database is connected.
- The application is deployed as a setup preview, not an active billing system. Do not enter real customer or transaction data.

Deployment URL: https://siva-billing-erp.vercel.app

## Required configuration
- `DATABASE_URL`: dedicated PostgreSQL database connection string.
- `WHATSAPP_ACCESS_TOKEN`: Meta WhatsApp Cloud API access token (server-side secret).
- `WHATSAPP_PHONE_NUMBER_ID`: Meta WhatsApp Business phone number ID.
- `WHATSAPP_OTP_TEMPLATE`: approved Authentication template name (for example, `siva_login_otp`).
- `WHATSAPP_OTP_LANGUAGE`: approved template language code (default `en_US`).
- `OTP_HASH_SECRET`: separate random secret used to hash OTPs.
- `SESSION_SECRET`: already configured in Vercel as a sensitive secret. Rotate it if access is ever exposed.
- `DEFAULT_TENANT_ID`: UUID of this deployment's tenant row.
- `NODE_ENV=production` is managed by the hosting platform.

Keep all secrets server-side. Never put credentials in source files, browser variables or GitHub commits.

## Database setup
Only use a brand-new, dedicated database for this Siva ERP instance. Never run these migrations against an existing database containing important records.

1. Provision a PostgreSQL database under a provider account with a free plan suitable for testing.
2. Apply `database/migrations/001_initial.sql`.
3. Apply `database/migrations/002_customer_due_ledger.sql`.
4. Apply `database/migrations/003_mobile_whatsapp_otp.sql` to enable mobile-number identities and OTP challenges.
5. Insert the Siva tenant:
   `INSERT INTO tenants(name,slug,currency,locale,tax_mode) VALUES ('Siva Billing ERP','siva-billing','INR','en-IN','non-gst') RETURNING id;`
6. Save the returned UUID as `DEFAULT_TENANT_ID`.
7. (Already applied above) Confirm all three migrations completed.
8. In your hosting platform's environment settings, add the database, tenant, WhatsApp API and OTP secrets listed above. Keep every value server-side only.
9. Redeploy the migration test only after CI and database checks pass.
10. Verify the health endpoint returns HTTP 200 with database connected.
11. Create the first owner from a trusted secure environment using `scripts/create-owner.mjs`. Set `OWNER_PHONE`, `OWNER_NAME`, optional `OWNER_EMAIL`, `DEFAULT_TENANT_ID` and `DATABASE_URL` only in that environment. Never send credentials in chat or commit them.
12. Configure a Meta-approved WhatsApp Authentication template and the WhatsApp Cloud API secrets before attempting a live OTP.

## Features in source
- Mobile-number login using WhatsApp OTP and signed HttpOnly sessions (requires Meta WhatsApp Cloud API configuration).
- Product, customer and supplier management APIs.
- Purchase entry and stock increase.
- Billing/sales and stock decrease.
- Paid, partial and due sale tracking.
- Customer due ledger, payment collection and payment history.
- Expense entry and date-based sales summary.
- Responsive billing interface.

## Before live use
- Verify the PostgreSQL connection and tenant ID.
- Test login, product creation, purchase, stock calculation, checkout, partial payment, due collection, payment history, reports and logout against the real database.
- Add login rate limiting, password recovery, audit logging, automated encrypted backups and a tested restore process.
- Test concurrent checkout, refunds/returns, stock adjustments, barcode scanning, invoice printing and role permissions before using for real transactions.
- Confirm invoice/tax settings with a qualified accountant. Current tenant is configured as non-GST by default.
- Never enter real customer data until security and backup checks pass.

## Not yet implemented / not verified
Email/password login is disabled. WhatsApp OTP delivery is not active until Meta Business verification, an approved Authentication template, API credentials and database migration 003 are configured. Customer-facing portal and customer-role permission isolation are not implemented. Login rate limiting, refunds/returns, barcode scanner UI, receipt-printer integration, complete user administration, audit logs, automated backups and full automated end-to-end tests are not included. Pharmacy batch/expiry tracking requires a separate batch-level inventory design. A real database has not been provisioned or migrated, the owner account has not been created, and end-to-end tests have not been completed.
