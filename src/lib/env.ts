import { z } from "zod";

const envSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url({
    message: "NEXT_PUBLIC_SUPABASE_URL must be your Supabase project URL",
  }),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
    .string({ error: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing" })
    .min(20, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY looks too short"),
  NEXT_PUBLIC_SITE_URL: z.url({
    message: "NEXT_PUBLIC_SITE_URL must be the app's public URL, e.g. http://localhost:3000",
  }),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/**
 * Reads and validates environment variables at request time (not at build
 * time), so a missing value fails loudly with a clear message.
 * Variables are referenced statically so Next.js can inline NEXT_PUBLIC_*.
 */
export function getEnv(): Env {
  if (cached) return cached;
  const parsed = envSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  });
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `- ${i.message}`).join("\n");
    throw new Error(
      `Invalid environment configuration. Check .env.local (see .env.example):\n${problems}`,
    );
  }
  cached = parsed.data;
  return cached;
}
