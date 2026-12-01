import postgres from "postgres";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getServerEnv } from "@/lib/server-env";

type SqlClient = ReturnType<typeof postgres>;
type HyperdriveBinding = { connectionString?: string };
type WorkerExecutionContext = { waitUntil(promise: Promise<unknown>): void };

const requestClients = new WeakMap<object, SqlClient>();
let localClient: SqlClient | undefined;

function getConnectionString() {
  // Cloudflare Workers should use Hyperdrive rather than a direct database URL.
  try {
    const { env } = getCloudflareContext();
    // Accept the canonical HYPERDRIVE binding and the existing dashboard name
    // Hyperdrive so a case mismatch does not silently bypass the binding.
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
  // Reuse one lightweight client only within the current Worker request.
  // Hyperdrive pools the actual PostgreSQL connections between requests.
  try {
    const context = getCloudflareContext();
    const execution = context.ctx as unknown as WorkerExecutionContext;
    if (execution && typeof execution === "object") {
      let client = requestClients.get(execution as object);
      if (!client) {
        client = createClient();
        requestClients.set(execution as object, client);
        execution.waitUntil(client.end({ timeout: 5 }).catch(() => undefined));
      }
      return client;
    }
  } catch {
    // Fall through to the persistent local-development client.
  }

  if (!localClient) localClient = createClient();
  return localClient;
}

export function getTenantId() {
  const id = getServerEnv("DEFAULT_TENANT_ID");
  if (!id) throw new Error("DEFAULT_TENANT_ID is not configured.");
  return id;
}
