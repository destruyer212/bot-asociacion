"use client";

import { Bot, BotOff, Loader2, CirclePause, CirclePlay, CircleX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelEnrollment, setChatPause, setGlobalPause } from "./actions";

type Result = { ok: boolean; error?: string };
const fail = (): Result => ({ ok: false, error: "Error de conexión" });

/** Interruptor general: apaga el bot en todos los chats */
export function GlobalPauseButton({ paused, full = false }: { paused: boolean; full?: boolean }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className={full ? "w-full [&>button]:w-full [&>button]:justify-center" : ""}>
      <button
        disabled={pending}
        onClick={() => {
          if (!paused && !confirm("¿Apagar el bot en TODOS los chats? Nadie recibirá respuestas automáticas hasta que lo vuelvas a prender.")) return;
          start(async () => {
            setError("");
            const r = await setGlobalPause(!paused).catch(fail);
            if (!r.ok) return setError(r.error ?? "No se pudo cambiar");
            router.refresh();
          });
        }}
        className={
          paused
            ? "inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-emerald-600 disabled:opacity-60"
            : "inline-flex items-center gap-2 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-red-600 disabled:opacity-60"
        }
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : paused ? <CirclePlay className="size-4" /> : <CirclePause className="size-4" />}
        {paused ? "Prender bot en todos los chats" : "Apagar bot en todos los chats"}
      </button>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

/** Interruptor de un chat */
export function ChatPauseButton({ phone, off }: { phone: string; off: boolean }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div>
      <button
        disabled={pending}
        title={off ? "El bot volverá a responder en este chat" : "El bot dejará de responder en este chat hasta que lo prendas"}
        onClick={() =>
          start(async () => {
            setError("");
            const r = await setChatPause(phone, !off).catch(fail);
            if (!r.ok) return setError(r.error ?? "No se pudo cambiar");
            router.refresh();
          })
        }
        className={
          off
            ? "inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-200 disabled:opacity-60"
            : "inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700 ring-1 ring-red-200 hover:bg-red-100 disabled:opacity-60"
        }
      >
        {pending ? <Loader2 className="size-3 animate-spin" /> : off ? <Bot className="size-3" /> : <BotOff className="size-3" />}
        {off ? "Prender bot" : "Apagar bot"}
      </button>
      {error && <p className="max-w-36 text-[11px] text-red-700">{error}</p>}
    </div>
  );
}

/** Apagar el bot en un número que aún no aparece en la lista */
export function PausePhoneForm() {
  const [phone, setPhone] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (off: boolean) =>
    start(async () => {
      setMsg("");
      const r = await setChatPause(phone, off).catch(fail);
      if (!r.ok) return setMsg(r.error ?? "No se pudo cambiar");
      setMsg(off ? "Bot apagado en ese chat" : "Bot prendido en ese chat");
      setPhone("");
      router.refresh();
    });
  return (
    <div className="space-y-2">
      <input
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        inputMode="tel"
        placeholder="Celular, ej. 987654321"
        className="w-full rounded-xl bg-[#f3f5f9] px-3 py-2.5 text-base ring-1 ring-[#dfe4ec] outline-none focus:ring-2 focus:ring-[var(--pat-navy)] sm:text-sm"
      />
      <div className="grid grid-cols-2 gap-2">
        <button disabled={pending || !phone.trim()} onClick={() => run(true)} className="rounded-xl bg-red-50 px-3 py-2.5 text-sm font-bold text-red-700 ring-1 ring-red-200 hover:bg-red-100 disabled:opacity-50">
          Apagar bot
        </button>
        <button disabled={pending || !phone.trim()} onClick={() => run(false)} className="rounded-xl bg-emerald-50 px-3 py-2.5 text-sm font-bold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100 disabled:opacity-50">
          Prender bot
        </button>
      </div>
      {(pending || msg) && <p className="flex items-center gap-2 text-xs text-[#55627a]">{pending && <Loader2 className="size-3 animate-spin" />}{msg}</p>}
    </div>
  );
}

export function CancelButton({ id }: { id: string }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="mt-1">
      <button
        disabled={pending}
        onClick={() => {
          if (!confirm("¿Cancelar esta preinscripción? No se le avisa a la persona.")) return;
          start(async () => {
            setError("");
            const r = await cancelEnrollment(id).catch(fail);
            if (!r.ok) return setError(r.error ?? "No se pudo cancelar");
            router.refresh();
          });
        }}
        className="inline-flex items-center gap-1 rounded-full bg-[#f3f5f9] px-2 py-1 text-[11px] font-bold text-[#55627a] hover:bg-[#e6eaf1] disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-3 animate-spin" /> : <CircleX className="size-3" />} Cancelar
      </button>
      {error && <p className="max-w-36 text-[11px] text-red-700">{error}</p>}
    </div>
  );
}
