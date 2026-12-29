import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { FundView, LogMonthButton } from "@/components/finance/fund";
import { Change, LoadError, MigrationNotice, Tile } from "@/components/finance/periodic-shared";
import { getUser } from "@/lib/supabase/server";
import { getPrefs } from "@/lib/profile/get";
import { getFund } from "@/lib/finance/periodic-queries";
import { creditsTotal, savingsTotal } from "@/lib/finance/periodic";
import { formatMoney, todayISO } from "@/lib/format";

export const metadata: Metadata = { title: "Employee fund" };
export const dynamic = "force-dynamic";

export default async function FundPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await getUser();
  const prefs = await getPrefs(supabase, user!.id);
  const today = todayISO(prefs.timeZone);
  const { statements, missing, error } = await getFund(supabase);
  const index = Math.max(0, statements.findIndex((s) => s.month === `${sp.month}-01`));
  const selected = statements[index];
  const previous = statements[index + 1];

  const pending = selected ? selected.contributions.reduce((a, c) => a + (c.pending_payment ?? 0), 0) + selected.credits.reduce((a, c) => a + (c.overdue_amount ?? 0), 0) : 0;
  const quota = selected ? selected.contributions.reduce((a, c) => a + (c.withdrawal_quota ?? 0), 0) : 0;

  return (
    <>
      <PageHeader title="Employee fund" description="Contributions and credits, updated once a month."
        actions={!missing && !error && statements.length > 0 && <LogMonthButton statements={statements} today={today} />} />
      {error && <LoadError />}
      {missing ? <MigrationNotice /> : !error && (
        <>
          {selected && (
            <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Tile label="Saved in the fund" value={formatMoney(savingsTotal(selected))} hint={previous && <Change value={savingsTotal(selected) - savingsTotal(previous)} goodUp />} />
              <Tile label="Owed in credits" value={formatMoney(creditsTotal(selected))} hint={previous && <Change value={creditsTotal(selected) - creditsTotal(previous)} goodUp={false} />} />
              <Tile label="Pending to pay" value={formatMoney(pending)} hint={pending ? "Contributions and credits" : "You're up to date"} warn={pending > 0} />
              <Tile label="Available to withdraw" value={formatMoney(quota)} hint="Savings withdrawal limit" />
            </div>
          )}
          <FundView statements={statements} selected={selected} previous={previous} today={today} />
        </>
      )}
    </>
  );
}
