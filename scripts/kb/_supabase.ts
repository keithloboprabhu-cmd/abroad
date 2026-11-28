/**
 * Talking to Supabase from the KB scripts, over its REST API with the service
 * role key. That key bypasses row-level security, so it only ever lives in
 * .env on a trusted machine and never reaches the app.
 */

export interface Supabase {
  rest(path: string, init?: RequestInit & { prefer?: string }): Promise<unknown>;
  upsert(table: string, rows: unknown[], conflict: string): Promise<unknown>;
}

/** The connection, or null when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set. */
export function supabase(): Supabase | null {
  try {
    process.loadEnvFile(new URL("../../.env", import.meta.url));
  } catch {
    // No .env file: the variables may come from the shell instead.
  }
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return null;
  const rest = async (path: string, init: RequestInit & { prefer?: string } = {}) => {
    const res = await fetch(`${base}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(init.prefer ? { Prefer: init.prefer } : {}),
      },
    });
    if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path}: ${res.status} ${await res.text()}`);
    return res.status === 204 ? null : res.json().catch(() => null);
  };
  const upsert = (table: string, rows: unknown[], conflict: string) =>
    rows.length
      ? rest(`${table}?on_conflict=${conflict}`, { method: "POST", body: JSON.stringify(rows), prefer: "resolution=merge-duplicates,return=minimal" })
      : Promise.resolve(null);
  return { rest, upsert };
}

export const NEEDS_KEYS = "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env (Project settings → API in Supabase).";

/** `--name value` from the command line. */
export const argValue = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
export const argFlag = (name: string) => process.argv.includes(`--${name}`);
