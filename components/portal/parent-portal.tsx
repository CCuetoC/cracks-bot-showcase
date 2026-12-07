"use client";

import {
  CalendarDays,
  CheckCircle2,
  CircleCheck,
  MapPin,
  ShieldCheck,
  Trophy,
  UserRound,
} from "lucide-react";
import { useEffect, useState } from "react";
import { BrandMark } from "@/components/brand/brand-mark";
import { PaymentUploadForm } from "@/components/portal/payment-upload-form";
import { chargeStatusLabel, paymentStatusLabel, sessionStatusLabel } from "@/lib/ui/copy";

type PortalChild = {
  athleteId: string;
  firstName: string;
  lastName: string;
  sportStatus: "active" | "paused" | "ended" | "unassigned";
};

type PortalSession = {
  id: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  location: string;
  status: "scheduled" | "completed" | "cancelled" | "rescheduled";
  groupName: string;
  category: string;
  rescheduledTo?: string | null;
};

type PortalCharge = {
  id: string;
  athleteId: string;
  billingPeriod: string;
  dueDate: string;
  amount: string;
  paidAmount: string;
  status: string;
};

type PortalPayment = {
  id: string;
  athleteId: string;
  billingPeriod: string;
  amount: string;
  status: string;
  submittedAt: string;
  operationNumber: string | null;
};

type PortalSnapshot = {
  user: {
    fullName: string;
    email: string | null;
    phone: string | null;
  } | null;
  academies: Array<{
    academyId: string;
    displayName: string;
    role: string;
    children: PortalChild[];
    self: PortalChild | null;
    sessions: PortalSession[];
    sessionsByAthlete?: Record<string, PortalSession[]>;
    attendance: Array<{ sessionId: string; athleteId: string; status: string; markedAt: string }>;
    charges: PortalCharge[];
    payments: PortalPayment[];
  }>;
};

const demoChildren: PortalChild[] = [
  { athleteId: "demo-mateo", firstName: "Mateo", lastName: "Cárdenas", sportStatus: "active" },
  { athleteId: "demo-lucia", firstName: "Lucía", lastName: "Cárdenas", sportStatus: "active" },
];

type PortalClass = {
  day: string;
  date: string;
  name: string;
  time: string;
  group: string;
  location: string;
  active: boolean;
  status: PortalSession["status"];
  rescheduledTo: string | null;
};

const demoClasses: PortalClass[] = [
  { day: "HOY", date: "14", name: "Entrenamiento técnico", time: "16:00 — 17:30", group: "Grupo demo", location: "Cancha 2", active: true, status: "scheduled", rescheduledTo: null },
  { day: "MAR", date: "18", name: "Juego reducido", time: "16:00 — 17:30", group: "Grupo demo", location: "Cancha 2", active: false, status: "scheduled", rescheduledTo: null },
  { day: "JUE", date: "20", name: "Definición", time: "16:00 — 17:30", group: "Grupo demo", location: "Cancha 1", active: false, status: "scheduled", rescheduledTo: null },
];

function shortDate(value: string) {
  return new Intl.DateTimeFormat("es-PE", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00.000Z`)).replace(".", "");
}

function formatPortalSessions(sessions: PortalSession[]): PortalClass[] {
  const today = new Date().toISOString().slice(0, 10);

  return sessions.map((session) => {
    const date = new Date(`${session.sessionDate}T12:00:00.000Z`);
    const day = new Intl.DateTimeFormat("es-PE", {
      weekday: "short",
      timeZone: "UTC",
    })
      .format(date)
      .replace(".", "")
      .toUpperCase();

    return {
      day,
      date: session.sessionDate.slice(8, 10),
      name: "Entrenamiento",
      time: `${session.startTime.slice(0, 5)} — ${session.endTime.slice(0, 5)}`,
      group: session.groupName,
      location: session.location,
      active: session.sessionDate === today && session.status === "scheduled",
      status: session.status,
      rescheduledTo: session.rescheduledTo ?? null,
    };
  });
}

type TelegramWindow = Window & {
  Telegram?: {
    WebApp?: {
      initData: string;
      ready: () => void;
      expand: () => void;
    };
  };
};

type ParentPortalProps = {
  demoEnabled: boolean;
};

export function ParentPortal({ demoEnabled }: ParentPortalProps) {
  const [activeTab, setActiveTab] = useState<"classes" | "payment" | "account">("classes");
  const [activeChildId, setActiveChildId] = useState(demoChildren[0].athleteId);
  const [activeAcademyId, setActiveAcademyId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<PortalSnapshot | null>(null);
  const [portalState, setPortalState] = useState<"loading" | "demo" | "connected" | "unavailable">(
    demoEnabled ? "demo" : "loading",
  );
  const [portalMessage, setPortalMessage] = useState<string | null>(null);

  useEffect(() => {
    const telegram = (window as TelegramWindow).Telegram?.WebApp;

    if (!telegram?.initData) {
      if (!demoEnabled) {
        window.setTimeout(() => {
          setPortalMessage("Abre el portal desde el botón de Telegram para validar tu cuenta.");
          setPortalState("unavailable");
        }, 0);
      }
      return;
    }

    telegram.ready();
    telegram.expand();

    fetch("/api/telegram/portal", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ initData: telegram.initData }),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Telegram portal authentication failed.");
        return (await response.json()) as { snapshot: PortalSnapshot };
      })
      .then((data) => {
        setSnapshot(data.snapshot);
        setActiveAcademyId(data.snapshot.academies[0]?.academyId ?? null);
        setPortalState("connected");
      })
      .catch(() => {
        setPortalMessage("No se pudo validar esta sesión de Telegram. Cierra y vuelve a abrir el portal desde el bot.");
        setPortalState("unavailable");
      });
  }, [demoEnabled]);

  const academy = snapshot?.academies.find((item) => item.academyId === activeAcademyId) ?? snapshot?.academies[0];
  const isSelfManaged = academy?.role === "athlete";
  const isDemo = portalState === "demo" && demoEnabled;
  const isConnected = portalState === "connected";
  const children =
    isConnected
      ? isSelfManaged
        ? academy?.self
          ? [academy.self]
          : []
        : academy?.children ?? []
      : isDemo
        ? demoChildren
        : [];
  const activeChild = children.find((child) => child.athleteId === activeChildId) ?? children[0];
  const displayName = isDemo ? "María" : snapshot?.user?.fullName ?? "Usuario de Telegram";
  const academyName = isDemo ? "Club Cracks Lima" : academy?.displayName ?? "Sin academia vinculada";
  const liveClasses = academy ? formatPortalSessions(activeChild ? academy.sessionsByAthlete?.[activeChild.athleteId] ?? academy.sessions : academy.sessions) : [];
  const visibleClasses = isConnected ? liveClasses : isDemo ? demoClasses : [];
  const activeGroup = visibleClasses[0]?.group ?? "Sin grupo asignado";
  const activeChildStatusLabel = activeChild?.sportStatus === "paused"
    ? "Matrícula pausada"
    : activeChild?.sportStatus === "ended"
      ? "Atleta dado de baja"
      : activeChild?.sportStatus === "unassigned"
        ? "Sin matrícula activa"
        : "Matrícula activa";
  const outstandingCharges = (academy?.charges ?? [])
    .filter((charge) => charge.athleteId === activeChild?.athleteId)
    .filter((charge) => !["paid", "waived", "cancelled"].includes(charge.status))
    .map((charge) => ({ billingPeriod: charge.billingPeriod, dueDate: charge.dueDate, balance: Math.max(0, Number(charge.amount) - Number(charge.paidAmount)) }))
    .filter((charge) => charge.balance > 0);
  const isUnavailable = portalState === "unavailable";
  const isLoading = portalState === "loading";
  const isEmptyAccount = isConnected && children.length === 0;

  return (
    <main className="min-h-screen bg-background pitch-lines">
      <div className="mx-auto min-h-screen max-w-xl bg-surface-soft px-5 pb-10 sm:px-7">
        <header className="flex items-center justify-between border-b border-line py-5">
          <div className="flex items-center gap-2.5">
            <BrandMark variant="avatar" size={36} alt="" className="shrink-0 rounded-xl" />
            <div>
              <p className="text-sm font-semibold text-ink">Cracks-Bot</p>
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-subtle">Portal de familias y atletas</p>
            </div>
          </div>
          <span className="flex size-9 items-center justify-center rounded-full bg-blue/15 text-xs font-semibold text-blue">
            {displayName.split(" ").map((word) => word[0]).slice(0, 2).join("")}
          </span>
        </header>

        <section className="py-7">
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-lime">Hola, {displayName.split(" ")[0]}</p>
            {portalState === "connected" ? <span className="inline-flex items-center gap-1.5 rounded-md bg-blue/10 px-2 py-1 text-[10px] text-blue"><ShieldCheck size={12} />Telegram verificado</span> : null}
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-ink">
            {activeChild
              ? isSelfManaged
                ? "Estás listo para la cancha."
                : `${activeChild.firstName} está listo para la cancha.`
              : isSelfManaged
                ? "Tu portal deportivo"
                : "Tu portal familiar"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted">
            {isSelfManaged
              ? "Consulta tus clases, pagos y asistencia desde Telegram."
              : "Consulta clases, pagos y la información de tus hijos desde Telegram."}
          </p>
        </section>

        {isLoading ? <div className="mb-6 rounded-xl border border-blue/20 bg-blue/5 px-4 py-3 text-xs leading-5 text-muted">Validando tu sesión de Telegram…</div> : null}
        {isUnavailable ? <div className="mb-6 rounded-xl border border-amber/20 bg-amber/5 px-4 py-3 text-xs leading-5 text-amber" role="alert"><p>{portalMessage}</p><a href="/login" className="mt-2 inline-flex text-blue underline underline-offset-2">Volver al acceso web</a></div> : null}
        {isEmptyAccount ? <div className="mb-6 rounded-xl border border-blue/20 bg-blue/5 px-4 py-4 text-sm leading-6 text-muted"><p className="font-medium text-ink">Cuenta pendiente de vinculación</p><p className="mt-1">Pide a la academia que registre {isSelfManaged ? "tu perfil deportivo" : "a tus hijos"} y vincule tu cuenta de Telegram.</p></div> : null}

        {children.length > 1 ? <section className="mb-5"><p className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">Perfiles vinculados</p><div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Perfiles vinculados">{children.map((child) => <button key={child.athleteId} type="button" aria-pressed={activeChild?.athleteId === child.athleteId} onClick={() => setActiveChildId(child.athleteId)} className={`shrink-0 rounded-xl border px-3 py-2 text-left ${activeChild?.athleteId === child.athleteId ? "border-lime/40 bg-lime/10" : "border-line bg-surface"}`}><span className="block text-xs font-medium text-ink">{child.firstName}</span><span className="mt-0.5 block text-[10px] text-muted">{child.lastName}</span></button>)}</div></section> : null}

        {isConnected && snapshot && snapshot.academies.length > 1 ? <label className="mb-5 block"><span className="mb-2 block font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">Academia activa</span><select value={academy?.academyId ?? ""} onChange={(event) => { setActiveAcademyId(event.target.value); setActiveChildId(""); }} className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-lime/50">{snapshot.academies.map((item) => <option key={item.academyId} value={item.academyId}>{item.displayName}</option>)}</select></label> : null}

        <div className="flex gap-1 rounded-xl bg-surface p-1" role="tablist" aria-label="Secciones del portal">
          <button type="button" role="tab" aria-selected={activeTab === "classes"} onClick={() => setActiveTab("classes")} className={`flex-1 rounded-lg px-3 py-2.5 text-xs font-medium ${activeTab === "classes" ? "bg-surface-raised text-ink" : "text-subtle"}`}>Tus clases</button>
          <button type="button" role="tab" aria-selected={activeTab === "payment"} onClick={() => setActiveTab("payment")} className={`flex-1 rounded-lg px-3 py-2.5 text-xs font-medium ${activeTab === "payment" ? "bg-surface-raised text-ink" : "text-subtle"}`}>Enviar pago</button>
          <button type="button" role="tab" aria-selected={activeTab === "account"} onClick={() => setActiveTab("account")} className={`flex-1 rounded-lg px-3 py-2.5 text-xs font-medium ${activeTab === "account" ? "bg-surface-raised text-ink" : "text-subtle"}`}>Cuenta</button>
        </div>

        {activeTab === "classes" ? <div className="mt-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">{isSelfManaged ? "Mi perfil" : "Perfil deportivo"}</p><p className="mt-1 text-sm font-medium text-ink">{activeChild ? `${activeChild.firstName} ${activeChild.lastName}` : isSelfManaged ? "Sin perfil vinculado" : "Sin alumno vinculado"} · {activeChild?.sportStatus === "active" ? activeGroup : activeChildStatusLabel}</p></div>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-lime/10 px-2 py-1 text-[10px] text-lime"><CircleCheck size={12} /> {isConnected ? "Vinculado" : isDemo ? "Demo" : "Pendiente"}</span>
          </div>
          {isConnected && activeChild && activeChild.sportStatus !== "active" ? <div className="rounded-xl border border-amber/20 bg-amber/5 px-4 py-3 text-xs leading-5 text-amber">{activeChild.sportStatus === "paused" ? "La matrícula está pausada. No se mostrarán clases nuevas ni se generarán cargos nuevos. El estado de cuenta y los pagos pendientes siguen disponibles." : activeChild.sportStatus === "ended" ? "Este perfil ya no tiene una matrícula activa. Conservas el acceso a su historial financiero y puedes pagar saldos pendientes." : "Este perfil no tiene una matrícula activa. La academia puede asignarlo a un grupo desde la gestión de familias."}</div> : null}
          <div className="rounded-2xl border border-blue/20 bg-blue/5 p-4"><div className="flex items-start gap-3"><UserRound size={16} className="mt-0.5 text-blue" /><div><p className="text-xs font-medium text-ink">{academyName}</p><p className="mt-1 text-xs leading-5 text-muted">Tus datos y permisos están limitados a esta academia.</p></div></div></div>
          <div className="space-y-3">{visibleClasses.length ? visibleClasses.map((item) => <article key={`${item.day}-${item.date}-${item.group}`} className={`rounded-2xl border p-4 ${item.status === "cancelled" ? "border-red/25 bg-red/5" : item.status === "rescheduled" ? "border-amber/25 bg-amber/5" : item.active ? "border-lime/30 bg-lime/5" : "border-line bg-surface"}`}><div className="flex gap-3"><div className={`flex w-12 shrink-0 flex-col items-center justify-center rounded-xl ${item.active ? "bg-lime text-background" : "bg-surface-raised text-muted"}`}><span className="font-mono text-[9px] font-semibold">{item.day}</span><span className="mt-1 text-lg font-semibold leading-none">{item.date}</span></div><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-3"><p className="text-sm font-medium text-ink">{item.name}</p><span className={`rounded-md px-2 py-1 font-mono text-[9px] uppercase tracking-wider ${item.status === "cancelled" ? "bg-red/10 text-red" : item.status === "rescheduled" ? "bg-amber/10 text-amber" : item.active ? "bg-lime/10 text-lime" : "bg-surface-raised text-subtle"}`}>{item.status === "rescheduled" && item.rescheduledTo ? `Reprogramada para ${shortDate(item.rescheduledTo)}` : item.active ? "Próxima" : sessionStatusLabel(item.status)}</span></div><p className="mt-1 text-xs text-muted">{item.time}</p><div className="mt-3 flex flex-wrap gap-3 text-[11px] text-subtle"><span className="flex items-center gap-1"><Trophy size={12} aria-hidden="true" />{item.group}</span><span className="flex items-center gap-1"><MapPin size={12} aria-hidden="true" />{item.location}</span></div></div></div></article>) : <div className="rounded-2xl border border-dashed border-line-strong bg-surface px-4 py-6 text-center text-xs leading-5 text-muted">No hay sesiones programadas para este perfil. La academia aparecerá aquí cuando genere su calendario.</div>}</div>
          <div className="flex items-start gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-xs leading-5 text-muted"><CalendarDays size={15} className="mt-0.5 shrink-0 text-blue" aria-hidden="true" />Aquí se muestran las sesiones disponibles para este perfil.</div>
          <div className="flex items-start gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-xs leading-5 text-muted"><CheckCircle2 size={15} className="mt-0.5 shrink-0 text-lime" />La asistencia y el estado de cuenta se actualizarán con los datos de la academia.</div>
        </div> : activeTab === "payment" ? <div className="mt-6"><PaymentUploadForm key={`${academy?.academyId ?? "none"}:${activeChild?.athleteId ?? "none"}`} childName={activeChild ? `${activeChild.firstName} ${activeChild.lastName}` : undefined} academyId={academy?.academyId} athleteId={activeChild?.athleteId} outstandingCharges={outstandingCharges} /><p className="mt-4 text-center text-[11px] leading-5 text-subtle">Tus datos se usan solo para conciliar la mensualidad de {activeChild?.firstName ?? (isSelfManaged ? "tu perfil" : "tu alumno")}.</p></div> : <div className="mt-6 space-y-4"><section className="rounded-2xl border border-line bg-surface p-4"><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">Cargos</p>{academy?.charges.filter((charge) => charge.athleteId === activeChild?.athleteId).map((charge) => { const balance = Math.max(0, Number(charge.amount) - Number(charge.paidAmount)); return <div key={charge.id} className="mt-3 flex items-center justify-between gap-3 text-sm"><span className="text-muted">{charge.billingPeriod} · vence {charge.dueDate}</span><span className={balance <= 0 ? "text-lime" : "text-amber"}>{chargeStatusLabel(charge.status, balance)}</span></div>; })}{!academy?.charges.filter((charge) => charge.athleteId === activeChild?.athleteId).length ? <p className="mt-3 text-sm text-muted">No hay cargos registrados para este perfil.</p> : null}</section><section className="rounded-2xl border border-line bg-surface p-4"><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">Comprobantes</p>{academy?.payments.filter((payment) => payment.athleteId === activeChild?.athleteId).slice(0, 5).map((payment) => <div key={payment.id} className="mt-3 flex items-center justify-between gap-3 text-sm"><span className="text-muted">{payment.billingPeriod} · {payment.operationNumber ?? "operación pendiente"}</span><span className="text-blue">{paymentStatusLabel(payment.status)}</span></div>)}{!academy?.payments.filter((payment) => payment.athleteId === activeChild?.athleteId).length ? <p className="mt-3 text-sm text-muted">Aún no has enviado comprobantes.</p> : null}</section></div>}

        <footer className="mt-12 border-t border-line pt-5 text-center font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">Cracks-Bot · {academyName}</footer>
      </div>
    </main>
  );
}
