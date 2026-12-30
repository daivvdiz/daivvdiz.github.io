import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/goals/goal-parts";
import { formatDay, formatMoney } from "@/lib/format";
import { statementName, type FundDebt } from "@/lib/finance/fund-debts";
import { NewTxButton, type TxRefs } from "./tx-dialog";

/** Créditos del último corte del fondo. Se editan en Employee fund; aquí solo se les registran pagos. */
export function FundDebtsList({ debts, canPay, today, refs }: { debts: FundDebt[]; canPay: boolean; today: string; refs: TxRefs }) {
  if (!debts.length) return null;
  return (
    <section aria-label="Employee fund credits" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs text-muted">Employee fund · {statementName(debts[0].month)}</h3>
        <Button asChild size="sm" variant="ghost"><Link href="/finances/fund">Open fund</Link></Button>
      </div>
      <ul className="space-y-3">
        {debts.map((d) => {
          const pct = d.initial ? Math.max(0, Math.min(100, Math.round((1 - d.balance / d.initial) * 100))) : null;
          return (
            <li key={d.id} className="rounded-md border border-border p-3">
              <p className="break-words text-sm font-medium">{d.description}</p>
              <p className="text-[11px] text-muted">
                {d.obligation ? `Obligation ${d.obligation}` : "No obligation"} · {d.payments} {d.payments === 1 ? "payment" : "payments"}
                {d.lastPayment && ` · last on ${formatDay(d.lastPayment)}`}
              </p>
              <p className="mt-2 text-sm tabular-nums">
                Balance {formatMoney(d.balance)}
                {d.initial && <span className="text-xs text-muted"> · of {formatMoney(d.initial)} ({pct}% paid)</span>}
              </p>
              {pct != null && <div className="mt-1.5"><ProgressBar value={pct} label={`Paid toward ${d.description} ${d.obligation}`} /></div>}
              {d.paidSince > 0 && (
                <p className="mt-1.5 text-[11px] text-muted tabular-nums">
                  Estimated: {formatMoney(d.statementBalance)} in the fund − {formatMoney(d.paidSince)} paid since. The next month you log replaces it.
                </p>
              )}
              {!d.obligation ? (
                <p className="mt-2 text-[11px] text-muted">Add its obligation in Employee fund to log payments to it.</p>
              ) : canPay && (
                <div className="mt-3">
                  <NewTxButton today={today} refs={refs} size="sm" variant="secondary" label="Log payment"
                    preset={{ type: "expense", fund_obligation: d.obligation, description: `Payment ${d.description}` }} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
