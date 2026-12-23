import { chromium } from "playwright";

const baseUrl = process.env.TEST_BASE_URL;
if (!baseUrl) throw new Error("TEST_BASE_URL is required");
const parsed = new URL(baseUrl);
if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".workers.dev")) {
  throw new Error("Safety stop: browser smoke test must target the dedicated HTTPS Cloudflare Test Worker.");
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const page = await context.newPage();
const pageErrors = [];
const consoleErrors = [];
page.on("pageerror", error => pageErrors.push(error.stack || error.message));
page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });

try {
  const response = await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
  if (!response || response.status() >= 500) {
    throw new Error("Test Worker returned HTTP " + (response?.status() ?? "no response"));
  }
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
  const title = await page.title();
  if (!title.trim()) throw new Error("ERP page title is empty");

  // A fresh browser context must show the sign-in screen, not an authenticated session.
  // The language translator replaces "Continue" with the selected language.
  // Use the stable control class rather than its translated accessible name.
  const languageContinue = page.locator("button.language-continue");
  const ownerTab = page.getByRole("button", { name: "Owner / Admin", exact: true });
  const cashierTab = page.getByRole("button", { name: "Cashier / Staff", exact: true });
  // Wait for React hydration to decide whether this is a first-visit language screen.
  await languageContinue.waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  if (await languageContinue.isVisible().catch(() => false)) await languageContinue.click();
  await ownerTab.waitFor({ state: "visible", timeout: 15000 }).catch(async () => {
    const bodyText = await page.locator("body").innerText().catch(() => "");
    const html = await page.locator("body").innerHTML().catch(() => "");
    throw new Error("Sign-in controls missing at " + page.url() +
      ": " + bodyText.slice(0, 1000) +
      "\\nPage errors: " + pageErrors.join(" | ").slice(0, 5000) +
      "\\nConsole errors: " + consoleErrors.join(" | ").slice(0, 5000) +
      "\\nBody HTML: " + html.slice(0, 5000));
  });
  if (!(await page.getByRole("textbox", { name: /Registered mobile number/i }).isVisible())) {
    throw new Error("Owner/Admin login does not show the registered mobile field.");
  }
  if (!(await page.getByRole("button", { name: /Send SMS OTP/i }).isVisible())) {
    throw new Error("Owner/Admin login does not show the SMS OTP action.");
  }

  // Verify every advertised application language is selectable and RTL is limited to RTL scripts.
  const languageSelect = page.getByLabel("Change application language");
  await languageSelect.waitFor({ state: "visible", timeout: 10000 });
  const languageOptions = await languageSelect.locator("option").evaluateAll(options =>
    options.map(option => ({ value: option.value, label: option.textContent || "" }))
  );
  const expectedLanguageCodes = new Set([
    "as", "bn", "brx", "doi", "en", "gu", "hi", "kn", "ks", "kok", "mai", "ml",
    "mni", "mr", "ne", "or", "pa", "sa", "sat", "sd", "ta", "te", "tcy", "ur",
  ]);
  const actualLanguageCodes = languageOptions.map(option => option.value);
  if (actualLanguageCodes.length !== 24 || new Set(actualLanguageCodes).size !== 24) {
    throw new Error("Expected 24 unique application language options; found " + actualLanguageCodes.length);
  }
  const missingLanguageCodes = [...expectedLanguageCodes].filter(code => !actualLanguageCodes.includes(code));
  const unexpectedLanguageCodes = actualLanguageCodes.filter(code => !expectedLanguageCodes.has(code));
  if (missingLanguageCodes.length || unexpectedLanguageCodes.length) {
    throw new Error("Application language catalog mismatch. Missing: " + missingLanguageCodes.join(", ") +
      "; unexpected: " + unexpectedLanguageCodes.join(", "));
  }
  if (!languageOptions.some(option => option.value === "tcy" && /Tulu/.test(option.label))) {
    throw new Error("Tulu language option is missing from the application language selector.");
  }
  if (languageOptions.some(option => !option.label.trim())) {
    throw new Error("One or more application language options have an empty label.");
  }
  for (const option of languageOptions) {
    await languageSelect.selectOption(option.value);
    const languageState = await page.locator("html").evaluate(element => ({ lang: element.lang, dir: element.dir }));
    const expectedDirection = ["ur", "sd"].includes(option.value) ? "rtl" : "ltr";
    if (languageState.lang !== option.value || languageState.dir !== expectedDirection) {
      throw new Error("Language selection/direction failed for " + option.value + ": " + JSON.stringify(languageState));
    }
  }
  // Verify the selected language survives a page reload, then restore English.
  await languageSelect.selectOption("te");
  await page.waitForFunction(() => document.documentElement.lang === "te");
  await page.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForFunction(() => document.documentElement.lang === "te", { timeout: 10000 });
  const persistedLanguage = await page.locator("html").evaluate(element => element.lang);
  if (persistedLanguage !== "te") {
    throw new Error("Selected application language did not persist after reload.");
  }
  const reloadedLanguageSelect = page.getByLabel("Change application language");
  await reloadedLanguageSelect.waitFor({ state: "visible", timeout: 10000 });
  await reloadedLanguageSelect.selectOption("en");
  await page.waitForFunction(() => document.documentElement.lang === "en");

  await cashierTab.click();
  if (!(await page.getByRole("textbox", { name: /Gmail \/ Email address/i }).isVisible())) {
    throw new Error("Cashier/Staff login does not show the email field.");
  }
  if (!(await page.getByLabel("Account password").isVisible())) {
    throw new Error("Cashier/Staff login does not show the password field.");
  }
  const cashierForm = page.locator("form").filter({ has: page.getByLabel("Account password") });
  const cashierSubmit = cashierForm.locator("button").first();
  await cashierSubmit.waitFor({ state: "visible", timeout: 10000 }).catch(async () => {
    const bodyText = await page.locator("body").innerText().catch(() => "");
    throw new Error("Cashier/Staff submit control missing: " + bodyText.slice(0, 1000));
  });

  // Backward-compatible /login URLs must land on the same sign-in experience.
  const loginResponse = await page.goto(new URL("/login", parsed).toString(), {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  if (!loginResponse || loginResponse.status() >= 500 || !page.url().startsWith(baseUrl)) {
    throw new Error("The /login compatibility route did not return to the ERP sign-in page.");
  }
  // A redirect to / may re-enter the language picker in a fresh React mount.
  // Re-apply the saved language choice if that screen appears again.
  const loginLanguageContinue = page.locator("button.language-continue");
  await loginLanguageContinue.waitFor({ state: "visible", timeout: 4000 }).catch(() => {});
  if (await loginLanguageContinue.isVisible().catch(() => false)) await loginLanguageContinue.click();
  await page.getByRole("button", { name: "Owner / Admin", exact: true }).waitFor({ state: "visible", timeout: 15000 }).catch(async () => {
    const bodyText = await page.locator("body").innerText().catch(() => "");
    throw new Error("/login did not restore the sign-in controls at " + page.url() + ": " + bodyText.slice(0, 1000) + "\\nPage errors: " + pageErrors.join(" | ").slice(0, 3000) + "\\nConsole errors: " + consoleErrors.join(" | ").slice(0, 3000));
  });

  // Admin pages must not expose dashboard data to a fresh, unauthenticated browser.
  const adminResponse = await page.goto(new URL("/admin", parsed).toString(), {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  if (!adminResponse || adminResponse.status() >= 500) {
    throw new Error("Unauthenticated Admin page returned HTTP " + (adminResponse?.status() ?? "no response"));
  }
  await page.getByText(/Owner.*Admin|Access restricted|Request failed/i)
    .waitFor({ state: "visible", timeout: 15000 });

  // First-time Owner registration must collect a shop town without requesting device GPS.
  const setupResponse = await page.goto(new URL("/owner-setup", parsed).toString(), {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  if (!setupResponse || setupResponse.status() >= 500) {
    throw new Error("Owner setup page returned HTTP " + (setupResponse?.status() ?? "no response"));
  }
  const townField = page.getByRole("textbox", { name: "Shop town / city" });
  if (!(await townField.isVisible()) || (await townField.getAttribute("required")) === null) {
    throw new Error("Owner registration does not require the shop town / city.");
  }
  if (await page.getByText(/Enable location|Refresh location|GPS/i).count()) {
    throw new Error("Legacy GPS/location UI is still visible in Owner registration.");
  }

  if (pageErrors.length) {
    throw new Error("Browser JavaScript errors: " + pageErrors.join(" | "));
  }
  console.log('Browser smoke test passed: HTTP ' + response.status() + ', title="' + title +
    '", Owner/Admin SMS OTP UI, Cashier email/password UI, /login compatibility, unauthenticated Admin guard, and no uncaught page errors.');
} finally {
  await context.close();
  await browser.close();
}
