import Link from "next/link";
import { AlertTriangle, CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDay, formatMoney } from "@/lib/format";
import { fundDue, severanceDue } from "@/lib/finance/periodic";
import { cn } from "@/lib/utils";

export function Tile({ label, value, hint, warn }: { label: string; value: string; hint?: React.ReactNode; warn?: boolean }) {
  return (
    <Card className="px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className={cn("mt-1 truncate text-lg font-semibold sm:text-xl tabular-nums", warn && "text-warning")}>{value}</p>
      {hint && <p className="text-[11px] text-muted">{hint}</p>}
    </Card>
  );
}

/** Cambio frente al registro anterior. `goodUp`: subir es bueno (ahorro) o malo (deuda). */
export function Change({ value, goodUp }: { value: number | null; goodUp: boolean }) {
  if (value == null) return <span className="text-muted">—</span>;
  if (Math.round(value) === 0) return <span className="text-muted">No change</span>;
  return <span className={value > 0 === goodUp ? "text-success" : "text-danger"}>{value > 0 ? "+" : "−"}{formatMoney(Math.abs(value))}</span>;
}

export function LoadError() {
  return (
    <Card className="mb-5 flex items-center gap-2 border-danger/40 px-4 py-3 text-sm">
      <AlertTriangle className="size-4 text-danger" aria-hidden /> Couldn&apos;t load your data. Try reloading the page.
    </Card>
  );
}

export function MigrationNotice({ file = "20261229000100_fund_severance.sql" }: { file?: string }) {
  return (
    <Card className="border-warning/40 p-5 text-sm">
      <p className="font-medium">One step is missing in Supabase</p>
      <p className="mt-1 text-muted">
        To save this information, run the migration <code className="break-all text-xs">supabase/migrations/{file}</code> once
        in Supabase → SQL Editor. It only adds what&apos;s missing; it doesn&apos;t change your data.
      </p>
    </Card>
  );
}

/** Aviso en la vista diaria: solo aparece cuando toca actualizar el fondo o las cesantías. */
export function PendingUpdates({ last, today }: { last: { fund: string | null; severance: string | null }; today: string }) {
  const items = [
    fundDue(last.fund, today) && { href: "/finances/fund", label: "Employee fund", detail: last.fund ? `last month logged: ${formatDay(last.fund, "MMMM yyyy")}` : "nothing logged yet" },
    severanceDue(last.severance, today) && { href: "/finances/severance", label: "Severance (cesantías)", detail: last.severance ? `last balance: ${formatDay(last.severance)}` : "nothing logged yet" },
  ].filter((x) => !!x);
  if (!items.length) return null;
  return (
    <ul aria-label="Pending updates" className="mb-4 divide-y divide-border rounded-md border border-border">
      {items.map((i) => (
        <li key={i.href} className="flex items-center gap-2 px-3 py-1.5 text-xs">
          <CalendarClock className="size-4 shrink-0 text-warning" aria-hidden />
          <span className="min-w-0 flex-1"><span className="font-medium">{i.label}</span> <span className="text-muted">· {i.detail}</span></span>
          <Button asChild size="sm" variant="ghost"><Link href={i.href}>Update</Link></Button>
        </li>
      ))}
    </ul>
  );
}
