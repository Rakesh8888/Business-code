import { db } from "@/lib/db";

/**
 * Server-side gate required immediately before every WhatsApp promotional send.
 * A positive POS checkbox alone is not enough if a STOP suppression exists.
 */
export async function canSendWhatsAppBill(tenantId: string, phoneE164: string, saleId: string): Promise<boolean> {
  const rows = await db().unsafe("SELECT 1 FROM customer_consent_events WHERE tenant_id=$1 AND phone_e164=$2 AND sale_id=$3 AND purpose='whatsapp_bill' AND action='granted' LIMIT 1", [tenantId, phoneE164, saleId]);
  return rows.length === 1;
}

export async function canSendWhatsAppMarketing(tenantId: string, phoneE164: string): Promise<boolean> {
  const rows = await db().unsafe(
    "SELECT 1 FROM customer_messaging_preferences p WHERE p.tenant_id=$1 AND p.phone_e164=$2 AND p.whatsapp_marketing_consent=true AND NOT EXISTS (SELECT 1 FROM marketing_suppression_list s WHERE s.tenant_id=p.tenant_id AND s.phone_e164=p.phone_e164) LIMIT 1",
    [tenantId, phoneE164]
  );
  return rows.length === 1;
}
