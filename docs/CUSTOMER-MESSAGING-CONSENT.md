# Customer WhatsApp consent and STOP controls

This module records separate permissions for WhatsApp bill receipts and promotional messages. A customer account/login is not required.

## Database

Apply \`database/migrations/006_customer_messaging_consent.sql\` after migrations 001-005 on the dedicated test database only. It creates:
- \`customer_messaging_preferences\`: current purpose-specific consent.
- \`customer_consent_events\`: append-only consent history.
- \`marketing_suppression_list\`: numbers that must not receive promotions.
- \`whatsapp_inbound_messages\`: webhook idempotency and command audit.
- \`whatsapp_business_accounts\`: tenant-to-sender mapping for multi-tenant use.

## POS behaviour

- Mobile number is optional.
- Bill/receipt consent and marketing consent are independent, unchecked by default.
- Bill/receipt permission is recorded against that individual invoice only; it does not subscribe the customer to future bill messages.
- Entering a phone number or sending a bill does not grant marketing permission.
- Existing consent is not silently revoked by leaving a checkbox unchecked.
- A new explicit marketing opt-in removes the number from the suppression list and records a new grant event.
- Customer-facing marketing sends must call \`canSendWhatsAppMarketing(tenantId, phoneE164)\` immediately before the provider API call.
- Transactional bill sends must call \`canSendWhatsAppBill(tenantId, phoneE164)\`.

## STOP webhook

Endpoint: \`/api/webhooks/whatsapp\`

Configure these Worker secrets/variables only after the Meta WhatsApp Business Platform account is ready:
- \`WHATSAPP_APP_SECRET\`: Meta App Secret, stored as a secret.
- \`WHATSAPP_VERIFY_TOKEN\`: a strong random verification token, stored as a secret.
- \`WHATSAPP_PHONE_NUMBER_ID\`: the sender's Phone Number ID for the single-tenant test fallback.
- \`DEFAULT_TENANT_ID\`: the test tenant UUID, already configured for the test Worker.

For multiple shops/tenants, insert each sender's Phone Number ID into \`whatsapp_business_accounts\` with its tenant ID. The webhook resolves incoming events against this table. Do not share one sender across unrelated tenants without an explicit business decision.

The GET handler performs Meta webhook verification. The POST handler verifies \`X-Hub-Signature-256\`, deduplicates provider message IDs, and processes exact STOP/UNSUBSCRIBE/CANCEL/END/QUIT/OPT OUT commands (plus common Telugu stop words). It revokes marketing consent only, records the opt-out, and adds the number to the suppression list. It does not re-enable marketing on a later ordinary message.

## Important limits

This code does not send any WhatsApp message yet. No bill or marketing message is sent by merely checking a box. Before production use, complete Meta business verification, connect the sender, configure the webhook subscription, create/approve the correct message templates, implement outbound send jobs with the server-side consent gates, and test STOP end-to-end. Do not deploy this module to production before the database migration and webhook tests pass.

These are engineering safeguards, not a legal opinion. Review the final customer notice, retention policy, and message templates against current Indian law and WhatsApp policy before launch.
