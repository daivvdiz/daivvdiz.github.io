"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { LineChart as ChartIcon, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDay, formatMoney } from "@/lib/format";
import { versus } from "@/lib/finance/versus";
import { tooltipStyle } from "@/components/mental/charts";

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/**
 * Gastos por categoría como lista de barras: nombre, valor y porcentaje siempre visibles.
 * Con `compare`, la línea vertical marca lo esperado en cada categoría.
 */
export function CategoryBars({ rows, compare = false }: { rows: { name: string; amount: number; n: number; expected: number }[]; compare?: boolean }) {
  const total = rows.reduce((a, r) => a + r.amount, 0);
  const max = Math.max(...rows.map((r) => Math.max(r.amount, compare ? r.expected : 0)), 1);
  if (!rows.length) return <p className="py-4 text-sm text-muted">No expenses logged this month.</p>;
  return (
    <div className="space-y-3">
      {compare && (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted" aria-hidden>
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-4 rounded-full" style={{ background: "var(--series-1)" }} /> Actual</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3.5 w-0.5 bg-foreground" /> Expected</span>
        </p>
      )}
      <ul className="space-y-2.5">
        {rows.map((r) => (
          <li key={r.name}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
              <span className="min-w-0 break-words">{r.name}</span>
              <span className="shrink-0 tabular-nums">
                {formatMoney(r.amount)} <span className="text-xs text-muted">· {total ? Math.round((r.amount / total) * 100) : 0}% · {r.n} {r.n === 1 ? "transaction" : "transactions"}</span>
              </span>
            </div>
            <div className="relative mt-1 h-2 rounded-full bg-surface" aria-hidden>
              <div className="h-full rounded-full" style={{ width: `${(r.amount / max) * 100}%`, background: "var(--series-1)" }} />
              {compare && r.expected > 0 && (
                <div className="absolute -inset-y-1 w-0.5 bg-foreground ring-2 ring-card" style={{ left: `calc(${(r.expected / max) * 100}% - 2px)` }} />
              )}
            </div>
            {compare && (
              <p className="mt-1.5 text-[11px] text-muted tabular-nums">
                {r.expected > 0 ? `Expected ${formatMoney(r.expected)} · ${versus(r.amount, r.expected)}` : "Not expected"}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

const BARS = [
  { key: "income", name: "Income", color: "var(--series-1)" },
  { key: "expense", name: "Expenses", color: "var(--series-2)" },
] as const;

/**
 * Ingresos y gastos de los últimos 6 meses. Un solo eje (COP). Si algún mes tiene expectativas,
 * lo esperado va al lado con el mismo color y sin relleno.
 */
export function MonthlyTrend({ data, expected }: {
  data: { month: string; income: number; expense: number; n: number }[]; expected: Record<string, { income: number; expense: number }>;
}) {
  const [table, setTable] = useState(false);
  const rows = data.map((d) => ({
    ...d, label: formatDay(d.month, "MMM yy"), incomeExpected: expected[d.month]?.income ?? null, expenseExpected: expected[d.month]?.expense ?? null,
  }));
  const compare = rows.some((r) => r.incomeExpected != null);
  return (
    <div className="space-y-2">
      <div className="flex justify-end">
        <Button size="sm" variant="ghost" onClick={() => setTable(!table)} aria-pressed={table}>
          {table ? <><ChartIcon /> View chart</> : <><Table2 /> View table</>}
        </Button>
      </div>
      {table ? (
        <div className="overflow-auto rounded-md border border-border">
          <table className="w-full text-xs">
            <thead className="bg-surface text-muted">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-medium">Month</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Income</th>
                {compare && <th scope="col" className="px-3 py-2 text-right font-medium">Expected income</th>}
                <th scope="col" className="px-3 py-2 text-right font-medium">Expenses</th>
                {compare && <th scope="col" className="px-3 py-2 text-right font-medium">Expected expenses</th>}
                <th scope="col" className="px-3 py-2 text-right font-medium">Transactions</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {rows.map((r) => (
                <tr key={r.month} className="border-t border-border">
                  <th scope="row" className="px-3 py-1.5 text-left font-normal capitalize">{formatDay(r.month, "MMMM yyyy")}</th>
                  <td className="px-3 py-1.5 text-right">{r.n ? formatMoney(r.income) : "—"}</td>
                  {compare && <td className="px-3 py-1.5 text-right">{formatMoney(r.incomeExpected)}</td>}
                  <td className="px-3 py-1.5 text-right">{r.n ? formatMoney(r.expense) : "—"}</td>
                  {compare && <td className="px-3 py-1.5 text-right">{formatMoney(r.expenseExpected)}</td>}
                  <td className="px-3 py-1.5 text-right">{r.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-60 w-full" role="img" aria-label={`Income and expenses per month, last 6 months${compare ? ", actual and expected" : ""}`}>
          <ResponsiveContainer>
            <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2}>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: "var(--muted)", fontSize: 11 }} tickLine={false} axisLine={{ stroke: "var(--border)" }} />
              <YAxis tickFormatter={(v: number) => compact.format(v)} tick={{ fill: "var(--muted)", fontSize: 11 }} tickLine={false} axisLine={false} width={48} />
              <Tooltip {...tooltipStyle} cursor={{ fill: "var(--accent-soft)" }} formatter={(v: number) => formatMoney(v)} />
              <Legend content={() => (
                <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 pt-1 text-xs text-muted">
                  {BARS.flatMap((b) => [
                    <li key={b.key} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: b.color }} /> {b.name}</li>,
                    compare && <li key={`${b.key}-expected`} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm border-[1.5px]" style={{ borderColor: b.color }} /> Expected {b.name.toLowerCase()}</li>,
                  ])}
                </ul>
              )} />
              {BARS.flatMap((b) => [
                <Bar key={b.key} dataKey={b.key} name={b.name} fill={b.color} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />,
                compare && (
                  <Bar key={`${b.key}-expected`} dataKey={`${b.key}Expected`} name={`Expected ${b.name.toLowerCase()}`} fill={b.color} fillOpacity={0.15}
                    stroke={b.color} strokeWidth={1.5} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
                ),
              ])}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <p className="text-[11px] text-muted">Savings contributions don't count as expenses. Months without transactions show as 0.{compare && " Months without expectations show no expected bar."}</p>
    </div>
  );
}
