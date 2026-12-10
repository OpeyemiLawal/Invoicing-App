"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { findPossibleDuplicates, type DuplicateMatch } from "@/lib/data/customers";
import { invalidInput, type ActionResult } from "@/lib/actions/result";
import { dbErrorMessage } from "@/lib/actions/db-errors";
import { customerSchema, type CustomerFormValues } from "@/lib/validation/customer";
import { uuid } from "@/lib/validation/shared";

export type DuplicateCustomer = DuplicateMatch;
export type CustomerSaveResult =
  | ActionResult
  | { ok: false; error: string; duplicates: DuplicateCustomer[] };

const DUPLICATE_MESSAGE = "A customer with the same name or phone number already exists.";

export async function createCustomer(
  input: CustomerFormValues,
  options: { confirmDuplicate?: boolean } = {},
): Promise<CustomerSaveResult> {
  await requireBusiness();
  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;

  if (!options.confirmDuplicate) {
    const duplicates = await findPossibleDuplicates({ fullName: v.fullName, phone: v.phone });
    if (duplicates.length) return { ok: false, error: DUPLICATE_MESSAGE, duplicates };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .insert({ full_name: v.fullName, gender: v.gender, phone: v.phone, email: v.email, address: v.address, notes: v.notes })
    .select("id")
    .single();
  if (error || !data) {
    return { ok: false, error: dbErrorMessage(error, "We couldn't save this customer. Please try again.") };
  }

  revalidatePath("/customers");
  redirect(`/customers/${data.id}?created=1`);
}

export async function updateCustomer(
  id: string,
  input: CustomerFormValues,
  options: { confirmDuplicate?: boolean } = {},
): Promise<CustomerSaveResult> {
  await requireBusiness();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Customer not found." };
  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;

  if (!options.confirmDuplicate) {
    const duplicates = await findPossibleDuplicates({ fullName: v.fullName, phone: v.phone }, id);
    if (duplicates.length) return { ok: false, error: DUPLICATE_MESSAGE, duplicates };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .update({ full_name: v.fullName, gender: v.gender, phone: v.phone, email: v.email, address: v.address, notes: v.notes })
    .eq("id", id)
    .select("id");
  if (error) {
    return { ok: false, error: dbErrorMessage(error, "We couldn't save these changes. Please try again.") };
  }
  if (!data?.length) return { ok: false, error: "Customer not found." };

  revalidatePath("/customers");
  revalidatePath(`/customers/${id}`);
  redirect(`/customers/${id}?saved=1`);
}

/** Archive (archived = true) or restore (false). Orders and history are untouched. */
export async function setCustomerArchived(id: string, archived: boolean): Promise<ActionResult> {
  await requireBusiness();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Customer not found." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id)
    .select("id");
  if (error) {
    return { ok: false, error: dbErrorMessage(error, "We couldn't update this customer. Please try again.") };
  }
  if (!data?.length) return { ok: false, error: "Customer not found." };

  revalidatePath("/customers");
  revalidatePath(`/customers/${id}`);
  return {
    ok: true,
    message: archived ? "Customer archived. You can restore them at any time." : "Customer restored.",
  };
}
