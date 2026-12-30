"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Label, FieldError } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import { useResetOnOpen } from "@/lib/use-reset-on-open";
import { PAYMENT_METHODS, TX_TYPES, txSchema, type TxInput } from "@/lib/finance/schema";
import { deleteTransaction, saveTransaction } from "@/lib/finance/actions";
import { deleteExpected, saveExpected } from "@/lib/finance/expected-actions";
import { formatDay } from "@/lib/format";
import { txKey, type DictionaryEntry } from "@/lib/finance/dictionary";
import { creditLabel, obligationKey, type FundCreditRef } from "@/lib/finance/fund-debts";
import { formatMoney } from "@/lib/format";
import type { Category, Liability, SavingsGoal, Tx } from "@/lib/finance/queries";
import { MoneyInput } from "./money-input";

export interface TxRefs {
  categories: Category[];
  savings: Pick<SavingsGoal, "id" | "name">[];
  liabilities: Pick<Liability, "id" | "name">[];
  dictionary: DictionaryEntry[];
  /** Créditos vigentes del fondo que tienen obligación (la llave con la que se asignan los pagos). */
  credits: FundCreditRef[];
  /** Descripción por obligación, también de los créditos que ya no están vigentes. */
  creditNames: Record<string, string>;
}

/** Mes y año de una expectativa. El valor es el primer día del mes ("YYYY-MM-01"). */
function MonthYear({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [year, month] = value.split("-");
  const now = new Date().getFullYear();
  const years = [...new Set([...Array.from({ length: 9 }, (_, i) => now - 3 + i), Number(year)])].sort((a, b) => a - b);
  return (
    <div className="grid grid-cols-[1fr_5.5rem] gap-2">
      <Select id="tx-date" aria-label="Month" value={month} onChange={(e) => onChange(`${year}-${e.target.value}-01`)}>
        {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")).map((m) => <option key={m} value={m}>{formatDay(`2000-${m}-01`, "MMMM")}</option>)}
      </Select>
      <Select aria-label="Year" value={year} onChange={(e) => onChange(`${e.target.value}-${month}-01`)}>
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </Select>
    </div>
  );
}

/** `expected`: guarda una expectativa del mes en vez de un movimiento; `today` es entonces el mes propuesto. */
export function TxDialog({
  open, onOpenChange, tx, preset, today, refs, expected = false,
}: { open: boolean; onOpenChange: (o: boolean) => void; tx?: Tx; preset?: Partial<TxInput>; today: string; refs: TxRefs; expected?: boolean }) {
  const noun = expected ? "expectation" : "transaction";
  const { register, handleSubmit, control, formState, watch, setValue, getValues, reset } = useForm<TxInput>({
    resolver: zodResolver(txSchema),
    values: tx
      ? {
          type: tx.type, description: tx.description, amount: tx.amount, occurred_on: tx.occurred_on,
          category_id: tx.category_id ?? "", payment_method: tx.payment_method ?? "", notes: tx.notes ?? "",
          savings_goal_id: tx.savings_goal_id ?? "", liability_id: tx.liability_id ?? "", fund_obligation: tx.fund_obligation ?? "",
        }
      : {
          type: "expense", description: "", amount: undefined as unknown as number, occurred_on: today, category_id: "",
          payment_method: "", notes: "", savings_goal_id: "", liability_id: "", fund_obligation: "", ...preset,
        },
  });
  useResetOnOpen(open, () => reset());
  const type = watch("type");
  const description = watch("description");
  const picked = refs.dictionary.find((d) => d.type === type && d.description === description)?.id ?? "";
  const cats = refs.categories.filter((c) => c.kind === (type === "income" ? "income" : "expense"));

  const obligation = watch("fund_obligation") ?? "";
  const liability = watch("liability_id") ?? "";
  const credit = refs.credits.find((c) => obligationKey(c.obligation) === obligationKey(obligation));
  // Un movimiento antiguo puede pagar un crédito que ya no está en el último corte: se conserva como opción.
  const credits: { obligation: string; description: string }[] = obligation && !credit
    ? [...refs.credits, { obligation, description: refs.creditNames[obligationKey(obligation)] ?? "" }] : refs.credits;
  const setDebt = (v: string) => {
    setValue("liability_id", v.startsWith("debt:") ? v.slice(5) : "", { shouldDirty: true });
    setValue("fund_obligation", v.startsWith("fund:") ? credits.find((c) => obligationKey(c.obligation) === v.slice(5))?.obligation ?? "" : "", { shouldDirty: true });
  };

  const fill = (e: DictionaryEntry) => {
    setValue("type", e.type, { shouldDirty: true });
    setValue("description", e.description, { shouldDirty: true, shouldValidate: true });
    setValue("category_id", e.category_id ?? "");
    setValue("payment_method", e.payment_method ?? "");
  };
  /** Al escribir una descripción guardada, completa solo los campos que sigan vacíos. */
  const fillEmpty = () => {
    const v = getValues();
    const e = !tx && refs.dictionary.find((d) => d.type === v.type && txKey(d.description) === txKey(v.description));
    if (!e) return;
    if (!v.category_id && e.category_id) setValue("category_id", e.category_id);
    if (!v.payment_method && e.payment_method) setValue("payment_method", e.payment_method);
  };

  const onSubmit = handleSubmit(async (v) => {
    const r = await (expected ? saveExpected : saveTransaction)(v, tx?.id);
    if (!r.ok) return void toast.error(r.error);
    toast.success(`${expected ? "Expectation" : "Transaction"} ${tx ? "updated" : "saved"}`);
    onOpenChange(false);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tx ? "Edit" : "New"} {noun}</DialogTitle>
          <DialogDescription>
            {tx?.imported ? "Imported from Segundo Cerebro. The original record isn't changed." : expected ? "What you expect for the month, in Colombian pesos (COP)." : "Amounts in Colombian pesos (COP)."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {!tx && !preset && refs.dictionary.length > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="tx-dic">Fill from dictionary</Label>
              <Select id="tx-dic" value={picked} onChange={(ev) => {
                const e = refs.dictionary.find((d) => d.id === ev.target.value);
                if (e) fill(e);
              }}>
                <option value="">Choose a saved transaction</option>
                {(["income", "expense"] as const).map((k) => {
                  const list = refs.dictionary.filter((d) => d.type === k);
                  return list.length > 0 && (
                    <optgroup key={k} label={TX_TYPES[k]}>{list.map((d) => <option key={d.id} value={d.id}>{d.description}</option>)}</optgroup>
                  );
                })}
              </Select>
            </div>
          )}
          <div className="grid grid-cols-3 gap-1 rounded-md border border-border p-0.5" role="radiogroup" aria-label="Transaction type">
            {(Object.keys(TX_TYPES) as (keyof typeof TX_TYPES)[]).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={type === k}
                onClick={() => {
                  setValue("type", k, { shouldDirty: true });
                  setValue("category_id", "");
                }}
                className={cn("rounded px-2 py-1.5 text-xs", type === k ? "bg-accent-soft text-foreground" : "text-muted hover:text-foreground")}
              >
                {TX_TYPES[k]}
              </button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="tx-amount">Amount</Label>
              <Controller control={control} name="amount"
                render={({ field }) => <MoneyInput id="tx-amount" value={field.value} onChange={(v) => field.onChange(v)} invalid={!!formState.errors.amount} />} />
              <FieldError message={formState.errors.amount?.message} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tx-date">{expected ? "Month and year" : "Date"}</Label>
              {expected
                ? <Controller control={control} name="occurred_on" render={({ field }) => <MonthYear value={field.value} onChange={field.onChange} />} />
                : <Input id="tx-date" type="date" {...register("occurred_on")} />}
              <FieldError message={formState.errors.occurred_on?.message} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tx-desc">Description</Label>
            <Input id="tx-desc" maxLength={200} placeholder={type === "income" ? "E.g. November salary" : type === "transfer" ? "E.g. This month's savings" : "E.g. Groceries"}
              aria-invalid={!!formState.errors.description} {...register("description", { onBlur: fillEmpty })} />
            <FieldError message={formState.errors.description?.message} />
          </div>
          {type === "transfer" ? (
            <div className="space-y-1.5">
              <Label htmlFor="tx-saving">Savings goal</Label>
              <Select id="tx-saving" {...register("savings_goal_id")}>
                <option value="">Choose one</option>
                {refs.savings.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
              <FieldError message={formState.errors.savings_goal_id?.message ?? (refs.savings.length ? undefined : "Create a savings goal first.")} />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tx-cat">Category</Label>
                <Select id="tx-cat" value={watch("category_id") ?? ""} onChange={(e) => setValue("category_id", e.target.value, { shouldDirty: true })}>
                  <option value="">Uncategorized</option>
                  {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tx-pay">Payment method (optional)</Label>
                <Input id="tx-pay" list="tx-pay-list" maxLength={60} {...register("payment_method")} />
                <datalist id="tx-pay-list">{PAYMENT_METHODS.map((m) => <option key={m} value={m} />)}</datalist>
              </div>
            </div>
          )}
          {type === "expense" && (refs.liabilities.length > 0 || credits.length > 0) && (
            <div className="space-y-1.5">
              <Label htmlFor="tx-liab">Is it a debt payment? (optional)</Label>
              <Select id="tx-liab" value={obligation ? `fund:${obligationKey(obligation)}` : liability ? `debt:${liability}` : ""} onChange={(e) => setDebt(e.target.value)}>
                <option value="">No</option>
                {credits.length > 0 && (
                  <optgroup label="Employee fund (by obligation)">
                    {credits.map((c) => <option key={c.obligation} value={`fund:${obligationKey(c.obligation)}`}>{creditLabel(c)}</option>)}
                  </optgroup>
                )}
                {refs.liabilities.length > 0 && (
                  <optgroup label="Other debts">{refs.liabilities.map((l) => <option key={l.id} value={`debt:${l.id}`}>{l.name}</option>)}</optgroup>
                )}
              </Select>
              {obligation && (
                <p className="text-[11px] text-muted">
                  Obligation <span className="font-medium text-foreground">{obligation}</span>
                  {credit ? ` · balance ${formatMoney(credit.balance)}` : " · not in the latest employee fund month"}
                </p>
              )}
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="tx-notes">Notes (optional)</Label>
            <Textarea id="tx-notes" rows={2} {...register("notes")} />
          </div>
          <DialogFooter className="sm:justify-between">
            {tx ? (
              <ConfirmDialog
                trigger={<Button type="button" variant="ghost"><Trash2 /> Delete</Button>}
                title={`Delete this ${noun}?`}
                description={tx.imported
                  ? "It will be deleted from LIFE OS. The original record stays in Segundo Cerebro: if you import again from Settings, it will reappear."
                  : "This can't be undone."}
                onConfirm={async () => {
                  const r = await (expected ? deleteExpected : deleteTransaction)(tx.id);
                  if (!r.ok) return void toast.error(r.error);
                  toast.success(`${expected ? "Expectation" : "Transaction"} deleted`);
                  setTimeout(() => onOpenChange(false), 0);
                }}
              />
            ) : <span />}
            <Button type="submit" disabled={formState.isSubmitting}>{formState.isSubmitting ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function NewTxButton({
  today, refs, preset, expected, label = expected ? "New expectation" : "New transaction", variant = "default", size = "default",
}: { today: string; refs: TxRefs; expected?: boolean; preset?: Partial<TxInput>; label?: string; variant?: "default" | "secondary" | "ghost"; size?: "default" | "sm" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}><Plus /> {label}</Button>
      <TxDialog open={open} onOpenChange={setOpen} preset={preset} today={today} refs={refs} expected={expected} />
    </>
  );
}
