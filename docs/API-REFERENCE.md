# API reference

All business endpoints require a valid signed HttpOnly session cookie. Business records are scoped to the signed-in tenant. JSON errors use an `error` field.

## Authentication

- `POST /api/auth/otp/request`: verifies the account password (for accounts that have one), then sends a 6-digit SMS OTP through TextBee to a registered, active Owner/Admin user. Turnstile CAPTCHA is required. Password failures are rate-limited and temporarily locked after 5 incorrect attempts.
- `POST /api/auth/otp/verify`: verifies the CAPTCHA and 6-digit OTP, then creates a 12-hour signed HttpOnly session. OTPs expire after 5 minutes, allow at most 3 incorrect attempts, and are consumed under a database row lock. First-time accounts may complete OTP once to establish their password.
- `POST /api/auth/password/setup`: after first-time OTP authentication, sets the account's initial password. Passwords must be 10-128 characters and are stored as PBKDF2-SHA256 hashes with per-password random salts, never as plain text.
- `POST /api/auth/logout`: clears the session cookie.
- `GET /api/auth/me`: current signed-in user and tenant.

Owner/Admin sign-in uses registered mobile + SMS OTP and Turnstile; Cashier/Staff sign-in uses email + password and Turnstile. OTP delivery requires TextBee configuration (`TEXTBEE_API_KEY`, and optional `TEXTBEE_DEVICE_ID` / `TEXTBEE_BASE_URL`), plus `SESSION_SECRET`, `SECURITY_ENCRYPTION_KEY`, `TURNSTILE_SECRET_KEY`, and the public `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. Keep all secrets server-side; never commit them to Git. A gateway acceptance response does not prove handset delivery.

## Business APIs

- `GET /api/health`: database readiness probe.
- `GET /api/products`, `POST /api/products`: list/create products.
- `PATCH /api/products/:id`, `DELETE /api/products/:id`: update/deactivate a product.
- `GET /api/customers`, `POST /api/customers`: list/create customers.
- `GET /api/suppliers`, `POST /api/suppliers`: list/create suppliers.
- `GET /api/purchases`, `POST /api/purchases`: list/create purchases; stock increments in a transaction.
- `GET /api/sales?limit=50`, `POST /api/sales`: list/create sales; stock is locked and decremented transactionally. New sales can accept `customerId`, `paymentStatus` (paid/partial/due), and `amountPaid` for partial payment.
- `GET /api/payments`: returns customer outstanding bills and payment history for the current tenant.
- `POST /api/payments`: records a payment against a customer bill. Payload: `{ "saleId": "SALE_UUID", "amount": 250, "paymentMethod": "upi", "referenceNo": "optional" }`. Supported methods: cash, upi, card, bank, other. The server locks the bill and rejects payments above its remaining balance.
- `GET /api/expenses`, `POST /api/expenses`: list/create expenses.
- `GET /api/reports/summary?from=YYYY-MM-DD&to=YYYY-MM-DD`: sales totals, top products, low stock and expenses.

A customer bill must have a customer linked to it before a balance can appear in the customer due ledger. Walk-in sales are not customer credit accounts. The ledger computes paid totals from immutable payment receipt rows rather than trusting a browser-provided balance.

Never trust totals calculated by the browser. The server recalculates sale totals and verifies stock before committing.


## Additional ERP endpoints

- `GET /api/staff`, `POST /api/staff`, `PATCH /api/staff`: tenant staff listing, authorized staff creation and supported staff updates/deactivation.
- `GET /api/cash-shifts`, `POST /api/cash-shifts`: current cashier shift and shift opening.
- `POST /api/cash-shifts/close`: close the current cashier shift with counted cash and reconciliation.
- `GET /api/admin/staff-performance?from=YYYY-MM-DD&to=YYYY-MM-DD`: Owner/Admin cashier performance and activity report.
- `GET /api/admin/cash-shifts?from=YYYY-MM-DD&to=YYYY-MM-DD`: Owner/Admin shift report.
- `GET /api/sales?limit=50`: tenant sales/bill history.
- `POST /api/sales/:saleId/cancel`: authorized bill cancellation with reason.
- `POST /api/sales/:saleId/refund`: authorized refund ledger entry; this does not verify external settlement.
- `GET /api/trace360/verify/:token`: public bill verification with limited non-PII details.
- `GET /api/trace360/bills/:lookup`: authenticated/entitled trace lookup.
- `GET /api/business/registered-town`: authenticated current-tenant registered town.

All business APIs remain subject to same-origin, session, tenant and role controls where applicable. See the User Manual for workflows and the Security Operations guide for the current sign-in policy.
