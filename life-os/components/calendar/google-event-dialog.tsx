"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ExternalLink, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useResetOnOpen } from "@/lib/use-reset-on-open";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { FieldError, Label } from "@/components/ui/label";
import { formatDay } from "@/lib/format";
import { deleteGoogleEvent, saveGoogleEvent } from "@/lib/google/actions";
import { googleEventSchema, type GoogleEventInput } from "@/lib/google/schema";
import type { CalEvent } from "@/lib/calendar/queries";

/** Evento de Google Calendar: se ve aquí y, si se puede, se edita o borra directamente en Google. */
export function GoogleEventDialog({ open, onOpenChange, event }: { open: boolean; onOpenChange: (o: boolean) => void; event: CalEvent }) {
  const g = event.google!;
  const target = { calendarId: g.calendar_id, eventId: g.event_id };
  const [editing, setEditing] = useState(false);
  const { register, handleSubmit, watch, reset, formState } = useForm<GoogleEventInput>({
    resolver: zodResolver(googleEventSchema),
    values: {
      title: event.title, date: event.date, all_day: event.all_day, start_time: event.all_day ? "" : event.start_time, end_time: event.end_time ?? "",
      location: event.location ?? "", description: event.description ?? "",
    },
  });
  useResetOnOpen(open, () => { reset(); setEditing(false); });
  const errs = formState.errors;
  const time = event.all_day ? "All day" : event.end_time ? `${event.start_time}–${event.end_time}` : event.start_time;

  const onSubmit = handleSubmit(async (v) => {
    const r = await saveGoogleEvent(target, { ...v, description: formState.dirtyFields.description ? v.description : undefined });
    if (!r.ok) return void toast.error(r.error);
    toast.success("Event updated");
    onOpenChange(false);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="break-words">{editing ? "Edit event" : event.title}</DialogTitle>
          <DialogDescription>
            {editing ? (g.repeats ? "Only this event changes. To change the whole series, use Google Calendar." : "This changes the event in Google Calendar.") : `${formatDay(event.date, "EEEE, MMMM d, yyyy")} · ${time}`}
          </DialogDescription>
        </DialogHeader>
        {editing ? (
          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="gev-title">Title</Label>
              <Input id="gev-title" {...register("title")} aria-invalid={!!errs.title} autoFocus />
              <FieldError message={errs.title?.message} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gev-date">Date</Label>
              <Input id="gev-date" type="date" {...register("date")} />
              <FieldError message={errs.date?.message} />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-[var(--accent)]" {...register("all_day")} /> All day
            </label>
            {!watch("all_day") && (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="gev-start">Start</Label>
                  <Input id="gev-start" type="time" {...register("start_time")} />
                  <FieldError message={errs.start_time?.message} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="gev-end">End (optional)</Label>
                  <Input id="gev-end" type="time" {...register("end_time")} />
                  <FieldError message={errs.end_time?.message} />
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="gev-loc">Location (optional)</Label>
              <Input id="gev-loc" {...register("location")} />
              <FieldError message={errs.location?.message} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gev-desc">Notes (optional)</Label>
              <Textarea id="gev-desc" {...register("description")} />
              <FieldError message={errs.description?.message} />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => { reset(); setEditing(false); }}>Cancel</Button>
              <Button type="submit" disabled={formState.isSubmitting}>{formState.isSubmitting ? "Saving…" : "Save"}</Button>
            </DialogFooter>
          </form>
        ) : (
          <>
            <div className="space-y-3 text-sm">
              <p className="flex items-center gap-2 text-muted">
                <span className="size-2 shrink-0 rounded-full" style={{ background: g.color }} aria-hidden /> Google Calendar · {g.calendar}
              </p>
              {event.location && <p className="break-words">{event.location}</p>}
              {event.description && <p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words text-muted">{event.description}</p>}
            </div>
            <DialogFooter className="flex-wrap sm:justify-between">
              {g.editable ? (
                <ConfirmDialog
                  trigger={<Button type="button" variant="ghost"><Trash2 /> Delete</Button>}
                  title="Delete this event?"
                  description={`"${event.title}" will be deleted from Google Calendar${g.repeats ? " (only this event, not the whole series)" : ""}.`}
                  onConfirm={async () => {
                    const r = await deleteGoogleEvent(target);
                    if (!r.ok) return void toast.error(r.error);
                    toast.success("Event deleted");
                    // Cierra primero la confirmación y después este diálogo (evita que la página quede bloqueada).
                    setTimeout(() => onOpenChange(false), 0);
                  }}
                />
              ) : <span />}
              <div className="flex flex-wrap gap-2">
                {g.link && <Button asChild variant="secondary"><a href={g.link} target="_blank" rel="noopener noreferrer"><ExternalLink /> Open in Google</a></Button>}
                {g.editable && <Button type="button" onClick={() => setEditing(true)}>Edit</Button>}
              </div>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
