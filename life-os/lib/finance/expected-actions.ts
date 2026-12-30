"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { isMissing } from "@/lib/market/queries";
import { addMonths } from "@/lib/dates";
import { txKey } from "./dictionary";
import { txSchema, type TxInput } from "./schema";

type Result = { ok: true } | { ok: false; error: string };
const uuid = z.string().uuid();
const MISSING = "Expectations haven't been created in Supabase yet. Run the 20261230000100_expected_transactions.sql migration.";
const fail = (code: string | undefined, msg: string) => ({ ok: false as const, error: isMissing(code) ? MISSING : msg });

/** Igual que un movimiento, pero de la fecha solo se guardan el mes y el año. */
export async function saveExpected(input: TxInput, id?: string): Promise<Result> {
  const p = txSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid data" };
  const v = p.data;
  const { supabase, user } = await requireUser();
  const row = {
    type: v.type,
    description: v.description,
    amount: v.amount,
    month: `${v.occurred_on.slice(0, 7)}-01`,
    category_id: v.type === "transfer" ? null : v.category_id || null,
    payment_method: v.payment_method || null,
    notes: v.notes || null,
    savings_goal_id: v.type === "transfer" ? v.savings_goal_id || null : null,
    liability_id: v.type === "expense" ? v.liability_id || null : null,
    fund_obligation: v.type === "expense" ? v.fund_obligation || null : null,
  };
  const r = id
    ? await supabase.from("expected_transactions").update(row).eq("id", uuid.parse(id)).eq("user_id", user.id)
    : await supabase.from("expected_transactions").insert({ ...row, user_id: user.id });
  if (r.error) return fail(r.error.code, "Couldn't save the expectation.");
  revalidatePath("/finances");
  return { ok: true };
}

export async function deleteExpected(id: string): Promise<Result> {
  const { supabase, user } = await requireUser();
  const r = await supabase.from("expected_transactions").delete().eq("id", uuid.parse(id)).eq("user_id", user.id);
  if (r.error) return fail(r.error.code, "Couldn't delete the expectation.");
  revalidatePath("/finances");
  return { ok: true };
}

/** Copia las expectativas del mes anterior; omite las que ya están en el mes (mismo tipo y descripción). */
export async function copyExpected(toMonth: string): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const to = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/).parse(toMonth);
  const from = addMonths(to, -1);
  const { supabase, user } = await requireUser();
  const { data, error } = await supabase.from("expected_transactions")
    .select("month, type, description, amount, category_id, payment_method, notes, savings_goal_id, liability_id, fund_obligation")
    .in("month", [from, to]);
  if (error) return fail(error.code, "Couldn't read last month's expectations.");
  const key = (t: { type: string; description: string }) => `${t.type}:${txKey(t.description)}`;
  const source = data.filter((t) => t.month === from);
  if (!source.length) return { ok: false, error: "Last month has no expectations." };
  const existing = new Set(data.filter((t) => t.month === to).map(key));
  const rows = source.filter((t) => !existing.has(key(t))).map((t) => ({ ...t, month: to, user_id: user.id }));
  if (!rows.length) return { ok: false, error: "This month already has all of last month's expectations." };
  const r = await supabase.from("expected_transactions").insert(rows);
  if (r.error) return fail(r.error.code, "Couldn't copy the expectations.");
  revalidatePath("/finances");
  return { ok: true, count: rows.length };
}
