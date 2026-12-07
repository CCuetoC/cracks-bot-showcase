"use client";

import type { LucideIcon } from "lucide-react";
import {
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarDays,
  ClipboardCheck,
  CreditCard,
  LayoutDashboard,
  Menu,
  Settings2,
  ShieldCheck,
  UsersRound,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BrandMark } from "@/components/brand/brand-mark";
import { AccountMenu } from "@/components/auth/account-menu";
import type { SessionActor } from "@/lib/auth/session";
import { academyStatusLabel, roleLabel as visibleRoleLabel } from "@/lib/ui/copy";

type NavigationItem = {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
};

const primaryNavigation: NavigationItem[] = [
  {
    href: "/",
    label: "Resumen",
    description: "La cancha completa",
    icon: LayoutDashboard,
  },
  {
    href: "/attendance",
    label: "Asistencia",
    description: "Pase rápido por grupo",
    icon: ClipboardCheck,
  },
  {
    href: "/schedules",
    label: "Horarios",
    description: "Turnos y calendario",
    icon: CalendarDays,
  },
  {
    href: "/families",
    label: "Familias",
    description: "Deudas y seguimiento",
    icon: UsersRound,
  },
  {
    href: "/payments",
    label: "Comprobantes",
    description: "Verificación automática y revisión manual",
    icon: CreditCard,
  },
];

const secondaryNavigation: NavigationItem[] = [
  {
    href: "/platform",
    label: "Control de plataforma",
    description: "Tus academias y métricas",
    icon: Building2,
  },
  {
    href: "/settings",
    label: "Configuración",
    description: "Academia e integraciones",
    icon: Settings2,
  },
];

function NavigationLink({
  item,
  onNavigate,
  academyId,
}: {
  item: NavigationItem;
  onNavigate: () => void;
  academyId?: string | null;
}) {
  const pathname = usePathname();
  const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
  const Icon = item.icon;

  return (
    <Link
      href={academyId ? `${item.href}?academyId=${academyId}` : item.href}
      onClick={onNavigate}
      aria-current={isActive ? "page" : undefined}
      className={`group flex items-center gap-3 rounded-xl px-3 py-3 transition-colors ${
        isActive
          ? "bg-lime/10 text-ink"
          : "text-muted hover:bg-surface-raised hover:text-ink"
      }`}
    >
      <span
        className={`flex size-9 shrink-0 items-center justify-center rounded-lg border ${
          isActive
            ? "border-lime/25 bg-lime/10 text-lime"
            : "border-line bg-surface-soft text-subtle group-hover:border-line-strong group-hover:text-ink"
        }`}
      >
        <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium">{item.label}</span>
        <span className="mt-0.5 block truncate text-xs text-subtle">{item.description}</span>
      </span>
      {isActive ? <span className="ml-auto size-1.5 rounded-full bg-lime" /> : null}
    </Link>
  );
}

type DashboardShellProps = Readonly<{
  children: React.ReactNode;
  academy: {
    id: string;
    displayName: string;
    status: string;
    timezone: string;
  } | null;
  actor: Pick<SessionActor, "fullName" | "email" | "platformRole" | "memberships"> | null;
}>;

export function DashboardShell({ children, academy, actor }: DashboardShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileNavigationRef = useRef<HTMLElement | null>(null);
  const lastFocusedElementRef = useRef<HTMLElement | null>(null);
  const pathname = usePathname();
  const currentItem = [...primaryNavigation, ...secondaryNavigation].find((item) =>
    item.href === "/" ? pathname === "/" : pathname.startsWith(item.href),
  );

  const closeMobile = () => setMobileOpen(false);
  const initials = (actor?.fullName ?? "Demo")
    .split(" ")
    .map((word) => word[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const academyId = academy?.id ?? null;
  const visibleSecondaryNavigation = actor?.platformRole
    ? secondaryNavigation
    : secondaryNavigation.filter((item) => item.href !== "/platform");
  const accountRole = actor?.platformRole ?? actor?.memberships[0]?.role;

  useEffect(() => {
    if (mobileOpen) {
      lastFocusedElementRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      window.requestAnimationFrame(() => {
        mobileNavigationRef.current?.querySelector<HTMLElement>("a, button, select, input, [tabindex]:not([tabindex='-1'])")?.focus();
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
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-lime focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-background">Saltar al contenido principal</a>
      {mobileOpen ? (
        <button
          type="button"
          aria-label="Cerrar menú"
          onClick={closeMobile}
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
        />
      ) : null}

      <aside
        id="dashboard-navigation"
        ref={mobileNavigationRef}
        className={`fixed inset-y-0 left-0 z-40 w-[292px] flex-col border-r border-line bg-surface-soft px-4 py-5 transition-transform duration-200 ${
          mobileOpen ? "flex translate-x-0" : "hidden -translate-x-full lg:flex lg:translate-x-0"
        }`}
      >
        <div className="flex items-center justify-between px-2">
          <Link href="/" onClick={closeMobile} className="flex items-center gap-3">
            <BrandMark variant="avatar" size={40} alt="" className="shrink-0 rounded-xl" />
            <span>
              <span className="block text-[15px] font-semibold tracking-tight text-ink">Cracks-Bot</span>
              <span className="mt-0.5 block font-mono text-[10px] uppercase tracking-[0.18em] text-subtle">
                Operaciones
              </span>
            </span>
          </Link>
          <button
            type="button"
            onClick={closeMobile}
            aria-label="Cerrar navegación"
            className="rounded-lg p-2 text-muted hover:bg-surface-raised hover:text-ink lg:hidden"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="mt-8 rounded-2xl border border-line bg-surface px-3 py-3">
          <div className="flex items-center gap-2 text-xs text-muted">
            <span className="size-2 rounded-full bg-lime shadow-[0_0_12px_rgba(198,243,107,0.7)]" />
            Academia activa
          </div>
          <div className="mt-2 flex items-end justify-between gap-3">
            <span className="truncate text-sm font-medium text-ink">
              {academy?.displayName ?? "Academia de prueba"}
            </span>
            <span className="rounded-md border border-lime/20 bg-lime/10 px-1.5 py-0.5 font-mono text-[10px] uppercase text-lime">
              {academy ? academyStatusLabel(academy.status) : "Vista demo"}
            </span>
          </div>
          {actor && actor.memberships.length > 1 ? (
            <label className="mt-3 block">
              <span className="sr-only">Academia activa</span>
              <select
                defaultValue={academyId ?? undefined}
                onChange={async (event) => {
                  await fetch("/api/academy/context", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ academyId: event.target.value }),
                  });
                  window.location.reload();
                }}
                className="h-9 w-full rounded-lg border border-line bg-surface-soft px-2 text-xs text-ink outline-none focus:border-lime/50"
              >
                {actor.memberships.map((membership) => (
                  <option key={membership.academyId} value={membership.academyId}>
                    {membership.academyName}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>

        <nav aria-label="Navegación principal" className="mt-7 flex-1">
          <p className="px-3 font-mono text-[10px] uppercase tracking-[0.18em] text-subtle">Operación</p>
          <div className="mt-2 space-y-1">
            {primaryNavigation.map((item) => (
              <NavigationLink key={item.href} item={item} onNavigate={closeMobile} academyId={academyId} />
            ))}
          </div>

          <p className="mt-8 px-3 font-mono text-[10px] uppercase tracking-[0.18em] text-subtle">Sistema</p>
          <div className="mt-2 space-y-1">
            {visibleSecondaryNavigation.map((item) => (
              <NavigationLink key={item.href} item={item} onNavigate={closeMobile} academyId={academyId} />
            ))}
          </div>

          <Link
            href="/portal"
            target="_blank"
            className="mt-6 flex items-center justify-between rounded-xl border border-dashed border-line-strong px-3 py-3 text-sm text-muted transition-colors hover:border-blue/40 hover:bg-blue/5 hover:text-ink"
          >
            <span className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-lg bg-blue/10 text-blue">
                <ShieldCheck size={17} aria-hidden="true" />
              </span>
              Vista de familias y atletas <span className="sr-only">(se abre en una pestaña nueva)</span>
            </span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </nav>

        <div className="border-t border-line pt-4">
          <div className="flex items-center gap-3 rounded-xl px-2 py-2">
            <span className="flex size-9 items-center justify-center rounded-full bg-blue/15 text-sm font-semibold text-blue">
              {initials}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-ink">{actor?.fullName ?? "Vista demo"}</span>
              <span className="block truncate text-xs text-subtle">{visibleRoleLabel(accountRole)}</span>
            </span>
            <span className="size-1.5 rounded-full bg-lime" />
          </div>
        </div>
      </aside>

      <div className="min-h-screen lg:pl-[292px]">
        <header className="sticky top-0 z-20 border-b border-line bg-background/90 backdrop-blur-xl">
          <div className="flex h-[72px] items-center justify-between gap-4 px-5 sm:px-8 lg:px-10">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Abrir menú"
                aria-expanded={mobileOpen}
                aria-controls="dashboard-navigation"
                className="rounded-xl border border-line bg-surface p-2.5 text-muted hover:border-line-strong hover:text-ink lg:hidden"
              >
                <Menu size={19} aria-hidden="true" />
              </button>
              <div>
                <div className="flex items-center gap-2 text-xs text-subtle">
                  <BarChart3 size={13} aria-hidden="true" />
                  Centro de control
                </div>
                <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-ink">
                  {currentItem?.label ?? "Resumen"}
                </h1>
              </div>
            </div>
            <div className="flex items-center gap-2 sm:gap-4">
              <div className="hidden items-center gap-2 text-xs text-muted sm:flex">
                <span className="size-1.5 rounded-full bg-lime" />
                Todos los sistemas operativos
              </div>
              <div className="h-5 w-px bg-line" />
              <span className="font-mono text-[11px] text-subtle">{academy?.timezone ?? "America/Lima"}</span>
              <AccountMenu actor={actor} settingsHref={actor?.platformRole ? "/platform/settings" : "/settings"} />
            </div>
          </div>
        </header>

        <main id="main-content" className="mx-auto min-h-[calc(100vh-72px)] max-w-[1480px] px-5 py-7 sm:px-8 lg:px-10 lg:py-9">
          {children}
        </main>
      </div>
    </div>
  );
}
