// Traducción entre los eventos de LIFE OS y los de Google Calendar. Funciones puras, sin red.

import type { CalEvent } from "@/lib/calendar/queries";
import { normalize, nthOfMonth, occurrences, type Recurrence } from "@/lib/calendar/recurrence";
import { addDays, daysBetween, utcToZoned, weekday, zonedToUtc } from "@/lib/dates";

export interface GoogleCalendar {
  id: string; summary: string; summaryOverride?: string; backgroundColor?: string; selected?: boolean; hidden?: boolean; primary?: boolean; accessRole?: string;
}
interface GoogleTime { date?: string | null; dateTime?: string | null; timeZone?: string | null }
export interface GoogleEvent {
  id: string; iCalUID?: string; status?: string; summary?: string; description?: string; location?: string; htmlLink?: string; eventType?: string;
  recurringEventId?: string; originalStartTime?: GoogleTime; recurrence?: string[];
  start?: GoogleTime; end?: GoogleTime; attendees?: { self?: boolean; responseStatus?: string }[];
}
/** Fila de calendar_events que se copia a Google. */
export interface EventRow {
  id: string; title: string; description: string | null; category: string; starts_at: string; ends_at: string | null; all_day: boolean; location: string | null;
  goal_id: string | null; recurrence?: Recurrence | null; recurrence_until?: string | null; recurrence_exceptions?: string[] | null;
}

/** Marca de los eventos creados por LIFE OS, para reconocer sus copias sin guardar nada de Google. */
export const MARK = "lifeos";

// El id en Google es el UUID del evento sin guiones (Google acepta 0-9 y a-v), así no hay que guardar ningún vínculo.
export const toGoogleId = (uuid: string) => uuid.replace(/-/g, "").toLowerCase();
export const fromGoogleId = (id: string) =>
  /^[0-9a-f]{32}$/.test(id) ? id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5") : null;

const BYDAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const compact = (s: string) => s.replace(/[-:]/g, "");

/** Fila de LIFE OS → cuerpo del evento en Google (serie completa, con sus fechas quitadas). */
export function toGoogleBody(row: EventRow, timeZone: string) {
  const s = utcToZoned(row.starts_at, timeZone);
  const rule = row.recurrence ? normalize(row.recurrence, s.date) : null;
  // En Google la serie debe empezar en su primera repetición real.
  const first = rule ? occurrences(s.date, rule, { from: s.date, to: addDays(s.date, 3700) })[0] ?? s.date : s.date;
  const shift = daysBetween(s.date, first);
  const end = row.ends_at ? utcToZoned(row.ends_at, timeZone) : s;

  const time = (date: string, hm: string) => (row.all_day
    ? { date, dateTime: null, timeZone: null }
    : { date: null, dateTime: zonedToUtc(date, hm, timeZone), timeZone });
  const endDate = row.all_day && end.date <= s.date ? addDays(s.date, 1) : end.date;

  const recurrence: string[] = [];
  if (rule) {
    const parts = [`FREQ=${rule.freq.toUpperCase()}`, `INTERVAL=${rule.interval}`];
    if (rule.freq === "weekly") parts.push(`BYDAY=${rule.weekdays!.map((d) => BYDAY[d]).join(",")}`, "WKST=SU");
    if (rule.freq === "monthly") {
      const wd = BYDAY[weekday(first)];
      parts.push(rule.monthly === "day" ? `BYMONTHDAY=${Number(first.slice(8))}` : rule.monthly === "last" ? `BYDAY=-1${wd}` : `BYDAY=${nthOfMonth(first).nth}${wd}`);
    }
    if (rule.count) parts.push(`COUNT=${rule.count}`);
    else if (row.recurrence_until) {
      parts.push(`UNTIL=${row.all_day ? compact(row.recurrence_until) : `${compact(zonedToUtc(row.recurrence_until, "23:59", timeZone).slice(0, 19))}Z`}`);
    }
    recurrence.push(`RRULE:${parts.join(";")}`);
    for (const d of row.recurrence_exceptions ?? []) {
      recurrence.push(row.all_day ? `EXDATE;VALUE=DATE:${compact(d)}` : `EXDATE;TZID=${timeZone}:${compact(d)}T${compact(s.time)}00`);
    }
  }
  return {
    summary: row.title,
    description: row.description ?? "",
    location: row.location ?? "",
    start: time(first, s.time),
    end: time(addDays(endDate, shift), end.time),
    recurrence,
    extendedProperties: { private: { [MARK]: "1" } },
  };
}

/** Las descripciones de Google pueden traer HTML; aquí se muestran siempre como texto. */
export function plainText(html: string | undefined) {
  if (!html) return null;
  const text = html
    .replace(/<br\s*\/?>|<\/(p|div|li)>/gi, "\n").replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n").trim();
  return text || null;
}

const instant = (t: GoogleTime | undefined) => (t?.date ? t.date : t?.dateTime ? String(Date.parse(t.dateTime)) : "");

function ruleKey(lines: string[] | undefined) {
  const rule = lines?.find((l) => l.startsWith("RRULE:"))?.slice(6);
  if (!rule) return "";
  const m = new Map(rule.split(";").map((p) => p.split("=") as [string, string]));
  m.delete("WKST");
  if (m.get("INTERVAL") === "1") m.delete("INTERVAL");
  if (m.has("BYDAY")) m.set("BYDAY", m.get("BYDAY")!.split(",").sort().join(","));
  return [...m].map((p) => p.join("=")).sort().join(";");
}

/** ¿La serie en Google sigue igual que en LIFE OS? Si la cambiaste en Google, manda la versión de Google. */
export function sameSeries(row: EventRow, master: GoogleEvent, timeZone: string) {
  const b = toGoogleBody(row, timeZone);
  return instant(b.start) === instant(master.start) && instant(b.end) === instant(master.end)
    && b.summary === (master.summary ?? "") && (plainText(b.description) ?? "") === (plainText(master.description) ?? "")
    && b.location === (master.location ?? "") && ruleKey(b.recurrence) === ruleKey(master.recurrence);
}

/** Un evento de Google → uno por cada día visible que ocupa, en la zona del usuario. */
export function toCalEvents(e: GoogleEvent, cal: GoogleCalendar, range: { start: string; end: string }, timeZone: string, canWrite: boolean): CalEvent[] {
  if (e.status === "cancelled" || e.attendees?.some((a) => a.self && a.responseStatus === "declined")) return [];
  const allDay = !!e.start?.date;
  const starts_at = allDay ? zonedToUtc(e.start!.date!, "00:00", timeZone) : e.start?.dateTime ? new Date(e.start.dateTime).toISOString() : null;
  if (!starts_at) return [];
  let ends_at = allDay
    ? zonedToUtc(e.end?.date ?? addDays(e.start!.date!, 1), "00:00", timeZone)
    : e.end?.dateTime ? new Date(e.end.dateTime).toISOString() : null;
  if (ends_at && ends_at <= starts_at) ends_at = null; // Sin hora de fin.
  const first = utcToZoned(starts_at, timeZone);
  // El final es exclusivo: si termina a medianoche, ese último día no cuenta.
  const last = ends_at ? utcToZoned(new Date(Date.parse(ends_at) - 1).toISOString(), timeZone).date : first.date;
  const endLocal = ends_at ? utcToZoned(ends_at, timeZone) : null;
  // Solo se edita aquí lo que el formulario puede representar, y nunca lo que afecta a otros invitados.
  const editable = canWrite && (cal.accessRole === "owner" || cal.accessRole === "writer") && (e.eventType ?? "default") === "default"
    && !e.attendees?.some((a) => !a.self) && first.date === last && (allDay || !endLocal || endLocal.date === first.date);

  const out: CalEvent[] = [];
  for (let d = first.date < range.start ? range.start : first.date; d <= last && d <= range.end; d = addDays(d, 1)) {
    // Los días siguientes de un evento con hora se muestran como día completo.
    const full = allDay || d !== first.date;
    out.push({
      id: `google:${cal.id}:${e.id}`, key: `google:${cal.id}:${e.id}:${d}`,
      title: e.summary || "(No title)", description: plainText(e.description), category: "other",
      starts_at, ends_at, all_day: full, location: e.location || null, goal_id: null,
      date: d, start_time: full ? "00:00" : first.time, end_time: full ? null : endLocal?.time ?? null,
      recurrence: null, recurrence_until: null, series_start: first.date,
      google: {
        calendar: cal.summaryOverride ?? cal.summary, calendar_id: cal.id, event_id: e.id, color: cal.backgroundColor ?? "var(--chart-1)",
        repeats: !!e.recurringEventId, editable, link: e.htmlLink?.startsWith("https://") ? e.htmlLink : null,
      },
    });
  }
  return out;
}

export interface GoogleData {
  calendars: { calendar: GoogleCalendar; events: GoogleEvent[] }[];
  /** Copias en Google de eventos de LIFE OS (incluye las borradas), por id de Google */
  mirrors: Map<string, GoogleEvent>;
}

/** Ids de LIFE OS cuya copia aparece en el rango (aunque en la app estén en otra fecha). */
export function mirroredIds(g: GoogleData) {
  const ids = new Set<string>();
  for (const c of g.calendars) if (c.calendar.primary) for (const e of c.events) {
    const id = g.mirrors.has(e.recurringEventId ?? e.id) && fromGoogleId(e.recurringEventId ?? e.id);
    if (id) ids.add(id);
  }
  return [...ids];
}

/**
 * Une los eventos de la app con los de Google sin duplicar. Si un evento tiene copia en Google, vale lo que
 * diga Google: allí pudo moverse, editarse o borrarse. `rows` son las filas de mirroredIds().
 */
export function mergeEvents(app: CalEvent[], rows: EventRow[], g: GoogleData, range: { start: string; end: string }, timeZone: string, canWrite: boolean): CalEvent[] {
  const rowById = new Map(rows.map((r) => [r.id, r]));
  const appByKey = new Map(app.map((e) => [e.key, e]));
  const out = app.filter((e) => !g.mirrors.has(toGoogleId(e.id)));
  const seen = new Set<string>();

  // Primero el calendario principal, para que una invitación repetida se muestre desde ahí.
  for (const { calendar, events } of [...g.calendars].sort((a, b) => Number(!!b.calendar.primary) - Number(!!a.calendar.primary))) {
    for (const e of events) {
      const uid = `${e.iCalUID ?? e.id}|${instant(e.start)}`;
      if (seen.has(uid)) continue;
      const list = toCalEvents(e, calendar, range, timeZone, canWrite);
      if (!list.length) continue;
      seen.add(uid);

      const masterId = e.recurringEventId ?? e.id;
      const master = calendar.primary ? g.mirrors.get(masterId) : undefined;
      const row = master && rowById.get(fromGoogleId(masterId) ?? "");
      if (master && row && !e.recurringEventId && !row.recurrence && list[0].google!.editable) {
        const c = list[0];
        out.push({ ...c, id: row.id, key: `${row.id}:${c.date}`, category: row.category, goal_id: row.goal_id, google: undefined });
        continue;
      }
      if (master && row && e.recurringEventId && row.recurrence && sameSeries(row, master, timeZone)
        && instant(e.start) === instant(e.originalStartTime) && (e.summary ?? "") === row.title && list.length === 1) {
        const mine = appByKey.get(`${row.id}:${list[0].date}`);
        if (mine && mine.end_time === list[0].end_time && (mine.location ?? "") === (list[0].location ?? "")
          && (plainText(mine.description ?? "") ?? "") === (list[0].description ?? "")) {
          out.push(mine);
          continue;
        }
      }
      out.push(...list);
    }
  }
  return out.sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.title.localeCompare(b.title));
}
