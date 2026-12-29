"use client";

import { useState } from "react";
import { Controller, useFieldArray, useForm, type Control, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Label, FieldError } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MoneyInput } from "@/components/finance/money-input";
import { addMonths } from "@/lib/dates";
import { formatDay } from "@/lib/format";
import { statementSchema, suggestedMonth, type ContributionInput, type CreditInput, type Statement, type StatementInput } from "@/lib/finance/periodic";
import { saveStatement } from "@/lib/finance/periodic-actions";
import { cn } from "@/lib/utils";

type LineField = { name: string; label: string; kind: "text" | "money" | "number" | "date"; placeholder?: string; step?: string };

// "fixed" casi no cambia de un mes a otro: en las líneas que ya existían queda plegado.
const CONTRIBUTION: { fixed: LineField[]; monthly: LineField[] } = {
  fixed: [
    { name: "obligation", label: "Obligation", kind: "text" },
    { name: "description", label: "Description", kind: "text", placeholder: "E.g. Aportes sociales" },
    { name: "monthly_payment", label: "Monthly payment", kind: "money" },
  ],
  monthly: [
    { name: "balance", label: "Balance at cut-off", kind: "money" },
    { name: "pending_payment", label: "Pending payment", kind: "money" },
    { name: "due_date", label: "Due date", kind: "date" },
    { name: "next_due_amount", label: "Next due amount", kind: "money" },
    { name: "withdrawal_quota", label: "Savings withdrawal limit", kind: "money" },
  ],
};
const CREDIT: { fixed: LineField[]; monthly: LineField[] } = {
  fixed: [
    { name: "obligation", label: "Obligation", kind: "text" },
    { name: "description", label: "Description", kind: "text", placeholder: "E.g. Libre inversión" },
    { name: "loan_date", label: "Loan date", kind: "date" },
    { name: "initial_amount", label: "Initial amount", kind: "money" },
    { name: "periodicity", label: "Frequency", kind: "text", placeholder: "E.g. Mensual" },
    { name: "rate_namv", label: "N.A.M.V. rate (%)", kind: "number", step: "0.01" },
  ],
  monthly: [
    { name: "payoff_balance", label: "Total payoff balance", kind: "money" },
    { name: "overdue_amount", label: "Amount to get up to date", kind: "money" },
    { name: "due_date", label: "Due date", kind: "date" },
    { name: "installments_left", label: "Installments left", kind: "number", step: "1" },
  ],
};

const emptyContribution = (): ContributionInput => ({ obligation: "", description: "", monthly_payment: null, balance: null, pending_payment: null, due_date: "", next_due_amount: null, withdrawal_quota: null });
const emptyCredit = (): CreditInput => ({ obligation: "", description: "", loan_date: "", initial_amount: null, payoff_balance: null, overdue_amount: null, due_date: "", installments_left: null, periodicity: "", rate_namv: null });

type LineErrors = Record<string, { message?: string } | undefined> | undefined;

function Line({ control, path, def, errors, title, known, onRemove }: {
  control: Control<StatementInput>; path: string; def: typeof CREDIT; errors: LineErrors; title: string; known: boolean; onRemove: () => void;
}) {
  const [expanded, setExpanded] = useState(!known);
  const showFixed = expanded || def.fixed.some((f) => errors?.[f.name]);
  const shown = showFixed ? [...def.fixed, ...def.monthly] : def.monthly;
  return (
    <li className="rounded-md border border-border p-3">
      <div className="mb-2 flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-sm font-medium">{title}</p>
        {known && (
          <Button type="button" size="sm" variant="ghost" aria-expanded={showFixed} onClick={() => setExpanded(!expanded)}>
            Details <ChevronDown className={cn("transition-transform", showFixed && "rotate-180")} />
          </Button>
        )}
        <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={`Remove ${title}`} onClick={onRemove}><Trash2 /></Button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {shown.map((f) => {
          const id = `${path}.${f.name}`;
          const err = errors?.[f.name]?.message;
          return (
            <div key={f.name} className={cn("min-w-0 space-y-1", f.name === "description" && "col-span-2")}>
              <Label htmlFor={id}>{f.label}</Label>
              <Controller control={control} name={id as "month"}
                render={({ field }) => {
                  const value = field.value as unknown as string | number | null;
                  return f.kind === "money" ? (
                    <MoneyInput id={id} value={value as number | null} onChange={field.onChange} invalid={!!err} />
                  ) : f.kind === "number" ? (
                    <Input id={id} type="number" inputMode="decimal" min={0} step={f.step} aria-invalid={!!err}
                      value={value == null ? "" : String(value)} onChange={(e) => field.onChange(e.target.value === "" ? null : Number(e.target.value))} />
                  ) : (
                    <Input id={id} type={f.kind} placeholder={f.placeholder} autoComplete="off" aria-invalid={!!err} value={value ?? ""} onChange={field.onChange} />
                  );
                }} />
              <FieldError message={err} />
            </div>
          );
        })}
      </div>
    </li>
  );
}

/** Se monta al abrirse, así que siempre empieza con los valores del corte que copia o edita. */
export function FundDialog({ onClose, statement, latest, logged, today }: {
  onClose: () => void; statement?: Statement; latest?: Statement; logged: string[]; today: string;
}) {
  const source = statement ?? latest;
  const current = today.slice(0, 7) + "-01";
  const months = Array.from({ length: 36 }, (_, i) => addMonths(current, -i)).filter((m) => !logged.includes(m));
  if (statement) months.push(statement.month);
  months.sort().reverse();

  const { control, register, handleSubmit, formState, watch } = useForm<StatementInput>({
    resolver: zodResolver(statementSchema) as unknown as Resolver<StatementInput>,
    defaultValues: {
      month: statement?.month ?? suggestedMonth(logged, today) ?? months[0] ?? current,
      contributions: source ? source.contributions.map(({ id: _, ...c }) => c) : [emptyContribution()],
      credits: source ? source.credits.map(({ id: _, ...c }) => c) : [emptyCredit()],
    },
  });
  const contributions = useFieldArray({ control, name: "contributions" });
  const credits = useFieldArray({ control, name: "credits" });
  // Las líneas que vienen de un corte anterior muestran primero lo que cambia cada mes.
  const [known] = useState(() => new Set(source ? [...contributions.fields, ...credits.fields].map((f) => f.id) : []));
  const errors = formState.errors as unknown as { month?: { message?: string }; contributions?: LineErrors[]; credits?: LineErrors[] };

  const onSubmit = handleSubmit(
    async (v) => {
      const r = await saveStatement(v, statement?.id);
      if (!r.ok) return void toast.error(r.error);
      toast.success(`${formatDay(v.month, "MMMM yyyy")} saved`);
      onClose();
    },
    () => void toast.error("Check the highlighted fields"),
  );

  const title = (kind: "contributions" | "credits", i: number) => {
    const l = watch(`${kind}.${i}`);
    return [l?.description, l?.obligation].filter(Boolean).join(" · ") || (kind === "credits" ? "New credit" : "New contribution");
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{statement ? `Edit ${formatDay(statement.month, "MMMM yyyy")}` : "Log month"}</DialogTitle>
          <DialogDescription>
            {statement || !latest
              ? "Copy the values as they appear in your employee fund. Only the description and the balance are required."
              : `Filled in with ${formatDay(latest.month, "MMMM yyyy")}. Change only what moved; remove a credit once it's paid off.`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-5" noValidate>
          <div className="max-w-56 space-y-1.5">
            <Label htmlFor="fund-month">Month</Label>
            <Select id="fund-month" {...register("month")}>
              {months.map((m) => <option key={m} value={m}>{formatDay(m, "MMMM yyyy")}</option>)}
            </Select>
            <FieldError message={errors.month?.message} />
          </div>

          <section className="space-y-2" aria-label="Contributions">
            <h3 className="text-sm font-semibold">Contributions</h3>
            <ul className="space-y-2">
              {contributions.fields.map((f, i) => (
                <Line key={f.id} control={control} path={`contributions.${i}`} def={CONTRIBUTION} errors={errors.contributions?.[i]}
                  title={title("contributions", i)} known={known.has(f.id)} onRemove={() => contributions.remove(i)} />
              ))}
            </ul>
            <Button type="button" size="sm" variant="secondary" onClick={() => contributions.append(emptyContribution())}><Plus /> Add contribution</Button>
          </section>

          <section className="space-y-2" aria-label="Current credits">
            <h3 className="text-sm font-semibold">Current credits</h3>
            <ul className="space-y-2">
              {credits.fields.map((f, i) => (
                <Line key={f.id} control={control} path={`credits.${i}`} def={CREDIT} errors={errors.credits?.[i]}
                  title={title("credits", i)} known={known.has(f.id)} onRemove={() => credits.remove(i)} />
              ))}
            </ul>
            <Button type="button" size="sm" variant="secondary" onClick={() => credits.append(emptyCredit())}><Plus /> Add credit</Button>
          </section>

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={formState.isSubmitting}>{formState.isSubmitting ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
