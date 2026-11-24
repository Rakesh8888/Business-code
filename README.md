# SIVA ERP BUILD

Private Siva Billing ERP customer build. This repository is separate from `Siva-Master-code-Source` and is intended for Siva's own shop configuration. Shared reusable architecture belongs in the master repository; Siva-specific branding and settings belong here.

## Current foundation
- Mobile-first billing dashboard
- Product and stock management
- Cart calculation with GST/non-GST support
- Sales history and daily summary
- Tenant branding configuration

## Development
Run `npm install` then `npm run dev`. This starter is a frontend foundation only. Connect a secured PostgreSQL backend, authentication, migrations and backups before real business use. Do not enter real customer or financial data until those are complete.
