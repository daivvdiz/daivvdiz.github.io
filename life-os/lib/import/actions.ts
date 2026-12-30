"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/supabase/server";

export interface PreviewRow {
  categoria: string;
  destino: string;
  total: number;
  ya_importados: number;
}

export async function previewImport(): Promise<{ ok: true; rows: PreviewRow[]; discarded: number } | { ok: false; error: string }> {
  const { supabase } = await requireUser();
  const [{ data, error }, discarded] = await Promise.all([
    supabase.rpc("preview_segundo_cerebro_import"),
    supabase.from("legacy_unmapped").select("legacy_registro_id", { count: "exact", head: true }).eq("resolved", true),
  ]);
  if (error || discarded.error) {
    return { ok: false, error: "Couldn't read Segundo Cerebro. Have you run the LIFE OS migrations in Supabase?" };
  }
  return {
    ok: true,
    discarded: discarded.count ?? 0,
    rows: (data as PreviewRow[]).map((r) => ({ ...r, total: Number(r.total), ya_importados: Number(r.ya_importados) })),
  };
}

export async function runImport(): Promise<{ ok: true; result: Record<string, number> } | { ok: false; error: string }> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("import_segundo_cerebro");
  if (error) return { ok: false, error: "The import didn't finish. Your original data is untouched." };
  revalidatePath("/", "layout");
  return { ok: true, result: (data ?? {}) as Record<string, number> };
}

type Client = Awaited<ReturnType<typeof requireUser>>["supabase"];

// Tablas donde map_registro deja la referencia al registro original.
const COPIED_TO = ["transactions", "career_positions", "daily_accomplishments", "skill_levels", "workout_exercises", "legacy_unmapped"] as const;
const PAGE = 1000;

/** Registros originales sin copiar. Mismo criterio que legacy_is_imported (migración 2). */
async function pendingRecords(supabase: Client) {
  const seen = new Set<number>();
  for (const table of COPIED_TO) {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from(table)
        .select("legacy_registro_id")
        .not("legacy_registro_id", "is", null)
        .order("legacy_registro_id")
        .range(from, from + PAGE - 1);
      if (error) throw error;
      for (const r of data) seen.add(Number(r.legacy_registro_id));
      if (data.length < PAGE) break;
    }
  }
  // Los entrenamientos por tiempo no tienen columna de referencia: la guardan en las notas.
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("workouts")
      .select("notes")
      .like("notes", "segundo-cerebro:%")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const w of data) seen.add(Number(String(w.notes).slice("segundo-cerebro:".length)));
    if (data.length < PAGE) break;
  }

  const pending: { id: number; categoria: string }[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("registros").select("id, categoria").order("id").range(from, from + PAGE - 1);
    if (error) throw error;
    pending.push(...data.filter((r) => !seen.has(Number(r.id))));
    if (data.length < PAGE) break;
  }
  return pending;
}

/**
 * Descarta lo pendiente: lo anota en legacy_unmapped como resuelto, así el importador
 * lo salta y el aviso desaparece. No borra nada de registros.
 */
export async function discardPending(): Promise<{ ok: true; discarded: number } | { ok: false; error: string }> {
  const { supabase, user } = await requireUser();
  const failed = { ok: false as const, error: "Couldn't discard the records. Nothing was changed." };
  let pending: { id: number; categoria: string }[];
  try {
    pending = await pendingRecords(supabase);
  } catch {
    return failed;
  }
  if (pending.length > 0) {
    const { error } = await supabase.from("legacy_unmapped").upsert(
      pending.map((r) => ({ legacy_registro_id: r.id, user_id: user.id, categoria: r.categoria, resolved: true })),
      { onConflict: "legacy_registro_id", ignoreDuplicates: true },
    );
    if (error) return failed;
  }
  revalidatePath("/", "layout");
  return { ok: true, discarded: pending.length };
}
