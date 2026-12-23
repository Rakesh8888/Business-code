# Isolated authenticated CI tests

The authenticated permission matrix and cashier billing E2E now create fresh sessions for every run. They do not store long-lived session cookies in GitHub.

## Required TEST-only configuration

1. In the Cloudflare dashboard, open the **siva-billing-erp-test** Worker and add the secret `TEST_AUTH_BOOTSTRAP_SECRET`. Use a random value with at least 32 characters.
2. Add the Worker variable `TEST_AUTH_TENANT_ID`. Its value must exactly match that Test Worker's `DEFAULT_TENANT_ID`. This explicit equality check prevents the bootstrap from targeting a different tenant.
3. In GitHub repository Settings → Environments → `test`, add the secret `TEST_AUTH_BOOTSTRAP_SECRET` with the exact same random value.
4. In that GitHub `test` Environment, add variables:
   - `TEST_OWNER_EMAIL`
   - `TEST_ADMIN_EMAIL`
   - `TEST_MANAGER_EMAIL`
   - `TEST_CASHIER_EMAIL`
5. Each email must identify a separate, active account with the matching role in the isolated TEST tenant. Do not use production users or the production tenant.

The bootstrap endpoint only accepts HTTPS requests on the exact Test Worker hostname, requires a constant-time checked bearer secret, checks that `TEST_AUTH_TENANT_ID` equals `DEFAULT_TENANT_ID`, and selects an existing active user by tenant, email and exact role. It never creates users, bypasses production login, changes OTP rules, or accepts a caller-supplied tenant ID.

The workflow creates sessions using the normal database-backed session mechanism, verifies each role through `/api/auth/me`, masks cookies in Actions logs, keeps them only in the runner environment, and attempts logout cleanup even if a later test fails. The route returns 404 on every other hostname. Do not add this secret or test tenant variable to Production/Vercel.

Until the required TEST-only values and four dedicated accounts are configured, the authenticated CI step will fail closed rather than silently skip.
