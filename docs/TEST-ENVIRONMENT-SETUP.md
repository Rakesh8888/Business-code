# SIVA ERP — isolated test environment

This guide describes the existing isolated test resources. It does not instruct you to create another Neon project or database.

## Existing test resources
- GitHub repository: private `Rakesh8888/Business-code`
- Test branch: `cloudflare-migration-test`
- Neon project: `flat-wave-81453268` (Free plan)
- Neon branch: `siva-erp-test` (`br-still-flower-be1rf189`)
- Database: `neondb`
- Cloudflare test Worker name: `siva-billing-erp-test`

Do not use the production Worker or production database for these tests.

## Database status
Migrations 001–005 have been applied successfully to the existing `siva-erp-test` branch. The branch contains inherited Neon Auth system tables plus the ERP tables in the `public` schema.

The source migration order has been corrected so the composite unique index on `sales(id, tenant_id)` is created in migration 001 before dependent `sale_items` foreign keys. Migration 002 no longer creates that index a second time.

## Cloudflare test Worker configuration
The Worker configuration file is `wrangler.jsonc`; it names the test Worker `siva-billing-erp-test`.

Required:
- Hyperdrive binding named exactly `HYPERDRIVE`, connected only to the Neon `siva-erp-test` branch.
- Worker variable `DEFAULT_TENANT_ID`: UUID for the test tenant.
- Worker secret `SESSION_SECRET`: strong random secret.
- Worker secret `OTP_HASH_SECRET`: separate strong random secret.
- Worker secret `TURNSTILE_SECRET_KEY`: matching the Turnstile Site Key configured for the test host.
- Worker variable `NEXT_PUBLIC_TURNSTILE_SITE_KEY`: public Turnstile site key.

WhatsApp OTP remains inactive until a Meta WhatsApp Business sender, approved Authentication template, and the required provider credentials are configured. Do not substitute a fixed OTP in a deployed environment.

Never paste secret values into chat, GitHub files, issues, or logs.

## Verification gates
1. GitHub Actions schema check, TypeScript check and Cloudflare build pass on the corrected commit.
2. Test Worker is deployed with the test Hyperdrive binding.
3. `/api/health` returns HTTP 200 with database connected.
4. A test tenant and owner account are created in the test database.
5. Login, CAPTCHA rejection, OTP expiry/replay/attempt limits, logout and session expiry are tested.
6. Tenant A cannot read or change Tenant B's customers, products, sales, payments, expenses, reports or restaurant data.
7. Purchase → stock → sale → partial payment → due ledger → expense → report is tested end to end.
8. Restaurant booking, reservation overlap, order, kitchen ticket and table-session flows are tested separately.
9. Security, backup and restore checks are completed before any production rollout.

## Known blockers
- The Cloudflare test Worker has not yet been created/deployed.
- Hyperdrive has not yet been bound to the test Worker.
- A test tenant and owner account have not yet been created.
- The app has not yet been tested against the live test Worker.
- WhatsApp OTP cannot be verified until Meta Business credentials/template are available.

A passing GitHub Actions build validates source compilation and schema guards only. It does not prove live database connectivity, CAPTCHA, OTP delivery or real billing workflows.
