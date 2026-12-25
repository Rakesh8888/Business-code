import { chromium } from "playwright";

const baseValue = process.env.TEST_BASE_URL;
const cookie = process.env.TEST_CASHIER_COOKIE || "";
const ownerCookie = process.env.TEST_OWNER_COOKIE || "";
if (!baseValue || !cookie.startsWith("siva_erp_session=") || !ownerCookie.startsWith("siva_erp_session=")) {
  console.error("Set TEST_BASE_URL, TEST_CASHIER_COOKIE and TEST_OWNER_COOKIE; cookie values are never printed.");
  process.exit(2);
}
const base = new URL(baseValue);
if (base.protocol !== "https:" || base.hostname !== "siva-billing-erp-test.sivaramtotti.workers.dev") {
  throw new Error("Safety stop: Trace360 print browser test is restricted to the dedicated TEST Worker.");
}
const sessionCookie = cookie.slice("siva_erp_session=".length);
const browser = await chromium.launch({ headless: true });
let saleId = "";
let saleInvoice = "";
let page;
try {
  const context = await browser.newContext();
  await context.addCookies([{
    name: "siva_erp_session", value: sessionCookie, domain: base.hostname,
    path: "/", httpOnly: true, secure: true, sameSite: "Lax",
  }]);
  page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("siva-erp-language", "en");
    window.__trace360PrintCalled = false;
    window.print = () => { window.__trace360PrintCalled = true; };
  });
  page.on("response", async response => {
    if (response.url().includes("/api/sales") && response.request().method() === "POST") {
      try {
        const body = await response.json();
        saleId = String(body.sale?.id || "");
        saleInvoice = String(body.sale?.invoice_no || "");
      } catch {}
    }
  });
  const identity = await page.request.get(new URL("/api/auth/me", base).toString());
  if (!identity.ok() || (await identity.json()).user?.role !== "cashier") {
    throw new Error("Browser session is not an authenticated Cashier.");
  }
  await page.goto(base.toString(), { waitUntil: "commit", timeout: 45000 });
  await page.getByRole("heading", { name: "New Bill" }).waitFor({ timeout: 15000 }).catch(async () => {
    const bodyText = await page.locator("body").innerText().catch(() => "");
    throw new Error("Cashier billing screen did not render after authentication: " + bodyText.slice(0, 1000));
  });
  const productSearch = page.getByPlaceholder("Search product or SKU");
  await productSearch.waitFor({ state: "visible", timeout: 15000 });
  await productSearch.fill("TEST-E2E-001");
  const productRow = page.locator(".item-row").filter({ hasText: "TEST-E2E-001" }).first();
  await productRow.waitFor({ state: "visible", timeout: 15000 }).catch(async () => {
    const bodyText = await page.locator("body").innerText().catch(() => "");
    throw new Error("Cashier could not find the dedicated stock fixture in the billing UI: " + bodyText.slice(0, 1200));
  });
  const addButton = productRow.getByRole("button", { name: /Add 1/ });
  await addButton.waitFor({ state: "visible", timeout: 10000 });
  if (await addButton.isDisabled()) throw new Error("Cashier fixture is visible but has zero branch stock.");
  await addButton.click();
  const paymentLabel = page.locator("label").filter({ hasText: "Payment method" }).first();
  await paymentLabel.locator("select").selectOption("upi");
  await page.getByRole("button", { name: "Complete sale" }).click();
  const receipt = page.locator(".trace360-receipt-card");
  await receipt.waitFor({ state: "visible", timeout: 20000 });
  const qr = receipt.locator("img[alt*='verify']");
  await qr.waitFor({ state: "visible", timeout: 15000 });
  const qrSource = await qr.getAttribute("src");
  if (!qrSource?.startsWith("data:image/png;base64,")) throw new Error("Trace360 QR image was not generated.");
  const verifyLink = receipt.getByRole("link", { name: "Open verification" });
  const verifyHref = await verifyLink.getAttribute("href");
  if (!verifyHref?.startsWith("/api/trace360/verify/")) throw new Error("Trace360 verification link is missing.");
  await receipt.getByRole("button", { name: "Print receipt" }).click();
  const printCalled = await page.evaluate(() => window.__trace360PrintCalled === true);
  if (!printCalled) throw new Error("Print receipt button did not invoke the browser print action.");
  if (!saleId || !saleInvoice) throw new Error("The bill was rendered but its sale API response was not captured.");
  const verification = await page.request.get(new URL(verifyHref, base).toString());
  if (!verification.ok()) throw new Error("The QR verification link did not return HTTP " + verification.status());
  const verificationData = await verification.json();
  if (verificationData.verified !== true || verificationData.bill?.invoice_no !== saleInvoice) {
    throw new Error("The QR link does not resolve to the invoice displayed on the receipt.");
  }
  if ("customer_name" in verificationData.bill || "customer_phone" in verificationData.bill) {
    throw new Error("Public bill verification exposed customer personal information.");
  }
  console.log("PASS authenticated browser sale → Trace360 receipt UI → generated QR → verification link → browser print action.");

} finally {
  if (saleId) {
    try {
      const cleanup = await fetch(new URL("/api/sales/" + encodeURIComponent(saleId) + "/cancel", base), {
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/json", cookie: ownerCookie, origin: base.origin },
        body: JSON.stringify({ reason: "Automated Trace360 print browser E2E cleanup" }),
        signal: AbortSignal.timeout(15000),
      });
      if (cleanup.status !== 200) console.error("WARN: browser-created test bill cleanup returned HTTP " + cleanup.status + ".");
      else console.log("PASS browser-created test bill cancellation and stock restoration cleanup.");
    } catch {
      console.error("WARN: browser-created test bill cleanup request failed.");
    }
  }
  await browser.close();
}
