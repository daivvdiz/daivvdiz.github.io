"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { getPrefs } from "@/lib/profile/get";
import { addDays, zonedToUtc } from "@/lib/dates";
import { writeGoogleEvent } from "./calendar";
import { googleEventSchema, type GoogleEventInput } from "./schema";

type Result = { ok: true } | { ok: false; error: string };
const ref = z.object({ calendarId: z.string().min(1).max(500), eventId: z.string().min(1).max(1100) });
type Ref = z.infer<typeof ref>;

/** Edita un evento de Google desde la app. En una serie, solo cambia esa repetición. */
export async function saveGoogleEvent(target: Ref, input: GoogleEventInput): Promise<Result> {
  const { supabase, user } = await requireUser();
  const t = ref.safeParse(target);
  const p = googleEventSchema.safeParse(input);
  if (!t.success) return { ok: false, error: "Invalid data" };
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid data" };
  const v = p.data;
  const { timeZone } = await getPrefs(supabase, user.id);
  const time = (date: string, hm: string) => (v.all_day ? { date, dateTime: null, timeZone: null } : { date: null, dateTime: zonedToUtc(date, hm, timeZone), timeZone });
  const ok = await writeGoogleEvent(t.data.calendarId, t.data.eventId, {
    summary: v.title,
    start: time(v.date, v.start_time || "00:00"),
    end: v.all_day ? time(addDays(v.date, 1), "00:00") : time(v.date, v.end_time || v.start_time || "00:00"),
    location: v.location ?? "",
    // Solo si la cambiaste: así no se pierde el formato que tenga en Google.
    ...(v.description === undefined ? {} : { description: v.description }),
  });
  if (!ok) return { ok: false, error: "Couldn't update the event in Google Calendar." };
  revalidatePath("/calendar");
  return { ok: true };
}

export async function deleteGoogleEvent(target: Ref): Promise<Result> {
  await requireUser();
  const t = ref.safeParse(target);
  if (!t.success) return { ok: false, error: "Invalid data" };
  if (!(await writeGoogleEvent(t.data.calendarId, t.data.eventId, null))) return { ok: false, error: "Couldn't delete the event in Google Calendar." };
  revalidatePath("/calendar");
  return { ok: true };
}
