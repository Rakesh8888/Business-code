import postgres from "postgres";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getServerEnv } from "@/lib/server-env";

type SqlClient = ReturnType<typeof postgres>;
type HyperdriveBinding = { connectionString?: string };

// Keep one postgres.js client per Worker isolate. Hyperdrive manages the
// upstream connection pool; closing this client at request start can race
// with the query that the caller is about to issue.
let sharedClient: SqlClient | undefined;

function getConnectionString() {
  // Cloudflare Workers should use Hyperdrive rather than a direct database URL.
  try {
    const { env } = getCloudflareContext();
    const bindings = env as typeof env & {
      HYPERDRIVE?: HyperdriveBinding;
      Hyperdrive?: HyperdriveBinding;
    };
    const binding = bindings.HYPERDRIVE ?? bindings.Hyperdrive;
    if (binding?.connectionString) return binding.connectionString;
  } catch {
    // Local development does not have a Workers request context.
  }

  const url = getServerEnv("DATABASE_URL");
  if (!url) {
    throw new Error("Database is not configured. Bind Cloudflare Hyperdrive or set DATABASE_URL for local development.");
  }
  return url;
}

function createClient() {
  return postgres(getConnectionString(), {
    max: 1,
    idle_timeout: 20,
    connect_timeout: 10,
    fetch_types: false,
    prepare: true,
  });
}

export function db() {
  if (!sharedClient) sharedClient = createClient();
  return sharedClient;
}

export function getTenantId() {
  const id = getServerEnv("DEFAULT_TENANT_ID");
  if (!id) throw new Error("DEFAULT_TENANT_ID is not configured.");
  return id;
}
