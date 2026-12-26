import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.sivamultiservices.billingerp",
  appName: "Siva Billing ERP",
  webDir: "android-web",
  server: {
    // The Android test shell loads the isolated Test Worker. Never point this
    // wrapper at Production from this branch.
    url: process.env.CAPACITOR_SERVER_URL || "https://siva-billing-erp-test.sivaramtotti.workers.dev",
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
