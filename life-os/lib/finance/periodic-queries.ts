import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissing } from "@/lib/market/queries";
import { creditNames, fundDebts, type FundPayment } from "./fund-debts";
import type { Contribution, Credit, Severance, Statement } from "./periodic";

const num = (v: unknown) => (v == null ? null : Number(v));
const str = (v: unknown) => (v == null ? "" : String(v));
type Row = Record<string, unknown>;
const lines = (v: unknown) => ((v ?? []) as Row[]).slice().sort((a, b) => Number(a.position) - Number(b.position));

/** Cortes del fondo de empleados, del más reciente al más antiguo. */
export async function getFund(supabase: SupabaseClient) {
  const r = await supabase.from("fund_statements").select("id, month, updated_at, fund_contributions(*), fund_credits(*)").order("month", { ascending: false });
  const missing = isMissing(r.error?.code);
  const statements: Statement[] = ((r.data ?? []) as Row[]).map((s) => ({
    id: str(s.id),
    month: str(s.month),
    saved_at: str(s.updated_at),
    contributions: lines(s.fund_contributions).map((c): Contribution => ({
      id: str(c.id), obligation: str(c.obligation), description: str(c.description), monthly_payment: num(c.monthly_payment), balance: Number(c.balance),
      pending_payment: num(c.pending_payment), due_date: str(c.due_date), next_due_amount: num(c.next_due_amount), withdrawal_quota: num(c.withdrawal_quota),
    })),
    credits: lines(s.fund_credits).map((c): Credit => ({
      id: str(c.id), obligation: str(c.obligation), description: str(c.description), loan_date: str(c.loan_date), initial_amount: num(c.initial_amount),
      payoff_balance: Number(c.payoff_balance), overdue_amount: num(c.overdue_amount), due_date: str(c.due_date),
      installments_left: num(c.installments_left), periodicity: str(c.periodicity), rate_namv: num(c.rate_namv),
    })),
  }));
  return { statements, missing, error: missing ? null : r.error };
}

/** Créditos del fondo como deudas, con los pagos asignados por obligación. */
export async function getFundDebts(supabase: SupabaseClient, timeZone: string) {
  const [fund, paid] = await Promise.all([
    getFund(supabase),
    supabase.from("transactions").select("id, fund_obligation, amount, occurred_on, created_at").not("fund_obligation", "is", null),
  ]);
  // Sin la migración de pagos los créditos se ven igual, pero todavía no se les pueden asignar pagos.
  const missing = paid.error?.code === "42703";
  const payments: FundPayment[] = (paid.data ?? []).map((p) => ({
    id: str(p.id), obligation: str(p.fund_obligation), amount: Number(p.amount), occurred_on: str(p.occurred_on), created_at: str(p.created_at),
  }));
  return {
    debts: fundDebts(fund.statements, payments, timeZone),
    names: creditNames(fund.statements),
    payments, missing, error: fund.error ?? (missing ? null : paid.error),
  };
}

/** Saldos de cesantías, del más reciente al más antiguo. */
export async function getSeverance(supabase: SupabaseClient) {
  const r = await supabase.from("severance_balances").select("id, as_of, entity_code, entity_name, balance_uvr, balance_cop")
    .order("as_of", { ascending: false }).order("created_at");
  const missing = isMissing(r.error?.code);
  const rows = (r.data ?? []).map((s) => ({ ...s, balance_uvr: num(s.balance_uvr), balance_cop: Number(s.balance_cop) })) as Severance[];
  return { rows, missing, error: missing ? null : r.error };
}

/** Última actualización de cada sección, para avisar en la vista diaria. null si no se pudo consultar. */
export async function getLastUpdates(supabase: SupabaseClient) {
  const [fund, severance] = await Promise.all([
    supabase.from("fund_statements").select("month").order("month", { ascending: false }).limit(1),
    supabase.from("severance_balances").select("as_of").order("as_of", { ascending: false }).limit(1),
  ]);
  if (fund.error || severance.error) return null;
  return { fund: (fund.data[0]?.month ?? null) as string | null, severance: (severance.data[0]?.as_of ?? null) as string | null };
}
