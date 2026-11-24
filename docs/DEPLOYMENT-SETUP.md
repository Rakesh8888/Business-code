# SIVA ERP setup and deployment

This repository contains the application source. It is **not live or production-ready** until the checklist below has been completed and tested.

## Required server secrets
- `DATABASE_URL`: connection string for a dedicated PostgreSQL database. For Cloudflare, use Hyperdrive and its connection string at runtime.
- `SESSION_SECRET`: at least 32 random characters. Never commit this value.
- `DEFAULT_TENANT_ID`: UUID of the tenant row for this deployment.
- `NODE_ENV=production` in production.

## Database bootstrap

The initial migration enforces tenant matching for purchase headers, purchase lines and products with composite foreign keys. The CI schema check guards these cross-tenant constraints from accidental removal.

1. Create a new, dedicated PostgreSQL database for this Siva ERP instance.
2. Apply `database/migrations/001_initial.sql` to that database using a trusted SQL console.
3. Insert the tenant and record its UUID:
   `INSERT INTO tenants(name,slug,currency,locale,tax_mode) VALUES ('Siva Billing ERP','siva-billing','INR','en-IN','non-gst') RETURNING id;`
4. Set `DEFAULT_TENANT_ID` to that UUID.
5. Set `DATABASE_URL` and `SESSION_SECRET` in the hosting provider's server-side secret manager.
6. Create the owner account from a secure local environment:
   `OWNER_EMAIL=... OWNER_NAME=... OWNER_PASSWORD=... DEFAULT_TENANT_ID=... DATABASE_URL=... node scripts/create-owner.mjs`
   Use a unique password of at least 10 characters. Do not share it in chat or commit it.
7. Deploy only after running build, type checks, API tests and a database backup/restore test.

## Cloudflare notes
Use Cloudflare Workers with the OpenNext adapter and a Hyperdrive binding to PostgreSQL. Bind Hyperdrive as a server-side runtime secret/configuration. Do not expose database URLs, session secrets or tenant IDs in browser code. Configure Node.js compatibility as required by the selected OpenNext release.

## Security and operating checklist
- HTTPS only; keep the session cookie HttpOnly, Secure and SameSite=Lax.
- Restrict database credentials to this tenant's database. Each customer deployment must have its own database and secrets.
- Add rate limiting/WAF protection to login before public launch.
- Set up automated encrypted backups and test restoration.
- Configure email/password reset only after an email provider and verification flow are selected.
- Verify timezone and tax settings with a qualified accountant before issuing real invoices.
- Test concurrent checkout, refunds/returns, due balances, stock adjustments, barcode scanning, print layout and role permissions before live shop use.
- Never use demo products or browser-only session data for real transactions.

## Current known limits
The current implementation includes session login, tenant-scoped product/customer/supplier/purchase/sales/expense APIs and summary reporting. It does not yet include password reset, rate limiting, refunds/returns, customer due ledger/payment collection, barcode UI, receipt printer integration, full user administration, audit log, automated backups, or complete automated test coverage. Medical batch/expiry tracking needs a separate batch-level inventory design before use in a pharmacy.
