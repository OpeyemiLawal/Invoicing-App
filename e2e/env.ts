/** Test settings, with a hard guard against ever touching a real project. */
export function e2eEnv() {
  const url = process.env.E2E_SUPABASE_URL ?? "";
  const publishableKey = process.env.E2E_SUPABASE_PUBLISHABLE_KEY ?? "";
  const secretKey = process.env.E2E_SUPABASE_SECRET_KEY ?? "";

  if (!url || !publishableKey || !secretKey) {
    throw new Error(
      "End-to-end tests need E2E_SUPABASE_URL, E2E_SUPABASE_PUBLISHABLE_KEY and E2E_SUPABASE_SECRET_KEY. " +
        "Copy .env.e2e.example to .env.e2e and fill it from `pnpm exec supabase status`.",
    );
  }
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error(`E2E_SUPABASE_URL is not a valid URL: ${url}`);
  }
  if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) {
    throw new Error(
      `Refusing to run end-to-end tests against ${host}. They create and change records, ` +
        "so they only run against the local Supabase stack (pnpm db:start).",
    );
  }
  return { url, publishableKey, secretKey };
}
