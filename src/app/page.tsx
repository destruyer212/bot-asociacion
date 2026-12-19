/* eslint-disable @next/next/no-img-element -- logos locales */

import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Activity, ArrowUpRight, Clock3, MessageCircle, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import { db } from "@/db";
import { patEnrollments, patSessions } from "@/db/schema";
import { adminHostAllowed, isAdmin } from "@/lib/admin";
import { nowMs } from "@/lib/time";
import { PAT_SIM } from "@/lib/bot";
import { fmtPhone, ORG, tallerById, TALLERES } from "@/lib/info";
import { enrollmentMailConfigured } from "@/lib/enrollment-mail";
import { gatewayInfo } from "./actions";
import { GatewayCard } from "./gateway-card";
import { ReviewButton } from "./review-button";
import { ApproveButton, RetryEmailButton } from "./approve-button";
import { LoginForm } from "./login-form";
import { PatSimulator } from "./simulator";

export const metadata: Metadata = { title: { absolute: "WhatsApp · Asociación Privada de Patronato" }, robots: { index: false } };

export default function Home() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[var(--pat-navy)]" />}>
      <Gate />
    </Suspense>
  );
}

/** El panel solo lo ve quien entró con la clave (en tu PC queda abierto) */
async function Gate() {
  if (!(await adminHostAllowed())) redirect("/inscripcion");
  return (await isAdmin()) ? <Panel /> : <LoginForm />;
}

function Panel() {
  return (
    <div className="min-h-dvh bg-[radial-gradient(90%_60%_at_15%_0%,#0a3a7a_0%,var(--pat-navy)_50%,#011632_100%)] text-white">
      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-8 lg:grid-cols-[minmax(0,1fr)_400px] lg:py-10">
        <div className="space-y-8">
          <div className="flex items-center gap-4">
            <img src="/img/escudo.jpg" alt="" className="size-16 rounded-2xl object-cover ring-1 ring-white/15" />
            <div>
              <p className="text-[11px] font-semibold tracking-[.3em] text-white/60">ASOCIACIÓN PRIVADA DE</p>
              <p className="text-3xl leading-none font-extrabold tracking-tight">PATRONATO</p>
              <p className="mt-1 text-xs text-[var(--pat-gold)] italic">Desde {ORG.since} · {ORG.tagline.toLowerCase()}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.22em] text-[var(--pat-gold)]">Centro de control</p>
              <h1 className="mt-2 text-4xl font-extrabold tracking-tight sm:text-5xl">Panel del bot</h1>
              <p className="mt-2 text-sm text-white/65">Supervisa la atención, detecta fallas y revisa las inscripciones desde un solo lugar.</p>
            </div>
            <a href={`https://wa.me/51${ORG.phone}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-4 py-2.5 text-sm font-bold hover:bg-white/10">
              <MessageCircle className="size-4" /> WhatsApp {fmtPhone(ORG.phone)} <ArrowUpRight className="size-4" />
            </a>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-white/[.07] p-4 ring-1 ring-white/10"><MessageCircle className="size-5 text-[#4ade80]" /><p className="mt-3 text-xs text-white/55">Atención</p><p className="mt-1 text-sm font-bold">Chats privados</p></div>
            <div className="rounded-2xl bg-white/[.07] p-4 ring-1 ring-white/10"><ShieldCheck className="size-5 text-[var(--pat-gold)]" /><p className="mt-3 text-xs text-white/55">Protección</p><p className="mt-1 text-sm font-bold">Grupos ignorados</p></div>
            <div className="rounded-2xl bg-white/[.07] p-4 ring-1 ring-white/10"><Activity className="size-5 text-sky-300" /><p className="mt-3 text-xs text-white/55">Seguimiento</p><p className="mt-1 text-sm font-bold">Actividad en vivo</p></div>
          </div>

          <Suspense fallback={<div className="h-24 animate-pulse rounded-3xl bg-white/5" />}>
            <Gateway />
          </Suspense>

          <Suspense fallback={<div className="h-64 animate-pulse rounded-3xl bg-white/5" />}>
            <Enrollments />
          </Suspense>
          <Suspense fallback={<div className="h-48 animate-pulse rounded-3xl bg-white/5" />}>
            <RecentChats />
          </Suspense>
        </div>

        <div className="lg:sticky lg:top-8 lg:self-start">
          <PatSimulator />
          <p className="mt-3 text-center text-xs text-white/45">Simulador: las inscripciones que hagas aquí se guardan como de prueba.</p>
        </div>
      </div>
    </div>
  );
}

async function RecentChats() {
  await io();
  const rows = await db.query.patSessions.findMany({
    where: (t, { ne }) => ne(t.phone, PAT_SIM),
    orderBy: desc(patSessions.updatedAt),
    limit: 200,
  });
  const now = nowMs();
  const pending = rows.filter((r) => r.humanUntil && r.humanUntil.getTime() > now && typeof r.state.handoffReason === "string");
  const recent = [...pending, ...rows.filter((r) => !pending.includes(r))].slice(0, 12);
  return (
    <section className="rounded-3xl bg-white p-5 text-[#0d1b33] shadow-xl shadow-black/20">
      <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-extrabold text-[var(--pat-navy)]">Conversaciones recientes</h2><span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-800">{pending.length} por revisar</span></div>
      <p className="mt-1 text-xs text-[#55627a]">Si el bot deriva una consulta, aparece aquí hasta que alguien del equipo responda desde WhatsApp. Actualiza la página para ver cambios.</p>
      {recent.length ? <ul className="mt-4 divide-y divide-[#eef1f6]">{recent.map((r) => {
        const needsHuman = pending.includes(r);
        const paused = !!r.humanUntil && r.humanUntil.getTime() > now;
        return <li key={r.phone} className="flex items-center justify-between gap-3 py-3 text-sm"><div><span className="font-semibold">{fmtPhone(r.phone)}</span>{needsHuman && <p className="mt-0.5 text-xs text-amber-800">{String(r.state.handoffReason)}</p>}</div><span className={needsHuman ? "rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800" : paused ? "rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700" : "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800"}>{needsHuman ? "Por revisar" : paused ? "Atención manual" : "Bot disponible"}</span></li>;
      })}</ul> : <p className="mt-4 text-sm text-[#55627a]">Todavía no hay conversaciones registradas.</p>}
    </section>
  );
}

async function Gateway() {
  await io();
  return <GatewayCard initial={await gatewayInfo()} />;
}

async function Enrollments() {
  await io();
  const all = await isAdmin();
  const rows = await db.query.patEnrollments.findMany({
    where: all ? undefined : eq(patEnrollments.phone, PAT_SIM.slice(-9)),
    orderBy: desc(patEnrollments.createdAt),
    limit: all ? 200 : 20,
  });
  const active = rows.filter((r) => r.status !== "cancelada");
  const ago = (d: Date) => {
    const m = Math.max(1, Math.round((nowMs() - d.getTime()) / 60_000));
    return m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : d.toLocaleDateString("es-PE", { day: "numeric", month: "short" });
  };

  return (
    <section className="rounded-3xl bg-white p-5 text-[#0d1b33] shadow-2xl shadow-black/30">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[var(--pat-navy)]">Inscripciones</h2>
          <p className="text-xs text-[#55627a]">{all ? "Todas las que llegaron por WhatsApp y la web" : "Las de prueba que hagas en el simulador"}</p>
          <p className="mt-1 text-xs text-[#55627a]">Aprueba solo tras comprobar el ingreso en Yape o el pago en caja. La captura no basta.</p>
          <p className={enrollmentMailConfigured() ? "mt-1 text-xs font-semibold text-emerald-700" : "mt-1 text-xs font-semibold text-amber-700"}>
            Correo: {enrollmentMailConfigured() ? "configurado" : "pendiente de configurar MAIL_USER y MAIL_APP_PASSWORD en Coolify"}
          </p>
          <a href="/resena" target="_blank" className="mt-1 inline-block text-xs font-bold text-[#8a6412] underline">
            ⭐ Cartel con QR para reseñas en Google
          </a>
        </div>
        <span className="rounded-full bg-[var(--pat-gold-soft)] px-3 py-1 text-sm font-extrabold text-[var(--pat-navy)]">{active.length}</span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {TALLERES.map((t) => (
          <span key={t.id} className="rounded-full bg-[#f3f5f9] px-3 py-1 text-xs font-semibold text-[var(--pat-navy)]">
            {t.emoji} {t.name.replace(/ profesional$/i, "")} · {active.filter((r) => r.tallerId === t.id).length}
          </span>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="mt-5 flex flex-col items-center rounded-2xl border-2 border-dashed border-[#dfe4ec] py-10 text-center">
          <Sparkles className="size-6 text-[var(--pat-gold)]" />
          <p className="mt-2 text-sm font-semibold text-[var(--pat-navy)]">Aún no hay inscripciones</p>
          <p className="text-xs text-[#55627a]">Escribe «hola» en el celular de la derecha y toca «Inscribirme».</p>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-[#eef1f6]">
          {rows.map((r) => {
            const t = tallerById(r.tallerId);
            return (
              <li key={r.id} className="flex items-center gap-3 py-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--pat-navy)] text-lg">{t?.emoji ?? <UserRound className="size-4" />}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">
                    {r.name} <span className="font-normal text-[#55627a]">· {fmtPhone(r.phone)}</span>
                  </p>
                  <p className="truncate text-xs text-[#55627a]">
                    {t?.name ?? r.tallerId} · {r.level} · {r.age === null ? "Edad pendiente" : `${r.age} años`} · <span className="font-mono">{r.code}</span>
                  </p>
                  <p className="truncate text-xs text-[#55627a]">{r.email ?? "Sin correo (inscripción anterior)"}</p>
                </div>
                <div className="text-right">
                  <span
                    className={
                      r.status === "confirmada"
                        ? "rounded-full bg-[#e8f7ee] px-2 py-0.5 text-[11px] font-bold text-[#15803d]"
                        : r.status === "pre"
                          ? "rounded-full bg-[var(--pat-gold-soft)] px-2 py-0.5 text-[11px] font-bold text-[#8a6412]"
                          : "rounded-full bg-[#f3f5f9] px-2 py-0.5 text-[11px] font-bold text-[#8b95a7]"
                    }
                  >
                    {r.status === "confirmada" ? "Inscrita" : r.status === "pre" ? "Preinscrita · pago por verificar" : "Cancelada"}
                  </span>
                  <p className="mt-1 flex items-center justify-end gap-1 text-[11px] text-[#8b95a7]">
                    <Clock3 className="size-3" /> {ago(r.createdAt)}
                  </p>
                  {r.status === "pre" && <ApproveButton id={r.id} />}
                  {r.status === "confirmada" && <ReviewButton id={r.id} asked={!!r.reviewAskedAt} />}
                  {r.email && r.status !== "cancelada" && !(r.status === "pre" ? r.preEmailSentAt : r.approvalEmailSentAt) && <RetryEmailButton id={r.id} />}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
