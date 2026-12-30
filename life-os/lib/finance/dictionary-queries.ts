import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissing } from "@/lib/market/queries";
import type { DescriptionGroup, DictionaryEntry, DictionaryUsage } from "./dictionary";

export async function getDictionary(supabase: SupabaseClient) {
  const r = await supabase.from("transaction_dictionary").select("id, type, description, category_id, payment_method").order("description");
  const missing = isMissing(r.error?.code);
  return { entries: (r.data ?? []) as DictionaryEntry[], missing, error: missing ? null : r.error };
}

/** Uso del diccionario y descripciones distintas de todo el historial (no solo del mes). */
export async function getDictionaryOverview(supabase: SupabaseClient) {
  const r = await supabase.rpc("tx_dictionary_overview");
  const d = r.data as { usage: DictionaryUsage[]; groups: DescriptionGroup[] } | null;
  const missing = isMissing(r.error?.code);
  return { usage: d?.usage ?? [], groups: d?.groups ?? [], missing, error: missing ? null : r.error };
}
