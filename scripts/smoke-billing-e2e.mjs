const baseValue = process.env.TEST_BASE_URL;
const ownerCookie = process.env.TEST_OWNER_COOKIE || "";
const cashierCookie = process.env.TEST_CASHIER_COOKIE || "";

if (!baseValue || !ownerCookie || !cashierCookie) {
  console.error("Set TEST_BASE_URL, TEST_OWNER_COOKIE and TEST_CASHIER_COOKIE. Cookie values are never printed.");
  process.exit(2);
}
const base = new URL(baseValue);
if (base.protocol !== "https:" || !base.hostname.endsWith(".workers.dev")) {
  throw new Error("Safety stop: billing E2E must target the dedicated HTTPS Cloudflare Test Worker.");
}

async function request(path, cookie, method = "GET", body = undefined) {
  const response = await fetch(new URL(path, base), {
    method,
    redirect: "manual",
    headers: {
      accept: "application/json",
      cookie,
      origin: base.origin,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}
function expect(status, expected, data, label) {
  if (status !== expected) {
    throw new Error(label + " expected HTTP " + expected + ", received " + status + ": " + String(data?.error || data?.message || "request failed").slice(0, 300));
  }
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const cashierSession = await request("/api/auth/me", cashierCookie);
expect(cashierSession.status, 200, cashierSession.data, "Cashier session identity");
assert(cashierSession.data.user?.role === "cashier" && cashierSession.data.user?.id, "The supplied test session is not a cashier session.");
const cashierId = String(cashierSession.data.user.id);
const baselineReport = await request("/api/admin/staff-performance?from=" + today + "&to=" + today, ownerCookie);
expect(baselineReport.status, 200, baselineReport.data, "Baseline cashier activity report");
const baselineCashier = (baselineReport.data.staffSummary || []).find(item => item.staffId === cashierId);
assert(baselineCashier, "The authenticated test cashier is missing from the Admin cashier report.");
const baselineLogins = Number(baselineCashier.loginCount || 0);
const baselineLogouts = Number(baselineCashier.logoutCount || 0);
assert(baselineLogins >= 1, "No successful cashier login is recorded for the authenticated test session.");
let shiftOpen = false;
let cashExpected = 0;
let shiftId = "";
try {
  const products = await request("/api/products", cashierCookie);
  expect(products.status, 200, products.data, "Cashier product list");
  const product = (products.data.products || []).find(item => item.sku === "TEST-E2E-001");
  assert(product?.id, "Dedicated TEST-E2E-001 product fixture is missing.");
  const stockBefore = Number(product.stock);
  assert(Number.isFinite(stockBefore) && stockBefore >= 1, "Test fixture has insufficient branch stock.");

  const existingShift = await request("/api/cash-shifts", cashierCookie);
  expect(existingShift.status, 200, existingShift.data, "Cashier shift status");
  assert(!existingShift.data.openShift, "Test cashier already has an open shift; refusing to close or reuse a pre-existing shift.");

  const opened = await request("/api/cash-shifts", cashierCookie, "POST", { openingCash: 0 });
  expect(opened.status, 201, opened.data, "Open test cashier shift");
  shiftOpen = true;
  shiftId = String(opened.data.shift?.id || "");
  assert(shiftId, "Shift API did not return a shift ID.");

  const duesCheck = await request("/api/payments", cashierCookie);
  const duesEnabled = duesCheck.status === 200;
  if (!duesEnabled && !(duesCheck.status === 403 && duesCheck.data?.code === "FEATURE_DISABLED")) {
    throw new Error("Customer dues/payment feature check failed: HTTP " + duesCheck.status);
  }

  const saleBody = {
    items: [{ productId: product.id, quantity: 1 }],
    paymentStatus: duesEnabled ? "partial" : "paid",
    paymentMethod: "cash",
    ...(duesEnabled ? { amountPaid: 25 } : {}),
    notes: "AUTOMATED TEST — billing, cancellation, refund and cashier shift",
  };
  const created = await request("/api/sales", cashierCookie, "POST", saleBody);
  expect(created.status, 201, created.data, "Create E2E test sale");
  const saleId = String(created.data.sale?.id || "");
  const invoiceNo = String(created.data.sale?.invoice_no || "");
  assert(saleId && invoiceNo, "Sale API did not return its ID and invoice number.");
  cashExpected = duesEnabled ? 25 : Number(created.data.grandTotal);

  if (duesEnabled) {
    const payment = await request("/api/payments", cashierCookie, "POST", {
      saleId,
      amount: Number(created.data.balanceDue),
      paymentMethod: "cash",
      referenceNo: "E2E-TEST-CASH-COLLECTION",
    });
    expect(payment.status, 201, payment.data, "Collect remaining customer balance");
    cashExpected = Number(created.data.grandTotal);
    assert(Number(payment.data.balanceDue) === 0, "Payment ledger did not clear the outstanding balance.");
  }

  const cancelled = await request("/api/sales/" + encodeURIComponent(saleId) + "/cancel", ownerCookie, "POST", {
    reason: "Automated E2E cancellation test",
  });
  expect(cancelled.status, 200, cancelled.data, "Owner cancellation");
  assert(cancelled.data.success === true, "Cancellation was not confirmed.");
  assert(Number(cancelled.data.refundableAmount) === Number(created.data.grandTotal), "Cancellation refundable amount does not match collected amount.");

  const rejectedRefund = await request("/api/sales/" + encodeURIComponent(saleId) + "/refund", ownerCookie, "POST", {
    amount: Number(created.data.grandTotal) + 1,
    paymentMethod: "upi",
    referenceNo: "E2E-OVER-REFUND-REJECT",
    reason: "Automated over-refund rejection test",
  });
  expect(rejectedRefund.status, 400, rejectedRefund.data, "Reject over-refund");

  const refundAmount = Math.min(50, Number(created.data.grandTotal));
  const refund = await request("/api/sales/" + encodeURIComponent(saleId) + "/refund", ownerCookie, "POST", {
    amount: refundAmount,
    paymentMethod: "upi",
    referenceNo: "E2E-TEST-NOT-SETTLED",
    reason: "Automated E2E refund record test",
  });
  expect(refund.status, 200, refund.data, "Record test UPI refund");
  assert(refund.data.success === true, "Refund record was not confirmed.");
  assert(Number(refund.data.remainingRefundable) === Number(created.data.grandTotal) - refundAmount, "Refund balance calculation is incorrect.");

  const saleHistory = await request("/api/sales?limit=100", ownerCookie);
  expect(saleHistory.status, 200, saleHistory.data, "Owner bill history");
  const savedSale = (saleHistory.data.sales || []).find(item => item.id === saleId);
  assert(savedSale, "Created test bill is missing from owner bill history.");
  assert(savedSale.status === "cancelled", "Bill cancellation status was not saved.");
  assert(Number(savedSale.paid_amount) === Number(created.data.grandTotal), "Collected payment total is incorrect.");
  assert(Number(savedSale.refunded_amount) === refundAmount, "Refund total is incorrect.");
  assert(savedSale.cancellation_reason === "Automated E2E cancellation test", "Cancellation reason was not preserved.");

  if (created.data.trace?.verificationToken) {
    const verified = await request("/api/trace360/verify/" + encodeURIComponent(created.data.trace.verificationToken), "");
    expect(verified.status, 200, verified.data, "Public Trace360 bill verification");
    assert(verified.data.verified === true && verified.data.bill?.invoice_no === invoiceNo, "Trace360 verification did not resolve the created invoice.");
    assert(!("customer_name" in (verified.data.bill || {})) && !("customer_phone" in (verified.data.bill || {})), "Public Trace360 verification exposed customer PII.");
  } else {
    console.log("SKIP Trace360 live verification: Trace360 is not enabled for this test tenant.");
  }

  const closed = await request("/api/cash-shifts/close", cashierCookie, "POST", {
    countedCash: cashExpected,
    note: "Automated E2E shift close test",
  });
  expect(closed.status, 200, closed.data, "Close test cashier shift");
  shiftOpen = false;
  assert(Number(closed.data.summary?.expectedCash) === cashExpected, "Cashier expected-cash calculation is incorrect.");
  assert(Number(closed.data.summary?.variance) === 0, "Cashier shift should close with zero variance.");

  const shiftStatus = await request("/api/cash-shifts", cashierCookie);
  expect(shiftStatus.status, 200, shiftStatus.data, "Verify cashier shift closed");
  assert(!shiftStatus.data.openShift, "Cashier shift remains open after closing.");

  const stockAfter = await request("/api/products", cashierCookie);
  expect(stockAfter.status, 200, stockAfter.data, "Verify product stock after cancellation");
  const restored = (stockAfter.data.products || []).find(item => item.sku === "TEST-E2E-001");
  assert(restored && Number(restored.stock) === stockBefore, "Stock was not fully restored after bill cancellation.");

  const logout = await request("/api/auth/logout", cashierCookie, "POST");
  expect(logout.status, 200, logout.data, "Cashier explicit logout");
  assert(logout.data.success === true, "Cashier logout was not confirmed.");

  const staffPerformance = await request("/api/admin/staff-performance?from=" + today + "&to=" + today, ownerCookie);
  expect(staffPerformance.status, 200, staffPerformance.data, "Admin cashier activity report");
  assert(Array.isArray(staffPerformance.data.staffSummary) && Array.isArray(staffPerformance.data.dailyLogins), "Cashier activity report response is incomplete.");
  const reportedCashier = (staffPerformance.data.staffSummary || []).find(item => item.staffId === cashierId);
  assert(reportedCashier, "The test cashier is missing from the final Admin report.");
  assert(Number(reportedCashier.loginCount || 0) >= baselineLogins, "Cashier login count unexpectedly decreased.");
  assert(Number(reportedCashier.logoutCount || 0) >= baselineLogouts + 1, "Explicit cashier logout was not recorded in the Admin report.");

  const adminShifts = await request("/api/admin/cash-shifts?from=" + today + "&to=" + today, ownerCookie);
  expect(adminShifts.status, 200, adminShifts.data, "Admin cashier shift report");
  const recordedShift = (adminShifts.data.shifts || []).find(item => item.id === shiftId);
  assert(recordedShift && recordedShift.status === "closed" && Number(recordedShift.variance) === 0, "Admin shift report does not show the closed test shift correctly.");

  console.log("PASS authenticated billing E2E: cashier identity, explicit logout audit, cashier shift, sale, payment ledger" + (duesEnabled ? ", partial-payment collection" : "") + ", owner cancellation, over-refund rejection, partial UPI refund record, stock restoration, Trace360 verification when enabled, cashier activity report and zero-variance shift close.");
  console.log("NOTE: the UPI refund is only a test ledger record; this does not verify an external UPI/bank settlement.");
} finally {
  if (shiftOpen) {
    const cleanup = await request("/api/cash-shifts/close", cashierCookie, "POST", {
      countedCash: cashExpected,
      note: "Automated E2E cleanup after interrupted test",
    }).catch(() => null);
    if (cleanup?.status === 200) console.log("CLEANUP: test cashier shift closed.");
    else console.error("CLEANUP WARNING: could not automatically close the test cashier shift; inspect the test tenant before rerunning.");
  }
}
