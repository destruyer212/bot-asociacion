"use client";

import { Loader2, Lock } from "lucide-react";
import { useActionState } from "react";
import { login } from "./actions";

/* Entrada al panel: una sola clave (ADMIN_PASSWORD) */
export function LoginForm() {
  const [state, action, pending] = useActionState(login, { error: "" });
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[radial-gradient(90%_60%_at_15%_0%,#0a3a7a_0%,var(--pat-navy)_50%,#011632_100%)] px-5 text-white">
      <form action={action} className="w-full max-w-sm rounded-3xl bg-white p-7 text-center text-[var(--pat-navy)] shadow-2xl">
        {/* eslint-disable-next-line @next/next/no-img-element -- logo local */}
        <img src="/img/escudo.jpg" alt="" className="mx-auto size-16 rounded-full ring-4 ring-[var(--pat-gold)]" />
        <h1 className="mt-4 text-xl font-extrabold">Panel del Patronato</h1>
        <p className="mt-1 text-sm text-[#55627a]">Inscripciones y WhatsApp</p>
        <label className="mt-6 flex items-center gap-2 rounded-2xl bg-[#f3f5f9] px-4 ring-1 ring-[var(--pat-navy)]/10 focus-within:ring-2 focus-within:ring-[var(--pat-gold)]">
          <Lock className="size-4 text-[#8b95a7]" />
          <input name="password" type="password" required autoComplete="current-password" placeholder="Clave" className="h-12 flex-1 bg-transparent text-sm outline-none" />
        </label>
        {state.error && <p className="mt-3 text-sm font-semibold text-[#dc2626]">{state.error}</p>}
        <button disabled={pending} className="mt-5 flex h-12 w-full items-center justify-center rounded-2xl bg-[var(--pat-navy)] font-bold text-white transition hover:bg-[var(--pat-navy-2)] disabled:opacity-60">
          {pending ? <Loader2 className="size-5 animate-spin" /> : "Entrar"}
        </button>
      </form>
    </div>
  );
}
