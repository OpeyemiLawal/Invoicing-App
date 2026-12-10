import "server-only";
import { notFound } from "next/navigation";

import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import { pageRange } from "@/lib/data/pagination";
import { phoneDigits } from "@/lib/validation/customer";
import { uuid } from "@/lib/validation/shared";

export type Customer = Database["public"]["Tables"]["customers"]["Row"];
export type CustomerView = "active" | "archived";

export async function listCustomers(opts: { q: string; view: CustomerView; page: number }) {
  await requireBusiness();
  const supabase = await createClient();
  const { from, to, page } = pageRange(opts.page);

  let query = supabase
    .from("customers")
    .select("id, full_name, phone, email, archived_at, created_at", { count: "exact" })
    .order("full_name", { ascending: true })
    .range(from, to);

  query = opts.view === "archived" ? query.not("archived_at", "is", null) : query.is("archived_at", null);

  if (opts.q) {
    const digits = phoneDigits(opts.q);
    query = digits.length >= 3
      ? query.or(`full_name.ilike.%${opts.q}%,phone_digits.like.%${digits}%`)
      : query.ilike("full_name", `%${opts.q}%`);
  }

  const { data, error, count } = await query;
  if (error) throw new Error("Could not load customers. Please try again.");
  return { customers: data, total: count ?? 0, page };
}

export async function getCustomer(id: string): Promise<Customer> {
  if (!uuid.safeParse(id).success) notFound();
  await requireBusiness();
  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error("Could not load this customer. Please try again.");
  if (!data) notFound(); // also covers other businesses' customers (hidden by RLS)
  return data;
}

/** Active customers for pickers (name order). */
export async function listActiveCustomerOptions() {
  await requireBusiness();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .select("id, full_name, phone")
    .is("archived_at", null)
    .order("full_name")
    .limit(1000);
  if (error) throw new Error("Could not load customers. Please try again.");
  return data;
}

/** Other customers (active or archived) that share this phone number. */
export async function findCustomersWithPhone(phone: string, excludeId?: string) {
  const digits = phoneDigits(phone);
  if (!digits) return [];
  const supabase = await createClient();
  let query = supabase
    .from("customers")
    .select("id, full_name, archived_at")
    .eq("phone_digits", digits)
    .limit(5);
  if (excludeId) query = query.neq("id", excludeId);
  const { data } = await query;
  return data ?? [];
}
