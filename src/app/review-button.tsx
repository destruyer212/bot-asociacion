"use client";

import { Check, Loader2, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { askReview } from "./actions";

/** «Pedir reseña»: le escribe a la alumna por WhatsApp con el link de Google */
export function ReviewButton({ id, asked }: { id: string; asked: boolean }) {
  const [done, setDone] = useState(asked);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  if (done)
    return (
      <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803d]">
        <Check className="size-3" /> Reseña pedida
      </span>
    );
  return (
    <button
      disabled={pending}
      title={error || "Le manda por WhatsApp el link para opinar en Google"}
      onClick={() =>
        start(async () => {
          const r = await askReview(id);
          if (r.ok) {
            setDone(true);
            window.postMessage({ type: "pat:enrolled" }, window.location.origin); // el simulador recoge el mensaje
            router.refresh();
          } else setError(r.error ?? "No se pudo");
        })
      }
      className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#fff7e0] px-2 py-0.5 text-[11px] font-bold text-[#8a6412] ring-1 ring-[var(--pat-gold)]/40 transition hover:bg-[var(--pat-gold-soft)] disabled:opacity-60"
    >
      {pending ? <Loader2 className="size-3 animate-spin" /> : <Star className="size-3 fill-current" />}
      {error ? "Reintentar" : "Pedir reseña"}
    </button>
  );
}
