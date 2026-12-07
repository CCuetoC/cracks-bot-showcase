"use client";

import {
  Archive,
  Check,
  ChevronDown,
  Copy,
  LoaderCircle,
  Pause,
  Pencil,
  Play,
  Plus,
  UsersRound,
  X,
} from "lucide-react";
import type { FormEvent, InputHTMLAttributes } from "react";
import { useState } from "react";
import type { PlatformAcademyRow } from "@/lib/platform/queries";
import {
  academyStatusLabel,
  membershipStatusLabel,
  roleLabel,
  subscriptionStatusLabel,
} from "@/lib/ui/copy";

type AcademyEditForm = {
  displayName: string;
  legalName: string;
  contactEmail: string;
  contactPhone: string;
};

type AcademyMember = {
  id: string;
  fullName: string;
  email: string | null;
  role: string;
  status: string;
};

type OwnerInvitation = {
  id: string;
  email: string | null;
  status: string;
  expiresAt: string;
  isUsable: boolean;
  loginUrl: string | null;
};

type OwnerInvitationStatus = {
  academyStatus: string;
  ownerMembershipActive: boolean;
  defaultEmail: string | null;
  latestInvitation: OwnerInvitation | null;
};

const inputClassName =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none placeholder:text-subtle focus:border-blue/60 focus-visible:ring-2 focus-visible:ring-blue/30";

function Field({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label htmlFor={props.id} className="text-xs text-muted">
      {label}
      <input {...props} className={`${inputClassName} ${props.className ?? ""}`} />
    </label>
  );
}

function planLabel(plan: string) {
  return { starter: "Inicial", pro: "Profesional" }[plan] ?? "Plan actual";
}

function initials(name: string) {
  return name
    .split(" ")
    .map((word) => word[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function AcademyControl({
  initialAcademies,
  canMutate,
}: {
  initialAcademies: PlatformAcademyRow[];
  canMutate: boolean;
}) {
  const [academies, setAcademies] = useState(initialAcademies);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isEditingSaving, setIsEditingSaving] = useState(false);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [membersFor, setMembersFor] = useState<string | null>(null);
  const [members, setMembers] = useState<AcademyMember[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [ownerLoginUrl, setOwnerLoginUrl] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [ownerInvitationWorkingId, setOwnerInvitationWorkingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    displayName: "",
    legalName: "",
    slug: "",
    ownerName: "",
    ownerEmail: "",
    defaultMonthlyFee: "",
    billingDay: "5",
  });
  const [editForm, setEditForm] = useState<AcademyEditForm>({
    displayName: "",
    legalName: "",
    contactEmail: "",
    contactPhone: "",
  });

  const updateStatus = async (
    academy: PlatformAcademyRow,
    status: "active" | "suspended" | "archived",
  ) => {
    const label = academyStatusLabel(status).toLowerCase();
    if (!window.confirm(`¿Cambiar ${academy.displayName} a ${label}?`)) return;

    setWorkingId(academy.id);
    setMessage(null);
    try {
      const response = await fetch("/api/platform/academies", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: academy.id, status }),
      });
      const data = (await response.json()) as {
        academy?: PlatformAcademyRow;
        error?: string;
      };
      if (!response.ok || !data.academy) {
        throw new Error(data.error ?? "No se pudo actualizar la academia.");
      }
      setAcademies((current) =>
        current.map((item) => (item.id === academy.id ? { ...item, status } : item)),
      );
      setMessage("Estado de la academia actualizado.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo actualizar la academia.");
    } finally {
      setWorkingId(null);
    }
  };

  const loadMembers = async (academyId: string) => {
    setMembersFor(academyId);
    try {
      const response = await fetch(`/api/platform/academies/${academyId}/members`);
      const data = (await response.json()) as { members?: AcademyMember[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? "No se pudieron cargar los miembros.");
      setMembers(data.members ?? []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudieron cargar los miembros.");
    }
  };

  const startEditing = (academy: PlatformAcademyRow) => {
    setEditingId(academy.id);
    setEditForm({
      displayName: academy.displayName,
      legalName: academy.legalName,
      contactEmail: academy.contactEmail ?? "",
      contactPhone: academy.contactPhone ?? "",
    });
    setMessage(null);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setIsEditingSaving(false);
  };

  const updateAcademy = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingId) return;
    setIsEditingSaving(true);
    setMessage(null);
    try {
      const response = await fetch("/api/platform/academies", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: editingId,
          displayName: editForm.displayName,
          legalName: editForm.legalName,
          contactEmail: editForm.contactEmail.trim() || null,
          contactPhone: editForm.contactPhone.trim() || null,
        }),
      });
      const data = (await response.json()) as {
        academy?: Partial<PlatformAcademyRow>;
        error?: string;
      };
      if (!response.ok || !data.academy) {
        throw new Error(data.error ?? "No se pudieron guardar los datos.");
      }
      setAcademies((current) =>
        current.map((item) => (item.id === editingId ? { ...item, ...data.academy } : item)),
      );
      setEditingId(null);
      setMessage("Datos generales de la academia actualizados.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudieron guardar los datos.");
    } finally {
      setIsEditingSaving(false);
    }
  };

  const createAcademy = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSaving(true);
    setMessage(null);
    try {
      const response = await fetch("/api/platform/academies", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...form,
          defaultMonthlyFee: Number(form.defaultMonthlyFee),
          billingDay: Number(form.billingDay),
        }),
      });
      const data = (await response.json()) as {
        academy?: PlatformAcademyRow;
        ownerLoginUrl?: string;
        error?: string;
      };
      if (!response.ok || !data.academy) {
        throw new Error(data.error ?? "No se pudo crear la academia.");
      }
      setAcademies((current) => [
        ...current,
        {
          ...data.academy!,
          createdAt: new Date().toISOString(),
          plan: "starter",
          subscriptionStatus: "trialing",
          trialEndsAt: null,
          memberCount: 0,
          athleteCount: 0,
        },
      ]);
      setForm({
        displayName: "",
        legalName: "",
        slug: "",
        ownerName: "",
        ownerEmail: "",
        defaultMonthlyFee: "",
        billingDay: "5",
      });
      setIsFormOpen(false);
      setOwnerLoginUrl(data.ownerLoginUrl ?? null);
      setLinkCopied(false);
      setMessage("Academia creada. Comparte el enlace con el dueño de la academia.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo crear la academia.");
    } finally {
      setIsSaving(false);
    }
  };

  const copyOwnerLoginUrl = async () => {
    if (!ownerLoginUrl) return;
    try {
      await navigator.clipboard.writeText(ownerLoginUrl);
      setLinkCopied(true);
      setMessage("Enlace de acceso copiado.");
    } catch {
      setMessage("No se pudo copiar el enlace. Selecciónalo y cópialo manualmente.");
    }
  };

  const copyOrGenerateOwnerInvitation = async (academy: PlatformAcademyRow) => {
    setOwnerInvitationWorkingId(academy.id);
    setMessage(null);
    setOwnerLoginUrl(null);
    setLinkCopied(false);

    try {
      const response = await fetch(`/api/platform/academies/${academy.id}/owner-invitation`);
      const data = (await response.json()) as OwnerInvitationStatus & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "No se pudo comprobar la invitación del dueño.");
      if (data.ownerMembershipActive) {
        setMessage("El dueño ya tiene acceso activo a esta academia; no necesita invitación.");
        return;
      }
      if (data.academyStatus === "suspended" || data.academyStatus === "archived") {
        setMessage("Reactiva la academia antes de generar o compartir una invitación.");
        return;
      }

      const currentInvitation = data.latestInvitation;
      const contactEmail = academy.contactEmail?.trim().toLowerCase() ?? null;
      const invitationEmail = contactEmail ?? data.defaultEmail;
      const emailChanged = Boolean(
        currentInvitation?.isUsable &&
        invitationEmail &&
        currentInvitation.email?.toLowerCase() !== invitationEmail.toLowerCase(),
      );
      let loginUrl = currentInvitation?.isUsable ? currentInvitation.loginUrl : null;
      let generated = false;

      if (emailChanged && !window.confirm(
        "El correo de contacto no coincide con el de la invitación vigente. Generar una nueva revocará el enlace anterior. ¿Continuar?",
      )) {
        return;
      }

      if (!loginUrl || emailChanged) {
        if (!invitationEmail) {
          throw new Error("Edita la academia y agrega el correo del dueño antes de generar su invitación.");
        }
        const createResponse = await fetch(`/api/platform/academies/${academy.id}/owner-invitation`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: invitationEmail }),
        });
        const created = (await createResponse.json()) as OwnerInvitationStatus & { error?: string };
        if (!createResponse.ok) {
          throw new Error(created.error ?? "No se pudo generar la nueva invitación.");
        }
        loginUrl = created.latestInvitation?.loginUrl ?? null;
        generated = true;
      }

      if (!loginUrl) throw new Error("No se recibió el enlace de invitación.");

      try {
        await navigator.clipboard.writeText(loginUrl);
        setMessage(generated ? "Nueva invitación generada y copiada al portapapeles." : "Invitación vigente copiada al portapapeles.");
      } catch {
        setOwnerLoginUrl(loginUrl);
        setMessage("No se pudo copiar automáticamente. Selecciona el enlace y cópialo manualmente.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo preparar la invitación del dueño.");
    } finally {
      setOwnerInvitationWorkingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">
            {academies.length} {academies.length === 1 ? "academia" : "academias"}
          </p>
          <p className="mt-1 text-sm text-muted">Cada academia mantiene sus miembros y datos aislados.</p>
        </div>
        {canMutate ? (
          <button
            type="button"
            onClick={() => {
              setIsFormOpen((current) => !current);
              setOwnerLoginUrl(null);
              setLinkCopied(false);
            }}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-blue px-3.5 text-xs font-semibold text-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
          >
            <Plus size={14} aria-hidden="true" />
            Nueva academia
          </button>
        ) : null}
      </div>

      {isFormOpen ? (
        <form onSubmit={createAcademy} className="rounded-2xl border border-blue/25 bg-blue/5 p-5">
          <p className="text-sm font-semibold text-ink">Crear academia y dueño</p>
          <p className="mt-1 text-xs leading-5 text-muted">
            Crea la academia, su configuración inicial y el acceso web de su dueño.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field id="new-academy-name" name="displayName" label="Nombre comercial" required autoComplete="organization" placeholder="Ej. Club Cracks Lima" value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} />
            <Field id="new-academy-legal-name" name="legalName" label="Razón social" required autoComplete="organization" placeholder="Razón social registrada" value={form.legalName} onChange={(event) => setForm({ ...form, legalName: event.target.value })} />
            <Field id="new-academy-slug" name="slug" label="Identificador de la academia" required placeholder="club-cracks-lima" value={form.slug} onChange={(event) => setForm({ ...form, slug: event.target.value })} />
            <Field id="new-academy-owner-email" name="ownerEmail" label="Correo del dueño" required type="email" autoComplete="email" placeholder="dueno@academia.pe" value={form.ownerEmail} onChange={(event) => setForm({ ...form, ownerEmail: event.target.value })} />
            <Field id="new-academy-owner-name" name="ownerName" label="Nombre del dueño" autoComplete="name" placeholder="Nombre completo" value={form.ownerName} onChange={(event) => setForm({ ...form, ownerName: event.target.value })} />
            <Field id="new-academy-fee" name="defaultMonthlyFee" label="Tarifa mensual (PEN)" required type="number" min="1" step="0.01" inputMode="decimal" value={form.defaultMonthlyFee} onChange={(event) => setForm({ ...form, defaultMonthlyFee: event.target.value })} />
            <Field id="new-academy-billing-day" name="billingDay" label="Día de cobro" required type="number" min="1" max="28" value={form.billingDay} onChange={(event) => setForm({ ...form, billingDay: event.target.value })} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="submit" disabled={isSaving} className="inline-flex h-9 items-center gap-2 rounded-lg bg-lime px-3 text-xs font-semibold text-background disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime">
              {isSaving ? <LoaderCircle size={13} className="animate-spin" aria-hidden="true" /> : <Check size={13} aria-hidden="true" />}
              Crear academia
            </button>
            <button type="button" onClick={() => setIsFormOpen(false)} className="h-9 rounded-lg border border-line px-3 text-xs text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue">Cancelar</button>
          </div>
        </form>
      ) : null}

      <div className="divide-y divide-line/80 rounded-2xl border border-line bg-surface">
        {academies.map((academy) => (
          <div key={academy.id} className="px-4 py-4 sm:px-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-blue/20 bg-blue/5 text-xs font-semibold text-blue" aria-hidden="true">{initials(academy.displayName)}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-2">
                  <p className="text-sm font-medium text-ink">{academy.displayName}</p>
                  <span className="font-mono text-[10px] text-subtle">Identificador: {academy.slug}</span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  {academy.memberCount} miembros · {academy.athleteCount} atletas · {planLabel(academy.plan)} · {subscriptionStatusLabel(academy.subscriptionStatus)}
                </p>
              </div>
              <span className={`rounded-md px-2 py-1 text-[10px] font-medium ${academy.status === "active" ? "bg-lime/10 text-lime" : academy.status === "suspended" ? "bg-amber/10 text-amber" : academy.status === "trialing" ? "bg-blue/10 text-blue" : "bg-red/10 text-red"}`}>
                {academyStatusLabel(academy.status)}
              </span>
              <button type="button" onClick={() => void loadMembers(academy.id)} aria-expanded={membersFor === academy.id} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-2 text-[11px] text-muted hover:border-line-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue">
                <UsersRound size={13} aria-hidden="true" />Miembros<ChevronDown size={12} aria-hidden="true" />
              </button>
              {canMutate ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={academy.status === "suspended" || academy.status === "archived"
                      ? `Reactiva ${academy.displayName} para compartir una invitación`
                      : `Copiar o generar invitación para el dueño de ${academy.displayName}`}
                    aria-busy={ownerInvitationWorkingId === academy.id}
                    disabled={ownerInvitationWorkingId === academy.id}
                    onClick={() => void copyOrGenerateOwnerInvitation(academy)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[11px] text-muted hover:border-line-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
                    title={academy.status === "suspended" || academy.status === "archived"
                      ? "Reactiva la academia antes de generar o compartir su invitación"
                      : "Copia la invitación vigente o genera una nueva si no existe o venció"}
                  >
                    {ownerInvitationWorkingId === academy.id
                      ? <LoaderCircle size={13} className="animate-spin" aria-hidden="true" />
                      : <Copy size={13} aria-hidden="true" />}
                    Copiar link
                  </button>
                  <button type="button" aria-label={`Editar datos de ${academy.displayName}`} onClick={() => startEditing(academy)} className="rounded-lg p-2 text-subtle hover:bg-blue/10 hover:text-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue" title="Editar datos"><Pencil size={14} aria-hidden="true" /></button>
                  <button type="button" aria-label={academy.status === "archived" ? "Reactivar academia" : "Activar academia"} disabled={workingId === academy.id || academy.status === "active"} onClick={() => void updateStatus(academy, "active")} className="rounded-lg p-2 text-subtle hover:bg-lime/10 hover:text-lime disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime" title={academy.status === "archived" ? "Reactivar academia" : "Activar academia"}><Play size={14} aria-hidden="true" /></button>
                  <button type="button" aria-label="Suspender academia" disabled={workingId === academy.id || academy.status !== "active"} onClick={() => void updateStatus(academy, "suspended")} className="rounded-lg p-2 text-subtle hover:bg-amber/10 hover:text-amber disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber" title="Suspender academia"><Pause size={14} aria-hidden="true" /></button>
                  <button type="button" aria-label="Archivar academia" disabled={workingId === academy.id || academy.status === "archived"} onClick={() => void updateStatus(academy, "archived")} className="rounded-lg p-2 text-subtle hover:bg-red/10 hover:text-red disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red" title="Archivar academia"><Archive size={14} aria-hidden="true" /></button>
                </div>
              ) : null}
            </div>

            {editingId === academy.id ? (
              <form onSubmit={updateAcademy} className="mt-4 rounded-xl border border-blue/20 bg-surface-soft p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-blue">Editar academia</p>
                    <p className="mt-1 text-xs text-muted">Actualiza la identidad y los datos de contacto de la academia.</p>
                  </div>
                  <button type="button" aria-label="Cerrar edición" onClick={cancelEditing} className="rounded-lg p-1.5 text-subtle hover:bg-surface-raised hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"><X size={15} aria-hidden="true" /></button>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <Field id={`edit-name-${academy.id}`} name="displayName" label="Nombre comercial" required maxLength={120} value={editForm.displayName} onChange={(event) => setEditForm({ ...editForm, displayName: event.target.value })} />
                  <Field id={`edit-legal-name-${academy.id}`} name="legalName" label="Razón social" required maxLength={180} value={editForm.legalName} onChange={(event) => setEditForm({ ...editForm, legalName: event.target.value })} />
                  <Field id={`edit-email-${academy.id}`} name="contactEmail" label="Correo de contacto" type="email" autoComplete="email" maxLength={320} value={editForm.contactEmail} onChange={(event) => setEditForm({ ...editForm, contactEmail: event.target.value })} />
                  <Field id={`edit-phone-${academy.id}`} name="contactPhone" label="Teléfono de contacto" type="tel" autoComplete="tel" maxLength={32} value={editForm.contactPhone} onChange={(event) => setEditForm({ ...editForm, contactPhone: event.target.value })} />
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="submit" disabled={isEditingSaving} className="inline-flex h-10 items-center gap-2 rounded-lg bg-lime px-3 text-xs font-semibold text-background disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime">{isEditingSaving ? <LoaderCircle size={13} className="animate-spin" aria-hidden="true" /> : <Check size={13} aria-hidden="true" />}Guardar cambios</button>
                  <button type="button" onClick={cancelEditing} className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-3 text-xs text-muted hover:border-line-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"><X size={13} aria-hidden="true" />Cancelar</button>
                </div>
              </form>
            ) : null}

            {membersFor === academy.id ? (
              <div className="mt-4 rounded-xl border border-line bg-surface-soft p-3">
                {members.length ? (
                  <div className="space-y-2">
                    {members.map((member) => (
                      <div key={member.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-ink">{member.fullName} <span className="text-subtle">{member.email ?? "Acceso por Telegram"}</span></span>
                        <span className="rounded-md bg-blue/10 px-2 py-1 text-blue">{roleLabel(member.role)} · {membershipStatusLabel(member.status)}</span>
                      </div>
                    ))}
                  </div>
                ) : <p className="text-xs text-muted">Todavía no hay miembros registrados en esta academia.</p>}
              </div>
            ) : null}
          </div>
        ))}
        {academies.length === 0 ? <div className="px-5 py-12 text-center text-sm text-muted">Todavía no hay academias creadas.</div> : null}
      </div>

      {ownerLoginUrl ? (
        <div className="rounded-2xl border border-lime/25 bg-lime/5 p-4" role="status" aria-live="polite">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-lime">Invitación web lista</p>
          <p className="mt-2 text-sm font-medium text-ink">Enlace para el dueño de la academia</p>
          <p className="mt-1 text-xs leading-5 text-muted">Envíale este enlace. Debe ingresar con el correo que registraste para activar su membresía.</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="min-w-0 flex-1 break-all rounded-lg border border-line bg-surface px-3 py-2 text-[11px] leading-5 text-ink">{ownerLoginUrl}</code>
            <button type="button" onClick={() => void copyOwnerLoginUrl()} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-lime/30 bg-lime/10 px-3 text-xs font-semibold text-lime hover:bg-lime/15 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime"><Copy size={14} aria-hidden="true" />{linkCopied ? "Copiado" : "Copiar enlace"}</button>
          </div>
        </div>
      ) : null}

      {message ? <p className="rounded-xl border border-blue/20 bg-blue/5 px-4 py-3 text-xs text-blue" role="status" aria-live="polite">{message}</p> : null}
    </div>
  );
}
