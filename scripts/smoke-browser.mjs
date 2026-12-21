import { chromium } from "playwright";

const baseUrl = process.env.TEST_BASE_URL;
if (!baseUrl) throw new Error("TEST_BASE_URL is required");

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
const pageErrors = [];
page.on("pageerror", error => pageErrors.push(error.message));

try {
  const response = await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
  if (!response || response.status() >= 500) {
    throw new Error("Test Worker returned HTTP " + (response?.status() ?? "no response"));
  }
  await page.waitForTimeout(1500);
  if (pageErrors.length) {
    throw new Error("Browser JavaScript errors: " + pageErrors.join(" | "));
  }
  const title = await page.title();
  if (!title.trim()) throw new Error("ERP page title is empty");
  console.log('Browser smoke test passed: HTTP ' + response.status() + ', title="' + title + '", no uncaught page errors.');
} finally {
  await browser.close();
}
