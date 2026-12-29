import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError, MigrationNotice, Tile } from "@/components/finance/periodic-shared";
import { LogSeveranceButton, SeveranceList } from "@/components/finance/severance";
import { getUser } from "@/lib/supabase/server";
import { getPrefs } from "@/lib/profile/get";
import { getSeverance } from "@/lib/finance/periodic-queries";
import { currentSeverance, nextSeveranceYear, severanceDue } from "@/lib/finance/periodic";
import { formatDay, formatMoney, formatNumber, todayISO } from "@/lib/format";

export const metadata: Metadata = { title: "Severance" };
export const dynamic = "force-dynamic";

export default async function SeverancePage() {
  const { supabase, user } = await getUser();
  const prefs = await getPrefs(supabase, user!.id);
  const today = todayISO(prefs.timeZone);
  const { rows, missing, error } = await getSeverance(supabase);
  const current = currentSeverance(rows);
  const uvr = current.some((r) => r.balance_uvr != null) ? current.reduce((a, r) => a + (r.balance_uvr ?? 0), 0) : null;
  const last = rows[0]?.as_of ?? null;
  const due = severanceDue(last, today);

  return (
    <>
      <PageHeader title="Severance (cesantías)" description="The balance of your severance fund, updated once a year at the end of February."
        actions={!missing && !error && rows.length > 0 && <LogSeveranceButton latest={rows[0]} today={today} />} />
      {error && <LoadError />}
      {missing ? <MigrationNotice /> : !error && (
        <>
          {rows.length > 0 && (
            <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Tile label="Balance in pesos" value={formatMoney(current.reduce((a, r) => a + r.balance_cop, 0))} hint={`As of ${formatDay(last!)}`} />
              <Tile label="Balance in UVR" value={formatNumber(uvr, 4)} />
              <Tile label={due ? "Update pending" : "Next update"} value={`February ${nextSeveranceYear(last, today)}`} warn={due} />
            </div>
          )}
          <Card>
            <CardHeader><div><CardTitle>Balances</CardTitle><CardDescription>One per entity and year.</CardDescription></div></CardHeader>
            <CardContent><SeveranceList rows={rows} today={today} /></CardContent>
          </Card>
        </>
      )}
    </>
  );
}
