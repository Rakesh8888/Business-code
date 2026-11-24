# SIVA Smart Restaurant POS — implementation plan

This module extends the existing SIVA Billing ERP. It is designed for restaurant tenants only; kirana and general-retail tenants should not see restaurant screens.

## Customer journey

1. Customer opens the restaurant's mobile-friendly web page before travelling.
2. Availability is calculated from active tables, seating capacity, slot duration, opening hours and overlapping confirmed reservations.
3. Customer may create a short unpaid hold. A hold is not a confirmed booking and expires after the configured short window (default 5 minutes).
4. A confirmed booking requires the configured deposit or full prepayment. The restaurant may configure fixed deposit, percentage deposit, full prepayment or no deposit.
5. Customer can add a preorder and choose an expected arrival time. The kitchen schedule uses item-level preparation estimates and current kitchen load.
6. On arrival, staff checks in the reservation and opens a table session. The customer scans that table's QR code to see Menu, Payment and Call Waiter.
7. QR ordering is tied to the active table session, not merely to a reusable table number. This prevents an old QR photo from silently ordering against a different visit.
8. New orders follow the restaurant's approval setting: auto-accept or owner/cashier approval. Accepted items create Kitchen Order Tickets (KOTs), routed by kitchen station.
9. Kitchen updates queued → preparing → ready; waiter marks served. More than one order can belong to the same table session.
10. The final bill combines the session's orders and verified payments. The table is released only after staff closes the session.

## Booking and loss protection rules

- Availability and reservation creation must be transaction-safe. The migration includes a table-row lock trigger that rejects overlapping active reservations for the same table.
- Unpaid holds expire automatically when the booking API next processes expiry; an expired hold must never block availability.
- Never label a booking confirmed until the required deposit is verified.
- UPI QR/manual UTR is the ₹0-first initial path. A customer-entered UTR or screenshot is only a payment claim, not proof of settlement. Owner/cashier verifies it before confirming the booking.
- Do not add Razorpay or another paid gateway. Do not claim automatic UPI verification without an authorized integration.
- The deposit is credited against the final bill.
- Cancellation rules are shown before payment and copied into the reservation record so later policy edits do not rewrite an existing customer's agreement.
- Refund eligibility depends on the policy snapshot and preparation state. Record refund due and completion; do not silently keep money.
- No-show is assessed only after the configured arrival grace period and staff confirmation. Do not auto-charge a stored payment method.
- If the restaurant cancels, mark the reservation for full refund or customer-approved rescheduling.
- Do not start preparing perishable/preorder food too early. Use ETA updates and item preparation times; kitchen can delay-start or pause preparation.
- Waitlist customers are offered a newly available slot, but the slot is not assigned until they confirm within its expiry window.

## Core screens

### Public customer
- Restaurant details, opening hours, live table availability, party size, slot picker.
- Reservation summary, deposit rule, cancellation/refund terms, UPI instructions, payment claim reference.
- Preorder menu, food type, photos, item availability, quantity, modifiers, spice level and allergy notes.
- ETA update: on-the-way, revised arrival time, arrived.
- Reservation/order status and secure booking reference.
- QR landing page for the active table session: Menu, Payment, Call Waiter.

### Staff and owner
- Floor plan / table board: available, held, reserved, occupied, cleaning.
- Reservation calendar, check-in, no-show review, cancellation and refund queue.
- Order inbox with approval control and order-source label.
- KOT / kitchen display grouped by station and priority.
- Waiter call queue with assignment and acknowledgement.
- Table session bill, split bill, partial payments and close-table action.
- Owner loss dashboard: unpaid holds expired, cancellations, no-shows, refund liability, preorder wastage, average preparation time, table turnaround, occupancy and advance collections.
- Staff activity log for approval, cancellation, discount, payment verification, KOT void and table close.

## Required roles and safeguards

- Customer: may view public menu/availability and manage only their own booking using a high-entropy, expiring booking token.
- Waiter: view assigned tables, acknowledge calls, submit service orders, mark served; cannot verify deposits or issue refunds.
- Kitchen: view assigned KOTs and update preparation status; cannot change prices or payments.
- Cashier: verify UPI claims, collect cash/card, print/share invoices; refunds and exceptional cancellations require owner approval.
- Manager: manage tables, menu availability and reservations within assigned permissions.
- Owner/Admin: configure policies, approve sensitive actions and view tenant-wide reports.
- Every query and mutation must be tenant-scoped. Public endpoints must not expose customer lists, private notes, payment proof or other tenants' records.
- QR codes contain only a random opaque token. Store only its hash. Require an open table session before accepting a QR order.
- Rate-limit booking, QR order and waiter-call endpoints. Use idempotency keys for booking/payment/order submission to prevent duplicate charges or duplicate KOTs.
- Do not collect live GPS location. Let customers choose ETA or tap Arrived.
- Customer-facing UI should support Telugu, English, Hindi, Tamil, Kannada and Malayalam, with text fallback for voice features.

## Data model milestone

Migration `004_restaurant_core.sql` adds tenant-scoped tables for settings, tables, menu categories/items, reservations, table sessions, orders/items, kitchen tickets, waiter calls and payment verification records. It includes overlap protection and tenant-composite foreign keys.

This is a database foundation only. It does not yet expose public booking endpoints, customer pages, staff dashboards, automatic reminders, QR generation, KOT printing, live payment verification or production functionality. Do not apply the migration to a real database until the schema guard and isolated PostgreSQL migration tests pass.

## Delivery sequence

1. Database migration and schema guard.
2. Staff restaurant setup: tables, QR token lifecycle, menu and kitchen stations.
3. Reservation availability, expiring holds, deposits and policy snapshots.
4. Customer preorder and ETA.
5. Table session QR, menu ordering and waiter calls.
6. Order approval, KOT routing and kitchen display.
7. Bill aggregation, payment verification, refund workflow and table close.
8. Owner analytics, audit log, waitlist and customer notifications.
9. Mobile usability, six-language review, tenant isolation and end-to-end tests.

## Cost and deployment boundaries

- Keep the existing private GitHub repository and Cloudflare-first plan.
- Start with manual UPI QR/UTR verification and in-app status. No payment gateway or WhatsApp Business API is assumed.
- Browser notifications, SMS, WhatsApp automation, real-time managed messaging, maps/GPS and payment APIs may create costs or platform limitations; they are excluded until the owner explicitly approves a costed option.
- No production database migration, secret change, merge to main or production deployment is authorized by this document.
