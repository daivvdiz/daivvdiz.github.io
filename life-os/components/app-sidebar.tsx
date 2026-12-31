"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, ChevronsLeft, ChevronsRight, LogOut, Menu, X } from "lucide-react";
import { MODULES } from "@/lib/modules";
import { cn } from "@/lib/utils";

interface Props {
  name: string;
  email: string;
}

export function AppSidebar({ name, email }: Props) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  // Menús desplegados o plegados a mano; si no, se despliega el de la sección actual.
  const [groups, setGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    // Si no lo has elegido a mano, el menú va plegado en pantallas medianas (tablet en vertical).
    const narrow = window.matchMedia("(max-width: 1023px)");
    const sync = () => {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem("lifeos-sidebar");
      } catch {}
      setCollapsed(saved ? saved === "collapsed" : narrow.matches);
    };
    sync();
    narrow.addEventListener("change", sync);
    return () => narrow.removeEventListener("change", sync);
  }, []);
  useEffect(() => setMobileOpen(false), [pathname]);

  const toggle = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem("lifeos-sidebar", c ? "expanded" : "collapsed");
      } catch {}
      return !c;
    });
  };

  const initials = (name || email).slice(0, 2).toUpperCase();

  const nav = (isMobile: boolean) => (
    <nav aria-label="Secciones" className="flex-1 space-y-0.5 overflow-y-auto px-2 py-2">
      {MODULES.map((m) => {
        const active = pathname === m.href || pathname.startsWith(m.href + "/");
        const Icon = m.icon;
        const compact = collapsed && !isMobile;
        const expanded = !!m.children && (compact ? active : groups[m.href] ?? active);
        return (
          <div key={m.href}>
            <div className="relative">
              <Link
                href={m.href}
                aria-current={active ? "page" : undefined}
                title={compact ? m.label : undefined}
                className={cn(
                  "group relative flex h-9 items-center gap-3 pointer-coarse:h-10 rounded-md px-2.5 text-sm transition-colors",
                  active ? "bg-accent-soft text-foreground" : "text-muted hover:bg-card hover:text-foreground",
                  compact && "justify-center px-0",
                  m.children && !compact && "pr-10",
                )}
              >
                {active && <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-accent" aria-hidden />}
                <Icon className={cn("size-4 shrink-0", active && "text-accent")} aria-hidden />
                {!compact && <span className="truncate">{m.label}</span>}
              </Link>
              {m.children && !compact && (
                <button type="button" aria-expanded={expanded} aria-label={`${expanded ? "Collapse" : "Expand"} ${m.label}`}
                  onClick={() => setGroups((g) => ({ ...g, [m.href]: !expanded }))}
                  className="absolute right-0 top-0 flex h-9 w-9 items-center justify-center rounded-md text-muted hover:text-foreground pointer-coarse:h-10 pointer-coarse:w-10">
                  <ChevronDown className={cn("size-4 transition-transform", !expanded && "-rotate-90")} aria-hidden />
                </button>
              )}
            </div>
            {expanded && (
              <ul className={cn("mt-0.5 space-y-0.5", !compact && "ml-[1.125rem] border-l border-border pl-2")}>
                {m.children!.map((c) => {
                  const on = pathname === c.href;
                  const ChildIcon = c.icon;
                  return (
                    <li key={c.href}>
                      <Link href={c.href} aria-current={on ? "page" : undefined} title={compact ? c.label : undefined}
                        className={cn("flex h-8 items-center gap-2 rounded-md px-2.5 text-[13px] pointer-coarse:h-10 transition-colors",
                          on ? "text-foreground" : "text-muted hover:bg-card hover:text-foreground", compact && "justify-center px-0")}>
                        {compact ? <ChildIcon className={cn("size-3.5", on && "text-accent")} aria-hidden /> : (
                          <><span className={cn("min-w-0 flex-1 truncate", on && "font-medium")}>{c.label}</span>
                            {c.hint && <span className="text-[11px] text-muted">{c.hint}</span>}</>
                        )}
                        {compact && <span className="sr-only">{c.label}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );

  const profile = (isMobile: boolean) => {
    const compact = collapsed && !isMobile;
    return (
      <div className={cn("flex items-center gap-2 border-t border-border p-3", compact && "flex-col")}>
        <Link href="/settings" className="flex min-w-0 flex-1 items-center gap-2 rounded-md p-1 hover:bg-card" title="Profile settings">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent">
            {initials}
          </span>
          {!compact && (
            <span className="min-w-0">
              <span className="block truncate text-sm">{name || "Your profile"}</span>
              <span className="block truncate text-xs text-muted">{email}</span>
            </span>
          )}
        </Link>
        <form action="/auth/signout" method="post">
          <button type="submit" className="rounded-md p-2 text-muted hover:bg-card hover:text-foreground" aria-label="Sign out" title="Sign out">
            <LogOut className="size-4" />
          </button>
        </form>
      </div>
    );
  };

  return (
    <>
      {/* Barra superior en móvil */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur md:hidden">
        <button onClick={() => setMobileOpen(true)} className="-ml-2 rounded-md p-2.5 text-muted hover:text-foreground" aria-label="Open menu">
          <Menu className="size-5" />
        </button>
        <span className="text-sm font-semibold tracking-wide">LIFE OS</span>
      </header>

      {/* Panel móvil */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-black/60" onClick={() => setMobileOpen(false)} aria-label="Close menu" />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col border-r border-border bg-surface pb-[env(safe-area-inset-bottom)]">
            <div className="flex h-14 items-center justify-between px-4">
              <span className="text-sm font-semibold tracking-wide">LIFE OS</span>
              <button onClick={() => setMobileOpen(false)} className="-mr-2 rounded-md p-2.5 text-muted hover:text-foreground" aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            {nav(true)}
            {profile(true)}
          </aside>
        </div>
      )}

      {/* Barra lateral en escritorio */}
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-200 md:flex",
          collapsed ? "w-16" : "w-60",
        )}
      >
        <div className={cn("flex h-14 items-center px-4", collapsed ? "justify-center px-0" : "justify-between")}>
          {!collapsed && <span className="text-sm font-semibold tracking-wide">LIFE OS</span>}
          <button
            onClick={toggle}
            className="rounded-md p-1.5 text-muted hover:bg-card hover:text-foreground"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
          </button>
        </div>
        {nav(false)}
        {profile(false)}
      </aside>
    </>
  );
}
