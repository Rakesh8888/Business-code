# Isolated authenticated CI tests

The authenticated permission matrix and cashier billing E2E create fresh, short-lived sessions on every run. Session cookies are masked in GitHub Actions logs and are not stored as repository variables.

## TEST-only accounts

The isolated Neon branch `siva-erp-test` contains four dedicated accounts:

- `ci-owner@siva-test.invalid` — owner
- `ci-admin@siva-test.invalid` — admin
- `ci-manager@siva-test.invalid` — manager
- `ci-cashier@siva-test.invalid` — cashier

These use the reserved `.invalid` domain and have no password hashes. They are only selected by the secret-protected TEST bootstrap endpoint; they are not usable as normal password-login accounts. The workflow supplies these non-secret test identities directly, so no GitHub email variables are required. Do not copy these accounts into production.

## Required TEST-only configuration

1. In the Cloudflare dashboard, open the **siva-billing-erp-test** Worker and add the secret `TEST_AUTH_BOOTSTRAP_SECRET`. Use a random value with at least 32 characters.
2. Add the Worker variable `TEST_AUTH_TENANT_ID`. Its value must exactly match that Test Worker's `DEFAULT_TENANT_ID`.
3. In GitHub repository Settings → Environments → `test`, add the secret `TEST_AUTH_BOOTSTRAP_SECRET` with the exact same random value.
4. Ensure the GitHub `test` Environment has `CLOUDFLARE_API_TOKEN` for Test Worker deployment.

The bootstrap endpoint only accepts HTTPS requests on the exact Test Worker hostname, requires a constant-time checked bearer secret, checks that `TEST_AUTH_TENANT_ID` equals `DEFAULT_TENANT_ID`, and selects an existing active user by tenant, email and exact role. It never creates users, bypasses production login, changes OTP rules, or accepts a caller-supplied tenant ID.

The workflow deploys only the Test Worker, creates sessions using the normal database-backed session mechanism, verifies each role through `/api/auth/me`, masks cookies, and attempts logout cleanup even if a later test fails. The route returns 404 on every other hostname. Do not add this secret or test tenant variable to Production/Vercel.
