# SIVA ERP BUILD

Private source repository for Siva's own billing and inventory ERP instance.

## Implemented in source
- Next.js 15, React 19 and TypeScript mobile-responsive interface.
- Email/password login with PBKDF2 password hashes and signed HttpOnly session cookies.
- PostgreSQL data layer and tenant-scoped records.
- Product management, customer and supplier APIs.
- Purchase entry with transactional stock increases.
- Billing/sales with server-side price/tax calculation and transactional stock decreases.
- Customer-linked paid, partial and due sales.
- Customer Due Ledger screen with outstanding balances, payment collection and payment history.
- Payment API validates tenant ownership, locks the bill and prevents overpayment.
- Expense entry and date-based sales summary reporting.
- Initial and due-ledger database migrations, plus first-owner setup script.
- GitHub Actions typecheck and production-build workflow.

## Important status
This is source code in a private repository. It is **not yet a live or production-ready ERP**. No production database has been provisioned or migrated, no server secrets have been configured, and no deployment, build success or end-to-end test has been confirmed.

## Setup
Read `docs/DEPLOYMENT-SETUP.md` before configuring a dedicated PostgreSQL database and server secrets. API details are in `docs/API-REFERENCE.md`. Apply migrations in numerical order to a new, dedicated database only.

Never commit real credentials, customer records or production database URLs. Do not apply the migrations to an existing database containing important data.
