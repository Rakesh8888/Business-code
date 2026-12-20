import postgres from "postgres";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getServerEnv } from "@/lib/server-env";

type SqlClient = ReturnType<typeof postgres>;
type HyperdriveBinding = { connectionString?: string };

// Cloudflare Workers require database clients to be scoped to one request.
// Hyperdrive owns the upstream pool, so creating a lightweight client per
// request is safe and avoids sharing sockets/promises across request contexts.
const requestClients = new WeakMap<object, SqlClient>();

// Local development may not have a Cloudflare request context.
let localClient: SqlClient | undefined;

function createClient(connectionString: string) {
  return postgres(connectionString, {
    max: 1,
    idle_timeout: 20,
    connect_timeout: 10,
    fetch_types: false,
    prepare: true,
  });
}

export function db(): SqlClient;
export function db(strings: TemplateStringsArray, ...values: any[]): ReturnType<SqlClient>;
export function db(...args: any[]): any {
  let context: ReturnType<typeof getCloudflareContext> | undefined;
  try {
    context = getCloudflareContext();
  } catch {
    // Local development does not have a Workers request context.
  }

  if (context) {
    const key = context.ctx as object;
    let client = requestClients.get(key);
    if (!client) {
      const bindings = context.env as typeof context.env & {
        HYPERDRIVE?: HyperdriveBinding;
        Hyperdrive?: HyperdriveBinding;
      };
      const binding = bindings.HYPERDRIVE ?? bindings.Hyperdrive;
      const connectionString =
        binding?.connectionString ?? getServerEnv("DATABASE_URL");
      if (!connectionString) {
        throw new Error(
          "Database is not configured. Bind Cloudflare Hyperdrive or set DATABASE_URL for local development."
        );
      }
      client = createClient(connectionString);
      requestClients.set(key, client);
    }
    return args.length === 0 ? client : (client as any)(...args);
  }

  if (!localClient) {
    const url = getServerEnv("DATABASE_URL");
    if (!url) {
      throw new Error(
        "Database is not configured. Bind Cloudflare Hyperdrive or set DATABASE_URL for local development."
      );
    }
    localClient = createClient(url);
  }
  return args.length === 0 ? localClient : (localClient as any)(...args);
}

export function getTenantId() {
  const id = getServerEnv("DEFAULT_TENANT_ID");
  if (!id) throw new Error("DEFAULT_TENANT_ID is not configured.");
  return id;
}
