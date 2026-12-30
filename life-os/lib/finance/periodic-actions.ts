"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { isMissing } from "@/lib/market/queries";
import { severanceSchema, statementSchema, type SeveranceInput, type StatementInput } from "./periodic";

type Result = { ok: true } | { ok: false; error: string };
const uuid = z.string().uuid();
const MISSING = "These tables haven't been created in Supabase yet. Run the 20261229000100_fund_severance.sql migration.";
const issue = (e: z.ZodError) => ({ ok: false as const, error: e.issues[0]?.message ?? "Invalid data" });
const done = (): Result => {
  revalidatePath("/finances", "layout");
  revalidatePath("/overview");
  return { ok: true };
};
const fail = (code: string | undefined, msg: string, duplicate = msg): Result => ({
  ok: false, error: isMissing(code) ? MISSING : code === "23505" ? duplicate : msg,
});
/** Los textos y fechas vacíos se guardan como null. */
const blankToNull = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === "" ? null : v]));

export async function saveStatement(input: StatementInput, id?: string): Promise<Result> {
  const p = statementSchema.safeParse(input);
  if (!p.success) return issue(p.error);
  const { supabase } = await requireUser();
  const r = await supabase.rpc("save_fund_statement", {
    p_id: id ? uuid.parse(id) : null,
    p_month: p.data.month,
    p_contributions: p.data.contributions.map(blankToNull),
    p_credits: p.data.credits.map(blankToNull),
  });
  if (r.error) return fail(r.error.code, "Couldn't save the month.", "That month is already logged. Open it and edit it instead.");
  return done();
}

export async function deleteStatement(id: string): Promise<Result> {
  const { supabase, user } = await requireUser();
  const r = await supabase.from("fund_statements").delete().eq("id", uuid.parse(id)).eq("user_id", user.id);
  if (r.error) return fail(r.error.code, "Couldn't delete the month.");
  return done();
}

export async function saveSeverance(input: SeveranceInput, id?: string): Promise<Result> {
  const p = severanceSchema.safeParse(input);
  if (!p.success) return issue(p.error);
  const { supabase, user } = await requireUser();
  const r = id
    ? await supabase.from("severance_balances").update(p.data).eq("id", uuid.parse(id)).eq("user_id", user.id)
    : await supabase.from("severance_balances").insert({ ...p.data, user_id: user.id });
  if (r.error) return fail(r.error.code, "Couldn't save the balance.", "You already logged that entity on that date. Edit it instead.");
  return done();
}

export async function deleteSeverance(id: string): Promise<Result> {
  const { supabase, user } = await requireUser();
  const r = await supabase.from("severance_balances").delete().eq("id", uuid.parse(id)).eq("user_id", user.id);
  if (r.error) return fail(r.error.code, "Couldn't delete the balance.");
  return done();
}
