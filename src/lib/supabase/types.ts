/** App-level aliases. Kept separate so `pnpm db:types` can overwrite database.types.ts. */
import type { Database } from "@/lib/supabase/database.types";

export type BusinessSettings = Database["public"]["Tables"]["business_settings"]["Row"];
export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
