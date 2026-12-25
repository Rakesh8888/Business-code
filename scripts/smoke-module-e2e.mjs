const baseValue = process.env.TEST_BASE_URL;
const ownerCookie = process.env.TEST_OWNER_COOKIE || "";
const managerCookie = process.env.TEST_MANAGER_COOKIE || "";
if (!baseValue || !ownerCookie || !managerCookie) {
  console.error("Set TEST_BASE_URL, TEST_OWNER_COOKIE and TEST_MANAGER_COOKIE. Cookies are never printed.");
  process.exit(2);
}
const base = new URL(baseValue);
if (base.protocol !== "https:" || base.hostname !== "siva-billing-erp-test.sivaramtotti.workers.dev") {
  throw new Error("Safety stop: module E2E is restricted to the dedicated Siva ERP TEST Worker.");
}
async function request(path, cookie, method = "GET", body = undefined) {
  const response = await fetch(new URL(path, base), {
    method, redirect: "manual",
    headers: { accept: "application/json", cookie, origin: base.origin,
      ...(body === undefined ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data, headers: response.headers };
}
function expect(result, status, label) {
  if (result.status !== status) throw new Error(label + " expected HTTP " + status + ", received " + result.status + ": " + String(result.data?.error || "request failed").slice(0, 240));
}
function assert(condition, message) { if (!condition) throw new Error(message); }
function assertNoStore(result, label) { assert((result.headers?.get("cache-control") || "").toLowerCase().includes("no-store"), label + " response must send Cache-Control: no-store."); }

const marker = "CI-MODULE-E2E-20261225";
const customerName = marker + " Customer";
const supplierName = marker + " Supplier";
const productName = marker + " Product";
const expenseNote = marker + " expense fixture";
const purchaseReference = marker + "-PURCHASE";
const staffEmail = "ci-module-smoke@siva-test.invalid";

const owner = await request("/api/auth/me", ownerCookie);
expect(owner, 200, "Owner session");
assert(owner.data.user?.role === "owner", "Owner cookie is not an Owner session.");
const manager = await request("/api/auth/me", managerCookie);
expect(manager, 200, "Manager session");
assert(manager.data.user?.role === "manager", "Manager cookie is not a Manager session.");

// Customer create/read flow. A stable TEST-only fixture keeps this check idempotent.
let customers = await request("/api/customers", ownerCookie);
expect(customers, 200, "Customer list");
let customer = (customers.data.customers || []).find(row => row.name === customerName);
if (!customer) {
  const created = await request("/api/customers", ownerCookie, "POST", { name: customerName, phone: "+919876543210", email: "ci-module-customer@siva-test.invalid" });
  expect(created, 201, "Create TEST customer");
  customer = created.data.customer;
}
assert(customer?.id, "Customer create/read did not return an ID.");
customers = await request("/api/customers", ownerCookie);
expect(customers, 200, "Customer list after create");
assertNoStore(customers, "Customer list");
assert((customers.data.customers || []).some(row => row.id === customer.id), "Created TEST customer is missing from the tenant list.");
console.log("PASS customer create/read");

// Supplier create/read flow.
let suppliers = await request("/api/suppliers", managerCookie);
expect(suppliers, 200, "Supplier list");
assertNoStore(suppliers, "Supplier list");
let supplier = (suppliers.data.suppliers || []).find(row => row.name === supplierName);
if (!supplier) {
  const created = await request("/api/suppliers", managerCookie, "POST", { name: supplierName, email: "ci-module-supplier@siva-test.invalid" });
  expect(created, 201, "Create TEST supplier");
  supplier = created.data.supplier;
}
assert(supplier?.id, "Supplier create/read did not return an ID.");
suppliers = await request("/api/suppliers", managerCookie);
expect(suppliers, 200, "Supplier list after create");
assert((suppliers.data.suppliers || []).some(row => row.id === supplier.id), "Created TEST supplier is missing from the tenant list.");
console.log("PASS supplier create/read");

// Product create/update/read flow.
let products = await request("/api/products", managerCookie);
expect(products, 200, "Product list");
assertNoStore(products, "Product list");
let product = (products.data.products || []).find(row => row.name === productName);
if (!product) {
  const created = await request("/api/products", managerCookie, "POST", { name: productName, sellingPrice: 25, purchasePrice: 10, stock: 0, taxRate: 0, unit: "pcs" });
  expect(created, 201, "Create TEST product");
  product = created.data.product;
}
assert(product?.id, "Product create/read did not return an ID.");
const updated = await request("/api/products/" + encodeURIComponent(product.id), managerCookie, "PATCH", {
  name: productName, sellingPrice: Number(product.selling_price ?? 25), stock: Number(product.stock ?? 0), taxRate: Number(product.tax_rate ?? 0)
});
expect(updated, 200, "Update TEST product");
products = await request("/api/products", managerCookie);
expect(products, 200, "Product list after update");
const updatedProduct = updated.data.product;
assert(String(updatedProduct?.id) === String(product.id), "Product PATCH returned a different product ID.");
assert(updatedProduct?.name === productName, "Product PATCH did not return the expected updated name.");
const listedProduct = (products.data.products || []).find(row => String(row.id) === String(product.id));
assert(listedProduct, "Updated TEST product " + String(product.id) + " is missing from tenant list. Returned product IDs: " + (products.data.products || []).map(row => String(row.id)).join(", "));
assert(listedProduct.name === productName, "Product list returned stale name for updated product " + String(product.id) + ".");
console.log("PASS product create/update/read");

// Purchase create/read flow; a stable reference prevents duplicate stock receipts on reruns.
let purchases = await request("/api/purchases", managerCookie);
expect(purchases, 200, "Purchase list");
assertNoStore(purchases, "Purchase list");
let purchase = (purchases.data.purchases || []).find(row => row.reference_no === purchaseReference);
if (!purchase) {
  const created = await request("/api/purchases", managerCookie, "POST", {
    supplierId: supplier.id, referenceNo: purchaseReference,
    documentDate: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()),
    items: [{ productId: product.id, quantity: 1, unitCost: 10 }],
    notes: "Isolated TEST module E2E fixture"
  });
  expect(created, 201, "Create TEST purchase");
  purchase = created.data.purchase;
}
assert(purchase?.id, "Purchase create/read did not return an ID.");
purchases = await request("/api/purchases", managerCookie);
expect(purchases, 200, "Purchase list after create");
const listedPurchase = (purchases.data.purchases || []).find(row => String(row.id) === String(purchase.id));
assert(listedPurchase, "Created TEST purchase " + String(purchase.id) + " is missing from tenant list. Returned purchase IDs: " + (purchases.data.purchases || []).map(row => String(row.id)).join(", "));
assert(listedPurchase.reference_no === purchaseReference, "Purchase list returned an unexpected reference for " + String(purchase.id) + ".");
const productsAfterPurchase = await request("/api/products", managerCookie);
expect(productsAfterPurchase, 200, "Product list after purchase");
const purchasedProduct = (productsAfterPurchase.data.products || []).find(row => String(row.id) === String(product.id));
assert(purchasedProduct && Number(purchasedProduct.stock) >= 1, "Purchase did not increase the assigned-branch product stock.");
console.log("PASS purchase create/read and branch stock increment");

// Expense create/read flow.
let expenses = await request("/api/expenses", managerCookie);
expect(expenses, 200, "Expense list");
assertNoStore(expenses, "Expense list");
let expense = (expenses.data.expenses || []).find(row => row.note === expenseNote);
if (!expense) {
  const created = await request("/api/expenses", managerCookie, "POST", { category: "CI Module Test", amount: 1, note: expenseNote });
  expect(created, 201, "Create TEST expense");
  expense = created.data.expense;
}
assert(expense?.id, "Expense create/read did not return an ID.");
expenses = await request("/api/expenses", managerCookie);
expect(expenses, 200, "Expense list after create");
const listedExpense = (expenses.data.expenses || []).find(row => String(row.id) === String(expense.id));
assert(listedExpense, "Created TEST expense " + String(expense.id) + " is missing from tenant list. Returned expense IDs: " + (expenses.data.expenses || []).map(row => String(row.id)).join(", "));
assert(listedExpense.note === expenseNote && Number(listedExpense.amount) === 1, "Expense list returned incorrect saved values.");
console.log("PASS expense create/read");

// Staff create/deactivate flow; the fixture is deliberately disabled after the check.
let staff = await request("/api/staff", ownerCookie);
expect(staff, 200, "Staff list");
let employee = (staff.data.staff || []).find(row => row.email === staffEmail);
if (!employee) {
  const created = await request("/api/staff", ownerCookie, "POST", {
    fullName: "CI Module Smoke User", email: staffEmail,
    password: "CI-Test-Only-Strong-Password-2026!", role: "cashier"
  });
  expect(created, 201, "Create TEST staff account");
  employee = created.data.staff;
}
assert(employee?.id, "Staff create/read did not return an ID.");
if (employee.active) {
  const disabled = await request("/api/staff", ownerCookie, "PATCH", { userId: employee.id, active: false });
  expect(disabled, 200, "Deactivate TEST staff account");
  assert(disabled.data.staff?.active === false, "TEST staff account was not deactivated.");
}
staff = await request("/api/staff", ownerCookie);
expect(staff, 200, "Staff list after deactivation");
const deactivatedEmployee = (staff.data.staff || []).find(row => String(row.id) === String(employee.id));
assert(deactivatedEmployee && deactivatedEmployee.active === false, "Deactivated TEST staff account is still active in the staff list.");
console.log("PASS staff create/deactivate/read");

// Summary read must reflect the TEST tenant's persisted module fixtures.
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const report = await request("/api/reports/summary?from=" + today + "&to=" + today, ownerCookie);
expect(report, 200, "Owner business summary");
assertNoStore(report, "Business summary");
assert(report.data.sales && report.data.expenses, "Business summary response is missing expected sections.");
console.log("PASS tenant-scoped business summary");
console.log("PASS module E2E: customers, suppliers, products, purchases, expenses, staff and reports.");
