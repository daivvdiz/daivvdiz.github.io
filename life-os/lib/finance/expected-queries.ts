import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissing } from "@/lib/market/queries";
import { addMonths } from "@/lib/dates";
import type { Tx } from "./queries";

export interface MonthTotals { income: number; expense: number; n: number }

/**
 * Expectativas del mes ("YYYY-MM-01") con la misma forma que un movimiento (occurred_on = primer día del mes)
 * y totales de los mismos 6 meses que muestra la gráfica de Overview.
 */
export async function getExpected(supabase: SupabaseClient, month: string) {
  const r = await supabase.from("expected_transactions")
    .select("id, type, description, amount, occurred_on:month, category_id, payment_method, notes, savings_goal_id, liability_id, fund_obligation")
    .gte("month", addMonths(month, -5)).lte("month", month)
    .order("amount", { ascending: false }).order("created_at");
  const all = (r.data ?? []).map((t) => ({ ...t, amount: Number(t.amount), imported: false })) as Tx[];

  const byMonth: Record<string, MonthTotals> = {};
  for (const t of all) {
    if (t.type === "transfer") continue;
    const m = (byMonth[t.occurred_on] ??= { income: 0, expense: 0, n: 0 });
    m[t.type] += t.amount;
    m.n++;
  }
  const missing = isMissing(r.error?.code);
  return { txs: all.filter((t) => t.occurred_on === month), byMonth, missing, error: missing ? null : r.error };
}
