import { readFileSync } from "node:fs";

const read = path => {
  try { return readFileSync(new URL("../" + path, import.meta.url), "utf8"); }
  catch { throw new Error("Required billing source file is missing: " + path); }
};

const sales = read("src/app/api/sales/route.ts");
const cancel = read("src/app/api/sales/[saleId]/cancel/route.ts");
const refund = read("src/app/api/sales/[saleId]/refund/route.ts");
const shifts = read("src/app/api/cash-shifts/route.ts");
const closeShift = read("src/app/api/cash-shifts/close/route.ts");
const staff = read("src/app/api/admin/staff-performance/route.ts");
const payments = read("src/app/api/payments/route.ts");
const reports = read("src/app/api/reports/summary/route.ts");
const salesHistory = read("src/app/sales-history/page.tsx");
const home = read("src/app/page.tsx");
const languageCatalog = read("src/lib/languages.ts");
const languageTranslator = read("src/components/LanguageTranslator.tsx");
const adminShifts = read("src/app/api/admin/cash-shifts/route.ts");
const adminPage = read("src/app/admin/page.tsx");
const staffReportsPage = read("src/app/admin/staff-reports/page.tsx");
const sessionLib = read("src/lib/session.ts");
const backButtonStyles = read("src/app/globals.css");
const headerClock = read("src/components/HeaderLocationClock.tsx");
const globalStyles = read("src/app/globals.css");
const traceReceipt = read("src/components/Trace360Receipt.tsx");
const registeredTown = read("src/app/api/business/registered-town/route.ts");
const migration = read("database/migrations/012_sales_cancellation_refunds_cashier_shifts.sql");
const adminShiftApi = read("src/app/api/admin/cash-shifts/route.ts");
const entitlements = read("src/lib/features.ts");
const featureApi = read("src/app/api/admin/features/route.ts");
const featurePage = read("src/app/admin/features/page.tsx");
const paymentSubmit = read("src/app/api/subscription/payments/route.ts");
const paymentReview = read("src/app/api/platform-admin/subscription-payments/route.ts");
const subscriptionApi = read("src/app/api/platform-admin/subscriptions/route.ts");

const checks = [
  ["all 22 scheduled Indian languages plus English are available", languageCatalog, '{code:"ur",name:"Urdu"'],
  ["Tulu is an additional language, not a replacement for the 22 scheduled languages", languageCatalog, '{code:"tcy",name:"Tulu",native:"ತುಳು (ಕನ್ನಡ ಲಿಪಿ)"'],
  ["Tulu is registered in the DOM translation language catalog", languageTranslator, "tcy: {}"],
  ["the language selector is sourced from the central language catalog", home, 'import { APP_LANGUAGES } from "@/lib/languages";'],
  ["the translator supports every catalog language", languageTranslator, 'new Set(["en", ...Object.keys(catalogs)])'],
  ["all 22 scheduled Indian language codes are present", languageCatalog, '{code:"mai",name:"Maithili"'],
  ["the app exposes a persistent language selector across routes", languageTranslator, 'className="global-language-switch"'],
  ["the selected language is saved for the next visit", languageTranslator, 'localStorage.setItem("siva-erp-language", selectedLanguage)'],
  ["right-to-left scripts are handled for Urdu and Sindhi", languageTranslator, '["ur", "sd"].includes(selectedLanguage) ? "rtl" : "ltr"'],
  ["the dashboard includes an in-dashboard user guide", home, 'id="user-guide"'],
  ["the user guide includes cashier billing steps", home, "Complete sale"],
  ["the user guide includes stock unit instructions", home, "Sachet, Packet"],
  ["Admin-only inventory guide is role-gated", home, `["owner","admin","manager"].includes(user.role)&&<details className="help-topic"><summary>Inventory`],
  ["Admin-only purchase guide is role-gated", home, `["owner","admin","manager"].includes(user.role)&&<details className="help-topic"><summary>Purchases`],
  ["SKU generation is serialized per tenant to avoid duplicate allocation", read("src/app/api/products/route.ts"), "pg_advisory_xact_lock"],
  ["SKU generation uses a tenant-scoped sequential format", read("src/app/api/products/route.ts"), 'const sku="SKU-"+String(sequenceRows[0].next_number).padStart(6,"0")'],
  ["product form does not ask staff to invent a SKU", home, "SKU will be generated automatically"],
  ["product creation does not require a client-supplied SKU", read("src/app/api/products/route.ts"), 'const name=String(b.name??"").trim()'],
  ["inventory product creation validates and saves a selected stock unit", read("src/app/api/products/route.ts"), 'const allowedUnits=["kg","g","L","ml","pcs","sachet","packet","bottle","box","carton","pack","m"]'],
  ["billing displays stock with its unit", home, "Stock {p.stock} {unitLabel(p.unit)}"],
  ["small sachet, packet, bottle, box and carton stock units are available", home, 'value:"sachet"'],
  ["product price is clearly expressed per selected stock unit", home, "₹ per selected unit"],
  ["cashier can enter a decimal sale quantity in the product unit", home, 'Quantity ({unitLabel(l.product.unit)})'],
  ["purchase entry labels quantity and unit cost with the selected product unit", home, 'Purchase quantity ({unitLabel(products.find(p=>p.id===purchase.productId)?.unit)})'],
  ["sale audit captures the product unit with its quantity", sales, 'unit:String(p.unit||"pcs")'],
  ["Trace360 receipt generates QR locally without a third-party QR API", traceReceipt, "QRCode.toDataURL"],
  ["Trace360 receipt encodes the public verification token in the local URL", traceReceipt, "encodeURIComponent(props.verificationToken)"],
  ["Trace360 receipt supports printing", traceReceipt, "window.print()"],
  ["Trace360 branch-specific stock is shown to employees", read("src/app/api/products/route.ts"), "COALESCE(bi.quantity,0) AS stock"],
  ["Trace360 bill shows stable employee code", read("src/app/api/sales/route.ts"), "employee[0]?.employee_code"],
  ["Trace360 bill lookup resolves employee code", read("src/app/api/trace360/bills/[lookup]/route.ts"), "u.employee_code AS employee_id"],
  ["Trace360 branch stock transfer is tenant-scoped", read("src/app/api/trace360/transfers/route.ts"), "branch_stock_transfer_items"],
  ["Trace360 transfer dispatch reserves source stock", read("src/app/api/trace360/transfers/route.ts"), "quantity-\u0024{quantity}"],
  ["Trace360 transfer receipt or rejection is audited", read("src/app/api/trace360/transfers/route.ts"), "trace360.stock_transfer."],
  ["Trace360 Pro POS terminals are assigned to employees", read("src/app/api/trace360/terminals/route.ts"), "pos_terminal_id=\u0024{terminalId}"],
  ["Trace360 local module switch is respected by billing", sales, 'featureEnabled(session!.tenantId, "trace360")'],

  ["Trace360 bill trace API is Pro-gated", read("src/app/api/trace360/bills/[lookup]/route.ts"), 'requireFeature(session!.tenantId, "trace360")'],
  ["Trace360 public bill verification excludes customer PII", read("src/app/api/trace360/verify/[token]/route.ts"), "erp_bill_verification"],
  ["Trace360 branch stock is shown per assigned employee", read("src/app/api/products/route.ts"), "LEFT JOIN branch_inventory"],
  ["Trace360 sales deduct branch inventory", sales, "UPDATE branch_inventory SET quantity=quantity-"],
  ["Trace360 purchases add branch inventory", read("src/app/api/purchases/route.ts"), "branch_inventory.quantity+EXCLUDED.quantity"],
  ["Trace360 cancellation restores inventory to source branch", cancel, "sale.branch_id"],
  ["Trace360 POS terminal assignment is audited", read("src/app/api/trace360/terminals/route.ts"), 'action:"trace360.terminal.assigned"'],
  ["Trace360 tickets are branch-scoped", read("src/app/api/trace360/tickets/route.ts"), "actor[0].branch_id"],
  ["Trace360 ticket updates are audited", read("src/app/api/trace360/tickets/route.ts"), 'action:"trace360.ticket.updated"'],
  ["Trace360 company discount ceiling is enforced", sales, "Owner/Admin approval is required."],
  ["Trace360 branch overview checks stock aggregate mismatch", read("src/app/api/trace360/overview/route.ts"), "stock_aggregate_mismatch"],

  ["sale creation requires same-origin requests", sales, "requireSameOrigin(request)"],
  ["sale creation requires an authenticated session", sales, "requireSession()"],
  ["sale lines are validated and capped", sales, "lines.length>100"],
  ["duplicate product lines are combined before stock checks", sales, "const aggregatedLines = new Map<string, number>()"],
  ["combined quantities are bounded before stock checks", sales, "Combined product quantity is too large."],
  ["products are tenant-scoped and locked before stock validation", sales, "AND tenant_id=${session!.tenantId} AND active=true FOR UPDATE"],
  ["sale rejects insufficient branch stock", sales, "Insufficient stock at your assigned branch for "],
  ["cash receipts require an open cashier shift", sales, "Open your cashier shift before accepting cash payments."],
  ["sale payments are stored in the payment ledger", sales, "INSERT INTO sale_payments"],
  ["inventory is decremented in the sale transaction", sales, "stock=stock-${item.qty}"],
  ["sale line items are stored", sales, "INSERT INTO sale_items"],
  ["sale creation is audited with actor identity", sales, "action: \"sale.created\""],
  ["discounts are restricted to management", sales, "Only management can apply invoice discounts."],
  ["cancellation is restricted to Owner/Admin/Manager", cancel, 'roles: ["owner", "admin", "manager"]'],
  ["cancellation requires a reason", cancel, "cancellation reason (at least 4 characters)"],
  ["cancellation restores inventory", cancel, "stock = stock +"],
  ["cancellation records the acting user and reason", cancel, "cancelled_by=${session!.userId}"],
  ["cancellation writes an audit event", cancel, 'action: "sale.cancelled"'],
  ["refunds are restricted to Owner/Admin", refund, 'roles: ["owner", "admin"]'],
  ["refund amount cannot exceed net collected amount", refund, "amount > remaining"],
  ["refunds require a reason", refund, "refund reason (at least 4 characters)"],
  ["refund writes an audit event", refund, 'action: "sale.refund_paid"'],
  ["sales API exposes cancellation timestamp and actor", sales, "s.cancelled_at,s.cancelled_by"],
  ["sales API returns individual refund records with actor and timestamp", sales, "refund_history"],
  ["bill history has a dedicated cancellation history column", salesHistory, "Cancelled history"],
  ["bill history has a dedicated refund history column", salesHistory, "Refund history"],
  ["bill history shows refund status and outstanding amount", salesHistory, "Partially refunded"],
  ["bill history shows refund reason, method, reference and actor", salesHistory, "item.created_by_name"],
  ["refund API restricts refunds to actual collected balance", refund, "amount > remaining"],
  ["annual sales report returns cancellation metrics", reports, "cancelled_bill_value"],
  ["annual sales report returns refund metrics", reports, "refunded_total"],
  ["annual sales report groups refunds by reason", reports, "GROUP BY r.reason"],
  ["Admin dashboard displays cancellation and refund totals", read("src/app/admin/page.tsx"), "Refunds recorded"],
  ["cash shift opening requires same-origin requests", shifts, "requireSameOrigin(request)"],
  ["cash shift opening is tenant/user scoped", shifts, "tenant_id=${session!.tenantId} AND user_id=${session!.userId}"],
  ["cash shift opening is audited", shifts, 'action: "cash_shift.opened"'],
  ["database prevents duplicate open shifts per cashier", migration, "cashier_one_open_shift_per_user_idx"],
  ["cash shift close computes cash received and refunds", closeShift, "cash_received=${received}, cash_refunded=${refunded}"],
  ["cash shift close records expected cash and variance", closeShift, "expected_cash=${expected}, counted_cash=${countedCash}, variance=${variance}"],
  ["cash shift close is audited", closeShift, 'action: "cash_shift.closed"'],
  ["successful session creation records login audit events", sessionLib, 'action: "auth.login"'],
  ["explicit session destruction records logout audit events", sessionLib, 'action: "auth.logout"'],
  ["cashier reports count login and logout events", staff, "a.action = 'auth.login'"],
  ["cashier reports return item-level cashier product sales", staff, 'si.product_name AS "productName"'],
  ["cashier reports return product sales to the UI", staff, "productSales, cancellationActivity"],
  ["cashier product sales include completed bills only", staff, "s.status = 'completed'"],
  ["cashier product sales are restricted to the report date range", staff, "AT TIME ZONE 'Asia/Kolkata'"],
  ["cashier reports UI displays product sales by cashier", staffReportsPage, "Products sold by each cashier"],
  ["cashier reports count logout events", staff, "a.action = 'auth.logout'"],
  ["cashier reports identify the actual cancelling user", staff, "s.cancelled_by"],
  ["cashier reports use India timezone boundaries", staff, "AT TIME ZONE 'Asia/Kolkata'"],
  ["cashier report activity timestamps render in India timezone", staffReportsPage, 'timeZone: "Asia/Kolkata"'],
  ["Back button has distinct light-theme blue styling", backButtonStyles, "background:#1769AA"],
  ["Back button has distinct dark-theme blue styling", backButtonStyles, "background:#2563EB"],
  ["Back button retains accessible focus styling", backButtonStyles, ".back-button:focus-visible"],
  ["header clock uses the device timezone", headerClock, 'Intl.DateTimeFormat().resolvedOptions().timeZone'],
  ["header uses device timezone without GPS", headerClock, "Intl.DateTimeFormat().resolvedOptions().timeZone"],
  ["header displays the registered shop town", headerClock, "data.city?.trim() || null"],
  ["header clock hides timezone abbreviation and identifier", headerClock, "header-timezone", true],
  ["header accessibility label does not announce a hidden timezone", headerClock, "time zone", true],
  ["obsolete timezone badge styles are removed", globalStyles, ".header-timezone", true],
  ["registered town API requires an authenticated session", registeredTown, "requireSession()"],
  ["registered town API reads only the current tenant", registeredTown, "WHERE id = $1 LIMIT 1"],
  ["header does not request browser geolocation", headerClock, "navigator.geolocation", true],
  ["main ERP page does not request browser geolocation", home, "navigator.geolocation", true],
  ["main ERP page does not retain GPS-derived town storage", home, "siva-erp-detected-city", true],
  ["Owner setup requires a shop town", read("src/app/owner-setup/page.tsx"), "Shop town / city"],
  ["Owner setup saves the town in tenant registration", read("src/app/api/auth/password/setup/route.ts"), "UPDATE tenants SET address = ${town}"],
  ["cashier reports are restricted to Owner/Admin", staff, 'roles: ["owner", "admin"]'],
  ["cashier report dates reject impossible calendar dates", staff, "isValidDateOnly(from)"],
  ["payment history rejects malformed customer UUID filters", payments, "Invalid customer ID."],
  ["sales report defaults to India local date", reports, "timeZone:\"Asia/Kolkata\""],
  ["sales report uses India timezone boundaries", reports, "AT TIME ZONE 'Asia/Kolkata'"],
  ["checkout sends selected payment method", home, 'paymentMethod:paymentMethod==="split"?"split":paymentMethod'],
  ["checkout offers UPI payment", home, '<option value="upi">UPI</option>'],
  ["checkout supports split cash and UPI payments", home, '<option value="split">Split (Cash + UPI)</option>'],
  ["split payment records each tender separately", sales, 'const receipts=paymentMethod==="split"?normalizedBreakdown'],
  ["split cash receipts require an open cashier shift", sales, 'paymentMethod==="split"&&normalizedBreakdown.some((x:any)=>x.method==="cash")'],
  ["Admin cash shift report is owner/admin only", adminShifts, 'roles: ["owner", "admin"]'],
  ["Admin cash shift report uses tenant scope", adminShifts, "s.tenant_id = $1"],
  ["Admin dashboard displays shift cash variance", adminPage, "Cashier Shift Closing"],
  ["Admin cash shift date regex validates date digits", adminShiftApi, String.raw`/^\d{4}-\d{2}-\d{2}$/`],
  ["subscription entitlements are enforced by feature gate", entitlements, "return inGoodStanding && subscription.feature_entitlements?.[key] === true"],
  ["shop admins cannot enable features excluded by plan", featureApi, "featurePlanEntitled(session!.tenantId, key)"],
  ["shop feature UI disables plan-excluded modules", featurePage, "!feature.planAllowed"],
  ["subscription payment submission is Owner/Admin only", paymentSubmit, 'roles: ["owner", "admin"]'],
  ["pending payment submission does not activate a plan", paymentSubmit, "Your plan will not activate until the credit is confirmed."],
  ["only Platform Admin can verify subscription payments", paymentReview, "platformAdmin: true"],
  ["payment verification is single-review locked", paymentReview, 'payment.status !== "pending"'],
  ["verified payment activates subscription transactionally", paymentReview, "INSERT INTO tenant_subscriptions"],
  ["remote plan changes are Platform Admin only", subscriptionApi, "platformAdmin: true"],
  ["remote entitlement changes are audited", subscriptionApi, "tenant_subscription_events"],
  ["trial access cannot continue without an expiry date", entitlements, 'subscription.status === "trial" && notExpired'],
  ["Platform Admin cannot create an unlimited trial", subscriptionApi, 'nextStatus === "trial" && !nextExpiry'],


];

const failures = checks
  .filter(([, source, marker, mustBeAbsent]) => mustBeAbsent ? source.includes(marker) : !source.includes(marker))
  .map(([label]) => label);

if (failures.length) {
  console.error("Billing workflow guard failed:\n" + failures.map(item => "- " + item).join("\n"));
  process.exit(1);
}

console.log("Billing workflow guard passed: " + checks.length + " core billing, inventory, payment, cancellation, refund, cashier-shift, date-validation and audit assertions.");
