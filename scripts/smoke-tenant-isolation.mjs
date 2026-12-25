const baseValue = process.env.TEST_BASE_URL;
const ownerCookie = process.env.TEST_OWNER_COOKIE || "";
const managerCookie = process.env.TEST_MANAGER_COOKIE || "";
const tenantBCookie = process.env.TEST_TENANT_B_OWNER_COOKIE || "";
const tenantBId = process.env.TEST_TENANT_B_ID || "";
if (!baseValue || !ownerCookie || !managerCookie || !tenantBCookie || !tenantBId) {
  console.error("Set TEST_BASE_URL, TEST_OWNER_COOKIE, TEST_MANAGER_COOKIE, TEST_TENANT_B_OWNER_COOKIE and TEST_TENANT_B_ID. Cookie values are never printed.");
  process.exit(2);
}
const base = new URL(baseValue);
if (base.protocol !== "https:" || base.hostname !== "siva-billing-erp-test.sivaramtotti.workers.dev") {
  throw new Error("Safety stop: tenant isolation tests are restricted to the dedicated Siva ERP TEST Worker.");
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
  if (result.status !== status) throw new Error(label + " expected HTTP " + status + ", received " + result.status + ": " + String(result.data?.error || "request failed").slice(0, 200));
}
function assert(condition, message) { if (!condition) throw new Error(message); }
function assertVaryCookie(result, label) {
  assert((result.headers.get("vary") || "").toLowerCase().split(",").map(x => x.trim()).includes("cookie"), label + " must vary by Cookie.");
}
const marker = "CI-CROSS-TENANT-20261225";
const customerName = marker + " Customer B";
const supplierName = marker + " Supplier B";
const productName = marker + " Product B";

// Confirm the second session really belongs to the allowlisted second tenant.
const tenantBIdentity = await request("/api/auth/me", tenantBCookie);
expect(tenantBIdentity, 200, "Tenant B Owner identity");
assert(tenantBIdentity.data.user?.role === "owner" && tenantBIdentity.data.tenantId === tenantBId, "Tenant B session has an unexpected role or tenant.");

// Create or reuse deterministic synthetic records in Tenant B.
let customersB = await request("/api/customers", tenantBCookie);
expect(customersB, 200, "Tenant B customer list");
let customerB = (customersB.data.customers || []).find(row => row.name === customerName);
if (!customerB) {
  const created = await request("/api/customers", tenantBCookie, "POST", { name: customerName, phone: "+919876540002" });
  expect(created, 201, "Create Tenant B customer");
  customerB = created.data.customer;
}
assert(customerB?.id, "Tenant B customer did not return an ID.");

let suppliersB = await request("/api/suppliers", tenantBCookie);
expect(suppliersB, 200, "Tenant B supplier list");
let supplierB = (suppliersB.data.suppliers || []).find(row => row.name === supplierName);
if (!supplierB) {
  const created = await request("/api/suppliers", tenantBCookie, "POST", { name: supplierName, email: "ci-cross-supplier-b@siva-test.invalid" });
  expect(created, 201, "Create Tenant B supplier");
  supplierB = created.data.supplier;
}
assert(supplierB?.id, "Tenant B supplier did not return an ID.");

let productsB = await request("/api/products", tenantBCookie);
expect(productsB, 200, "Tenant B product list");
let productB = (productsB.data.products || []).find(row => row.name === productName);
if (!productB) {
  const created = await request("/api/products", tenantBCookie, "POST", { name: productName, sellingPrice: 10, purchasePrice: 5, stock: 5, taxRate: 0, unit: "pcs" });
  expect(created, 201, "Create Tenant B product");
  productB = created.data.product;
}
assert(productB?.id, "Tenant B product did not return an ID.");

// Tenant A must not see Tenant B records in any of these list APIs.
const [customersA, suppliersA, productsA] = await Promise.all([
  request("/api/customers", ownerCookie),
  request("/api/suppliers", ownerCookie),
  request("/api/products", ownerCookie),
]);
expect(customersA, 200, "Tenant A customer list");
expect(suppliersA, 200, "Tenant A supplier list");
expect(productsA, 200, "Tenant A product list");
assert(!(customersA.data.customers || []).some(row => String(row.id) === String(customerB.id) || row.name === customerName), "Tenant A customer list exposed a Tenant B customer.");
assert(!(suppliersA.data.suppliers || []).some(row => String(row.id) === String(supplierB.id) || row.name === supplierName), "Tenant A supplier list exposed a Tenant B supplier.");
assert(!(productsA.data.products || []).some(row => String(row.id) === String(productB.id) || row.name === productName), "Tenant A product list exposed a Tenant B product.");
console.log("PASS tenant-scoped customer, supplier and product lists");

// Tenant A must not mutate Tenant B product by guessing its UUID.
const crossTenantPatch = await request("/api/products/" + encodeURIComponent(productB.id), managerCookie, "PATCH", {
  name: productName + " altered by Tenant A", sellingPrice: 10, stock: 5, taxRate: 0,
});
expect(crossTenantPatch, 404, "Cross-tenant product update");

// Tenant A must not create a purchase against Tenant B supplier/product IDs.
const crossTenantPurchase = await request("/api/purchases", managerCookie, "POST", {
  supplierId: supplierB.id, referenceNo: marker + "-FORBIDDEN",
  documentDate: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()),
  items: [{ productId: productB.id, quantity: 1, unitCost: 5 }],
  notes: "Cross-tenant write rejection test",
});
assert(crossTenantPurchase.status === 400, "Cross-tenant purchase was not rejected; received HTTP " + crossTenantPurchase.status + ".");

// Tenant A must not sell Tenant B product IDs.
const crossTenantSale = await request("/api/sales", managerCookie, "POST", {
  items: [{ productId: productB.id, quantity: 1 }],
  paymentStatus: "paid", paymentMethod: "upi",
  notes: "Cross-tenant sale rejection test",
});
assert(crossTenantSale.status === 400, "Cross-tenant sale was not rejected; received HTTP " + crossTenantSale.status + ".");

// Confirm Tenant B's records remain intact and visible to Tenant B.
customersB = await request("/api/customers", tenantBCookie);
suppliersB = await request("/api/suppliers", tenantBCookie);
productsB = await request("/api/products", tenantBCookie);
expect(customersB, 200, "Tenant B customer list after cross-tenant attempts");
expect(suppliersB, 200, "Tenant B supplier list after cross-tenant attempts");
expect(productsB, 200, "Tenant B product list after cross-tenant attempts");
assert((customersB.data.customers || []).some(row => String(row.id) === String(customerB.id)), "Tenant B customer " + String(customerB.id) + " was changed or hidden. Returned customer IDs: " + (customersB.data.customers || []).map(row => String(row.id)).join(", "));
assert((suppliersB.data.suppliers || []).some(row => String(row.id) === String(supplierB.id)), "Tenant B supplier was changed or hidden.");
assert((productsB.data.products || []).some(row => String(row.id) === String(productB.id) && row.name === productName), "Tenant B product was changed or hidden.");
console.log("PASS cross-tenant read/write isolation: customer, supplier, product, purchase and sale APIs.");
