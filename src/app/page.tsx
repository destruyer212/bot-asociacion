/* eslint-disable @next/next/no-img-element -- logos locales */

import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ArrowUpRight, Bot, BotOff, MessageCircle } from "lucide-react";
import { db } from "@/db";
import { patSessions } from "@/db/schema";
import { adminHostAllowed, isAdmin } from "@/lib/admin";
import { botPaused } from "@/lib/bot";
import { fmtPhone, ORG } from "@/lib/info";
import { gatewayInfo } from "./actions";
import { GatewayCard } from "./gateway-card";
import { LoginForm } from "./login-form";
import { PatSimulator } from "./simulator";
import { Dashboard } from "./dashboard";
import { GlobalPauseButton, PausePhoneForm } from "./bot-controls";

export const metadata: Metadata = { title: { absolute: "WhatsApp · Asociación Privada de Patronato" }, robots: { index: false } };

type Params = Promise<Record<string, string | string[] | undefined>>;

export default function Home({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[var(--pat-navy)]" />}>
      <Gate searchParams={searchParams} />
    </Suspense>
  );
}

/** El panel solo lo ve quien entró con la clave (en tu PC queda abierto) */
async function Gate({ searchParams }: { searchParams: Params }) {
  if (!(await adminHostAllowed())) redirect("/inscripcion");
  return (await isAdmin()) ? <Panel searchParams={searchParams} /> : <LoginForm />;
}

function Panel({ searchParams }: { searchParams: Params }) {
  return (
    <div className="min-h-dvh bg-[radial-gradient(90%_60%_at_15%_0%,#0a3a7a_0%,var(--pat-navy)_50%,#011632_100%)] text-white">
      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-8 lg:grid-cols-[minmax(0,1fr)_400px] lg:py-10">
        <div className="min-w-0 space-y-8">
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
              <h1 className="mt-2 text-4xl font-extrabold tracking-tight sm:text-5xl">Panel admin</h1>
              <p className="mt-2 text-sm text-white/65">Prospectos, pagos por verificar, inscritas y control del bot en un solo lugar.</p>
            </div>
            <a href={`https://wa.me/51${ORG.phone}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-4 py-2.5 text-sm font-bold hover:bg-white/10">
              <MessageCircle className="size-4" /> WhatsApp {fmtPhone(ORG.phone)} <ArrowUpRight className="size-4" />
            </a>
          </div>

          <Suspense fallback={<div className="h-32 animate-pulse rounded-3xl bg-white/5" />}>
            <BotControls />
          </Suspense>

          <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-white/5" />}>
            <Dashboard searchParams={searchParams} />
          </Suspense>

          <Suspense fallback={<div className="h-24 animate-pulse rounded-3xl bg-white/5" />}>
            <Gateway />
          </Suspense>
        </div>

        <div className="lg:sticky lg:top-8 lg:self-start">
          <PatSimulator />
          <p className="mt-3 text-center text-xs text-white/45">Simulador: las inscripciones que hagas aquí salen como «PRUEBA». Si apagas el bot en todos los chats, aquí tampoco responde.</p>
        </div>
      </div>
    </div>
  );
}

/** Interruptor general del bot + apagar en un número concreto */
async function BotControls() {
  await io();
  const [paused, off] = await Promise.all([botPaused(), db.$count(patSessions, eq(patSessions.botOff, true))]);
  return (
    <section className={paused ? "rounded-3xl bg-red-950/60 p-5 ring-2 ring-red-500" : "rounded-3xl bg-white/[.07] p-5 ring-1 ring-white/10"}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={paused ? "flex size-11 items-center justify-center rounded-2xl bg-red-500" : "flex size-11 items-center justify-center rounded-2xl bg-emerald-500"}>
            {paused ? <BotOff className="size-5" /> : <Bot className="size-5" />}
          </span>
          <div>
            <p className="text-lg font-extrabold">{paused ? "Bot APAGADO en todos los chats" : "Bot prendido"}</p>
            <p className="text-xs text-white/65">
              {paused
                ? "Nadie recibe respuestas automáticas. Los mensajes quedan sin leer en el celular para que el equipo responda."
                : `Responde automáticamente${off ? ` · apagado a mano en ${off} chat${off === 1 ? "" : "s"}` : " en todos los chats"}.`}
            </p>
          </div>
        </div>
        <GlobalPauseButton paused={paused} />
      </div>
      <div className="mt-4 border-t border-white/10 pt-4">
        <p className="mb-2 text-xs font-semibold text-white/70">Apagar o prender el bot en un número específico (también puedes hacerlo en la pestaña «Chats y bot»):</p>
        <PausePhoneForm />
      </div>
    </section>
  );
}

async function Gateway() {
  await io();
  return <GatewayCard initial={await gatewayInfo()} />;
}
