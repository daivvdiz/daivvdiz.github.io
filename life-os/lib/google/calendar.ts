import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getGoogleAccess } from "@/lib/cloud/oauth";
import type { CalEvent } from "@/lib/calendar/queries";
import { addDays, zonedToUtc } from "@/lib/dates";
import { MARK, mergeEvents, mirroredIds, toGoogleBody, toGoogleId, type EventRow, type GoogleCalendar, type GoogleData, type GoogleEvent } from "./mapping";

// Google Calendar se lee al abrir la página: nada de lo que viene de Google se guarda en Supabase.
const API = "https://www.googleapis.com/calendar/v3";
const WRITE_SCOPES = ["https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/calendar"];
export const SYNC_WARNING = "Saved in LIFE OS, but Google Calendar couldn't be updated.";

class GoogleError extends Error {
  constructor(public status: number) { super(`Google Calendar ${status}`); }
}

async function call(token: string, path: string, init: { method?: string; body?: unknown } = {}) {
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new GoogleError(res.status);
  return res;
}

async function listAll<T>(token: string, path: string, params: Record<string, string | string[]>): Promise<T[]> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) for (const x of [v].flat()) q.append(k, x);
  const items: T[] = [];
  for (;;) {
    const page = (await (await call(token, `${path}?${q}`)).json()) as { items?: T[]; nextPageToken?: string };
    items.push(...(page.items ?? []));
    if (!page.nextPageToken) return items;
    q.set("pageToken", page.nextPageToken);
  }
}

const canWrite = (scopes: string[]) => WRITE_SCOPES.some((s) => scopes.includes(s));
const eventsPath = (calendarId: string) => `/calendars/${encodeURIComponent(calendarId)}/events`;

/** Agrega los eventos de Google a los de la app. Si Google falla, la app sigue mostrando los suyos. */
export async function withGoogleEvents(
  supabase: SupabaseClient, app: CalEvent[], range: { start: string; end: string }, timeZone: string,
): Promise<{ events: CalEvent[]; connected: boolean; canWrite: boolean; error: boolean }> {
  let access: Awaited<ReturnType<typeof getGoogleAccess>>;
  try {
    access = await getGoogleAccess("calendar");
  } catch {
    // Conectado, pero Google no respondió.
    return { events: app, connected: true, canWrite: true, error: true };
  }
  if (!access) return { events: app, connected: false, canWrite: false, error: false };
  const token = access.accessToken;
  const write = canWrite(access.scopes);
  try {
    const [all, mirrored] = await Promise.all([
      listAll<GoogleCalendar>(token, "/users/me/calendarList", { maxResults: "250" }),
      // Las copias de eventos de la app, también las borradas en Google, para no volver a mostrarlas.
      listAll<GoogleEvent>(token, eventsPath("primary"), { privateExtendedProperty: `${MARK}=1`, showDeleted: "true", maxResults: "2500" }),
    ]);
    // Los calendarios marcados en Google Calendar, y siempre el principal.
    const visible = all.filter((c) => c.primary || (c.selected && !c.hidden));
    const params = {
      singleEvents: "true", orderBy: "startTime", maxResults: "2500",
      timeMin: zonedToUtc(range.start, "00:00", timeZone), timeMax: zonedToUtc(addDays(range.end, 1), "00:00", timeZone),
      // Sin la ubicación de trabajo, que no es un evento.
      eventTypes: ["default", "birthday", "focusTime", "fromGmail", "outOfOffice"],
    };
    const results = await Promise.allSettled(visible.map((c) => listAll<GoogleEvent>(token, eventsPath(c.id), params)));
    // Sin el calendario principal no se sabe qué copias siguen vigentes.
    if (results.some((r, i) => r.status === "rejected" && visible[i].primary)) throw new Error("primary calendar");

    const data: GoogleData = {
      calendars: results.flatMap((r, i) => (r.status === "fulfilled" ? [{ calendar: visible[i], events: r.value }] : [])),
      mirrors: new Map(mirrored.filter((e) => !e.recurringEventId).map((e) => [e.id, e])),
    };
    const ids = mirroredIds(data);
    const { data: rows, error } = ids.length ? await supabase.from("calendar_events").select("*").in("id", ids) : { data: [], error: null };
    if (error) throw error;
    return {
      events: mergeEvents(app, (rows ?? []) as EventRow[], data, range, timeZone, write),
      connected: true, canWrite: write, error: results.some((r) => r.status === "rejected"),
    };
  } catch {
    return { events: app, connected: true, canWrite: write, error: true };
  }
}

/**
 * Copia a Google los eventos de la app que cambiaron; los que ya no existen se borran allí.
 * Devuelve false si Google está conectado pero no se pudo actualizar.
 */
export async function pushEvents(supabase: SupabaseClient, ids: string[], timeZone: string): Promise<boolean> {
  try {
    const access = await getGoogleAccess("calendar");
    if (!access || !canWrite(access.scopes)) return true;
    const { data, error } = await supabase.from("calendar_events").select("*").in("id", ids);
    if (error) return false;
    const rows = new Map(((data ?? []) as EventRow[]).map((r) => [r.id, r]));
    for (const id of ids) {
      const row = rows.get(id);
      const path = `${eventsPath("primary")}/${toGoogleId(id)}`;
      if (!row) {
        await call(access.accessToken, path, { method: "DELETE" }).catch((e) => {
          if (!(e instanceof GoogleError) || (e.status !== 404 && e.status !== 410)) throw e;
        });
        continue;
      }
      const body = { ...toGoogleBody(row, timeZone), status: "confirmed" };
      try {
        // PATCH conserva lo que solo existe en Google, como los recordatorios y el color.
        await call(access.accessToken, path, { method: "PATCH", body });
      } catch (e) {
        if (!(e instanceof GoogleError) || e.status !== 404) throw e;
        await call(access.accessToken, eventsPath("primary"), { method: "POST", body: { ...body, id: toGoogleId(id) } });
      }
    }
    return true;
  } catch {
    return false;
  }
}

/** Cambia o borra (body null) un evento que nació en Google. */
export async function writeGoogleEvent(calendarId: string, eventId: string, body: Record<string, unknown> | null): Promise<boolean> {
  try {
    const access = await getGoogleAccess("calendar");
    if (!access || !canWrite(access.scopes)) return false;
    // Comprueba en el servidor que no tenga otros invitados: cambiarlo les afectaría.
    const path = `${eventsPath(calendarId)}/${encodeURIComponent(eventId)}`;
    const current = (await (await call(access.accessToken, path)).json()) as GoogleEvent;
    if (current.attendees?.some((a) => !a.self)) return false;
    await call(access.accessToken, path, body ? { method: "PATCH", body } : { method: "DELETE" });
    return true;
  } catch {
    return false;
  }
}
