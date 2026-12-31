"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight, ExternalLink, FileText, Folder, Search, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CloudItem, CloudPage } from "@/lib/cloud/types";
import { formatDay } from "@/lib/format";

type Crumb = { id: string; name: string };
type Problem = "not_connected" | "unavailable";

const size = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
const row = "flex min-w-0 w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-surface/60";

/** Carpetas y archivos de una nube conectada, leídos en vivo. */
export function CloudFiles({ provider, name, connectHref }: { provider: "google" | "microsoft"; name: string; connectHref: string }) {
  const [path, setPath] = useState<Crumb[]>([]);
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<CloudItem[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const request = useRef<AbortController | null>(null);
  const folder = path.at(-1)?.id ?? "";

  const load = useCallback(async (page: string | null) => {
    request.current?.abort();
    const ctl = new AbortController();
    request.current = ctl;
    setProblem(null);
    if (page) setMore(true);
    else {
      setItems(null);
      setNext(null);
    }
    try {
      const qs = new URLSearchParams({ folder, q: search, page: page ?? "" });
      const res = await fetch(`/api/cloud/${provider}/files?${qs}`, { cache: "no-store", signal: ctl.signal });
      const body = (await res.json()) as CloudPage & { error?: string };
      if (ctl.signal.aborted) return;
      if (!res.ok) setProblem(body.error === "not_connected" ? "not_connected" : "unavailable");
      else {
        setItems((old) => (page ? [...(old ?? []), ...body.items] : body.items));
        setNext(body.next);
      }
    } catch {
      if (ctl.signal.aborted) return;
      setProblem("unavailable");
    }
    setMore(false);
  }, [provider, folder, search]);

  useEffect(() => {
    void load(null);
    return () => request.current?.abort();
  }, [load]);

  const go = (to: Crumb[]) => {
    setText("");
    setSearch("");
    setPath(to);
  };
  // OneDrive ordena solo por nombre; aquí las carpetas van primero en las dos nubes.
  const sorted = items && [...items.filter((i) => i.isFolder), ...items.filter((i) => !i.isFolder)];
  const atRoot = !path.length && !search;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Folder path" className="flex min-w-0 flex-wrap items-center gap-0.5 text-sm">
          <button type="button" className="rounded px-1.5 py-0.5 hover:bg-surface" aria-current={atRoot ? "page" : undefined} onClick={() => go([])}>{name}</button>
          {path.map((p, i) => (
            <span key={`${i}-${p.id}`} className="inline-flex min-w-0 items-center gap-0.5">
              <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden />
              <button type="button" className="truncate rounded px-1.5 py-0.5 hover:bg-surface" aria-current={!search && i === path.length - 1 ? "page" : undefined} onClick={() => go(path.slice(0, i + 1))}>{p.name}</button>
            </span>
          ))}
        </nav>
        <form className="flex w-full gap-1 sm:w-auto" onSubmit={(e) => { e.preventDefault(); setSearch(text.trim()); }}>
          <Input type="search" aria-label={`Search ${name}`} placeholder={`Search ${name}`} maxLength={100} value={text}
            onChange={(e) => { setText(e.target.value); if (!e.target.value) setSearch(""); }} />
          <Button size="icon" variant="secondary" aria-label="Search"><Search /></Button>
        </form>
      </div>
      {search && <p className="text-xs text-muted">Results in all of {name} for “{search}”.</p>}

      {problem === "not_connected" ? (
        <div className="space-y-2 py-4 text-center text-sm">
          <p className="text-muted">{name} ended the connection on this device.</p>
          <Button asChild size="sm"><a href={connectHref}>Connect again</a></Button>
        </div>
      ) : problem && !sorted ? (
        <div className="space-y-2 py-4 text-center text-sm">
          <p className="text-danger">Couldn&apos;t load {name}.</p>
          <Button size="sm" variant="secondary" onClick={() => load(null)}>Try again</Button>
        </div>
      ) : !sorted ? (
        <p className="py-4 text-sm text-muted">Loading…</p>
      ) : (
        <>
          {!sorted.length && !(provider === "google" && atRoot) ? (
            <p className="py-4 text-center text-sm text-muted">{search ? "No files match the search." : "Empty folder."}</p>
          ) : (
            <ul className="divide-y divide-border rounded-md border border-border">
              {provider === "google" && atRoot && (
                <li><button type="button" className={row} onClick={() => go([{ id: "shared", name: "Shared with me" }])}><Users className="size-4 shrink-0 text-muted" aria-hidden /> Shared with me</button></li>
              )}
              {sorted.map((f) => {
                const label = (
                  <>
                    {f.isFolder ? <Folder className="size-4 shrink-0 text-muted" aria-hidden /> : <FileText className="size-4 shrink-0 text-muted" aria-hidden />}
                    <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    {!f.isFolder && (
                      <span className="shrink-0 text-[11px] tabular-nums text-muted">
                        {[f.size !== null && size(f.size), f.modified && formatDay(f.modified.slice(0, 10), "MMM d, yy")].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </>
                );
                return (
                  <li key={f.id}>
                    {f.folderId !== null ? (
                      <button type="button" className={row} onClick={() => go([...(search ? [] : path), { id: f.folderId!, name: f.name }])}>{label}</button>
                    ) : f.url ? (
                      <a className={row} href={f.url} target="_blank" rel="noopener noreferrer">{label}<ExternalLink className="size-3.5 shrink-0 text-muted" aria-label={`Opens in ${name}`} /></a>
                    ) : (
                      <span className={row}>{label}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {next && (
            <div className="text-center">
              {problem && <p className="mb-1 text-sm text-danger">Couldn&apos;t load more files.</p>}
              <Button size="sm" variant="secondary" disabled={more} onClick={() => load(next)}>{more ? "Loading…" : "Load more"}</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
