import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * Read a server-side setting from the active Cloudflare Worker environment.
 * process.env is retained only as a local-development fallback.
 */
export function getServerEnv(name: string): string | undefined {
  try {
    const { env } = getCloudflareContext();
    const value = (env as unknown as Record<string, unknown>)[name];
    if (typeof value === "string" && value.length > 0) return value;
  } catch {
    // Outside a Worker request, use the local development environment.
  }
  const localValue = process.env[name];
  return typeof localValue === "string" && localValue.length > 0 ? localValue : undefined;
}
