import { appendFileSync } from "node:fs";

const baseValue = process.env.TEST_BASE_URL;
const ownerCookie = process.env.TEST_OWNER_COOKIE || "";
const cashierCookie = process.env.TEST_CASHIER_COOKIE || "";
const initialManagerCookie = process.env.TEST_MANAGER_COOKIE || "";
const bootstrapSecret = process.env.TEST_AUTH_BOOTSTRAP_SECRET || "";
const githubEnv = process.env.GITHUB_ENV || "";
const tenantId = "642fd4d0-9d6d-4345-9818-f9922213df50";
const marker = "CI-TRACE360-E2E-20261225";
if (!baseValue || !ownerCookie || !cashierCookie || !initialManagerCookie || bootstrapSecret.length < 32 || !githubEnv) {
  console.error("Missing Test Worker E2E inputs. Cookie values are never printed.");
  process.exit(2);
}
const base = new URL(baseValue);
if (base.protocol !== "https:" || base.hostname !== "siva-billing-erp-test.sivaramtotti.workers.dev") {
  throw new Error("Safety stop: this E2E suite only targets the dedicated Siva ERP TEST Worker.");
}
async function request(path, cookie, method = "GET", body) {
  const target = new URL(path, base);
  if (method === "GET" && target.pathname === "/api/products") target.searchParams.set("_fresh", crypto.randomUUID());
  const response = await fetch(target, {
    method, redirect: "manual", cache: "no-store",
    headers: { accept: "application/json", cookie, origin: base.origin,
      ...(body === undefined ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000),
  });
  return { status: response.status, data: await response.json().catch(() => ({})) };
}
function expect(r, status, label) {
  if (r.status !== status) throw new Error(label + " expected HTTP " + status + ", got " + r.status + ": " + String(r.data?.error || "request failed").slice(0, 240));
}
function assert(ok, message) { if (!ok) throw new Error(message); }
// Inventory reads are read-after-write critical. The Test Worker Hyperdrive configuration must have SQL query caching disabled; HTTP Cache-Control headers and URL cache-busters do not invalidate Hyperdrive's query cache.
async function waitForProductStock(cookie, productId, expected, label) {
  let last = null;
  for (let attempt = 0; attempt < 20; attempt++) {
    last = await request("/api/products", cookie);
    expect(last, 200, label);
    const product = (last.data.products || []).find(item => String(item.id) === String(productId));
    if (product && Number(product.stock) === expected) return last;
    if (attempt < 19) await new Promise(resolve => setTimeout(resolve, 250));
  }
  const actual = (last?.data?.products || []).find(item => String(item.id) === String(productId))?.stock;
  throw new Error(label + " did not become consistent within 5 seconds: expected " + expected + ", received " + String(actual));
}
async function bootstrapManager() {
  const response = await fetch(new URL("/api/test-auth/bootstrap", base), {
    method: "POST", redirect: "manual",
    headers: { accept: "application/json", "content-type": "application/json", authorization: "Bearer " + bootstrapSecret },
    body: JSON.stringify({ role: "manager", email: "ci-manager@siva-test.invalid" }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => ({}));
  const cookie = (response.headers.get("set-cookie") || "").split(";")[0];
  if (response.status !== 200 || data.success !== true || !cookie.startsWith("siva_erp_session=")) {
    throw new Error("Could not refresh the isolated Manager session (HTTP " + response.status + ").");
  }
  const identity = await request("/api/auth/me", cookie);
  expect(identity, 200, "Refreshed Manager identity");
  assert(identity.data.user?.role === "manager", "Refreshed session is not Manager.");
  console.log("::add-mask::" + cookie);
  appendFileSync(githubEnv, "TEST_MANAGER_COOKIE=" + cookie + "\n", { mode: 0o600 });
  return cookie;
}
let managerCookie = initialManagerCookie;
let originalBranchId = "";
let managerPreviousBranchId = "";
let managerUserId = "";
let testBranchId = "";
let testSaleId = "";
const transferIds = [];
let failure;
try {
  const identity = await request("/api/auth/me", ownerCookie);
  expect(identity, 200, "Owner identity");
  assert(identity.data.user?.role === "owner" && identity.data.tenantId === tenantId, "Owner session does not belong to the dedicated TEST tenant.");
  const managerIdentity = await request("/api/auth/me", managerCookie);
  expect(managerIdentity, 200, "Manager identity");
  assert(managerIdentity.data.user?.role === "manager" && managerIdentity.data.tenantId === tenantId, "Manager session does not belong to the dedicated TEST tenant.");
  managerUserId = String(managerIdentity.data.user.id || "");
  const staffBeforeMove = await request("/api/staff", ownerCookie);
  expect(staffBeforeMove, 200, "Owner staff directory before branch transfer");
  const managerRecordBeforeMove = (staffBeforeMove.data.staff || []).find(x => x.id === managerUserId);
  const ownerRecord = (staffBeforeMove.data.staff || []).find(x => x.id === identity.data.user.id);
  managerPreviousBranchId = String(managerRecordBeforeMove?.branchId || "");
  originalBranchId = String(ownerRecord?.branchId || "");
  assert(managerPreviousBranchId && originalBranchId, "Could not resolve Owner/Manager branch assignments from the Owner staff directory.");
  // Owner product-list stock is scoped to the Owner's assigned branch. Align the
  // dedicated Manager to that same source branch before testing dispatch/receipt.
  if (managerPreviousBranchId !== originalBranchId) {
    const aligned = await request("/api/staff", ownerCookie, "PATCH", { userId: managerUserId, branchId: originalBranchId });
    expect(aligned, 200, "Align CI Manager to Owner source branch");
    managerCookie = await bootstrapManager();
  }
  const branchList = await request("/api/branches", ownerCookie);
  expect(branchList, 200, "Owner branch list");
  const existing = (branchList.data.branches || []).find(b => b.name === marker + " Destination");
  let testBranch = existing;
  if (!testBranch) {
    const created = await request("/api/branches", ownerCookie, "POST", { name: marker + " Destination", town: "CI Test Town" });
    expect(created, 201, "Create isolated Trace360 destination branch");
    testBranch = created.data.branch;
  }
  testBranchId = String(testBranch?.id || "");
  assert(testBranchId && testBranchId !== originalBranchId, "Destination branch was not created or differs from Manager's source branch.");
  console.log("PASS branch create/reuse and tenant-scoped branch listing");

  // Restore any interrupted run's pending CI transfers before starting fresh.
  const transferList = await request("/api/trace360/transfers", ownerCookie);
  expect(transferList, 200, "Initial transfer list");
  for (const old of (transferList.data.transfers || []).filter(x => x.status === "pending" && String(x.notes || "").startsWith(marker))) {
    const settled = await request("/api/trace360/transfers", ownerCookie, "PATCH", { transferId: old.id, decision: "rejected" });
    expect(settled, 200, "Recover interrupted pending test transfer");
  }

  // Move the Manager to the destination branch; the API must revoke the old session.
  const moved = await request("/api/staff", ownerCookie, "PATCH", { userId: managerIdentity.data.user.id, branchId: testBranchId });
  expect(moved, 200, "Assign Manager to destination branch");
  managerCookie = await bootstrapManager();
  const managerAtDestination = await request("/api/auth/me", managerCookie);
  expect(managerAtDestination, 200, "Manager destination identity");
  assert(managerAtDestination.data.user?.role === "manager", "Refreshed destination session is not a Manager.");
  const staffAtDestination = await request("/api/staff", ownerCookie);
  expect(staffAtDestination, 200, "Verify Manager destination assignment");
  assert((staffAtDestination.data.staff || []).some(x => x.id === managerUserId && x.branchId === testBranchId), "Manager branch assignment was not persisted.");

  const productResponse = await request("/api/products", ownerCookie);
  expect(productResponse, 200, "Owner product list");
  const product = (productResponse.data.products || []).find(p => p.sku === "TEST-E2E-001");
  assert(product?.id, "Dedicated TEST-E2E-001 fixture is missing.");
  const initialSourceStock = Number(product.stock);
  const initialTotalStock = Number(product.total_stock);
  assert(initialSourceStock >= 5 && initialTotalStock >= 5, "Test product needs at least five units of source stock.");
  const productId = String(product.id);
  const destinationInitialResponse = await request("/api/products", managerCookie);
  expect(destinationInitialResponse, 200, "Destination Manager product list before transfer");
  const destinationInitialProduct = (destinationInitialResponse.data.products || []).find(p => String(p.id) === productId);
  assert(destinationInitialProduct, "Dedicated test product is missing from the destination branch product list.");
  const initialDestinationStock = Number(destinationInitialProduct.stock);
  assert(Number.isFinite(initialDestinationStock) && initialDestinationStock >= 0, "Destination branch fixture stock is invalid.");

  // Manager is forbidden to dispatch from a branch other than its assignment.
  const forbiddenDispatch = await request("/api/trace360/transfers", managerCookie, "POST", {
    sourceBranchId: originalBranchId, destinationBranchId: testBranchId,
    items: [{ productId, quantity: 1 }], notes: marker + " forbidden manager dispatch",
  });
  assert(forbiddenDispatch.status === 400, "Manager was able to dispatch from an unassigned source branch (HTTP " + forbiddenDispatch.status + ").");

  // Owner dispatches; verify source stock is reduced and destination remains unchanged until receipt.
  const dispatched = await request("/api/trace360/transfers", ownerCookie, "POST", {
    sourceBranchId: originalBranchId, destinationBranchId: testBranchId,
    items: [{ productId, quantity: 2 }], notes: marker + " receive path",
  });
  expect(dispatched, 201, "Dispatch stock to destination");
  const receiveId = String(dispatched.data.transfer?.id || "");
  assert(receiveId, "Dispatch did not return a transfer ID.");
  // Track the transfer before assertions so finally cleanup can reject it even
  // when a stock assertion fails immediately after dispatch.
  transferIds.push(receiveId);
  const dispatchStock = (dispatched.data.stockChanges || []).find(x => String(x.productId) === productId);
  assert(dispatchStock && Number(dispatchStock.sourceBranchStock) === initialSourceStock - 2,
    "Dispatch transaction stock mismatch: " + JSON.stringify(dispatchStock || null) + "; expected source stock " + (initialSourceStock - 2) + ".");
  assert(Number(dispatchStock.totalStock) === initialTotalStock - 2,
    "Dispatch transaction total-stock mismatch: expected " + (initialTotalStock - 2) + ", got " + String(dispatchStock?.totalStock));
  const sourceAfterDispatch = await waitForProductStock(ownerCookie, productId, initialSourceStock - 2, "Source stock after dispatch");
  const destinationBeforeReceive = await waitForProductStock(managerCookie, productId, initialDestinationStock, "Destination stock before receipt");
  expect(sourceAfterDispatch, 200, "Source stock after dispatch");
  expect(destinationBeforeReceive, 200, "Destination stock before receipt");
  const sourceStockAfterDispatch = Number((sourceAfterDispatch.data.products || []).find(p => p.id === productId)?.stock);
  assert(sourceStockAfterDispatch === initialSourceStock - 2,
    "Dispatch source-stock mismatch: before=" + initialSourceStock + ", after=" + sourceStockAfterDispatch + ", expected=" + (initialSourceStock - 2) + ".");
  assert(Number((destinationBeforeReceive.data.products || []).find(p => p.id === productId)?.stock) === initialDestinationStock, "Destination branch stock changed before receipt.");
  const received = await request("/api/trace360/transfers", managerCookie, "PATCH", { transferId: receiveId, decision: "received" });
  expect(received, 200, "Destination Manager receives transfer");
  const destinationAfterReceive = await waitForProductStock(managerCookie, productId, initialDestinationStock + 2, "Destination stock after receipt");
  expect(destinationAfterReceive, 200, "Destination stock after receipt");
  assert(Number((destinationAfterReceive.data.products || []).find(p => p.id === productId)?.stock) === initialDestinationStock + 2, "Receipt did not add two units to destination branch.");
  const duplicateReceive = await request("/api/trace360/transfers", managerCookie, "PATCH", { transferId: receiveId, decision: "received" });
  assert(duplicateReceive.status === 409, "A completed transfer was received twice.");
  console.log("PASS stock transfer dispatch → destination receipt → duplicate-receipt rejection");

  // Return one unit to source through the normal reverse transfer workflow.
  const reverse = await request("/api/trace360/transfers", managerCookie, "POST", {
    sourceBranchId: testBranchId, destinationBranchId: originalBranchId,
    items: [{ productId, quantity: 1 }], notes: marker + " reverse receive path",
  });
  expect(reverse, 201, "Dispatch reverse transfer");
  const reverseId = String(reverse.data.transfer?.id || "");
  assert(reverseId, "Reverse transfer did not return an ID.");
  transferIds.push(reverseId);
  const sourceOwnerReceives = await request("/api/trace360/transfers", ownerCookie, "PATCH", { transferId: reverseId, decision: "received" });
  expect(sourceOwnerReceives, 200, "Source Owner receives reverse transfer");
  const sourceAfterReverse = await waitForProductStock(ownerCookie, productId, initialSourceStock - 1, "Source stock after reverse receipt");
  const destinationAfterReverse = await waitForProductStock(managerCookie, productId, initialDestinationStock + 1, "Destination stock after reverse dispatch");
  expect(sourceAfterReverse, 200, "Source stock after reverse transfer");
  expect(destinationAfterReverse, 200, "Destination stock after reverse transfer");
  assert(Number((sourceAfterReverse.data.products || []).find(p => p.id === productId)?.stock) === initialSourceStock - 1, "Reverse receipt did not add one unit to source.");
  assert(Number((destinationAfterReverse.data.products || []).find(p => p.id === productId)?.stock) === initialDestinationStock + 1, "Reverse dispatch did not remove one unit from destination.");

  // Rejection returns stock to the original source and closes the transfer.
  const rejectedPath = await request("/api/trace360/transfers", ownerCookie, "POST", {
    sourceBranchId: originalBranchId, destinationBranchId: testBranchId,
    items: [{ productId, quantity: 1 }], notes: marker + " reject path",
  });
  expect(rejectedPath, 201, "Dispatch transfer for rejection");
  const rejectId = String(rejectedPath.data.transfer?.id || "");
  assert(rejectId, "Reject-path transfer did not return an ID.");
  transferIds.push(rejectId);
  const rejected = await request("/api/trace360/transfers", managerCookie, "PATCH", { transferId: rejectId, decision: "rejected" });
  expect(rejected, 200, "Owner rejects transfer");
  const finalSource = await waitForProductStock(ownerCookie, productId, initialSourceStock - 1, "Source stock after rejected transfer");
  const finalDestination = await waitForProductStock(managerCookie, productId, initialDestinationStock + 1, "Destination stock after rejected transfer");
  expect(finalSource, 200, "Source stock after rejection");
  expect(finalDestination, 200, "Destination stock after rejection");
  assert(Number((finalSource.data.products || []).find(p => p.id === productId)?.stock) === initialSourceStock - 1, "Rejected transfer did not restore source stock while preserving the one unit already reverse-transferred.");
  assert(Number((finalDestination.data.products || []).find(p => p.id === productId)?.stock) === initialDestinationStock + 1, "Rejected transfer incorrectly removed destination stock.");
  assert(Number((finalSource.data.products || []).find(p => p.id === productId)?.total_stock) === initialTotalStock, "Transfer receive/reject lifecycle changed total business stock.");
  const transferHistory = await request("/api/trace360/transfers", ownerCookie);
  expect(transferHistory, 200, "Transfer history");
  for (const id of transferIds) assert((transferHistory.data.transfers || []).some(x => x.id === id && x.status !== "pending"), "Transfer status was not persisted for " + id);
  console.log("PASS reverse transfer, rejection stock restoration and transfer history");

  // Incident ticket lifecycle and branch boundary.
  const ownerTicket = await request("/api/trace360/tickets", ownerCookie, "POST", {
    title: marker + " Main branch incident", description: "Automated E2E main branch ticket.",
    category: "stock_variance", priority: "high",
  });
  expect(ownerTicket, 201, "Create source-branch ticket");
  const ownerTicketId = String(ownerTicket.data.ticket?.id || "");
  assert(ownerTicketId, "Owner ticket has no ID.");
  const crossBranchUpdate = await request("/api/trace360/tickets", managerCookie, "PATCH", {
    ticketId: ownerTicketId, status: "resolved", resolutionNote: "Should be blocked",
  });
  assert(crossBranchUpdate.status === 403, "Destination Manager modified a source-branch ticket.");
  const managerTicket = await request("/api/trace360/tickets", managerCookie, "POST", {
    title: marker + " Destination incident", description: "Automated E2E destination branch ticket.",
    category: "billing_mismatch", priority: "normal",
  });
  expect(managerTicket, 201, "Create destination-branch ticket");
  const managerTicketId = String(managerTicket.data.ticket?.id || "");
  assert(managerTicketId, "Manager ticket has no ID.");
  const resolvedTicket = await request("/api/trace360/tickets", ownerCookie, "PATCH", {
    ticketId: managerTicketId, status: "resolved", resolutionNote: "Verified by automated E2E test.",
  });
  expect(resolvedTicket, 200, "Resolve destination ticket");
  const tickets = await request("/api/trace360/tickets", ownerCookie);
  expect(tickets, 200, "Ticket history");
  assert((tickets.data.tickets || []).some(x => x.id === managerTicketId && x.status === "resolved" && x.resolution_note === "Verified by automated E2E test."), "Resolved ticket or resolution note was not persisted.");
  console.log("PASS incident ticket create → branch access rejection → resolution and history");

  // Register a terminal and assign it to the destination Manager. This revokes that Manager session.
  const terminalsBefore = await request("/api/trace360/terminals", ownerCookie);
  expect(terminalsBefore, 200, "Terminal list before create");
  let terminal = (terminalsBefore.data.terminals || []).find(x => x.branch_id === testBranchId && x.label === marker + " Terminal");
  if (!terminal) {
    const createdTerminal = await request("/api/trace360/terminals", ownerCookie, "POST", { branchId: testBranchId, label: marker + " Terminal" });
    expect(createdTerminal, 201, "Register destination terminal");
    terminal = createdTerminal.data.terminal;
  }
  assert(terminal?.id, "Terminal record is missing.");
  const assigned = await request("/api/trace360/terminals", ownerCookie, "PATCH", {
    userId: managerIdentity.data.user.id, terminalId: terminal.id,
  });
  expect(assigned, 200, "Assign terminal to Manager");
  const staff = await request("/api/staff", ownerCookie);
  expect(staff, 200, "Verify employee terminal assignment");
  assert((staff.data.staff || []).some(x => x.id === managerIdentity.data.user.id && x.posTerminalId === terminal.id && x.terminalCode === terminal.terminal_code), "Terminal assignment did not persist.");
  console.log("PASS terminal registration, employee assignment and persisted provenance");

  // Create a real bill, resolve it by invoice and verify its public QR target without customer PII.
  const cashierProducts = await request("/api/products", cashierCookie);
  expect(cashierProducts, 200, "Cashier product list for Trace360 bill");
  const cashierProduct = (cashierProducts.data.products || []).find(p => p.sku === "TEST-E2E-001");
  assert(cashierProduct?.id && Number(cashierProduct.stock) >= 1, "Cashier source branch has no bill fixture stock.");
  const sale = await request("/api/sales", cashierCookie, "POST", {
    items: [{ productId: cashierProduct.id, quantity: 1 }],
    paymentStatus: "paid", paymentMethod: "upi",
    notes: marker + " Trace360 invoice verification and print test",
  });
  expect(sale, 201, "Create Trace360 verification bill");
  testSaleId = String(sale.data.sale?.id || "");
  const invoiceNo = String(sale.data.sale?.invoice_no || "");
  const token = String(sale.data.trace?.verificationToken || "");
  assert(testSaleId && invoiceNo && token, "Sale response did not include invoice and Trace360 verification token.");
  const bill = await request("/api/trace360/bills/" + encodeURIComponent(invoiceNo), ownerCookie);
  expect(bill, 200, "Authenticated Trace360 invoice lookup");
  assert(bill.data.bill?.invoice_no === invoiceNo && bill.data.bill?.bill_tracking_id === sale.data.trace.trackingId, "Invoice lookup did not return the created bill.");
  const verified = await request("/api/trace360/verify/" + encodeURIComponent(token), "");
  expect(verified, 200, "Public Trace360 QR verification endpoint");
  assert(verified.data.verified === true && verified.data.bill?.invoice_no === invoiceNo, "Public verification did not resolve the bill.");
  assert(!("customer_name" in verified.data.bill) && !("customer_phone" in verified.data.bill), "Public verification exposed customer personal information.");
  const cancelled = await request("/api/sales/" + encodeURIComponent(testSaleId) + "/cancel", ownerCookie, "POST", { reason: marker + " cleanup" });
  expect(cancelled, 200, "Cancel Trace360 E2E bill and restore stock");
  testSaleId = "";
  console.log("PASS Trace360 sale → authenticated invoice lookup → public QR target → PII check → cancellation stock cleanup");

} catch (error) {
  failure = error;
} finally {
  // Cancel the one E2E sale if the script failed before its normal cleanup.
  if (testSaleId) {
    try {
      const result = await request("/api/sales/" + encodeURIComponent(testSaleId) + "/cancel", ownerCookie, "POST", { reason: marker + " failure cleanup" });
      if (result.status !== 200) console.error("WARN: could not cancel the test sale during failure cleanup (HTTP " + result.status + ").");
    } catch { console.error("WARN: test sale cleanup request failed."); }
  }
  // Reject only transfer IDs created by this run; do not depend on a paginated list.
  for (const transferId of transferIds) {
    try {
      const settled = await request("/api/trace360/transfers", ownerCookie, "PATCH", { transferId, decision: "rejected" });
      if (settled.status !== 200 && settled.status !== 409) console.error("WARN: could not reject test transfer (HTTP " + settled.status + "): " + String(settled.data?.error || "").slice(0,160));
    } catch { console.error("WARN: test transfer cleanup request failed."); }
  }
  // Restore the dedicated Manager to its original TEST branch, then issue a fresh cleanup cookie.
  if (managerPreviousBranchId && testBranchId && managerPreviousBranchId !== testBranchId) {
    try {
      const current = await request("/api/auth/me", ownerCookie);
      const managerId = current.data?.tenantId === tenantId ? managerUserId : "";
      if (managerId) {
        const restored = await request("/api/staff", ownerCookie, "PATCH", { userId: managerId, branchId: managerPreviousBranchId });
        if (restored.status === 200) managerCookie = await bootstrapManager();
        else console.error("WARN: could not restore TEST Manager to its original branch (HTTP " + restored.status + ").");
      }
    } catch { console.error("WARN: Manager branch/session cleanup failed."); }
  }
}
if (failure) throw failure;
console.log("PASS Trace360 and branch stock transfer end-to-end suite.");
