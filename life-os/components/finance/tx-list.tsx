"use client";

import { useMemo, useState } from "react";
import { Receipt, Search } from "lucide-react";
import { Input, Select } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDay, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { TX_TYPES } from "@/lib/finance/schema";
import type { Tx } from "@/lib/finance/queries";
import { txKey } from "@/lib/finance/dictionary";
import { creditLabel, obligationKey } from "@/lib/finance/fund-debts";
import { TxDialog, type TxRefs } from "./tx-dialog";

/** `expected`: lista de expectativas del mes, sin día. */
export function TxList({ txs, refs, today, expected = false }: { txs: Tx[]; refs: TxRefs; today: string; expected?: boolean }) {
  const noun = expected ? "expectation" : "transaction";
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [cat, setCat] = useState("");
  const [editing, setEditing] = useState<Tx | null>(null);

  const catName = new Map(refs.categories.map((c) => [c.id, c.name]));
  const savName = new Map(refs.savings.map((s) => [s.id, s.name]));
  const liabName = new Map(refs.liabilities.map((l) => [l.id, l.name]));

  // Una categoría puede existir para gastos y para ingresos: en el filtro es una sola opción por nombre.
  const catOptions = useMemo(() => {
    const byName = new Map<string, { name: string; ids: Set<string> }>();
    for (const c of refs.categories) {
      const k = txKey(c.name);
      const o = byName.get(k);
      if (o) o.ids.add(c.id);
      else byName.set(k, { name: c.name, ids: new Set([c.id]) });
    }
    return [...byName].map(([k, o]) => ({ value: `name:${k}`, ...o }));
  }, [refs.categories]);

  const shown = useMemo(() => {
    const catIds = catOptions.find((o) => o.value === cat)?.ids;
    const term = q.trim().toLowerCase();
    return txs.filter(
      (t) =>
        (!type || t.type === type) &&
        (!cat || (cat === "none" ? !t.category_id && t.type !== "transfer" : !!t.category_id && !!catIds?.has(t.category_id))) &&
        (!term || t.description.toLowerCase().includes(term) || (t.notes ?? "").toLowerCase().includes(term) ||
          (t.fund_obligation ?? "").toLowerCase().includes(term)),
    );
  }, [txs, q, type, cat, catOptions]);
  const totals = shown.reduce((a, t) => ({ ...a, [t.type]: a[t.type] + t.amount }), { income: 0, expense: 0, transfer: 0 });

  if (!txs.length)
    return (
      <EmptyState icon={Receipt} title={`No ${noun}s this month`}
        description={expected ? "Add the income, expenses and savings contributions you expect this month." : "Log income, expenses or contributions to your savings."} />
    );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_10rem_12rem]">
        <div className="relative col-span-2 sm:col-span-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input aria-label={`Search ${noun}s`} placeholder="Search" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select aria-label="Filter by type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          {Object.entries(TX_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
        <Select aria-label="Filter by category" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All categories</option>
          <option value="none">Uncategorized</option>
          {catOptions.map((o) => <option key={o.value} value={o.value}>{o.name}</option>)}
        </Select>
      </div>
      <p className="text-xs text-muted tabular-nums">
        {shown.length} {shown.length === 1 ? noun : `${noun}s`} · Income {formatMoney(totals.income)} · Expenses {formatMoney(totals.expense)}
        {totals.transfer > 0 && ` · Savings ${formatMoney(totals.transfer)}`}
      </p>
      {shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">No {noun}s match the filters.</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {shown.map((t) => {
            const detail = t.type === "transfer"
              ? `Savings · ${savName.get(t.savings_goal_id ?? "") ?? "—"}`
              : [t.category_id ? catName.get(t.category_id) : "Uncategorized", t.liability_id ? `Payment to ${liabName.get(t.liability_id) ?? "debt"}` : null,
                  t.fund_obligation ? `Payment to ${creditLabel({ obligation: t.fund_obligation, description: refs.creditNames[obligationKey(t.fund_obligation)] ?? "" })}` : null, t.payment_method]
                  .filter(Boolean).join(" · ");
            return (
              <li key={t.id}>
                <button type="button" onClick={() => setEditing(t)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-surface">
                  {!expected && (
                    <div className="w-12 shrink-0 text-center text-[11px] leading-tight text-muted">
                      <span className="block text-sm font-medium text-foreground tabular-nums">{formatDay(t.occurred_on, "d")}</span>
                      {formatDay(t.occurred_on, "MMM")}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 break-words text-sm">{t.description}</p>
                    <p className="line-clamp-2 break-words text-[11px] text-muted">
                      {TX_TYPES[t.type]} · {detail}{t.imported && " · Imported"}
                    </p>
                  </div>
                  <span className={cn("shrink-0 text-sm tabular-nums", t.type === "income" && "text-foreground", t.type !== "income" && "text-muted")}>
                    {t.type === "income" ? "+" : "−"}{formatMoney(t.amount)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <TxDialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} tx={editing ?? undefined} today={today} refs={refs} expected={expected} />
    </div>
  );
}
