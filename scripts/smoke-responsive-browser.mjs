import { chromium, firefox, webkit } from "playwright";

const baseUrl = process.env.TEST_BASE_URL;
if (!baseUrl) throw new Error("TEST_BASE_URL is required");
const base = new URL(baseUrl);
if (base.protocol !== "https:" || base.hostname !== "siva-billing-erp-test.sivaramtotti.workers.dev") {
  throw new Error("Safety stop: responsive browser checks are restricted to the dedicated TEST Worker.");
}

const engines = [
  { name: "Chromium", engine: chromium },
  { name: "Firefox", engine: firefox },
  { name: "WebKit", engine: webkit },
];
const viewports = [
  { name: "small-phone", width: 320, height: 740, isMobile: true, hasTouch: true },
  { name: "phone", width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: "tablet-portrait", width: 768, height: 1024, isMobile: true, hasTouch: true },
  { name: "tablet-landscape", width: 1024, height: 768, isMobile: false, hasTouch: true },
  { name: "desktop", width: 1440, height: 900, isMobile: false, hasTouch: false },
];

const failures = [];
for (const item of engines) {
  let browser;
  try {
    browser = await item.engine.launch({ headless: true });
    for (const viewport of viewports) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      // Keep every engine on the same deterministic English login screen.
      await page.addInitScript(() => localStorage.setItem("siva-erp-language", "en"));
      const pageErrors = [];
      page.on("pageerror", error => pageErrors.push(error.message));
      try {
        const response = await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
        if (!response || response.status() >= 500) {
          throw new Error("HTTP " + (response?.status() ?? "no response"));
        }
        await page.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
        const languageContinue = page.locator("button.language-continue");
        await languageContinue.waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
        if (await languageContinue.isVisible().catch(() => false)) await languageContinue.click();
        await page.getByRole("button", { name: "Owner / Admin", exact: true })
          .waitFor({ state: "visible", timeout: 15000 });
        const metrics = await page.evaluate(() => ({
          viewportWidth: window.innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          bodyWidth: document.body.scrollWidth,
          viewportMeta: document.querySelector('meta[name="viewport"]')?.getAttribute("content") || "",
          title: document.title,
        }));
        if (!metrics.viewportMeta.includes("width=device-width")) {
          throw new Error("Missing device-width viewport meta: " + metrics.viewportMeta);
        }
        if (metrics.documentWidth > metrics.viewportWidth + 1 || metrics.bodyWidth > metrics.viewportWidth + 1) {
          throw new Error("Unexpected horizontal page overflow: " + JSON.stringify(metrics));
        }
        if (!metrics.title.trim()) throw new Error("Document title is empty");
        const manifestHref = await page.locator('link[rel="manifest"]').getAttribute("href");
        if (!manifestHref) throw new Error("Main billing app does not link a PWA manifest");
        const manifestResponse = await page.request.get(new URL(manifestHref, base).toString());
        if (!manifestResponse.ok()) throw new Error("PWA manifest returned HTTP " + manifestResponse.status());
        const manifest = await manifestResponse.json();
        if (manifest.start_url !== "/" || manifest.scope !== "/" || manifest.display !== "standalone") {
          throw new Error("PWA manifest start_url/scope/display are invalid: " + JSON.stringify({
            start_url: manifest.start_url, scope: manifest.scope, display: manifest.display
          }));
        }
        if (!Array.isArray(manifest.icons) || !manifest.icons.some(icon => icon.src === "/icon.svg")) {
          throw new Error("PWA manifest does not declare the Siva Billing app icon");
        }
        const iconResponse = await page.request.get(new URL("/icon.svg", base).toString());
        if (!iconResponse.ok()) throw new Error("PWA icon returned HTTP " + iconResponse.status());
        if (pageErrors.length) throw new Error("Uncaught page errors: " + pageErrors.join(" | "));
        console.log("PASS " + item.name + " " + viewport.name + " " + viewport.width + "x" + viewport.height);
      } catch (error) {
        failures.push(item.name + " " + viewport.name + ": " + (error?.stack || error?.message || String(error)));
      } finally {
        await context.close();
      }
    }
  } catch (error) {
    failures.push(item.name + " launch: " + (error?.message || String(error)));
  } finally {
    await browser?.close();
  }
}
if (failures.length) {
  console.error("Responsive browser checks failed:\n" + failures.join("\n\n"));
  process.exit(1);
}
console.log("PASS all 15 browser-engine and viewport combinations.");
