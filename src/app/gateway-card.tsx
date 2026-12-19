"use client";

/* eslint-disable @next/next/no-img-element -- el QR llega como data URL */

import { Activity, AlertTriangle, CheckCircle2, Clock3, Loader2, QrCode, ShieldCheck, Smartphone, Wifi, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { gatewayInfo } from "./actions";

type Info = Awaited<ReturnType<typeof gatewayInfo>>;

/** Tarjeta "WhatsApp vinculado": estado del conector de Baileys y QR para vincular. */
export function GatewayCard({ initial }: { initial: Info }) {
  const [info, setInfo] = useState(initial);

  // Se actualiza solo: el QR cambia cada ~20 s y avisa apenas se conecta
  useEffect(() => {
    const id = setInterval(() => void gatewayInfo().then(setInfo).catch(() => {}), 5_000);
    return () => clearInterval(id);
  }, [info.status]);

  return (
    <section className="rounded-3xl bg-white/[.06] p-5 ring-1 ring-white/10">
      <div className="flex items-center gap-3">
        <span
          className={
            info.status === "conectado"
              ? "flex size-10 items-center justify-center rounded-xl bg-[#25d366]/20 text-[#4ade80]"
              : "flex size-10 items-center justify-center rounded-xl bg-white/10 text-white/70"
          }
        >
          {info.status === "conectado" ? <Wifi className="size-5" /> : info.status === "qr" ? <QrCode className="size-5" /> : <WifiOff className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-extrabold">Estado del sistema</h2>
          <p className="text-[13px] text-white/60">
            {info.status === "conectado"
              ? `Conectado como +${info.me} · el bot está respondiendo`
              : info.status === "qr"
                ? "Escanea el QR con el celular del Patronato"
                : info.status === "apagado"
                  ? "El conector no está encendido"
                  : "Conectando…"}
          </p>
        </div>
        {info.status === "conectado" && <span className="rounded-full bg-[#25d366]/15 px-2.5 py-1 text-xs font-bold text-[#4ade80]">En línea</span>}
        {(info.status === "iniciando" || info.status === "desconectado") && <Loader2 className="size-5 animate-spin text-white/50" />}
      </div>

      {info.status === "qr" && info.qr && (
        <div className="mt-4 flex flex-col items-center gap-4 rounded-2xl bg-white p-5 text-[#0d1b33] sm:flex-row">
          <img src={info.qr} alt="Código QR para vincular WhatsApp" className="size-48 shrink-0" />
          <ol className="space-y-2 text-sm">
            <li>1. Abre WhatsApp en el celular del Patronato.</li>
            <li>
              2. Toca <b>⋮</b> (o Configuración) → <b>Dispositivos vinculados</b>.
            </li>
            <li>
              3. <b>Vincular un dispositivo</b> y escanea este código.
            </li>
            <li className="text-xs text-[#55627a]">El código cambia cada pocos segundos; esta tarjeta se actualiza sola.</li>
          </ol>
        </div>
      )}
      {info.status === "qr" && !info.qr && !info.canLink && <p className="mt-3 text-sm text-white/60">Solo el administrador puede ver el código QR.</p>}

      {info.status === "apagado" && (
        <div className="mt-4 rounded-2xl bg-black/20 p-4 text-sm text-white/75">
          <p className="flex items-center gap-2 font-semibold text-white">
            <Smartphone className="size-4 text-[var(--pat-gold)]" /> Para conectarlo
          </p>
          {info.configured ? (
            <p className="mt-1.5">
              Abre una terminal en la carpeta del proyecto y corre <code className="rounded bg-white/10 px-1.5 py-0.5 text-[var(--pat-gold)]">pnpm wa</code>. Aquí aparecerá el QR.
            </p>
          ) : (
            <p className="mt-1.5">
              Falta configurar <code className="rounded bg-white/10 px-1.5 py-0.5">WA_GATEWAY_URL</code> y <code className="rounded bg-white/10 px-1.5 py-0.5">WA_GATEWAY_SECRET</code> en
              .env.local.
            </p>
          )}
        </div>
      )}

      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Recibidos", info.metrics?.received ?? 0],
          ["Respondidos", info.metrics?.sent ?? 0],
          ["Grupos ignorados", info.metrics?.groupsIgnored ?? 0],
          ["Errores", info.metrics?.errors ?? 0],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-black/20 p-3 ring-1 ring-white/10">
            <p className="text-xs text-white/55">{label}</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums">{value}</p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-white/45">Contadores desde el último inicio del conector{info.startedAt ? ` · ${new Date(info.startedAt).toLocaleString("es-PE")}` : ""}. Se actualizan cada 5 segundos.</p>

      {/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(info.appUrl) && (
        <div className="mt-4 rounded-2xl border border-red-300/30 bg-red-400/10 p-4 text-sm text-red-100">
          <b>Enlaces de inscripción solo locales.</b> El bot está enviando enlaces con <code>{info.appUrl}</code>; otros celulares no podrán abrirlos. Configura una URL pública en <code>APP_URL</code> antes de usar la inscripción con clientes reales.
        </div>
      )}

      <div className="mt-5 grid gap-4 xl:grid-cols-2">
        <div className="rounded-2xl bg-white/[.06] p-4 ring-1 ring-white/10">
          <h3 className="flex items-center gap-2 text-sm font-extrabold"><Activity className="size-4 text-sky-300" /> Actividad reciente</h3>
          {info.activity?.length ? (
            <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
              {info.activity.slice(0, 10).map((event, i) => (
                <li key={`${event.at}-${i}`} className="flex gap-2 text-xs">
                  <span className="shrink-0 text-white/40">{new Date(event.at).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })}</span>
                  <span className={event.kind === "error" ? "text-red-300" : event.kind === "sent" ? "text-emerald-300" : "text-white/75"}>{event.detail}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-xs text-white/50">Sin actividad desde el último inicio.</p>}
        </div>
        <div className="rounded-2xl bg-white/[.06] p-4 ring-1 ring-white/10">
          <h3 className="flex items-center gap-2 text-sm font-extrabold"><ShieldCheck className="size-4 text-[var(--pat-gold)]" /> Cómo funciona</h3>
          <ol className="mt-3 space-y-2 text-xs leading-relaxed text-white/70">
            <li><b className="text-white">1.</b> Un mensaje privado llega al WhatsApp conectado.</li>
            <li><b className="text-white">2.</b> El conector lo envía a la web y espera unos segundos por mensajes seguidos.</li>
            <li><b className="text-white">3.</b> El bot responde dudas o envía el enlace de inscripción.</li>
            <li><b className="text-white">4.</b> Si atiendes a mano, el bot guarda silencio 2 horas en ese chat. «Menú» lo reactiva.</li>
            <li><b className="text-white">5.</b> Los grupos se ignoran antes de llegar al bot. No les responde ni marca sus mensajes como leídos.</li>
          </ol>
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-amber-300/20 bg-amber-300/[.08] p-4">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-amber-100"><AlertTriangle className="size-4" /> Si deja de responder</h3>
        <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-white/70">
          <li className="flex gap-2"><CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-amber-200" /> Revisa que arriba diga «En línea» y aparezca el número correcto.</li>
          <li className="flex gap-2"><Clock3 className="mt-0.5 size-3.5 shrink-0 text-amber-200" /> Prueba desde otro número en un chat privado; puede tardar unos segundos.</li>
          <li className="flex gap-2"><Activity className="mt-0.5 size-3.5 shrink-0 text-amber-200" /> Si sube «Recibidos» pero no «Respondidos», mira «Errores» y la pausa de ese chat.</li>
          <li className="flex gap-2"><WifiOff className="mt-0.5 size-3.5 shrink-0 text-amber-200" /> Si figura apagado, mantén abiertos <code>pnpm dev</code> y <code>pnpm wa</code> en esta PC.</li>
        </ul>
      </div>
    </section>
  );
}
