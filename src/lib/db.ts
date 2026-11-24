import postgres from "postgres";
import { getCloudflareContext } from "@opennextjs/cloudflare";

type SqlClient = ReturnType<typeof postgres>;
type HyperdriveBinding = { connectionString?: string };
let client: SqlClient | undefined;

function getConnectionString() {
  // Cloudflare Workers should use Hyperdrive rather than a direct database URL.
  try {
    const { env } = getCloudflareContext();
    const binding = (env as typeof env & { HYPERDRIVE?: HyperdriveBinding }).HYPERDRIVE;
    if (binding?.connectionString) return binding.connectionString;
  } catch {
    // Local development does not have a Workers request context.
  }

  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("Database is not configured. Bind Cloudflare Hyperdrive or set DATABASE_URL for local development.");
  }
  return url;
}

export function db() {
  if (!client) {
    client = postgres(getConnectionString(), {
      max: 1,
      idle_timeout: 20,
      connect_timeout: 10,
      fetch_types: false,
      prepare: true,
    });
  }
  return client;
}

export function getTenantId() {
  const id = process.env.DEFAULT_TENANT_ID;
  if (!id) throw new Error("DEFAULT_TENANT_ID is not configured.");
  return id;
}
