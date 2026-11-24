# SIVA ERP BUILD

Private source repository for Siva's own billing and inventory ERP instance.

## Implemented in source
- Next.js 15, React 19 and TypeScript responsive interface.
- Email/password login with PBKDF2 password hashes and signed HttpOnly session cookies.
- PostgreSQL data layer and tenant-scoped records.
- Product, customer and supplier APIs.
- Purchase entry with transactional stock increases.
- Billing/sales with server-side price/tax calculation and transactional stock decreases.
- Customer-linked paid, partial and due sales.
- Customer Due Ledger screen with outstanding balances, payment collection and payment history.
- Payment API validates tenant ownership, locks the bill and prevents overpayment.
- Expense entry and date-based sales summary reporting.
- Initial and due-ledger database migrations, plus first-owner setup script.
- GitHub Actions schema, TypeScript and production-build checks.

## Deployment status
- Vercel project is linked to this private GitHub repository.
- Production deployment build succeeded and the sign-in page responds with HTTP 200.
- The database health endpoint currently returns HTTP 503 because PostgreSQL has not yet been provisioned and connected.
- A sensitive `SESSION_SECRET` has been added to the Vercel project. `DATABASE_URL` and `DEFAULT_TENANT_ID` are still missing.
- This is a deployed setup preview, **not a usable or production-ready billing system**. Do not enter real customer or transaction data yet.

Deployment: https://siva-billing-erp.vercel.app

## Required to activate billing
1. Provision a dedicated PostgreSQL database.
2. Apply `database/migrations/001_initial.sql` and then `002_customer_due_ledger.sql`.
3. Create the Siva tenant and set its returned UUID as `DEFAULT_TENANT_ID`.
4. Add `DATABASE_URL` and `DEFAULT_TENANT_ID` as server-only Vercel environment variables, then redeploy.
5. Create the owner account using `scripts/create-owner.mjs` from a trusted secure environment.
6. Verify `/api/health` returns HTTP 200 and complete the real database workflow tests.

Read `docs/DEPLOYMENT-SETUP.md` before database setup. API details are in `docs/API-REFERENCE.md`.

Never commit real credentials, customer records or production database URLs. Apply migrations only to a new, dedicated database. Never run them against an existing database containing important data.
