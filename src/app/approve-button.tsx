"use client";

import { BadgeCheck, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { approveEnrollment, retryEnrollmentEmail } from "./actions";

export function ApproveButton({ id }: { id: string }) {
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();

  return <div className="mt-1">
    <button
      disabled={pending || done}
      title="Úsalo solo después de comprobar en Yape que el dinero ingresó"
      onClick={() => start(async () => {
        setError("");
        const r = await approveEnrollment(id).catch(() => ({ ok: false as const, error: "Error de conexión" }));
        if (!r.ok) return setError(r.error ?? "No se pudo aprobar");
        setDone(true);
        const pending = [!r.notified && "avisa por WhatsApp", !r.emailNotified && "reintenta el correo"].filter(Boolean);
        if (pending.length) setError(`Aprobada; ${pending.join(" y ")}`);
        router.refresh();
      })}
      className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-200 disabled:opacity-60"
    >
      {pending ? <Loader2 className="size-3 animate-spin" /> : <BadgeCheck className="size-3" />}
      {done ? "Inscrita" : "Aprobar pago"}
    </button>
    {error && <p className="max-w-36 text-[11px] text-red-700">{error}</p>}
  </div>;
}

export function RetryEmailButton({ id }: { id: string }) {
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  return <div className="mt-1">
    <button
      disabled={pending || done}
      onClick={() => start(async () => {
        setError("");
        const r = await retryEnrollmentEmail(id).catch(() => ({ ok: false as const, error: "Error de conexión" }));
        if (!r.ok) return setError(r.error ?? "No se pudo enviar");
        setDone(true);
        router.refresh();
      })}
      className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-1 text-[11px] font-bold text-sky-800 hover:bg-sky-200 disabled:opacity-60"
    >
      {pending ? <Loader2 className="size-3 animate-spin" /> : <BadgeCheck className="size-3" />}
      {done ? "Correo enviado" : "Reintentar correo"}
    </button>
    {error && <p className="max-w-36 text-[11px] text-red-700">{error}</p>}
  </div>;
}
