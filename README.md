# Siva Billing ERP

**Siva Billing ERP** is a multi-tenant billing, sales, inventory and shop-management application. This repository is exclusively for the ERP product.

## Product separation — strict boundary

This repository contains **Siva Billing ERP only**. Keep these as separate products in the master-code architecture; do not add their application modules, tables, menus, APIs or tests to this repository:
- CRM
- Restaurant POS
- Fashion POS and hardware workflows
- Pharmacy POS

The ERP's Trace360 terminal records are invoice provenance only. They are not Restaurant/Fashion/Pharmacy POS applications.

## Feature catalogue

| Area | Features in the codebase |
|---|---|
| Sign-in and accounts | Owner/Admin mobile + SMS OTP, Cashier/Staff email + password, Turnstile, password setup/change, session records, login/logout audit |
| Billing and sales | Product search, invoice date, walk-in/online channel metadata, customer link, optional WhatsApp consent capture, paid/partial/due status, cash/UPI/card/bank/other and split Cash + UPI |
| Products and inventory | Product catalogue, generated tenant SKU, barcode field, categories, units, selling/purchase price, tax, stock, reorder level, expiry date, branch-specific stock |
| Customers and suppliers | Tenant-scoped customer and supplier records |
| Purchases | Supplier-linked purchase entry, purchase items and transactional stock increment |
| Customer dues | Outstanding customer invoices, partial collections and immutable payment history |
| Expenses and reports | Expense records, date-range sales/tax/discount reports, top products, low stock, expenses, cancellation/refund metrics |
| Cashier operations | Shift opening/closing, expected-vs-counted cash, variance, cashier login/logout and sales performance reports |
| Bill lifecycle | Bill history, authorized cancellation with reason and stock restoration, separate refund records and audit attribution |
| Trace360 | Public bill verification token, local QR receipt/print view, employee codes, branch inventory/transfers, terminal provenance, discount controls and exception alerts |
| Administration | Admin dashboard, staff management, optional feature controls, subscription entitlements, audit/activity history |
| Support and releases | Tenant-scoped bug reports and release notices |
| GST retention support | Financial-year mapping, 72-month ordinary retention calculations, case-scoped legal holds, extended deadline checks, storage-cost ledger and CA export |

This catalogue describes source-code features; it does **not** mean every feature has passed complete live end-to-end verification. See [Test status and known limitations](#test-status-and-known-limitations).

## How to use the application

The full step-by-step guide is in **[docs/USER-MANUAL.md](docs/USER-MANUAL.md)**. It covers:
1. First-time Owner setup, language selection and sign-in.
2. Billing, payment methods and invoice/receipt flow.
3. Products, stock units, branch inventory and purchases.
4. Customers, suppliers, customer dues and payment collection.
5. Expenses, reports, cashier shifts and cashier performance.
6. Bill cancellation, refunds, Trace360 and audit history.
7. Staff, feature settings, security, subscriptions and retention controls.
8. Troubleshooting, test gates and known limitations.

## Architecture

- Next.js 15, React 19 and TypeScript.
- Cloudflare Workers via OpenNext.
- Neon PostgreSQL via Cloudflare Hyperdrive binding `HYPERDRIVE`.
- Tenant-scoped business records and API-level role authorization.
- Cloudflare Turnstile for bot protection.

## Authentication and security

- Owner/Admin: registered mobile number + six-digit SMS OTP via TextBee, with Turnstile.
- Cashier/Staff: email + password, with Turnstile.
- OTP expiry: five minutes; maximum three incorrect verification attempts; sending is rate-limited.
- Passwords are hashed; sessions use signed HttpOnly cookies and database-backed session records.
- Explicit login/logout events are written to the audit log.
- Idle session expiry is four hours; absolute expiry is twelve hours; maximum ten active sessions per user.
- Active-session monitoring is read-only and does not remotely revoke another user's session.
- All business APIs must enforce tenant scope and role permissions server-side. Product, supplier, purchase and expense list endpoints are explicitly dynamic, disable caching and vary by the session Cookie so one tenant's data cannot be reused for another session.

See [Security Operations](docs/SECURITY-OPERATIONS.md) and [API Reference](docs/API-REFERENCE.md).

## Online Orders — exact scope

The optional Online Orders feature records an order channel and marketplace metadata on ERP sales. It does not automatically fetch marketplace orders, synchronize third-party inventory, or verify marketplace settlement. It is not a separate marketplace integration product.

## GST retention and Legal Hold — exact scope

The module provides financial-year mapping, ordinary retention calculations, case-scoped holds, extended-deadline checks, audit evidence, storage-cost tracking/reporting and CA/accountant export. Automatic archive movement, provider billing ingestion and a complete tenant-wide deletion/review workflow are not implemented. The module is an administrative aid, not legal/tax advice.

## Documentation map

- [User Manual](docs/USER-MANUAL.md) — how to use each application area.
- [API Reference](docs/API-REFERENCE.md) — endpoints, request behavior and security.
- [Deployment Setup](docs/DEPLOYMENT-SETUP.md) — isolated Test Worker configuration and release gates.
- [Test Environment Setup](docs/TEST-ENVIRONMENT-SETUP.md) — test accounts and environment.
- [Security Operations](docs/SECURITY-OPERATIONS.md) — authentication, roles and security controls.
- [Project Requirements and Change History](docs/PROJECT-REQUIREMENTS-CHANGELOG.md) — durable requirements and dated changes.
- [Legal Hold and Extended Storage specification](docs/product/legal-hold-extended-storage-cost-manager.md) — scope and limitations.

## Test environment

- Repository: `Rakesh8888/Business-code`
- Active development branch: `cloudflare-migration-test`
- Test Worker: [siva-billing-erp-test.sivaramtotti.workers.dev](https://siva-billing-erp-test.sivaramtotti.workers.dev)
- Test Neon project: `flat-wave-81453268`
- Test Neon branch: `br-still-flower-be1rf189`
- Test tenant: isolated CI tenant only.

All changes must be developed and verified on `cloudflare-migration-test`. Do not merge the draft PR, alter `main`, or deploy/change the Production Worker, database, secrets or DNS without separate explicit authorization.

## Test commands

```bash
npm run check:schema
npm run check:security
npm run check:routes
npm run check:billing
npm run typecheck
npm run build
npm run cf:build
npm run smoke:health
npm run smoke:security
npm run smoke:roles
npm run smoke:modules
npm run smoke:tenant-isolation
npm run smoke:billing
```

Authenticated E2E scripts require dedicated TEST Worker session cookies and must only target the dedicated Test Worker. Never print cookie values or commit secrets.

## Test status and known limitations

A prior full Test Worker run [51752471710](https://github.com/Rakesh8888/Business-code/actions/runs/51752471710) passed dependency audit, schema/security/route/billing guards, TypeScript, Next.js and Cloudflare builds, Test Worker deployment, PostgreSQL health, authenticated role checks, cashier billing E2E and browser smoke. These historical results do not certify later changes or all modules.

The latest full Test Worker run [51774400327](https://github.com/Rakesh8888/Business-code/actions/runs/51774400327) passed on 2026-12-25. It passed dependency audit, schema/security/API-route/billing guards, TypeScript, Next.js and Cloudflare builds, Test Worker deployment, PostgreSQL health, unauthenticated API protection, 52 authenticated role checks, module E2E (customers, suppliers, products, purchases, expenses, staff and summary reports), cashier billing E2E, session cleanup and real-browser smoke. These results apply to the isolated Test Worker only. The first cross-tenant run [51775606613](https://github.com/Rakesh8888/Business-code/actions/runs/51775606613) exposed a stale Tenant A customer-list response when Tenant B read after Tenant A. Core tenant list/report APIs were hardened with dynamic/no-cache settings and `Vary: Cookie`. The follow-up Test Worker run [51776230981](https://github.com/Rakesh8888/Business-code/actions/runs/51776230981) passed the cross-tenant E2E, module E2E, cashier billing E2E, role checks, session cleanup and real-browser smoke after deploying the fix. This verifies the tested isolation scenarios on the isolated Test Worker; it is not a guarantee against every possible authorization flaw. Always use the current [GitHub Actions history](https://github.com/Rakesh8888/Business-code/actions) for live status; do not rely on this paragraph as a real-time status feed.

Still requires explicit runtime verification:
- complete CRUD for all core modules;
- authenticated sale-to-print and Trace360 workflows;
- branch stock transfer;
- broader adversarial tenant-isolation coverage beyond the scenarios in the passing E2E run;
- real SMS gateway delivery (requires explicit permission and may incur provider cost);
- external UPI/bank settlement (a local ledger entry is not settlement proof);
- database backup and restore drill;
- archive movement/provider billing ingestion and full retention review lifecycle.

A successful build, source-level assertion, browser smoke or health check alone is not proof of production readiness.

## Secrets and data safety

Never commit or paste database URLs, API keys, session/OTP secrets, Turnstile secrets, SMS codes, cookies or customer data. Use Cloudflare Worker secrets and the dedicated GitHub Actions TEST environment. Automated tests must use synthetic test data only.
