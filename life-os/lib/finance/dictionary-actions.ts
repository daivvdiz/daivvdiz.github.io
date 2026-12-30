"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { isMissing } from "@/lib/market/queries";
import { dictionarySchema, type DictionaryInput } from "./dictionary";

type Result = { ok: true } | { ok: false; error: string };
const uuid = z.string().uuid();
const MISSING = "The dictionary hasn't been created in Supabase yet. Run the 20261229000200_transaction_dictionary.sql migration.";
const fail = (code: string | undefined, msg: string) => ({ ok: false as const, error: isMissing(code) ? MISSING : msg });

/**
 * `source`: descripción que tienen los movimientos, si se guarda con otra distinta.
 * `mergeInto`: entrada que ya tiene esa descripción; las dos quedan como una sola.
 */
export async function saveDictionaryEntry(input: DictionaryInput, id?: string, source?: string, mergeInto?: string): Promise<Result> {
  const p = dictionarySchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid data" };
  const { type, description } = p.data;
  const { supabase, user } = await requireUser();
  const row = { description, category_id: p.data.category_id || null, payment_method: p.data.payment_method || null };
  if (row.category_id) {
    const c = await supabase.from("financial_categories").select("id").eq("id", row.category_id).eq("kind", type).maybeSingle();
    if (!c.data) return { ok: false, error: "Choose a category of the same type." };
  }
  if (mergeInto) {
    const m = await supabase.rpc("merge_tx_dictionary_entry", {
      p_target: uuid.parse(mergeInto), p_id: id ? uuid.parse(id) : null, p_source: source ?? null,
      p_description: description, p_category_id: row.category_id, p_payment_method: row.payment_method,
    });
    if (m.error) return { ok: false, error: isMissing(m.error.code)
      ? "To merge descriptions, run the 20261230000200_dictionary_merge.sql migration in Supabase first." : "Couldn't merge the descriptions." };
    revalidatePath("/finances");
    return { ok: true };
  }
  const r = id
    ? await supabase.from("transaction_dictionary").update(row).eq("id", uuid.parse(id)).eq("user_id", user.id)
    : await supabase.from("transaction_dictionary").insert({ ...row, type, source_description: source ?? description, user_id: user.id });
  if (r.error) return fail(r.error.code, r.error.code === "23505" ? "That description is already in the dictionary." : "Couldn't save it to the dictionary.");
  revalidatePath("/finances");
  return { ok: true };
}

/** Los movimientos no cambian. */
export async function deleteDictionaryEntry(id: string): Promise<Result> {
  const { supabase, user } = await requireUser();
  const r = await supabase.from("transaction_dictionary").delete().eq("id", uuid.parse(id)).eq("user_id", user.id);
  if (r.error) return fail(r.error.code, "Couldn't remove it from the dictionary.");
  revalidatePath("/finances");
  return { ok: true };
}

export async function applyDictionary(): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const { supabase } = await requireUser();
  const r = await supabase.rpc("apply_tx_dictionary");
  if (r.error) return fail(r.error.code, "Couldn't update the transactions. Nothing was changed.");
  revalidatePath("/finances");
  revalidatePath("/overview");
  revalidatePath("/analytics");
  return { ok: true, count: Number(r.data) };
}
