"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth/client";

export function GoogleSignInButton({
  callbackURL,
  label = "Continuar con Google",
}: {
  callbackURL: string;
  label?: string;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignIn() {
    setPending(true);
    setError(null);

    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL,
    });

    if (result.error) {
      setError("No se pudo iniciar el acceso con Google. Inténtalo nuevamente.");
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={handleSignIn}
        disabled={pending}
        className="flex h-11 w-full items-center justify-center rounded-xl bg-ink px-4 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
      >
        {pending ? "Conectando con Google…" : label}
      </button>
      {error ? (
        <p role="alert" className="rounded-xl border border-red/20 bg-red/5 px-3 py-2.5 text-xs leading-5 text-red">
          {error}
        </p>
      ) : null}
    </div>
  );
}
