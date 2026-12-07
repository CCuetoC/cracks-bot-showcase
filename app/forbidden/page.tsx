import Link from "next/link";

export default function ForbiddenPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5 py-10 pitch-lines">
      <section className="max-w-md rounded-2xl border border-line bg-surface p-7 text-center">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-red">403</p>
        <h1 className="mt-2 text-2xl font-semibold text-ink">Acceso restringido</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          Tu cuenta está autenticada, pero no tiene permisos para esta área.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex h-10 items-center justify-center rounded-lg bg-lime px-4 text-xs font-semibold text-background"
        >
          Volver
        </Link>
      </section>
    </main>
  );
}
