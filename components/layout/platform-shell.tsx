"use client";

import { Activity, ArrowLeft, Building2, LayoutDashboard, Menu, Settings2, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountMenu } from "@/components/auth/account-menu";
import { BrandMark } from "@/components/brand/brand-mark";
import type { SessionActor } from "@/lib/auth/session";
import { roleLabel } from "@/lib/ui/copy";
import { useEffect, useRef, useState } from "react";

const navigation = [
  { href: "/platform", label: "Resumen", icon: LayoutDashboard },
  { href: "/platform/academies", label: "Academias", icon: Building2 },
  { href: "/platform/support", label: "Registro de eventos", icon: Activity },
  { href: "/platform/settings", label: "Configuración", icon: Settings2 },
];

export function PlatformShell({ children, actor }: Readonly<{ children: React.ReactNode; actor: SessionActor | null }>) {
  const pathname = usePathname();
  const displayName = actor?.fullName ?? "Owner de plataforma";
  const initials = displayName.split(" ").map((word) => word[0]).slice(0, 2).join("").toUpperCase();
  const role = actor?.platformRole ?? "platform_owner";
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileNavigationRef = useRef<HTMLElement | null>(null);
  const lastFocusedElementRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (mobileOpen) {
      lastFocusedElementRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      window.requestAnimationFrame(() => {
        mobileNavigationRef.current?.querySelector<HTMLElement>("a, button, [tabindex]:not([tabindex='-1'])")?.focus();
      });
    } else {
      lastFocusedElementRef.current?.focus();
      lastFocusedElementRef.current = null;
    }

    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  return (
    <div className="min-h-screen bg-background pitch-lines">
      <a href="#platform-main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-blue focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-background">Saltar al contenido principal</a>
      {mobileOpen ? <button type="button" aria-label="Cerrar navegación de plataforma" onClick={() => setMobileOpen(false)} className="fixed inset-0 z-30 bg-black/60 lg:hidden" /> : null}
      {mobileOpen ? <aside ref={mobileNavigationRef} id="platform-mobile-navigation" className="fixed inset-y-0 left-0 z-40 flex w-[280px] flex-col border-r border-line bg-surface-soft px-4 py-5 lg:hidden"><div className="flex items-center justify-between px-2"><span className="font-semibold text-ink">Navegación de plataforma</span><button type="button" aria-label="Cerrar navegación" onClick={() => setMobileOpen(false)} className="rounded-lg p-2 text-muted hover:bg-surface-raised hover:text-ink"><X size={18} aria-hidden="true" /></button></div><nav aria-label="Navegación de plataforma móvil" className="mt-6 space-y-1">{navigation.map((item) => { const Icon = item.icon; const active = item.href === "/platform" ? pathname === "/platform" : pathname.startsWith(item.href); return <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)} aria-current={active ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm ${active ? "bg-blue/10 text-ink" : "text-muted hover:bg-surface-raised hover:text-ink"}`}><Icon size={17} aria-hidden="true" />{item.label}</Link>; })}</nav></aside> : null}
      <aside className="fixed inset-y-0 left-0 hidden w-[272px] flex-col border-r border-line bg-surface-soft px-4 py-5 lg:flex">
        <Link href="/platform" className="flex items-center gap-3 px-2">
          <BrandMark variant="avatar" size={40} alt="" className="shrink-0 rounded-xl" />
          <span><span className="block text-[15px] font-semibold tracking-tight text-ink">Cracks-Bot</span><span className="mt-0.5 block font-mono text-[10px] uppercase tracking-[0.18em] text-blue">Control plane</span></span>
        </Link>

        <div className="mt-8 rounded-2xl border border-blue/20 bg-blue/5 px-3 py-3"><div className="flex items-center gap-2 text-xs text-blue"><ShieldCheck size={14} aria-hidden="true" />Acceso de plataforma</div><p className="mt-2 text-sm font-medium text-ink">Espacio de plataforma</p><p className="mt-1 text-xs leading-5 text-muted">Todas las academias, una sola vista.</p></div>

        <nav aria-label="Navegación de plataforma" className="mt-8 flex-1"><p className="px-3 font-mono text-[10px] uppercase tracking-[0.18em] text-subtle">Administración</p><div className="mt-2 space-y-1">{navigation.map((item) => { const Icon = item.icon; const active = item.href === "/platform" ? pathname === "/platform" : pathname.startsWith(item.href); return <Link key={item.href} href={item.href} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm transition-colors ${active ? "bg-blue/10 text-ink" : "text-muted hover:bg-surface-raised hover:text-ink"}`}><span className={`flex size-9 items-center justify-center rounded-lg border ${active ? "border-blue/25 bg-blue/10 text-blue" : "border-line bg-surface-soft text-subtle"}`}><Icon size={17} aria-hidden="true" /></span><span>{item.label}</span>{active ? <span className="ml-auto size-1.5 rounded-full bg-blue" /> : null}</Link> })}</div></nav>

        <div className="border-t border-line pt-4"><Link href="/" className="flex items-center gap-2 rounded-xl px-3 py-3 text-xs text-muted hover:bg-surface-raised hover:text-ink"><ArrowLeft size={15} aria-hidden="true" />Volver a academia</Link><div className="mt-3 flex items-center gap-3 rounded-xl bg-surface px-3 py-3"><span className="flex size-8 items-center justify-center rounded-full bg-blue/15 text-xs font-semibold text-blue">{initials}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{displayName}</span><span className="block text-xs text-subtle">{roleLabel(role)}</span></span></div></div>
      </aside>

      <div className="min-h-screen lg:pl-[272px]"><header className="sticky top-0 z-20 border-b border-line bg-background/90 backdrop-blur-xl"><div className="flex h-[72px] items-center justify-between gap-4 px-5 sm:px-8 lg:px-10"><div className="flex items-center gap-3"><button type="button" onClick={() => setMobileOpen(true)} aria-label="Abrir navegación de plataforma" aria-expanded={mobileOpen} aria-controls="platform-mobile-navigation" className="rounded-xl border border-line bg-surface p-2.5 text-muted hover:border-line-strong hover:text-ink lg:hidden"><Menu size={18} aria-hidden="true" /></button><div><div className="flex items-center gap-2 text-xs text-blue"><Building2 size={13} aria-hidden="true" />Administración SaaS</div><h1 className="mt-1 text-lg font-semibold tracking-tight text-ink">Control de plataforma</h1></div></div><div className="flex items-center gap-3"><span className="hidden rounded-md border border-blue/20 bg-blue/5 px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-blue sm:inline-flex">{roleLabel(role)}</span><span className="size-2 rounded-full bg-lime" /><AccountMenu actor={actor} settingsHref="/platform/settings" /></div></div></header><main id="platform-main-content" className="mx-auto min-h-[calc(100vh-72px)] max-w-[1480px] px-5 py-7 sm:px-8 lg:px-10 lg:py-9">{children}</main></div>
    </div>
  );
}
