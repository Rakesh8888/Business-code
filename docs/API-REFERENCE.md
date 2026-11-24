# API reference

All endpoints except health and login require a valid HttpOnly session cookie. JSON errors use an `error` field.

- `GET /api/health`: database readiness probe.
- `POST /api/auth/login`: `{ "email": "...", "password": "..." }`.
- `POST /api/auth/logout`: clears the session cookie.
- `GET /api/auth/me`: current signed-in user and tenant.
- `GET /api/products`, `POST /api/products`: list/create products.
- `PATCH /api/products/:id`, `DELETE /api/products/:id`: update/deactivate a product.
- `GET /api/customers`, `POST /api/customers`: list/create customers.
- `GET /api/suppliers`, `POST /api/suppliers`: list/create suppliers.
- `GET /api/purchases`, `POST /api/purchases`: list/create purchases; stock increments in a transaction.
- `GET /api/sales?limit=50`, `POST /api/sales`: list/create sales; stock is locked and decremented transactionally.
- `GET /api/expenses`, `POST /api/expenses`: list/create expenses.
- `GET /api/reports/summary?from=YYYY-MM-DD&to=YYYY-MM-DD`: sales totals, top products, low stock and expenses.

Sale payload example:
```json
{
  "items": [{ "productId": "PRODUCT_UUID", "quantity": 2 }],
  "discount": 0,
  "paymentMethod": "cash",
  "paymentStatus": "paid"
}
```

Purchase payload example:
```json
{
  "supplierId": null,
  "referenceNo": "PUR-001",
  "items": [{ "productId": "PRODUCT_UUID", "quantity": 10, "unitCost": 42.5 }]
}
```

Never trust totals calculated by the browser. The server recalculates sale totals and verifies stock before committing.
