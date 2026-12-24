# Legal Hold & Extended Storage Cost Manager

## Purpose
Track GST record-retention deadlines and the incremental cost of preserving records that are under a qualifying legal hold. This module supports compliance and cost accounting; it does not reimburse the business or automatically determine tax deductibility.

## Core rules (India GST)
- For records covered by CGST Act Sections 35 and 36, calculate the ordinary retention deadline as 72 months from the due date of furnishing the annual return for the relevant financial year.
- Where the taxpayer is involved in an appeal, revision, other proceeding before an appellate/revisional authority, Tribunal or court, or an investigation for an offence under Chapter XIX, retain the relevant records until one year after final disposal OR the ordinary 72-month period, whichever is later.
- Apply an extended hold only to records related to the relevant proceeding/investigation. Do not hold every record in the tenant by default.
- Other applicable laws, contracts, litigation orders, and professional advice may require longer retention. Make jurisdiction and rule version configurable and reviewable.

## Functional requirements
1. Record the financial year, annual-return due date, record category, source module, and ordinary retention deadline.
2. Allow an authorized compliance admin to create a legal hold with case/reference number, authority, scope, start date, affected record IDs/categories, and supporting-document reference.
3. Record the final-disposal date and calculate the extended deadline as the later of (ordinary deadline) and (final-disposal date + one year).
4. Keep an immutable audit trail for hold creation, scope changes, release approval, export, archive, and deletion attempts.
5. Mark affected records as LEGAL_HOLD; block deletion and destructive retention jobs while the hold is active.
6. Store older held records in a lower-cost archive tier where retrieval, integrity, access controls, and backup requirements remain satisfied.
7. Track storage usage and cost by tenant, record category, case/hold, storage tier, and period. Clearly label estimates versus actual provider charges.
8. Provide a Storage Cost Recovery Report showing incremental archive/storage/backup costs, invoices or allocation basis, and accounting period. This is a management report only; it must not claim that government reimburses the cost.
9. Provide an Expense Export for the CA/accountant. Tax deductibility is not automatic; classification and eligibility require professional review.
10. Support legal-hold release only after authorized approval and confirmation that no other retention rule or hold applies.
11. After all applicable deadlines expire and holds are released, mark records ELIGIBLE_FOR_REVIEW; never hard-delete automatically without configured approval and an auditable confirmation.
12. Support customer/tenant data export and access controls; one tenant must never see another tenant's records, case details, or costs.

## Suggested screens
- Retention Calendar
- Legal Holds Register
- Case / Hold Details
- Storage Cost Dashboard
- Storage Cost Recovery Report
- CA / Accountant Expense Export
- Retention Review & Deletion Approval Queue

## Roles and permissions
- Owner / Compliance Admin: create and manage holds, approve release and retention review.
- Accountant / CA: read-only reports and expense exports, subject to explicit tenant permission.
- Staff / Cashier: no access to legal case details or retention controls unless explicitly granted.

## Acceptance criteria
- Correctly computes both deadlines and selects the later date.
- Applies holds only to scoped records and prevents deletion while held.
- Logs every privileged action with actor, timestamp, tenant, and reason.
- Displays incremental costs separately from ordinary storage costs.
- Never labels estimated costs as actual charges or tax savings.
- Automated tests cover deadline boundaries, active holds, overlapping holds, scope restrictions, permissions, and deletion blocking.

## Test branch implementation status
The Test branch now includes the database schema, Owner/Admin API, Admin screen, CSV expense export, automatic 72-month calculation from the annual-return due date, final-disposal + one-year calculation, overlapping-hold release checks, audit events, and database triggers that block UPDATE/DELETE on scoped sales, sale items, purchases, purchase items, sale payments, sale refunds, and expenses while a hold is active.

Still not implemented: automatic movement of files to archive storage, provider billing ingestion, CA sign-off integration, and a full tenant-wide retention/deletion review workflow. The Test branch now has an Owner/Admin-only, tenant-scoped searchable picker for sales invoices, purchases, expenses, sales line items, purchase line items, sale payments, and sale refunds. Search results are limited to 30 per query and each selected record is revalidated against the current tenant before the hold is created. Do not claim archive movement, provider billing ingestion, or CA sign-off integration are live. Do not deploy Production or modify its database as part of this work.
