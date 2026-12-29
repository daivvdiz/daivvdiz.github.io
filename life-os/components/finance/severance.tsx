"use client";

import { useState } from "react";
import { Pencil, PiggyBank, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { EntityDialog, useEditor } from "@/components/entity-dialog";
import { formatDay, formatMoney, formatNumber } from "@/lib/format";
import { severanceSchema, type Severance, type SeveranceInput } from "@/lib/finance/periodic";
import { deleteSeverance, saveSeverance } from "@/lib/finance/periodic-actions";
import { Change } from "./periodic-shared";

function SeveranceDialog({ open, onClose, item, latest, today }: { open: boolean; onClose: () => void; item?: Severance; latest?: Severance; today: string }) {
  return (
    <EntityDialog<SeveranceInput>
      open={open} onOpenChange={(o) => !o && onClose()}
      title={item ? "Edit balance" : "Log yearly balance"}
      description={item || !latest ? "Copy the values as they appear in your severance fund." : "The entity is filled in from last time; you only need the new balances."}
      schema={severanceSchema}
      defaults={item
        ? { as_of: item.as_of, entity_code: item.entity_code, entity_name: item.entity_name, balance_uvr: item.balance_uvr, balance_cop: item.balance_cop }
        : { as_of: today, entity_code: latest?.entity_code ?? "", entity_name: latest?.entity_name ?? "", balance_uvr: null, balance_cop: null }}
      fields={[
        { name: "entity_code", label: "Entity code", kind: "text", half: true },
        { name: "entity_name", label: "Entity name", kind: "text", half: true },
        { name: "balance_uvr", label: "Balance in UVR (optional)", kind: "number", min: 0, step: 0.0001, half: true },
        { name: "balance_cop", label: "Balance in pesos", kind: "money", half: true },
        { name: "as_of", label: "Balance as of", kind: "date" },
      ]}
      onSave={(v) => saveSeverance(v, item?.id)}
    />
  );
}

export function LogSeveranceButton({ latest, today }: { latest?: Severance; today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}><Plus /> Log yearly balance</Button>
      <SeveranceDialog open={open} onClose={() => setOpen(false)} latest={latest} today={today} />
    </>
  );
}

export function SeveranceList({ rows, today }: { rows: Severance[]; today: string }) {
  const ed = useEditor<Severance>();
  if (!rows.length)
    return <EmptyState icon={PiggyBank} title="Nothing logged yet" description="Log the balance of your severance fund once a year, at the end of February." action={<LogSeveranceButton today={today} />} />;
  return (
    <>
      <ul className="divide-y divide-border rounded-md border border-border">
        {rows.map((r, i) => {
          const prev = rows.slice(i + 1).find((x) => x.entity_code === r.entity_code);
          return (
            <li key={r.id} className="flex items-center gap-2 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm">{r.entity_name} <span className="text-xs text-muted">· {r.entity_code}</span></p>
                <p className="text-[11px] text-muted">{formatDay(r.as_of)}{r.balance_uvr != null && ` · ${formatNumber(r.balance_uvr, 4)} UVR`}</p>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <p className="text-sm font-medium">{formatMoney(r.balance_cop)}</p>
                {prev && <p className="text-[11px]"><Change value={r.balance_cop - prev.balance_cop} goodUp /></p>}
              </div>
              <Button size="icon" variant="ghost" className="size-7" aria-label={`Edit ${r.entity_name}, ${formatDay(r.as_of)}`} onClick={() => ed.setEditing(r)}><Pencil /></Button>
              <ConfirmDialog
                trigger={<Button size="icon" variant="ghost" className="size-7" aria-label={`Delete ${r.entity_name}, ${formatDay(r.as_of)}`}><Trash2 /></Button>}
                title="Delete this balance?" description={`${r.entity_name}, ${formatDay(r.as_of)}. This can't be undone.`}
                onConfirm={async () => {
                  const x = await deleteSeverance(r.id);
                  if (!x.ok) return void toast.error(x.error);
                  toast.success("Balance deleted");
                }}
              />
            </li>
          );
        })}
      </ul>
      <SeveranceDialog open={ed.open} onClose={ed.close} item={ed.item} today={today} />
    </>
  );
}
