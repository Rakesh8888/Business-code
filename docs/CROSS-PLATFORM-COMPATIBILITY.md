# Siva Billing Cross-Platform Compatibility Plan

Status: requirements and audit baseline only. No device/browser combination is certified by this document.

## Scope

Apply this standard to the Siva Billing application and its existing billing, inventory, cashier, owner/admin, reporting, authentication, and customer-facing flows. Keep separate products/modules separate; this document does not combine ERP, CRM, School CRM, or standalone POS products.

## Target platforms

| Platform | Required devices | Primary browsers |
|---|---|---|
| Apple mobile | iPhone, iPad | Safari; Chrome on iOS as a secondary check |
| Apple desktop | MacBook, iMac | Safari, Chrome, Firefox |
| Android | Phone, tablet | Chrome, Samsung Internet |
| Windows PC | Laptop, desktop, touch-enabled PC where available | Chrome, Edge, Firefox |

Test the latest stable browser and at least one supported previous version where practical. Record actual OS/browser versions with each run.

## Required UI/UX behavior

- Responsive layouts at narrow phone, large phone, tablet portrait/landscape, laptop, and wide desktop widths.
- No unintended horizontal page overflow. Wide data tables may scroll inside their own table container.
- Touch targets and spacing usable on phones/tablets; all actions also usable by mouse and keyboard.
- Visible keyboard focus, semantic labels, accessible names, clear validation errors, and sufficient text/background contrast.
- Layout remains usable at 200% browser zoom and with enlarged system text.
- Respect reduced-motion preferences; animation must not block task completion.
- Numeric, date, currency, and multilingual text must remain readable without clipping.
- Login, session expiry, role permissions, billing, inventory updates, payment status, reports, and customer data must behave consistently across supported browsers.

## Business-critical compatibility tests

1. Authentication: login, logout, session refresh/expiry, password/MFA/passkey flows where enabled, and role-specific access.
2. Billing: create/edit/complete bill, discounts/tax calculations, partial/full payments, due ledger, cancellation/refund, and duplicate-submit protection.
3. Inventory: stock changes, branch stock, barcode/manual product lookup, and concurrent updates.
4. Documents: invoice/PDF generation, download, print preview, A4 output, and 58/80 mm thermal print layout.
5. Hardware: camera QR/barcode scan permission and failure recovery; manual code entry must remain available.
6. Reports: filters, date ranges, exports, long tables, and large totals.
7. Security: tenant isolation, customer-private records, admin/cashier authorization, and no authenticated response cached by a service worker.

## PWA and installation

- Verify manifest scope, start URL, icons, install prompts, standalone launch, update behavior, and offline messaging on supported browsers.
- Never cache authenticated pages, API responses, invoices, or customer data in a shared service-worker cache.
- The current repository contains a PWA manifest/service worker under `public/platform-admin/`; this is not evidence that the main billing app is installable as a PWA.
- Decide and document whether the main billing app should be installable before adding a root manifest/service worker.

## Current repository audit baseline (2026-12-25)

Observed in `cloudflare-migration-test`:

- `src/app/globals.css` already contains responsive breakpoints at 760px and 420px.
- The main work grid changes from two columns to one column at the 760px breakpoint.
- Forms become one column on narrow screens; tables are placed in an overflow container with a minimum table width.
- Global focus-visible styling exists.
- The root layout imports the global stylesheet, but does not explicitly declare a viewport export in `src/app/layout.tsx`.
- The root app layout now declares an explicit device-width viewport with `viewportFit: cover` and links `/manifest.webmanifest`.
- The main app now has a standalone PWA manifest and `/icon.svg`. No root service worker was added: authenticated data must not be cached, and offline behavior is not yet implemented.
- A responsive browser smoke script now checks Chromium, Firefox, and WebKit at 320, 390, 768, 1024, and 1440 CSS-pixel widths, verifies no horizontal page overflow, and validates the PWA manifest/icon.
- The deployment workflow installs all three Playwright browser engines and runs the responsive smoke script against the dedicated TEST Worker.
- Playwright is installed only in the CI workflow with `--no-save`; it is not added as a production/runtime dependency.

These are source-code and test-harness changes, not proof of physical-device or OS-level compatibility. CI results must pass before the browser matrix is considered validated.

## Test execution and release gate

For every supported release candidate:

- Run typecheck, production build, schema/security/route checks, and existing end-to-end suites.
- Add repeatable browser automation for Chromium, WebKit, and Firefox. Run mobile/tablet viewport profiles and desktop viewport profiles.
- Execute real-device checks for iPhone/iPad Safari and Android Chrome/Samsung Internet; browser emulation alone is insufficient for camera, printing, install, and OS permission behavior.
- Verify PDF download and printing separately on Safari, Chromium browsers, and actual printer targets.
- Attach test evidence: commit SHA, deployment URL/environment, device model, OS version, browser version, viewport, test result, and defect references.
- Mark a platform as supported only after its critical flows pass. List known limitations explicitly.

## Safety

All compatibility work and tests must run on `cloudflare-migration-test` and isolated test services. Do not merge to `main`, alter production secrets/data/DNS, or deploy production without explicit approval.


## Implementation completed in test branch (2026-12-26)

- Added explicit viewport metadata and safe-area handling for notched devices.
- Added 44px minimum touch controls for key mobile actions and 16px mobile form text to avoid iOS Safari input auto-zoom.
- Added reduced-motion handling and 320px narrow-screen layout safeguards.
- Added the main app PWA manifest and app icon. This provides an installable-app declaration; it does not provide offline operation or background sync.
- Added automated Chromium, Firefox, and WebKit viewport smoke coverage. Real iPhone/iPad and Android hardware, OS-level share/install, camera permissions, and physical printer checks remain manual release gates.
