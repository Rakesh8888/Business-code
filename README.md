# SIVA Billing ERP

Private source repository for Siva Billing ERP.

## Current architecture
- Next.js 15, React 19, TypeScript.
- Cloudflare Workers deployment through OpenNext.
- Neon PostgreSQL database through a Cloudflare Hyperdrive binding named `HYPERDRIVE`.
- Tenant-scoped PostgreSQL schema.
- Cloudflare Turnstile CAPTCHA.
- WhatsApp OTP integration is prepared in source but requires an approved Meta WhatsApp Business sender/template and secrets.

## Implemented in source
- Responsive billing interface.
- Product, customer and supplier APIs.
- Purchase entry and transactional stock increases.
- Sales/billing with server-side price/tax calculation and transactional stock decreases.
- Paid, partial and due sales.
- Customer due ledger, payment receipts and payment history.
- Expense entry and date-based sales summary.
- WhatsApp OTP challenge schema and password lockout fields.
- Restaurant POS schema foundation (tables, reservations, menu, orders, kitchen tickets, waiter calls and payment records).
- Runtime Cloudflare environment variable/secret reads.
- Turnstile runtime public-key configuration endpoint.
- GitHub Actions schema, TypeScript and Cloudflare build checks.

## Test environment
- Git branch: `cloudflare-migration-test`
- Neon project: existing Free project `flat-wave-81453268`
- Neon test branch: `siva-erp-test` (`br-still-flower-be1rf189`)
- Cloudflare test Worker name configured in `wrangler.jsonc`: `siva-billing-erp-test`
- Production branch `main` and production Worker are not part of this test setup.

## Current verified boundary
- Migrations 001–005 have been applied to the Neon `siva-erp-test` branch.
- The test database contains the ERP tables and inherited Neon Auth tables.
- The migration ordering issue for the sales composite unique index has been corrected in source.
- The latest GitHub Actions run must pass after the source correction before code is considered build-verified.
- No test Cloudflare Worker deployment or Hyperdrive binding has been completed.
- No test tenant or owner account has been created.
- Live database health, CAPTCHA, WhatsApp OTP delivery, billing workflows, restaurant workflows and cross-tenant isolation have not yet been end-to-end tested.

## Do not use for live transactions yet
A successful schema/build check does not prove production readiness. Do not enter real customer or transaction data until the test Worker is deployed, health checks pass, owner login is verified, workflow tests are completed, and backups/security controls are checked.

## Safety
- Keep this repository private.
- Never commit database URLs, API tokens, Turnstile secrets, OTP secrets, or customer data.
- Keep all testing on `cloudflare-migration-test`, `siva-erp-test`, and the dedicated test Worker.
- Do not merge the draft PR or change `main` without explicit approval.
