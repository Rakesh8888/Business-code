import postgres from "postgres";
import { getCloudflareContext } from "@opennextjs/cloudflare";

function resolveConnectionString(): string {
  // 1. Cloudflare లో Hyperdrive Binding నుంచి తీసుకో
  try {
    const { env } = getCloudflareContext();
    const cs = (env as any)?.HYPERDRIVE?.connectionString;
    if (cs) return cs;
  } catch {}
  // 2. Local లో DATABASE_URL ఉంటే దానిని వాడు
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  throw new Error("HYPERDRIVE binding not found and DATABASE_URL missing");
}

export const sql = postgres(resolveConnectionString(), {
  prepare: false,
  max: 1,
  idle_timeout: 20,
  connect_timeout: 10,
});