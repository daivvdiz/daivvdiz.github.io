"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export interface TabItem {
  key: string;
  label: string;
  href: string;
  count?: number;
}

/** Pestañas de una sección. Si no caben, se deslizan de lado y la activa siempre queda a la vista. */
export function TabNav({ label, items, active, className }: { label: string; items: TabItem[]; active: string; className?: string }) {
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = nav.current;
    const current = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!el || !current) return;
    const a = el.getBoundingClientRect();
    const b = current.getBoundingClientRect();
    // Solo mueve las pestañas; scrollIntoView también movería la página.
    el.scrollLeft += b.left + b.width / 2 - (a.left + a.width / 2);
  }, [active]);

  return (
    <nav ref={nav} aria-label={label} className={cn("no-scrollbar -mx-4 mb-5 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0", className)}>
      <div className="flex w-max gap-1 rounded-md border border-border p-0.5">
        {items.map((t) => (
          <Link key={t.key} href={t.href} aria-current={active === t.key ? "page" : undefined}
            className={cn("whitespace-nowrap rounded px-3 py-1.5 text-xs pointer-coarse:py-2.5", active === t.key ? "bg-accent-soft text-foreground" : "text-muted hover:text-foreground")}>
            {t.label}{!!t.count && <span className="ml-1 tabular-nums text-muted">{t.count}</span>}
          </Link>
        ))}
      </div>
    </nav>
  );
}
