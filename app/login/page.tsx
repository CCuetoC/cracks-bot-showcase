import type { Metadata } from "next";
import { ArrowUpRight, Building2, MessageCircle, ShieldCheck } from "lucide-react";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { BrandMark } from "@/components/brand/brand-mark";
import { getAppUrl, getTelegramBotUsername } from "@/lib/config/env";

export const metadata: Metadata = {
  title: "Acceso para academias",
  description: "Acceso para dueños, administradores y personal de academias.",
};

const errorMessages: Record<string, string> = {
  google_not_configured: "El acceso con Google todavía no está configurado.",
  oauth_state_invalid: "La sesión de acceso expiró. Vuelve a intentarlo.",
  google_exchange_failed: "Google no pudo completar el acceso.",
  google_profile_invalid: "Google no entregó un perfil verificable.",
  account_not_provisioned: "Esta cuenta no tiene acceso a un panel web.",
  account_inactive: "La cuenta está inactiva. Contacta al administrador.",
  oauth_missing_parameters: "Google canceló o incompletó el acceso.",
  auth_start_failed: "No se pudo iniciar el acceso.",
  auth_callback_failed: "No se pudo completar el acceso.",
};

type LoginPageProps = {
  searchParams: Promise<{
    error?: string;
    next?: string;
    logged_out?: string;
    invitation?: string;
  }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const next =
    params.next && params.next.startsWith("/") && !params.next.startsWith("//")
      ? params.next
      : "/";
  const errorMessage = params.error ? errorMessages[params.error] ?? "No se pudo iniciar sesión." : null;
  const telegramBotUsername = getTelegramBotUsername();
  const telegramUrl = telegramBotUsername ? `https://t.me/${telegramBotUsername}` : null;
  const academyLoginUrl = new URL("/login", getAppUrl()).toString();

  return (
    <main className="flex min-h-screen items-center justify-center overflow-x-hidden bg-background px-5 py-10 pitch-lines sm:px-8">
      <section className="w-full max-w-4xl rounded-2xl border border-line bg-surface p-6 shadow-2xl shadow-black/10 sm:p-8 lg:p-10">
        <div className="flex items-center gap-3">
          <BrandMark variant="avatar" size={44} alt="" className="shrink-0 rounded-xl" />
          <div>
            <p className="text-base font-semibold text-ink">Cracks-Bot</p>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">
              Operaciones para academias
            </p>
          </div>
        </div>

        <div className="mt-8 max-w-2xl">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-lime">
            Acceso para tu academia
          </p>
          <h1 className="mt-2 text-balance text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Administra tu academia desde un solo lugar
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted">
            Este es el acceso web para dueños, administradores y personal autorizado de centros
            deportivos. Las familias y los atletas operan desde Telegram.
          </p>
        </div>

        {errorMessage ? (
          <p className="mt-5 rounded-xl border border-red/20 bg-red/5 px-3 py-2.5 text-xs leading-5 text-red" role="alert">
            {errorMessage}
          </p>
        ) : null}
        {params.logged_out ? (
          <p className="mt-5 rounded-xl border border-lime/20 bg-lime/5 px-3 py-2.5 text-xs leading-5 text-lime" role="status">
            Sesión cerrada correctamente.
          </p>
        ) : null}

        <div className="mt-7 grid gap-4 md:grid-cols-2 md:items-stretch">
          <article className="flex h-full flex-col rounded-2xl border border-lime/25 bg-lime/5 p-5">
            <div className="flex items-center gap-2 text-lime">
              <span className="flex size-9 items-center justify-center rounded-lg border border-lime/25 bg-lime/10">
                <Building2 size={17} aria-hidden="true" />
              </span>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em]">
                Acceso administrativo
              </p>
            </div>
            <h2 className="mt-5 text-lg font-semibold text-ink">Dueño o administrador</h2>
            <p className="mt-2 text-sm leading-6 text-muted md:min-h-12">
              Gestiona horarios, asistencia, familias, cobranzas y comprobantes de tu academia.
            </p>
            <div className="mt-3">
              <GoogleSignInButton callbackURL={next} label="Acceder con Google" />
              <p className="mt-3 min-h-10 text-xs leading-5 text-subtle">
                El sistema reconoce si perteneces a una academia o al equipo de Cracks-Bot y te
                lleva al panel correspondiente.
              </p>
            </div>
          </article>

          <article className="flex h-full flex-col rounded-2xl border border-blue/20 bg-blue/5 p-5">
            <div className="flex items-center gap-2 text-blue">
              <span className="flex size-9 items-center justify-center rounded-lg border border-blue/25 bg-blue/10">
                <MessageCircle size={17} aria-hidden="true" />
              </span>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em]">
                Acceso por Telegram
              </p>
            </div>
            <h2 className="mt-5 text-lg font-semibold text-ink">Apoderado o atleta</h2>
            <p className="mt-2 text-sm leading-6 text-muted md:min-h-12">
              Consulta clases, estado de cuenta y envía comprobantes sin crear una contraseña web.
            </p>
            <div className="mt-3">
              {telegramUrl ? (
                <a
                  href={telegramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-blue/30 bg-blue/10 px-4 text-sm font-semibold text-blue transition-colors hover:border-blue/50 hover:bg-blue/15 hover:text-ink"
                >
                  Abrir Cracks App Bot
                  <ArrowUpRight size={15} aria-hidden="true" />
                </a>
              ) : (
                <p className="rounded-xl border border-amber/20 bg-amber/5 px-3 py-2.5 text-xs leading-5 text-amber" role="status">
                  El enlace de Telegram aún no está configurado. Contacta a la academia.
                </p>
              )}
              <p className="mt-3 min-h-10 text-xs leading-5 text-subtle">
                La vinculación se valida dentro del bot mediante una invitación de la academia.
              </p>
            </div>
          </article>
        </div>

        {params.invitation ? (
          <p className="mt-5 rounded-xl border border-blue/20 bg-blue/5 px-3 py-2.5 text-xs leading-5 text-blue" role="status">
            Recibiste una invitación. Ingresa con el mismo correo al que fue enviada para activar
            tu acceso.
          </p>
        ) : null}

        <div className="mt-6 flex items-start gap-3 rounded-xl border border-line bg-surface-soft px-4 py-3">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-lime" aria-hidden="true" />
          <p className="text-xs leading-5 text-subtle">
            El acceso web se concede únicamente a cuentas invitadas o autorizadas. El enlace que
            se comparte con una academia es{" "}
            <span className="break-all font-medium text-ink">{academyLoginUrl}</span>.
          </p>
        </div>
      </section>
    </main>
  );
}
