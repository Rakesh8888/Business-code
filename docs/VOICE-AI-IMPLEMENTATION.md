# Siva ERP Live Voice AI — implementation contract

## Product direction
One shared Live Voice Engine serves Billing, Hotel/Restaurant, Retail, CRM and ERP. The current first milestone provisions an authenticated Gemini Live Interactions session. It is not yet the complete voice-to-ERP action workflow.

## Current implementation in this branch
- Additive migration 028 creates explicit per-tenant access controls and a metadata-only session ledger. Audio is never stored.
- `POST /api/voice/session` authenticates the current user, enforces same-origin, tenant access, expiry, monthly session count and module allow-list, creates a Gemini Live interaction with `store: false`, and returns only an interaction-scoped short-lived auth token.
- The long-lived Gemini API key is read only from Cloudflare Worker server secrets (`GEMINI_API_KEY`, fallback `GOOGLE_API_KEY`) and is never returned to the browser.
- No production tenant receives Voice AI access by default. An Owner/Admin-controlled access grant is required. Only tenants explicitly listed in the isolated Test Worker's `TEST_AUTH_TENANT_IDS` receive a 10-session monthly demo cap with a 3-minute session limit and Billing-only access when no explicit grant exists.
- The session route uses Gemini Live Interactions API v1beta and model `gemini-live-1`. This requires a supported paid-tier Gemini API key/model entitlement. API availability and pricing must be verified in the target Google project.

## Current build status (test branch)
- Browser WebRTC Live Voice Billing UI with live captions, microphone controls, disconnect, Voice-First / Voice + Visual accessibility modes and Telugu prompt examples.
- Tenant-scoped inventory search and draft item add/change/remove tools.
- Hands-free finalization is supported after the logged-in operator explicitly attests that they personally verified payment receipt. Cash requires an open cashier shift. UPI/card/bank receipt is an operator attestation, not automatic gateway verification. Split Cash/UPI/Card/Bank/Other amounts are supported and must reconcile exactly to the received amount.
- Owner/Admin Voice AI access settings support module allowlists, demo/paid mode and monthly session caps. Paid sessions require an active subscription with `voice_ai: true`; the Premium plan entitlement exposes this capability.
- Sales idempotency key support is added in migration 029 to prevent duplicate invoices from retries.
- Session completion and tenant usage summary endpoints record server elapsed time; audio is never stored.

## Not production-ready yet
Restaurant table/KOT workflows, Hotel check-in/checkout, Retail returns/barcode workflows, CRM customer/reminder tools, UPI/card gateway callbacks, provider webhooks for automatic UPI/card settlement, offline sync, server-side draft persistence, and real-device cross-platform tests remain pending. The settings allowlist is not proof that a module business tools are implemented. Enable Billing only until each module passes its own E2E tests.

## Required next implementation phases
1. **WebRTC live client:** microphone permission with echo cancellation/noise suppression, remote audio playback, transcript captions, mute/interrupt, disconnect, reconnect and accessible text fallback.
2. **Read-only ERP tools:** search inventory by product/brand/SKU/barcode, return branch-specific stock, selling price and tax; search customers and retrieve allowed CRM records. All queries must be tenant- and branch-scoped.
3. **Draft-only write tools:** add/remove/update bill lines, discounts subject to role/policy, calculate preview using server-side price/tax rules. Keep all changes in a server-validated draft.
4. **Explicit commit:** read back line items, discount, tax, grand total and payment split. Require an explicit confirmation in the UI tied to the current draft version. Then call the existing authenticated `POST /api/sales` route. Use an idempotency key to prevent duplicate invoices. Never let the model call SQL or bypass the existing route.
5. **Restaurant:** table selection, menu availability, modifiers, allergies as customer-provided notes, KOT lifecycle, split/merge checks and manager approval for voids.
6. **Retail:** product variants, barcode lookup, returns/exchanges, warranty/serial number and stock transfers with permission checks.
7. **CRM:** customer lookup, lead capture, notes, reminders, appointment scheduling and follow-up drafts. External messages must require consent and final user approval.
8. **Usage and billing:** server-trusted session duration/usage reconciliation, demo caps, paid entitlements, per-tenant usage dashboard, rate limits and kill switch. Do not rely on client-reported usage alone for charging.
9. **Quality and safety:** Telugu, English and mixed-language test corpus; noisy shop/hotel environment; numbers, decimals, units, similar brand names, corrections, interruption, ambiguous speech, wrong-branch stock, insufficient stock, duplicate-submit and permission-denial tests.
10. **Cross-platform:** Android Chrome/PWA, iPhone Safari/PWA, iPad, Windows/macOS Chrome/Edge/Safari. Test real devices, Bluetooth headsets, mic permissions, audio focus, background/lock behavior and reconnect. A successful web build is not device certification.

## Additional high-value features
- Confirm the business, branch and active module at session start.
- Read out ambiguous product matches and ask the user to choose; never silently select a similar brand.
- Support unit synonyms and local number phrasing (kg, grams, litre, pieces, packets, dozen).
- Separate item discount, bill discount, surcharge and payment adjustment; never interpret “add ₹100” as a hidden arbitrary price edit.
- Cash drawer / cashier shift checks, cash received and change due.
- UPI/card/bank/cash split validation; never store PIN/OTP/card secrets.
- Customer consent before WhatsApp/SMS/email receipts or CRM marketing.
- Session timeout, visible recording/listening indicator, mute, stop and privacy notice.
- Human-readable action log showing what the AI proposed and what the server actually saved.
- Offline mode should allow local draft only; live Gemini voice requires internet. Revalidate stock/prices and duplicate protection when syncing.
- Voice subscription should be optional and priced only after measuring actual model usage and support costs.
