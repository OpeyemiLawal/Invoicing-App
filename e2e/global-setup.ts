import { mkdirSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

import { e2eEnv } from "./env";

export const USERS_FILE = "e2e/.auth/users.json";

export type TestUser = { email: string; password: string };

/**
 * Creates two fresh, confirmed test owners in the LOCAL Supabase stack
 * (public sign-up is off, so the local admin API is used). Each run gets new
 * accounts, so runs never depend on leftovers from earlier runs.
 */
export default async function globalSetup() {
  const { url, secretKey } = e2eEnv();
  const run = `${Date.now()}-${randomBytes(3).toString("hex")}`;

  const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const create = async (label: string): Promise<TestUser> => {
    const user = { email: `e2e-${label}-${run}@example.test`, password: `Pw-${randomBytes(12).toString("hex")}` };
    const { error } = await admin.auth.admin.createUser({ email: user.email, password: user.password, email_confirm: true });
    if (error) throw new Error(`Could not create a test user in the local stack: ${error.message}`);
    return user;
  };

  const users = { owner: await create("owner"), other: await create("other") };
  mkdirSync("e2e/.auth", { recursive: true });
  writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}
