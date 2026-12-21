# Project Requirements and Change History

This file is the durable source of truth for requested behavior in this repository. New work must be additive by default. Do not remove or overwrite an existing requirement or feature unless the user explicitly asks. Before editing, review this file and the affected implementation; after editing, append a dated change entry and run relevant regression checks.

## Active requirements

### Customer-aware location and header clock
- Each customer using the ERP sees the town/city for the current device location in the application header after granting browser location permission.
- Request browser geolocation on app entry. Browsers remember permission decisions; do not bypass or weaken the browser permission prompt.
- Resolve GPS coordinates to a human-readable nearby town/city. Never show a hard-coded town (including Badvel) as if it were the customer's detected location.
- Resolve the customer's time zone from the same GPS coordinates and use that IANA time zone for the header date/time when lookup succeeds.
- If GPS time-zone lookup fails, clearly disclose the fallback to the browser/device time zone; do not silently imply that the fallback was GPS-derived.
- Show a clear non-misleading state if permission is denied, device location is off, or town lookup fails.
- Location is a one-time lookup on app entry or explicit refresh, not continuous tracking. Do not persist precise coordinates.
- Preserve the separate registered shop address and its existing authorized edit capability; customer device location must not overwrite tenant/shop registration data.
- Preserve the manual location refresh option and existing date/time clock behavior.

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
