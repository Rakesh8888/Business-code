# API reference

All business endpoints require a valid signed HttpOnly session cookie. Business records are scoped to the signed-in tenant. JSON errors use an `error` field.

## Authentication

- `POST /api/auth/otp/request`: verifies the account password (for accounts that have one), then sends a 6-digit WhatsApp OTP to a registered, active user. Turnstile CAPTCHA is required. Password failures are rate-limited and temporarily locked after 5 incorrect attempts.
- `POST /api/auth/otp/verify`: verifies the CAPTCHA and 6-digit OTP, then creates a 12-hour signed HttpOnly session. OTPs expire after 5 minutes, allow at most 3 incorrect attempts, and are consumed under a database row lock. First-time accounts may complete OTP once to establish their password.
- `POST /api/auth/password/setup`: after first-time OTP authentication, sets the account's initial password. Passwords must be 10-128 characters and are stored as PBKDF2-SHA256 hashes with per-password random salts, never as plain text.
- `POST /api/auth/logout`: clears the session cookie.
- `GET /api/auth/me`: current signed-in user and tenant.

After initial password setup, sign-in requires two independent factors: the user's password (knowledge) and WhatsApp OTP (possession), plus Turnstile bot verification. The first login is a controlled OTP-only bootstrap so the account owner can create a password. Apply migrations 001-005 to the dedicated PostgreSQL database. Runtime setup also requires tenant configuration, WhatsApp Business API credentials, `SESSION_SECRET`, `OTP_HASH_SECRET`, `TURNSTILE_SECRET_KEY`, and the public build-time `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. Keep all secrets server-side; never commit them to Git.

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
