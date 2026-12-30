import { formatDay, monthRange, todayISO } from "@/lib/format";
import type { Statement } from "./periodic";

// Créditos del fondo de empleados vistos como deudas. La llave es la obligación: las
// descripciones se pueden repetir y el id de cada crédito cambia en cada corte.

export interface FundPayment { id: string; obligation: string; amount: number; occurred_on: string; created_at: string }
export interface FundCreditRef { obligation: string; description: string; balance: number }
export interface FundDebt extends FundCreditRef {
  id: string; month: string; initial: number | null;
  /** Saldo del último corte y pagos registrados después de él. `balance` es la diferencia. */
  statementBalance: number; paidSince: number;
  payments: number; lastPayment: string | null;
}

export const obligationKey = (s: string) => s.trim().toLowerCase();
export const creditLabel = (c: { obligation: string; description: string }) => [c.obligation, c.description].filter(Boolean).join(" · ");

/**
 * ¿El pago es posterior al saldo del corte? El corte vale hasta el fin de su mes, o hasta el
 * momento en que lo guardaste si fue antes. Un pago del mismo día cuenta si se registró después.
 */
function afterStatement(p: FundPayment, s: Statement, timeZone: string) {
  const savedOn = todayISO(timeZone, new Date(s.saved_at));
  const { end } = monthRange(s.month);
  if (savedOn > end) return p.occurred_on > end;
  return p.occurred_on > savedOn || (p.occurred_on === savedOn && Date.parse(p.created_at) > Date.parse(s.saved_at));
}

/** Los créditos del corte más reciente (llegan del más reciente al más antiguo). */
export function fundDebts(statements: Statement[], payments: FundPayment[], timeZone: string): FundDebt[] {
  const latest = statements[0];
  if (!latest) return [];
  const seen = new Set<string>();
  return latest.credits.map((c) => {
    const key = obligationKey(c.obligation);
    // Si un corte antiguo repite la obligación, los pagos se cuentan una sola vez.
    const mine = key && !seen.has(key) ? payments.filter((p) => obligationKey(p.obligation) === key) : [];
    seen.add(key);
    const paidSince = mine.filter((p) => afterStatement(p, latest, timeZone)).reduce((a, p) => a + p.amount, 0);
    return {
      id: c.id, obligation: c.obligation.trim(), description: c.description, month: latest.month, initial: c.initial_amount || null,
      statementBalance: c.payoff_balance, paidSince, balance: Math.max(0, c.payoff_balance - paidSince),
      payments: mine.length, lastPayment: mine.reduce<string | null>((a, p) => (!a || p.occurred_on > a ? p.occurred_on : a), null),
    };
  });
}

/** Descripción más reciente de cada obligación, incluidos los créditos que ya no están en el último corte. */
export function creditNames(statements: Statement[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of statements) for (const c of s.credits) {
    const k = obligationKey(c.obligation);
    if (k) out[k] ??= c.description;
  }
  return out;
}

export const statementName = (month: string) => formatDay(month, "MMMM yyyy");
