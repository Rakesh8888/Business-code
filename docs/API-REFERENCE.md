# API reference

All business endpoints require a valid HttpOnly session cookie. All records are scoped to the signed-in tenant. JSON errors use an `error` field.

- `GET /api/health`: database readiness probe.
- `POST /api/auth/login`: sign in with email/password.
- `POST /api/auth/logout`: clears the session cookie.
- `GET /api/auth/me`: current signed-in user and tenant.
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
