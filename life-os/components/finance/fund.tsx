"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HandCoins, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ProgressBar } from "@/components/goals/goal-parts";
import { formatDay, formatMoney, formatNumber } from "@/lib/format";
import { creditsTotal, lineKey, savingsTotal, type Statement } from "@/lib/finance/periodic";
import { deleteStatement } from "@/lib/finance/periodic-actions";
import { cn } from "@/lib/utils";
import { FundDialog } from "./fund-dialog";
import { Change } from "./periodic-shared";

const monthName = (m: string) => formatDay(m, "MMMM yyyy");
const day = (d: string) => (d ? formatDay(d) : "—");

type Col<T> = { label: string; value: (l: T) => React.ReactNode; text?: boolean };

/** Tabla en pantallas grandes; una ficha por obligación en el celular. */
function Lines<T extends { id: string; obligation: string; description: string }>({ rows, cols, extra }: { rows: T[]; cols: Col<T>[]; extra?: (l: T) => React.ReactNode }) {
  return (
    <>
      <div className="hidden overflow-x-auto xl:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="align-bottom text-[11px] text-muted">
              <th className="py-1 pr-3 text-left font-normal">Obligation</th>
              <th className="py-1 pr-3 text-left font-normal">Description</th>
              {cols.map((c) => <th key={c.label} className={cn("py-1 pl-3 font-normal", c.text ? "text-left" : "text-right")}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map((l) => (
              <tr key={l.id} className="border-t border-border/60">
                <td className="whitespace-nowrap py-2 pr-3">{l.obligation || "—"}</td>
                <td className="min-w-36 py-2 pr-3"><span className="break-words">{l.description}</span>{extra?.(l)}</td>
                {cols.map((c) => <td key={c.label} className={cn("whitespace-nowrap py-2 pl-3", c.text ? "text-left" : "text-right")}>{c.value(l)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-3 xl:hidden">
        {rows.map((l) => (
          <li key={l.id} className="rounded-md border border-border p-3">
            <p className="break-words text-sm font-medium">{l.description}</p>
            {l.obligation && <p className="text-[11px] text-muted">{l.obligation}</p>}
            {extra?.(l)}
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
              {cols.map((c) => (
                <div key={c.label} className="min-w-0"><dt className="text-[11px] text-muted">{c.label}</dt><dd className="text-sm tabular-nums">{c.value(l)}</dd></div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}

const owed = (v: number | null) => <span className={v ? "font-medium text-warning" : undefined}>{formatMoney(v)}</span>;

export function LogMonthButton({ statements, today }: { statements: Statement[]; today: string }) {
  const [open, setOpen] = useState(false);
  const currentLogged = statements.some((s) => s.month === today.slice(0, 7) + "-01");
  return (
    <>
      <Button variant={currentLogged ? "secondary" : "default"} onClick={() => setOpen(true)}><Plus /> {currentLogged ? "Log another month" : "Log month"}</Button>
      {open && <FundDialog onClose={() => setOpen(false)} latest={statements[0]} logged={statements.map((s) => s.month)} today={today} />}
    </>
  );
}

export function FundView({ statements, selected, previous, today }: { statements: Statement[]; selected?: Statement; previous?: Statement; today: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);

  if (!selected)
    return (
      <Card>
        <CardContent>
          <EmptyState icon={HandCoins} title="Nothing logged yet"
            description="Log your contributions and credits once. Every following month starts from those values, so you only change what moved."
            action={<LogMonthButton statements={statements} today={today} />} />
        </CardContent>
      </Card>
    );

  const before = new Map(previous?.contributions.map((c) => [lineKey(c), c.balance]));
  const creditsBefore = new Map(previous?.credits.map((c) => [lineKey(c), c.payoff_balance]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-sm font-medium">{monthName(selected.month)}</h2>
        <Button size="sm" variant="secondary" onClick={() => setEditing(true)}><Pencil /> Edit</Button>
        <ConfirmDialog
          trigger={<Button size="sm" variant="ghost"><Trash2 /> Delete</Button>}
          title={`Delete ${monthName(selected.month)}?`} description="It removes the contributions and credits logged for that month. This can't be undone."
          onConfirm={async () => {
            const r = await deleteStatement(selected.id);
            if (!r.ok) return void toast.error(r.error);
            toast.success("Month deleted");
            router.push("/finances/fund");
          }}
        />
      </div>

      <Card>
        <CardHeader><div><CardTitle>Contributions</CardTitle><CardDescription>What you have saved in the fund.</CardDescription></div></CardHeader>
        <CardContent>
          {selected.contributions.length ? (
            <Lines rows={selected.contributions} cols={[
              { label: "Monthly payment", value: (c) => formatMoney(c.monthly_payment) },
              { label: "Balance at cut-off", value: (c) => {
                const b = before.get(lineKey(c));
                return <><span className="font-medium">{formatMoney(c.balance)}</span>{b != null && <span className="block text-[11px]"><Change value={c.balance - b} goodUp /></span>}</>;
              } },
              { label: "Pending payment", value: (c) => owed(c.pending_payment) },
              { label: "Due date", value: (c) => day(c.due_date) },
              { label: "Next due amount", value: (c) => formatMoney(c.next_due_amount) },
              { label: "Withdrawal limit", value: (c) => formatMoney(c.withdrawal_quota) },
            ]} />
          ) : <p className="text-xs text-muted">No contributions this month.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div><CardTitle>Current credits</CardTitle><CardDescription>What you still owe the fund.</CardDescription></div></CardHeader>
        <CardContent>
          {selected.credits.length ? (
            <Lines rows={selected.credits}
              extra={(c) => {
                if (!c.initial_amount) return null;
                const pct = Math.max(0, Math.min(100, Math.round((1 - c.payoff_balance / c.initial_amount) * 100)));
                return <div className="mt-1.5 max-w-48 space-y-1"><ProgressBar value={pct} label={`Paid of ${c.description}`} /><p className="text-[11px] text-muted">{pct}% paid</p></div>;
              }}
              cols={[
                { label: "Loan date", value: (c) => day(c.loan_date) },
                { label: "Initial amount", value: (c) => formatMoney(c.initial_amount) },
                { label: "Payoff balance", value: (c) => {
                  const b = creditsBefore.get(lineKey(c));
                  return <><span className="font-medium">{formatMoney(c.payoff_balance)}</span>{b != null && <span className="block text-[11px]"><Change value={c.payoff_balance - b} goodUp={false} /></span>}</>;
                } },
                { label: "To get up to date", value: (c) => owed(c.overdue_amount) },
                { label: "Due date", value: (c) => day(c.due_date) },
                { label: "Inst. left", value: (c) => c.installments_left ?? "—" },
                { label: "Frequency", value: (c) => c.periodicity || "—", text: true },
                { label: "N.A.M.V.", value: (c) => (c.rate_namv == null ? "—" : `${formatNumber(c.rate_namv, 4)}%`) },
              ]} />
          ) : <p className="text-xs text-muted">No credits this month.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div><CardTitle>History</CardTitle><CardDescription>Open a month to see or edit it.</CardDescription></div></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm sm:min-w-[26rem]">
            <thead>
              <tr className="text-right text-[11px] text-muted">
                <th className="py-1 text-left font-normal">Month</th><th className="py-1 font-normal">Savings</th><th className="hidden py-1 font-normal sm:table-cell">Change</th>
                <th className="py-1 font-normal">Credits</th><th className="hidden py-1 font-normal sm:table-cell">Change</th>
              </tr>
            </thead>
            <tbody className="text-right tabular-nums">
              {statements.map((s, i) => {
                const p = statements[i + 1];
                const savings = <Change value={p ? savingsTotal(s) - savingsTotal(p) : null} goodUp />;
                const credits = <Change value={p ? creditsTotal(s) - creditsTotal(p) : null} goodUp={false} />;
                return (
                  <tr key={s.id} className={cn("border-t border-border/60", s.id === selected.id && "bg-accent-soft")}>
                    <td className="whitespace-nowrap py-2 text-left">
                      <Link href={i === 0 ? "/finances/fund" : `/finances/fund?month=${s.month.slice(0, 7)}`} aria-current={s.id === selected.id ? "true" : undefined}
                        className="underline-offset-4 hover:underline">{formatDay(s.month, "MMM yyyy")}</Link>
                    </td>
                    <td className="py-2 pl-3">{formatMoney(savingsTotal(s))}<span className="block text-[11px] sm:hidden">{savings}</span></td>
                    <td className="hidden py-2 pl-3 text-xs sm:table-cell">{savings}</td>
                    <td className="py-2 pl-3">{formatMoney(creditsTotal(s))}<span className="block text-[11px] sm:hidden">{credits}</span></td>
                    <td className="hidden py-2 pl-3 text-xs sm:table-cell">{credits}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {editing && <FundDialog onClose={() => setEditing(false)} statement={selected} logged={statements.map((s) => s.month)} today={today} />}
    </div>
  );
}
