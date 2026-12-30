import { z } from "zod";

export const dictionarySchema = z.object({
  type: z.enum(["expense", "income"]),
  description: z.string().trim().min(1, "Enter a description").max(200, "Maximum 200 characters"),
  category_id: z.string().uuid().optional().or(z.literal("")),
  payment_method: z.string().trim().max(60, "Maximum 60 characters").optional().or(z.literal("")),
});
export type DictionaryInput = z.infer<typeof dictionarySchema>;

export interface DictionaryEntry {
  id: string; type: "income" | "expense"; description: string; category_id: string | null; payment_method: string | null;
}
/** Movimientos que usan una entrada y cuántos cambiaría "Update". */
export interface DictionaryUsage { entry_id: string; uses: number; pending: number; descriptions: number; categories: number; payments: number }
/** Descripción distinta entre todos los movimientos, con los valores del más reciente. */
export interface DescriptionGroup {
  type: "income" | "expense"; key: string; description: string; uses: number; last_on: string; spellings: number;
  category_id: string | null; payment_method: string | null; mixed_category: boolean; mixed_payment: boolean; entry_id: string | null;
}

/** Igual que public.tx_key en Supabase: ignora mayúsculas, tildes y espacios de más. */
export const txKey = (s: string) =>
  s.normalize("NFC").toLowerCase().replace(/[áéíóúü]/g, (c) => "aeiouu"["áéíóúü".indexOf(c)]).replace(/\s+/g, " ").trim();
