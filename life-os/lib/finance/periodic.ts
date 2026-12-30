import { z } from "zod";
import { addMonths } from "@/lib/dates";

// Finanzas que no son diarias: fondo de empleados (mensual) y cesantías (anual).

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date");
const optDate = date.or(z.literal(""));
const text = (max: number) => z.string().trim().max(max, `Maximum ${max} characters`);
const required = (msg: string, max: number) => text(max).min(1, msg);
const amount = (msg: string) =>
  z.number({ invalid_type_error: msg, required_error: msg }).min(0, "Can't be negative").max(999_999_999_999, "Value too large");
const optAmount = amount("Enter a valid number").nullable();

export const contributionSchema = z.object({
  obligation: text(60),
  description: required("Enter the description", 160),
  monthly_payment: optAmount,
  balance: amount("Enter the balance"),
  pending_payment: optAmount,
  due_date: optDate,
  next_due_amount: optAmount,
  withdrawal_quota: optAmount,
});

export const creditSchema = z.object({
  obligation: text(60),
  description: required("Enter the description", 160),
  loan_date: optDate,
  initial_amount: optAmount,
  payoff_balance: amount("Enter the payoff balance"),
  overdue_amount: optAmount,
  due_date: optDate,
  installments_left: z.number({ invalid_type_error: "Enter a valid number" }).int("Must be a whole number").min(0, "Can't be negative").max(9999, "Value too large").nullable(),
  periodicity: text(40),
  rate_namv: z.number({ invalid_type_error: "Enter a valid number" }).min(0, "Can't be negative").max(100, "Maximum 100%").nullable(),
});

export const statementSchema = z
  .object({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/, "Invalid month"),
    contributions: z.array(contributionSchema).max(50, "Maximum 50 lines"),
    credits: z.array(creditSchema).max(50, "Maximum 50 lines"),
  })
  .refine((v) => v.contributions.length + v.credits.length > 0, { path: ["month"], message: "Add at least one contribution or credit" })
  // La obligación es la llave con la que se asignan los pagos: no se puede repetir entre créditos.
  .superRefine((v, ctx) => {
    const seen = new Set<string>();
    v.credits.forEach((c, i) => {
      const key = c.obligation.toLowerCase();
      if (key && seen.has(key)) ctx.addIssue({ code: "custom", path: ["credits", i, "obligation"], message: "Another credit already has this obligation" });
      seen.add(key);
    });
  });

// En el formulario los valores obligatorios empiezan vacíos (null) hasta que los escribes.
type Draft<T, K extends keyof T> = Omit<T, K> & { [P in K]: T[P] | null };
export type ContributionInput = Draft<z.infer<typeof contributionSchema>, "balance">;
export type CreditInput = Draft<z.infer<typeof creditSchema>, "payoff_balance">;
export interface StatementInput { month: string; contributions: ContributionInput[]; credits: CreditInput[] }

export type Contribution = z.infer<typeof contributionSchema> & { id: string };
export type Credit = z.infer<typeof creditSchema> & { id: string };
export interface Statement { id: string; month: string; saved_at: string; contributions: Contribution[]; credits: Credit[] }

export const savingsTotal = (s: Statement) => s.contributions.reduce((a, c) => a + c.balance, 0);
export const creditsTotal = (s: Statement) => s.credits.reduce((a, c) => a + c.payoff_balance, 0);

/** La misma obligación en dos cortes distintos. */
export const lineKey = (l: { obligation: string; description: string }) => (l.obligation || l.description).trim().toLowerCase();

export const severanceSchema = z.object({
  as_of: date,
  entity_code: required("Enter the entity code", 40),
  entity_name: required("Enter the entity name", 160),
  balance_uvr: optAmount,
  balance_cop: amount("Enter the balance in pesos"),
});
export type SeveranceInput = Draft<z.infer<typeof severanceSchema>, "balance_cop">;
export type Severance = z.infer<typeof severanceSchema> & { id: string };

/** El saldo más reciente de cada entidad dentro del último año registrado (llegan del más reciente al más antiguo). */
export function currentSeverance(rows: Severance[]) {
  const year = rows[0]?.as_of.slice(0, 4);
  const seen = new Set<string>();
  return rows.filter((r) => r.as_of.slice(0, 4) === year && !seen.has(r.entity_code) && !!seen.add(r.entity_code));
}

// ---------------------------------------------------------------- Cuándo toca actualizar

const monthOf = (iso: string) => iso.slice(0, 7) + "-01";

/** El fondo está pendiente cuando ya terminó un mes y no hay un corte de ese mes o posterior. */
export function fundDue(latestMonth: string | null, today: string) {
  return !latestMonth || latestMonth < addMonths(monthOf(today), -1);
}

/** Mes sugerido al registrar: el anterior durante los primeros 10 días si falta; si no, el actual. */
export function suggestedMonth(logged: string[], today: string) {
  const current = monthOf(today);
  const previous = addMonths(current, -1);
  const order = Number(today.slice(8, 10)) <= 10 ? [previous, current] : [current, previous];
  return order.find((m) => !logged.includes(m)) ?? null;
}

/** Las cesantías se actualizan a finales de febrero: desde el 20 se pide el saldo de ese año. */
export function severanceDue(latest: string | null, today: string) {
  const year = Number(today.slice(0, 4));
  const expected = today >= `${year}-02-20` ? year : year - 1;
  return !latest || latest < `${expected}-02-01`;
}

/** Año del próximo febrero en que toca actualizar. */
export function nextSeveranceYear(latest: string | null, today: string) {
  const year = Number(today.slice(0, 4));
  if (severanceDue(latest, today)) return today >= `${year}-02-20` ? year : year - 1;
  return latest! >= `${year}-02-01` ? year + 1 : year;
}
