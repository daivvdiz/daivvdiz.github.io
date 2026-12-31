import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { EventChip, NewEventButton } from "@/components/calendar/event-dialog";
import { MonthView, WeekView } from "@/components/calendar/views";
import { DailyEntryForm } from "@/components/calendar/daily-entry-form";
import { getGoogleServices } from "@/lib/cloud/oauth";
import { getUser } from "@/lib/supabase/server";
import { getPrefs } from "@/lib/profile/get";
import { getCalendarData, getDayEntry, getGoalOptions, getTagNames } from "@/lib/calendar/queries";
import { withGoogleEvents } from "@/lib/google/calendar";
import { CloudNotice, GoogleCalendarStatus } from "@/components/calendar/google-status";
import { addDays, addMonths, isISODate, visibleRange } from "@/lib/dates";
import { formatDay, todayISO } from "@/lib/format";
import { CATEGORY_COLORS, EVENT_CATEGORIES } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CalendarDays } from "lucide-react";

export const metadata: Metadata = { title: "Calendar & journal" };
export const dynamic = "force-dynamic";

/** Filtro de los eventos que nacieron en Google (no tienen categoría de LIFE OS). */
const GOOGLE = "google";

type View = "month" | "week" | "day";
type SP = Promise<{ view?: string; date?: string; cats?: string; cloud?: string }>;

export default async function CalendarPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const { supabase, user } = await getUser();
  const prefs = await getPrefs(supabase, user!.id);
  const today = todayISO(prefs.timeZone);

  const view: View = sp.view === "week" || sp.view === "day" ? sp.view : "month";
  const date = isISODate(sp.date) ? sp.date : today;
  const cats = (sp.cats ?? "").split(",").filter((c) => c in EVENT_CATEGORIES || c === GOOGLE);
  const range = visibleRange(view, date, prefs.weekStartsOn);

  const href = (p: { view?: View; date?: string; cats?: string[] }) => {
    const q = new URLSearchParams();
    q.set("view", p.view ?? view);
    q.set("date", p.date ?? date);
    const c = p.cats ?? cats;
    if (c.length) q.set("cats", c.join(","));
    return `/calendar?${q}`;
  };
  const hrefForDay = (d: string) => href({ view: "day", date: d });

  const [cal, goals, dayEntry, tagNames] = await Promise.all([
    getCalendarData(supabase, range, prefs.timeZone, null),
    getGoalOptions(supabase),
    view === "day" ? getDayEntry(supabase, date) : Promise.resolve(null),
    view === "day" ? getTagNames(supabase) : Promise.resolve([]),
  ]);
  const [google, googleServices] = await Promise.all([withGoogleEvents(supabase, cal.events, range, prefs.timeZone), getGoogleServices()]);
  const events = cats.length ? google.events.filter((e) => cats.includes(e.google ? GOOGLE : e.category)) : google.events;
  // Para enlazar eventos a la entrada del día se muestran todos los de la app, sin filtro de categoría.
  const dayEventsAll = google.events.filter((e) => !e.google);

  const step = (dir: 1 | -1) =>
    view === "month" ? addMonths(date, dir) : addDays(date, view === "week" ? 7 * dir : dir);

  const title =
    view === "month"
      ? formatDay(date, "MMMM yyyy")
      : view === "week"
        ? `${formatDay(range.start, "MMM d")} – ${formatDay(range.end, "MMM d, yyyy")}`
        : formatDay(date, "EEEE, MMMM d, yyyy");

  return (
    <>
      <PageHeader
        title="Calendar & journal"
        description="Your events and your daily entry, all in one place."
        actions={
          <>
            <Button asChild variant="secondary"><Link href={hrefForDay(today)}>Write today</Link></Button>
            <NewEventButton date={view === "day" ? date : today} goals={goals} recurrenceReady={cal.recurrenceReady} />
          </>
        }
      />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon"><Link href={href({ date: step(-1) })} aria-label="Previous"><ChevronLeft /></Link></Button>
          <Button asChild variant="ghost" size="icon"><Link href={href({ date: step(1) })} aria-label="Next"><ChevronRight /></Link></Button>
          <Button asChild variant="secondary" size="sm"><Link href={href({ date: today })}>Today</Link></Button>
          <h2 className="ml-1 text-base font-semibold first-letter:uppercase">{title}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="View" className="flex rounded-md border border-border p-0.5">
            {([["month", "Month"], ["week", "Week"], ["day", "Day"]] as const).map(([v, l]) => (
              <Link key={v} href={href({ view: v })} aria-current={view === v ? "page" : undefined}
                className={cn("rounded px-3 py-1 text-xs", view === v ? "bg-accent-soft text-foreground" : "text-muted hover:text-foreground")}>
                {l}
              </Link>
            ))}
          </nav>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-1.5" aria-label="Filter by category">
        {[...Object.entries(EVENT_CATEGORIES), ...(google.connected ? [[GOOGLE, "Google"]] : [])].map(([k, l]) => {
          const on = cats.includes(k);
          return (
            <Link key={k} href={href({ cats: on ? cats.filter((c) => c !== k) : [...cats, k] })} aria-pressed={on}
              className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs", on ? "border-accent bg-accent-soft" : "border-border text-muted hover:text-foreground")}>
              <span className="size-1.5 rounded-full" style={{ background: CATEGORY_COLORS[k] ?? "var(--muted)" }} aria-hidden /> {l}
            </Link>
          );
        })}
        {cats.length > 0 && <Link href={href({ cats: [] })} className="px-2 py-1 text-xs text-accent">Clear filters</Link>}
      </div>

      {cal.error && <p role="alert" className="mb-4 text-sm text-danger">Couldn't load the calendar. Please try again.</p>}

      <CloudNotice result={sp.cloud} />
      <GoogleCalendarStatus configured={googleServices.configured} connected={google.connected} canWrite={google.canWrite} error={google.error} returnTo={href({})} />

      {view === "month" && (
        <MonthView days={range.days} month={date} today={today} events={events} summaries={cal.days} goals={goals} hrefForDay={hrefForDay} weekStartsOn={prefs.weekStartsOn} recurrenceReady={cal.recurrenceReady} />
      )}
      {view === "week" && (
        <WeekView days={range.days} today={today} events={events} summaries={cal.days} goals={goals} hrefForDay={hrefForDay} recurrenceReady={cal.recurrenceReady} />
      )}
      {view === "day" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
          <div className="order-2 lg:order-1">
            <DailyEntryForm key={date} date={date} entry={dayEntry} events={dayEventsAll} goals={goals} tagSuggestions={tagNames} userId={user!.id} />
          </div>
          <Card className="order-1 h-fit lg:sticky lg:top-6 lg:order-2">
            <CardHeader><CardTitle>Events this day</CardTitle></CardHeader>
            <CardContent>
              {events.length === 0 ? (
                <EmptyState icon={CalendarDays} title="No events" action={<NewEventButton date={date} goals={goals} label="Add event" variant="secondary" recurrenceReady={cal.recurrenceReady} />} />
              ) : (
                <div className="space-y-1">
                  {events.map((e) => (
                    <div key={e.key}>
                      <EventChip event={e} goals={goals} wrap recurrenceReady={cal.recurrenceReady} />
                      {(e.all_day || e.end_time || e.location) && (
                        <p className="pl-4 text-[11px] text-muted">
                          {e.all_day ? "All day" : e.end_time ? `${e.start_time}–${e.end_time}` : ""}
                          {e.location ? ` · ${e.location}` : ""}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}
