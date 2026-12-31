import { z } from "zod";

const time = z.string().regex(/^\d{2}:\d{2}$/, "Invalid time").optional().or(z.literal(""));

export const googleEventSchema = z
  .object({
    title: z.string().trim().min(1, "Enter a title").max(1000, "Maximum 1000 characters"),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
    all_day: z.boolean(),
    start_time: time,
    end_time: time,
    location: z.string().trim().max(1000).optional(),
    description: z.string().trim().max(8000).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.all_day) return;
    if (!v.start_time) ctx.addIssue({ code: "custom", path: ["start_time"], message: "Enter the start time" });
    if (v.start_time && v.end_time && v.end_time < v.start_time) ctx.addIssue({ code: "custom", path: ["end_time"], message: "The end time must be after the start" });
  });

export type GoogleEventInput = z.input<typeof googleEventSchema>;
