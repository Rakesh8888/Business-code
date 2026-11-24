# SIVA Billing ERP setup and deployment

This is the Siva-specific application source. GitHub Actions currently passes schema validation, TypeScript typecheck and the Next.js production build. This does not prove database connectivity, hosting compatibility or end-to-end business flows. Do not use it for live billing until the checklist below is complete.

## Required configuration
- `DATABASE_URL`: dedicated PostgreSQL database connection string.
- `SESSION_SECRET`: unique random secret with at least 32 characters.
- `DEFAULT_TENANT_ID`: UUID of this deployment's tenant row.
- `NODE_ENV=production` on the production host.

Keep all secrets server-side. Never put credentials in source files, browser variables or GitHub commits.

## Database setup
Only use a brand-new, dedicated database for this Siva ERP instance. Never run these migrations against an existing database containing important records.

1. Create a PostgreSQL database.
2. Apply `database/migrations/001_initial.sql`.
3. Insert the Siva tenant:
   `INSERT INTO tenants(name,slug,currency,locale,tax_mode) VALUES ('Siva Billing ERP','siva-billing','INR','en-IN','non-gst') RETURNING id;`
4. Save the returned UUID as `DEFAULT_TENANT_ID`.
5. Apply `database/migrations/002_customer_due_ledger.sql`.
6. Configure `DATABASE_URL`, `SESSION_SECRET` and `DEFAULT_TENANT_ID` as server-side environment secrets.
7. Create the first owner from a trusted secure environment using `scripts/create-owner.mjs`. Set `OWNER_EMAIL`, `OWNER_NAME`, `OWNER_PASSWORD`, `DEFAULT_TENANT_ID` and `DATABASE_URL` only in that environment. Use a unique password of at least 10 characters. Never send the password in chat or commit it.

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
- Confirm the selected host supports the required Next.js runtime and PostgreSQL driver. Cloudflare deployment requires a verified OpenNext/Workers setup and a working PostgreSQL connection path such as Hyperdrive; do not assume a standard Node.js deployment works unchanged.
- Run migrations on the dedicated database and verify the tenant UUID.
- Test login, product creation, purchase, stock calculation, checkout, partial payment, due collection, payment history, reports and logout against the real database.
- Add login rate limiting, password recovery, audit logging, automated encrypted backups and a tested restore process.
- Test concurrent checkout, refunds/returns, stock adjustments, barcode scanning, invoice printing and role permissions before using for real transactions.
- Confirm invoice/tax settings with a qualified accountant. Current tenant is configured as non-GST by default.
- Never enter real customer data until security and backup checks pass.

## Not yet implemented / not verified
Password reset, login rate limiting, refunds/returns, barcode scanner UI, receipt-printer integration, complete user administration, audit logs, automated backups and full automated end-to-end tests are not included. Pharmacy batch/expiry tracking requires a separate batch-level inventory design. No production database has been provisioned or migrated, no server secrets have been configured, and no live deployment has been verified.
