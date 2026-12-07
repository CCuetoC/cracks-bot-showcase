"use client";

import { ChevronDown, LogOut, Settings2, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth/client";
import type { SessionActor } from "@/lib/auth/session";
import { roleLabel as visibleRoleLabel } from "@/lib/ui/copy";

type AccountActor = Pick<SessionActor, "fullName" | "email" | "platformRole" | "memberships">;

type AccountMenuProps = Readonly<{
  actor: AccountActor | null;
  settingsHref: string;
}>;

function initialsFor(name: string) {
  return name
    .split(" ")
    .map((word) => word[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function roleLabel(actor: AccountActor | null) {
  const role = actor?.platformRole ?? actor?.memberships[0]?.role;
  return role ? visibleRoleLabel(role) : "Vista demo";
}

export function AccountMenu({ actor, settingsHref }: AccountMenuProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const displayName = actor?.fullName ?? "Vista demo";
  const displayEmail = actor?.email ?? "Modo local";
  const initials = initialsFor(actor?.fullName ?? "Demo") || "D";
  const menuId = "account-menu";

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  const signOut = async () => {
    setIsSigningOut(true);
    setError(null);

    try {
      await authClient.signOut();
      router.push("/login?logged_out=1");
    } catch {
      setIsSigningOut(false);
      setError("No se pudo cerrar la sesión. Intenta nuevamente.");
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`Abrir menú de cuenta de ${displayName}`}
        aria-controls={menuId}
        aria-expanded={open}
        onClick={() => {
          setError(null);
          setOpen((current) => !current);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className="flex min-w-0 items-center gap-2 rounded-xl border border-line bg-surface px-2 py-1.5 text-left transition-colors hover:border-line-strong hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime focus-visible:ring-offset-2 focus-visible:ring-offset-background touch-manipulation"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-blue/15 text-xs font-semibold text-blue">
          {initials}
        </span>
        <span className="hidden min-w-0 max-w-[12rem] sm:block">
          <span className="block truncate text-xs font-medium text-ink">{displayName}</span>
          <span className="mt-0.5 block truncate text-[10px] capitalize text-subtle">{roleLabel(actor)}</span>
        </span>
        <ChevronDown
          size={15}
          aria-hidden="true"
          className={`shrink-0 text-subtle transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open ? (
        <>
          <button
            type="button"
            aria-label="Cerrar menú de cuenta"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-30 cursor-default"
          />
          <div
            id={menuId}
            role="menu"
            aria-label="Menú de cuenta"
            className="absolute right-0 top-[calc(100%+0.75rem)] z-40 w-72 rounded-2xl border border-line bg-surface p-2 shadow-2xl shadow-black/30"
          >
            <div className="rounded-xl bg-surface-soft px-3 py-3">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue/15 text-xs font-semibold text-blue">
                  {initials}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{displayName}</p>
                  <p className="mt-0.5 truncate text-xs text-muted">{displayEmail}</p>
                  <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-subtle">
                    {roleLabel(actor)}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-2 space-y-1">
              {actor ? (
                <Link
                  href={settingsHref}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted transition-colors hover:bg-surface-raised hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime touch-manipulation"
                >
                  <Settings2 size={16} aria-hidden="true" />
                  Configuración
                </Link>
              ) : null}
              {actor ? (
                <button
                  type="button"
                  role="menuitem"
                  disabled={isSigningOut}
                  onClick={signOut}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-red transition-colors hover:bg-red/10 disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red touch-manipulation"
                >
                  <LogOut size={16} aria-hidden="true" />
                  {isSigningOut ? "Cerrando sesión…" : "Cerrar sesión"}
                </button>
              ) : (
                <Link
                  href="/login"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-lime transition-colors hover:bg-lime/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime touch-manipulation"
                >
                  <UserRound size={16} aria-hidden="true" />
                  Iniciar sesión
                </Link>
              )}
            </div>

            {error ? (
              <p aria-live="polite" className="mt-2 rounded-xl border border-red/20 bg-red/5 px-3 py-2 text-xs leading-5 text-red">
                {error}
              </p>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
