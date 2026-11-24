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
- `SESSION_SECRET`: already configured in Vercel as a sensitive secret. Rotate it if access is ever exposed.
- `DEFAULT_TENANT_ID`: UUID of this deployment's tenant row.
- `NODE_ENV=production` is managed by the hosting platform.

Keep all secrets server-side. Never put credentials in source files, browser variables or GitHub commits.

## Database setup
Only use a brand-new, dedicated database for this Siva ERP instance. Never run these migrations against an existing database containing important records.

1. Provision a PostgreSQL database under a provider account with a free plan suitable for testing.
2. Apply `database/migrations/001_initial.sql`.
3. Insert the Siva tenant:
   `INSERT INTO tenants(name,slug,currency,locale,tax_mode) VALUES ('Siva Billing ERP','siva-billing','INR','en-IN','non-gst') RETURNING id;`
4. Save the returned UUID as `DEFAULT_TENANT_ID`.
5. Apply `database/migrations/002_customer_due_ledger.sql`.
6. In Vercel project Settings → Environment Variables, add `DATABASE_URL` and `DEFAULT_TENANT_ID` for Production, Preview and Development. Keep both server-side and encrypted where available.
7. Redeploy the latest `main` commit.
8. Verify `https://siva-billing-erp.vercel.app/api/health` returns HTTP 200 with database connected.
9. Create the first owner from a trusted secure environment using `scripts/create-owner.mjs`. Set `OWNER_EMAIL`, `OWNER_NAME`, `OWNER_PASSWORD`, `DEFAULT_TENANT_ID` and `DATABASE_URL` only in that environment. Use a unique password of at least 10 characters. Never send the password in chat or commit it.

## Features in source
- Login and signed HttpOnly sessions.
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
Password reset, login rate limiting, refunds/returns, barcode scanner UI, receipt-printer integration, complete user administration, audit logs, automated backups and full automated end-to-end tests are not included. Pharmacy batch/expiry tracking requires a separate batch-level inventory design. A real database has not been provisioned or migrated, the owner account has not been created, and end-to-end tests have not been completed.
