# Siva Billing ERP — Android test APK

## What this build is

This workflow creates an **unsigned-for-store, installable debug APK** using a Capacitor Android shell. The shell loads the existing Siva Billing ERP web application from the isolated Test Worker:

`https://siva-billing-erp-test.sivaramtotti.workers.dev`

It does not bundle the Next.js server into Android. An internet connection is required. The APK is for internal testing only; it is not a Play Store release and is not a signed production release.

## Build

1. Open the repository's Actions tab.
2. Select **Build Android Test APK**.
3. Choose **Run workflow** on `cloudflare-migration-test`.
4. Wait for all steps to complete successfully.
5. Open the completed run and download the `siva-billing-erp-android-test-apk` artifact.
6. Extract the ZIP and install `app-debug.apk` on an Android test phone.

The workflow rejects any branch other than `cloudflare-migration-test` and validates the exact Test Worker hostname. It has no Production deployment step and does not change the Production Worker, database, secrets or DNS.

## Test checklist

- Install, launch, close and relaunch.
- Owner/Admin mobile OTP request and verification (only send live SMS when explicitly approved).
- Cashier/Staff sign-in and sign-out.
- Create and print a test invoice; verify totals, tax and payment status.
- Product, inventory, purchase, customer, supplier and expense flows.
- QR/Trace360 verification, bill history, cancellation/refund and branch transfer.
- Android back navigation, keyboard resize, screen rotation and small-screen layout.
- Camera/QR scanning, file upload/download, PDF/receipt printing and share actions.
- Network loss/reconnect and session expiry.

Use synthetic data only. Do not enter real customer, bank, OTP or other sensitive production data in the Test Worker.

## Known limitations

- The APK is a remote-web wrapper, not a fully offline native app. The Test Worker and internet connection are required.
- Capacitor's Android wrapper alone does not prove camera, file chooser, printing, barcode scanner, push notification or native share integration. Each must be tested on a real device and may need a dedicated native plugin or browser fallback.
- The app currently sends a restrictive Permissions-Policy header that disables camera, microphone and geolocation in the web runtime. Camera-based scanning will not work until this is reviewed and changed safely for the test origin.
- This debug APK is not suitable for public distribution. A release build requires a managed signing key, versioning, privacy/security review and separate explicit release approval.
- iOS requires a separate Xcode/macOS build pipeline. This workflow creates Android only.
