import postgres from "postgres";

type SqlClient = ReturnType<typeof postgres>;
let client: SqlClient | undefined;

export function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not configured. Add it as a server-side secret.");
  if (!client) client = postgres(url, { max: 1, idle_timeout: 20, connect_timeout: 10, prepare: false });
  return client;
}

export function getTenantId() {
  const id = process.env.DEFAULT_TENANT_ID;
  if (!id) throw new Error("DEFAULT_TENANT_ID is not configured.");
  return id;
}
