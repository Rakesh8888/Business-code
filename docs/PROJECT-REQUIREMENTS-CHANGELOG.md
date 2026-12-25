# Project Requirements and Change History

This file is the durable source of truth for requested behavior in this repository. New work must be additive by default. Do not remove or overwrite an existing requirement or feature unless the user explicitly asks. Before editing, review this file and the affected implementation; after editing, append a dated change entry and run relevant regression checks.

## Active requirements

### Registered shop town and header clock
- Capture the shop's town/city name during first-time Owner registration; the field is required and limited to 80 characters.
- Store the registered town with the tenant's shop registration details and show that same value in the signed-in ERP header.
- Do not request browser/device geolocation, GPS permissions, reverse geocoding, or coordinate-based time-zone lookups.
- Do not show GPS refresh, location permission, or manual post-registration location-edit controls.
- Keep the header date/time clock, using the browser/device IANA time zone.

### Back button visual design
- All existing BackButton instances must remain functional and retain their safe in-app fallback behavior.
- Back button must be visually distinct from neutral buttons in both light/day and dark/night themes.
- Maintain readable contrast, hover, pressed, and keyboard-focus states; keep responsive sizing and accessibility.

### Change safety
- Keep GitHub repositories private unless the user explicitly authorizes public access.
- Do not change production main, production database, production Worker, production secrets, DNS, or production deployments without explicit authorization.
- Preserve existing ERP authentication, billing, inventory, audit, cashier, admin, security, and subscription features when changing unrelated UI.
- Run the relevant typecheck/build/security/route/billing checks and regression checks after changes. Do not claim a check passed unless its result is available.

## Change history

### 2026-12-21 — GPS-derived header time zone
- Added a server-side coordinate lookup for the IANA time zone using the customer's one-time GPS coordinates, alongside town reverse-geocoding.
- Header applies the returned GPS time zone and explicitly reports when it must fall back to the browser/device time zone.
- Time-zone lookup is best-effort with a bounded timeout; failures do not block town display or the header clock.
- Added regression assertions for the coordinate lookup, IANA validation, GPS time-zone application, and fallback disclosure. Physical-device permission testing remains a separate runtime check.

### 2026-12-21 — Customer-aware header location and local time
- Clarified that location must be per customer/device, not a fixed Badvel fallback or the tenant's registered shop address.
- Header requests browser geolocation on app entry; a successful lookup displays the nearby town.
- Earlier browser-time-zone behavior is superseded by GPS-derived time zone when available; browser/device time zone is an explicit fallback.
- Updated location privacy copy to explain the one-time lookup and no continuous tracking.
- Earlier Badvel fallback behavior is superseded for customer display; the registered shop address remains a separate business record and is not overwritten.

### 2026-12-21 — Back button theme contrast
- Added distinct blue Back button styling for light theme and high-contrast blue styling for dark theme.
- Added hover, pressed, and visible keyboard-focus states.
- Existing BackButton navigation and fallback behavior were not changed.

### 2026-12-21 — Header clock/location integration
- Mounted HeaderLocationClock in the main ERP header.
- Preserved the existing shop-city edit capability and device-location lookup.
- The clock continues updating every second.

### 2026-12-21 — Cashier report timezone consistency
- Corrected cashier report activity timestamps to render explicitly in Asia/Kolkata, matching the report's India-time date boundaries and labels.
- Added a billing regression assertion so a future edit cannot silently revert the report timestamp timezone.
- Existing login/logout counts, cashier sales totals, bill-cancellation attribution, and permissions were preserved.

### 2026-12-21 — Cashier activity regression coverage
- Added explicit checks that successful session creation writes auth.login audit events and explicit logout writes auth.logout audit events.
- Added a regression check that cashier report activity timestamps remain fixed to Asia/Kolkata, matching the report's stated business timezone.

### 2026-12-21 — Sign-in URL compatibility
- Added a /login route that safely redirects to the existing root sign-in screen.
- The existing authentication UI and login handlers remain the single source of truth; no duplicate login flow was introduced.

### 2026-12-21 — Distinct Back button colours
- Added a dedicated blue Back button treatment for light theme and a brighter blue treatment for dark theme.
- Added separate hover, pressed, and visible keyboard-focus states with high-contrast white text.
- Kept the existing Back navigation behavior and fallback destination unchanged.

### 2026-12-21 — UI regression guards
- Added automated source-level assertions for the header's one-time GPS lookup and device timezone detection.
- Added assertions for the Back button's separate light/dark colours and keyboard focus treatment.

## 2026-12-21 — Expanded isolated Test Worker verification
- Playwright browser smoke coverage now checks first-visit language selection, Owner/Admin mobile + SMS OTP sign-in controls, Cashier/Staff email + password controls, the legacy `/login` route, and unauthenticated Admin dashboard access.
- Unauthenticated API checks include Admin audit, active sessions, cashier performance, and cash-shift reporting endpoints.
- Authenticated role-access checks cover Admin reporting and cashier audit APIs when isolated test-session cookies are configured; missing test sessions are explicitly reported as skipped, never represented as passed.
- All checks run against the dedicated Test Worker and test database only. Production resources remain out of scope.


### 2026-12-22 — Simplified location permission messaging
- Removed the explanatory privacy paragraph from the ERP header location status.
- Suppressed the in-app permission-denied warning text; the browser's native permission prompt/settings remain authoritative.
- Kept the Enable location and Edit shop city controls, one-time GPS lookup, town display, and other actionable GPS error states unchanged.


### 2026-12-22 — Replaced GPS detection with town captured at registration
- Removed browser geolocation requests, GPS status/refresh UI, reverse-geocoding endpoint, and coordinate-based time-zone lookup.
- Added a required Shop town / city field to first-time Owner registration and validated it on the server.
- Saved the registered town to the tenant's existing shop address field and display it in the signed-in ERP header.
- Kept the header clock and its browser/device time-zone behavior; no GPS permission is required.
- Updated billing workflow regression checks to assert the registration-town behavior and absence of geolocation requests.


### 2026-12-22 — Trace360 branch stock, POS and reconciliation expansion
- Added branch-specific inventory balances. Existing stock is assigned to the default branch; new branches start with zero stock instead of inheriting company-wide stock.
- Sales, purchases, product stock adjustments and bill cancellations now update the assigned branch inventory and the tenant-wide aggregate together.
- Added audited stock transfers: source branch dispatch reserves stock; destination branch manager or Owner/Admin receives or rejects; rejection restores source stock.
- Added registered POS terminal records and employee terminal assignment. Pro-entitled Trace360 billing requires an active assigned terminal; the invoice trigger snapshots terminal, branch and employee provenance.
- Added company-level discount ceilings. Cashier/Manager discounts above the configured limit require Owner/Admin approval; overrides remain visible to reconciliation.
- Added branch-level sales, recorded collection, discounts, employee and low-stock summaries, plus high-discount, paid-bill payment-ledger and stock-aggregate mismatch alerts.
- Added regression assertions for branch stock, transfers, terminal assignment, discount controls and Trace360 API gates.
- QR image rendering on printed invoices, external UPI settlement verification, and a complete runtime migration/test pass remain to be verified; a payment method recorded as UPI is not proof of bank settlement.


### 2026-12-22 — Stable employee IDs in Trace360
- Added immutable, tenant-unique human-readable employee codes (EMP-0001, EMP-0002, …), including backfill for existing users.
- Bill trace and staff assignment screens show the employee code rather than relying on an opaque user UUID.

### 2026-12-22 — Separate bill cancellation and refund audit history
- Sales history API now returns cancellation actor/time and individual refund records, including amount, method, reference, reason, status, actor and timestamp.
- Bill History displays separate Cancellation History and Refund History columns, plus Not Refunded / Partially Refunded / Fully Refunded state and remaining refundable balance.
- Admin reports now return cancellation totals, refund totals, refund transaction counts and refund-reason breakdowns for the selected date range; the dashboard displays these separately.
- Added billing regression assertions for the new history columns, audit fields and report metrics.
- Refund entries continue to mean an actual payout recorded as paid; UPI/bank/card records do not independently prove settlement by an external provider. Database migration/runtime checks and Test Worker verification are still pending.

### 2026-12-22 — Vercel build failure repair and CI parity
- Fixed literal escaped newline sequences in the Trace360 Admin page that caused Next.js compilation to fail with “Expected unicode escape”.
- Added the standard `npm run build` (Vercel/Next.js production build) to Test Branch CI and Test Worker validation, in addition to the Cloudflare build.
- Added the same Vercel build to the automatic recovery retry and post-repair verification steps, so safe UI/source syntax failures are detected before a repair is committed.
- Automatic recovery remains restricted to `cloudflare-migration-test`, one attempt per source revision, and protected authentication, payment, database, migration, secret and deployment configuration files remain excluded from AI edits.
- Vercel deployment verification for the repaired latest commit is pending; no Production deployment or project environment secrets were changed.

### 2026-12-22 — Staff mobile verification and Admin account provisioning
- Added an authenticated, same-origin SMS OTP request and verification flow for assigning a mobile number to a new Admin account. OTPs are HMAC-hashed, expire after five minutes, are bound to the requesting Owner/Admin and phone number, permit at most three verification attempts, and are rate-limited by both network and phone.
- Admin account creation now consumes a successful, unexpired mobile verification in the same database transaction as account creation. Promoting an existing staff member to Admin also requires a previously verified mobile number.
- Added the Admin Staff Management page and corrected the Admin Dashboard link that previously pointed to the ERP home instead of a staff management screen.
- Cashier/Manager accounts continue to use email + password; optional empty mobile values are stored as SQL NULL to avoid collisions in the tenant-unique phone index.
- Added migration 021 and regression checks for the new routes and schema. Migration 021 was applied only to the isolated Neon test branch; Production was not changed.
- Build, CI and Test Worker deployment verification are pending. No production Worker or production database was modified.

### 2026-12-22 — Admin Dashboard navigation and test-coverage clarity
- Added a direct Admin Dashboard link to Bill History & Refunds so authorized users can reach cancellation and refund records without returning to the ERP home screen.
- Clarified that cashier login/logout counts and cancellation attribution are available in Cashier Reports, and that authenticated end-to-end billing workflows remain unverified until isolated test sessions are available.
- Test Branch only; no Production, main branch, or database data was changed.

### 2026-12-22 — Remove remaining GPS town-detection controls
- Removed the obsolete Detect town once navigation control and its browser geolocation, reverse-geocoding, local-storage and cookie code from the main ERP page.
- Kept the registered shop town displayed by the header from the business registration record and retained the device-timezone clock.
- Added regression checks so browser geolocation and GPS-derived town storage cannot silently return to the main ERP page.
- Test Branch only; no Production, main branch, database records, or customer data was changed.

### 2026-12-22 — Restore authenticated registered-town lookup
- Added the missing GET handler used by the signed-in header clock to read the tenant's registered shop town.
- The lookup requires a valid session, scopes the query to the session tenant, returns only the town value, and disables caching.
- Added regression checks for authentication and tenant scoping. Test Branch only; no Production or business data was changed.

### 2026-12-22 — Protect registered-town endpoint in deployment smoke tests
- Added the authenticated registered-town lookup to the unauthenticated API smoke-test list.
- Deployment validation now confirms this endpoint returns HTTP 401 without a valid session, in addition to source-level tenant-scoping checks.
- Test Branch only; no Production, main branch, database records, or customer data was changed.


### 2026-12-22 — Local Trace360 QR receipt and printing
- Added on-device QR generation for the public Trace360 verification URL; the bill verification token is not sent to an external QR image service.
- A successful sale now shows its invoice number, total, timestamp, tracking ID, branch details, QR code and a direct verification link.
- Added receipt-only 80mm print styling and regression assertions for local QR generation, encoded verification URL and print action.
- The public verification endpoint remains limited to bill/branch/payment status data and does not expose customer personal details.
- Test Branch only. Authenticated sale-to-print runtime verification remains pending until an isolated authenticated test session is available; no Production, main branch, production secrets, or production database was changed.

### 2026-12-22 — Reduce duplicate Test Branch CI runs
- Removed the standalone Cloudflare build workflow's Test Branch push trigger. The Test Worker deployment workflow already performs the complete dependency audit, schema/security/route/billing checks, TypeScript validation, Next.js build, Cloudflare build, deployment and post-deploy smoke checks.
- Kept the standalone Cloudflare build workflow for pull requests targeting main and manual runs, so pre-merge validation remains available without running the same full build twice for every Test Branch push.
- Test Branch only. This is a workflow-efficiency change; it does not alter application behavior, secrets, database data, main, or Production.

### 2026-12-22 — Suppress Vercel Preview deployments for the Cloudflare Test Branch
- Added a branch-specific Vercel Git deployment rule that disables automatic Vercel deployments for `cloudflare-migration-test` only.
- Unspecified branches retain Vercel's default deployment behavior, including `main` Production deployments.
- The Test Branch continues to build and deploy through the dedicated Cloudflare Test Worker GitHub Actions workflow.
- This avoids a second hosting deployment for a branch whose test target is Cloudflare. Existing Vercel deployments are not deleted or changed.

### 2026-12-22 — Fix Test Branch browser smoke and recovery workflow
- Browser smoke now locates the language Continue control by its stable CSS class because the language translator changes its visible label (for Telugu, it is not the English word "Continue").
- Automatic recovery uses `npm install --no-package-lock`, matching this repository's no-lockfile setup; it no longer fails immediately on `npm ci`.
- Aider's pipx install uses runner-local directories rather than the shared /opt/pipx path, avoiding the hosted-runner permission failure.
- Recovery dispatches only the Test Worker deployment workflow, which already runs the full validation/build/deploy/smoke sequence. It no longer dispatches a duplicate Cloudflare build workflow.
- Test Branch only; no production data, secrets, main branch, or live deployments are modified.

### 2026-12-22 — Add authenticated billing end-to-end test
- Added a Test Worker-only E2E script that uses dedicated TEST tenant fixture SKU `TEST-E2E-001` and isolated Owner/Cashier session cookies.
- When the two GitHub Actions secrets are configured, the test opens and closes a cashier shift, creates a sale, collects any partial balance when Customer Dues is enabled, cancels the bill, rejects an over-refund, records a partial UPI refund, verifies stock restoration, checks the cashier activity/admin shift reports and validates Trace360 bill verification when enabled.
- The UPI refund is explicitly a ledger-only test and does not claim external settlement.
- The script refuses to reuse a pre-existing open cashier shift and attempts to close its own test shift if interrupted.
- If isolated Owner/Cashier cookies are absent, the workflow reports the E2E test as skipped; it never prints cookie values.

### 2026-12-22 — Harden E2E workflow invocation
- Set the dedicated Test Worker URL explicitly for the authenticated billing E2E step.
- Always parse-check the E2E Node.js script during validation, even when test session secrets are not configured.

### 2026-12-22 — Stabilize /login browser smoke after language picker remount
- The /login compatibility route can remount the root page and briefly show the language picker again. Browser smoke now handles the translated Continue control on that second mount before asserting Owner/Admin sign-in controls.
- Failure diagnostics include the visible page text so future UI failures are distinguishable from selector timing issues.

### 2026-12-22 — Avoid deployments for non-application-only commits
- Test Worker deployment workflow now ignores docs, scripts and workflow-only changes on push. Application source, migrations, dependency and runtime configuration changes still trigger the full Test Worker validation/deployment.
- Manual workflow dispatch remains available when a test-only change needs the full browser/deployment smoke suite.


### 2026-12-22 — Diagnose and harden the /login compatibility redirect
- Marked the legacy `/login` redirect as dynamic to avoid serving a cached redirect response.
- Extended the browser smoke test to include captured JavaScript and console errors when the redirect flow fails, so the next failure identifies the underlying client exception rather than only the generic Next.js error page.


### 2026-12-22 — Test Branch validation completed after /login redirect hardening
- Commit `f9d68c806fd2a704083cbc3343766cd14ff536be` passed GitHub Actions run `51049582216`.
- Passed dependency audit, database schema, security, API route access, billing regression (108 assertions), TypeScript, Next.js production build, OpenNext/Cloudflare build, Test Worker deployment, PostgreSQL health, unauthenticated API checks, and real-browser smoke tests.
- Real-browser smoke verified HTTP 200, Owner/Admin SMS OTP UI, Cashier email/password UI, the `/login` compatibility redirect, unauthenticated Admin protection, Owner setup town field, and no uncaught browser JavaScript errors.
- Test Worker deployed version: `de8d0292-8920-4853-ac6f-44169ca9c0cb`.
- Authenticated role matrix and cashier billing E2E were skipped because isolated test session secrets are not configured. This run did not create sales, payments, refunds or cashier shifts in the test database.
- SMS delivery, external UPI settlement and backup/restore remain unverified. No SMS was sent and no paid service was used.
- Main branch and Production Worker were not changed. Test Branch remains isolated.


### 2026-12-22 — Re-audit remaining Test Branch work and refresh test runbook
- Rechecked the latest successful Test Worker validation, the isolated Neon test schema and the Admin/Cashier/Trace360 implementation.
- Confirmed the test schema contains staff phone verification, sales cancellation fields, refund ledger, cashier shifts, branch inventory, POS terminal, Trace360 verification, incident ticket and audit-log structures.
- Updated the test runbook to distinguish completed code/build checks from authenticated tests that still need Owner/Cashier sessions.
- Documented that real SMS delivery, external UPI settlement, authenticated Trace360 sale-to-print, and backup/restore remain unverified. The Neon project currently has no manual snapshots or automatic snapshot schedule and reports six-hour history retention; no snapshot or restore action was taken.
- Clarified that Admin active-session monitoring is read-only and that cashier cancellation is not permitted.
- Documentation-only changes on Test Branch. No database data/schema, Worker deployment, secrets, main branch or Production resources were changed.


### 2026-12-22 — Verify explicit cashier logout and correct project status documentation
- Extended the authenticated cashier billing E2E to confirm the supplied session belongs to a Cashier, capture baseline activity, explicitly log out the test cashier, and verify the Admin report records the logout.
- Added a lightweight GitHub Actions workflow that parse-checks all JavaScript test scripts without deploying a Worker.
- Corrected README feature documentation: bill cancellation/refunds, cashier daily closing, staff activity reports and read-only session monitoring are implemented as separate pages/workflows; the Admin Dashboard itself remains an overview.
- Authenticated runtime E2E still requires isolated Owner and Cashier test-session secrets. No session cookies were added to the repository or chat.
- Test Branch only. No production deployment, main-branch change, live SMS, UPI settlement, or database mutation was performed.


### 2026-12-25 — ERP product boundary and user documentation
- Reaffirmed that this repository contains Siva Billing ERP only. CRM, Restaurant POS, Fashion POS/hardware and Pharmacy POS are separate products and must not be added as ERP modules.
- Added a complete user manual covering setup, authentication, billing, inventory, purchases, dues, expenses, reports, cashier shifts, bill lifecycle, Trace360, administration, retention, subscriptions, troubleshooting and test limitations.
- Rewrote README as the ERP feature catalogue and documentation index.
- Corrected deployment and security runbooks to remove obsolete restaurant reservation guidance and align authentication instructions with SMS OTP through TextBee.
- Corrected API reference authentication wording and added an ERP endpoint index.
- Product module E2E now reports returned product IDs and updated record details to diagnose the update/list failure. Product-list GET is explicitly dynamic, non-revalidated and varies by Cookie; no-store remains enforced.
- Test Branch only. The new validation and Test Worker deployment must pass before these changes are considered verified. No Production resource was changed.

- Applied migration 025 to the isolated Neon Test Branch after confirming there were zero Restaurant feature-flag and audit rows. Verified the feature-key constraint now excludes `restaurant`; no production database was touched.

### 2026-12-25 — Tenant-scoped list cache and module E2E hardening
- Product, supplier, purchase and expense list GET handlers are explicitly dynamic, non-revalidated, `Cache-Control: no-store`, and `Vary: Cookie`.
- Module E2E compares database IDs as strings to avoid false negatives from JSON identifier representation differences.
- Module E2E now checks purchase-driven branch-stock increment, saved expense values and staff deactivation persistence.
- A Test Worker run after the first product-list fix passed customer, supplier, product and purchase create/read checks; it then failed the expense-list assertion because that earlier script still used strict ID equality. The updated E2E script now normalizes expense IDs and includes stronger diagnostics. A fresh full Test Worker run is pending.
- Test Branch only; no Production resources were changed.

### 2026-12-25 — Full Test Worker pipeline passed
- Test Worker deployment run `51774400327` passed dependency audit, schema/security/API-route/billing guards, TypeScript, Next.js and Cloudflare builds, deployment, PostgreSQL health, unauthenticated API protection, 52 authenticated role checks, module CRUD E2E, cashier billing E2E, temporary session cleanup and real-browser smoke.
- Module E2E passed Customer, Supplier, Product, Purchase, Expense, Staff and tenant summary report checks. Purchase stock increment and staff deactivation persistence were included.
- Cashier E2E passed shift opening/closing, sale, payment collection, cancellation, over-refund rejection, refund ledger record, stock restoration, Trace360 verification when enabled, logout audit and zero-variance reconciliation.
- README now records the verified run and links the complete user manual. Deployment workflow ignores README-only commits to avoid unnecessary Test Worker redeploys.
- This is Test Branch verification only. Cross-tenant adversarial tests and backup/restore remain open release gates; real SMS delivery and external settlement remain external checks.

### 2026-12-25 — Synthetic second tenant and cross-tenant cache isolation
- Added a second synthetic CI tenant and Owner account to the isolated Test database. The TEST bootstrap endpoint accepts it only when its tenant UUID is in the explicit `TEST_AUTH_TENANT_IDS` Worker allowlist, and only on the exact Test Worker hostname with the bootstrap secret.
- Added a cross-tenant E2E test that creates Customer/Supplier/Product records in Tenant B, checks Tenant A cannot list them, and attempts cross-tenant product update, purchase and sale writes.
- First run confirmed Tenant A did not see Tenant B records, but Tenant B's later customer list returned a stale Tenant A list. The database still contained Tenant B's customer, indicating per-session list-cache contamination rather than a database write failure.
- Added force-dynamic, zero-revalidation and `Vary: Cookie` to Customer, Sales, Payments, Staff and Summary Report GET routes. The other core lists (Supplier, Product, Purchase, Expense) already use the same protection.
- Added security regression assertions for session-cookie variance on all nine core tenant list/report APIs. Source validation and test-script syntax passed. A fresh Test Worker deployment and cross-tenant E2E rerun are queued; the first cross-tenant run remains FAILED until the rerun passes.
- Test Branch only. Production database, Worker, secrets, main branch and DNS were not changed.


### 2026-12-25 — Cross-tenant cache isolation fix verified on Test Worker
- Follow-up Test Worker run [51776230981](https://github.com/Rakesh8888/Business-code/actions/runs/51776230981) passed after deploying the per-session cache protections.
- The run passed authenticated cross-tenant isolation E2E, ERP module E2E, cashier billing E2E, authenticated role access checks, temporary test-session cleanup and real-browser smoke. The cross-tenant test confirmed Tenant A cannot list Tenant B's test records, Tenant B can still read its own records after Tenant A reads, and the tested cross-tenant product update/purchase/sale attempts are rejected.
- Updated README to distinguish the passing tested scenarios from broader adversarial coverage that remains a release-hardening task.
- Test Branch and isolated Test Worker only. No production deployment, merge, production database, secrets or DNS changes.


### 2026-12-25 — Refresh isolated Test Environment runbook
- Updated the Test Environment Setup guide to record the passing cross-tenant isolation E2E in run [51776230981](https://github.com/Rakesh8888/Business-code/actions/runs/51776230981), including the tested read/write isolation scenarios.
- Corrected stale pending-status text and malformed `main` references. Clarified that complete Trace360 sale-to-QR-print and broader adversarial isolation coverage remain unverified.
- Documentation-only change on `cloudflare-migration-test`; no deployment or production resources changed.
