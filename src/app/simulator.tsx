"use client";

/* eslint-disable @next/next/no-img-element -- imágenes locales del chat */

import { Camera, CheckCheck, ExternalLink, List, Lock, RotateCcw, SendHorizontal, Share, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { cn } from "@/lib/format";
import type { BotReply } from "@/lib/types";
import { pickOption, renderAsText, type Options } from "@/lib/wa-text";
import { pullOutbox, resetSimulator, simulate } from "./actions";

type Msg = { id: number; from: "me" | "bot"; reply: BotReply; at: string };

const now = () => new Date().toLocaleTimeString("es-PE", { hour: "numeric", minute: "2-digit" });
const SUGGESTIONS = ["Hola", "¿Cuánto cuesta?", "¿Cómo pago?", "¿Dónde quedan?", "Quiero el de uñas", "¿Hay panadería?"];

/** Formato de WhatsApp: *negrita* y links */
function Rich({ text, onOpen }: { text: string; onOpen?: (url: string) => void }) {
  const parts = text.split(/(\*[^*\n]+\*|_[^_\n]+_|https?:\/\/\S+)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("*") && p.endsWith("*") && p.length > 2 ? (
          <strong key={i}>{p.slice(1, -1)}</strong>
        ) : p.startsWith("_") && p.endsWith("_") && p.length > 2 ? (
          <em key={i} className="text-[#aebac1]">
            {p.slice(1, -1)}
          </em>
        ) : /^https?:\/\//.test(p) && onOpen && p.includes("/inscripcion") ? (
          <button key={i} onClick={() => onOpen(p)} className="break-all text-left text-[#53bdeb] underline">
            {p}
          </button>
        ) : /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noreferrer" className="break-all text-[#53bdeb] underline">
            {p}
          </a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

type Mode = "texto" | "botones";

export function PatSimulator() {
  const router = useRouter();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [sheet, setSheet] = useState<Extract<BotReply, { kind: "list" }> | null>(null);
  const [pending, start] = useTransition();
  const [browser, setBrowser] = useState<string | null>(null);
  const seq = useRef(0);
  // "texto" = como llega con Baileys (WhatsApp vinculado por QR) · "botones" = API oficial de Meta
  const [mode, setMode] = useState<Mode>("texto");
  const modeRef = useRef<Mode>("texto");
  const options = useRef<Options | null>(null);

  /** Agrega las respuestas del bot al chat, convertidas a texto si es modo Baileys */
  async function showReplies(replies: BotReply[]) {
    let shown: BotReply[] = replies;
    if (modeRef.current === "texto") {
      const r = renderAsText(replies);
      if (r.options) options.current = r.options;
      shown = r.out;
    }
    for (const reply of shown) {
      await new Promise((res) => setTimeout(res, 380));
      setMsgs((m) => [...m, { id: ++seq.current, from: "bot", reply, at: now() }]);
    }
  }
  const scroller = useRef<HTMLDivElement>(null);

  // La página de inscripción (dentro del "navegador" de WhatsApp) avisa cuando inscribió o quiere volver
  useEffect(() => {
    async function deliver() {
      await showReplies(await pullOutbox().catch(() => []));
      router.refresh(); // la lista de inscripciones de al lado
    }
    function onMsg(e: MessageEvent) {
      if (e.data?.type === "pat:enrolled") void deliver();
      if (e.data?.type === "pat:close") setBrowser(null);
      if (e.data?.type === "pat:asesor") {
        setBrowser(null);
        sendRef.current?.("Hola, tengo una duda sobre los talleres. Quiero hablar con un asesor.", { text: "Hola, tengo una duda sobre los talleres. Quiero hablar con un asesor." });
      }
    }
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [router]);

  // El simulador empieza limpio cada vez que se abre la página
  useEffect(() => {
    void resetSimulator();
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [msgs, pending]);

  const lastBotId = [...msgs].reverse().find((m) => m.from === "bot" && (m.reply.kind === "buttons" || m.reply.kind === "list"))?.id;

  const sendRef = useRef<typeof send | null>(null);
  useEffect(() => {
    sendRef.current = send;
  });

  function send(label: string, input: { text?: string; choiceId?: string }) {
    setSheet(null);
    // Con Baileys la gente responde "2" o el texto de la opción
    if (modeRef.current === "texto" && input.text) {
      const id = pickOption(input.text, options.current);
      if (id) input = { choiceId: id };
    }
    setMsgs((m) => [...m, { id: ++seq.current, from: "me", reply: { kind: "text", body: label }, at: now() }]);
    start(async () => {
      const replies = await simulate(input).catch(() => [{ kind: "text" as const, body: "⚠️ No se pudo contactar al bot" }]);
      await showReplies(replies);
      if (!replies.length) setMsgs((m) => [...m, { id: ++seq.current, from: "bot", reply: { kind: "text", body: "🤫 (El bot está en pausa: te atiende una persona. Escribe «menú» para volver.)" }, at: now() }]);
    });
  }

  return (
    <div className="mx-auto w-full max-w-[400px]">
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-2xl bg-white/[.06] p-1 text-[13px] font-semibold ring-1 ring-white/10">
        {(
          [
            ["texto", "WhatsApp con QR", "Baileys · opciones numeradas"],
            ["botones", "API oficial", "Meta · con botones"],
          ] as const
        ).map(([id, title, sub]) => (
          <button
            key={id}
            onClick={() =>
              start(async () => {
                await resetSimulator();
                modeRef.current = id;
                options.current = null;
                setMode(id);
                setMsgs([]);
                setSheet(null);
                setBrowser(null);
              })
            }
            className={cn("rounded-xl px-3 py-2 text-left transition", mode === id ? "bg-white text-[var(--pat-navy)] shadow" : "text-white/70 hover:bg-white/5")}
          >
            <span className="block">{title}</span>
            <span className={cn("block text-[11px] font-medium", mode === id ? "text-[#55627a]" : "text-white/45")}>{sub}</span>
          </button>
        ))}
      </div>
      <div className="relative overflow-hidden rounded-[44px] border-[10px] border-[#0c1220] bg-[#0b141a] shadow-2xl shadow-black/60 ring-1 ring-white/10">
        {/* barra de WhatsApp */}
        <div className="flex items-center gap-3 bg-[#202c33] px-4 pt-5 pb-3">
          <img src="/img/escudo.jpg" alt="" className="size-9 rounded-full object-cover" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1 truncate text-[15px] font-medium text-[#e9edef]">
              Asoc. Privada de Patronato
              <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-[#00a884]" aria-label="Cuenta verificada">
                <path fill="currentColor" d="m12 1 2.6 2.1 3.3-.3.9 3.2 2.9 1.6-1 3.2 1 3.2-2.9 1.6-.9 3.2-3.3-.3L12 23l-2.6-2.1-3.3.3-.9-3.2-2.9-1.6 1-3.2-1-3.2 2.9-1.6.9-3.2 3.3.3z" />
                <path fill="#0b141a" d="m10.6 15.6-3.2-3.2 1.4-1.4 1.8 1.8 4.6-4.6 1.4 1.4z" />
              </svg>
            </p>
            <p className="text-[12px] text-[#8696a0]">{pending ? "escribiendo…" : "Cuenta de empresa · responde al instante"}</p>
          </div>
          <button
            onClick={() =>
              start(async () => {
                await resetSimulator(true); // ↻ también borra las inscripciones de prueba
                options.current = null;
                setMsgs([]);
                setSheet(null);
                setBrowser(null);
              })
            }
            className="rounded-full p-2 text-[#aebac1] hover:bg-white/5"
            title="Empezar de nuevo"
          >
            <RotateCcw className="size-4" />
          </button>
        </div>

        {/* conversación */}
        <div ref={scroller} className="relative h-[560px] space-y-2 overflow-y-auto bg-[#0b141a] bg-[radial-gradient(rgba(255,255,255,.035)_1px,transparent_1px)] [background-size:18px_18px] px-3 py-4">
          {msgs.length === 0 && (
            <div className="mt-20 px-4 text-center">
              <img src="/img/escudo.jpg" alt="" className="mx-auto size-20 rounded-full object-cover ring-4 ring-white/5" />
              <p className="mx-auto mt-4 w-fit rounded-lg bg-[#182229] px-3 py-1.5 text-[12px] text-[#8696a0]">Así lo ven tus alumnas. Escríbele como si fueras una 👇</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s, { text: s })} className="rounded-full border border-[#2a3942] bg-[#202c33] px-3.5 py-1.5 text-[13px] text-[#e9edef] hover:bg-[#2a3942]">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {msgs.map((m) => {
            const active = m.id === lastBotId && !pending;
            const r = m.reply;
            return (
              <div key={m.id} className={cn("flex animate-[xp-up_.25s_both] flex-col", m.from === "me" ? "items-end" : "items-start")}>
                <div
                  className={cn(
                    "max-w-[85%] overflow-hidden rounded-lg px-2.5 pt-1.5 pb-1 text-[14px] leading-snug whitespace-pre-line text-[#e9edef] shadow",
                    m.from === "me" ? "rounded-tr-none bg-[#005c4b]" : "rounded-tl-none bg-[#202c33]",
                    r.kind === "image" && "p-1",
                  )}
                >
                  {r.kind === "image" && <img src={new URL(r.url).pathname} alt="" className="mb-1.5 aspect-[1400/532] w-full rounded-md object-cover" />}
                  <div className={cn(r.kind === "image" && "px-1.5")}>
                    <Rich text={r.body} onOpen={(u) => setBrowser(`${u}&embed=1`)} />
                    {r.kind === "cta" && r.footer && <span className="mt-1.5 block text-[12px] text-[#8696a0]">{r.footer}</span>}
                    <span className="float-right mt-1.5 ml-2 flex items-center gap-0.5 text-[10.5px] text-[#8696a0]">
                      {m.at}
                      {m.from === "me" && <CheckCheck className="size-3.5 text-[#53bdeb]" />}
                    </span>
                  </div>
                  {r.kind === "cta" && (
                    <button
                      onClick={() => setBrowser(`${r.url}&embed=1`)}
                      className="-mx-2.5 mt-1 flex w-[calc(100%+1.25rem)] items-center justify-center gap-2 border-t border-white/10 pt-2 pb-1 text-[14px] font-medium text-[#53bdeb] hover:text-[#7fd0f2]"
                    >
                      <ExternalLink className="size-4" /> {r.button}
                    </button>
                  )}
                </div>
                {r.kind === "buttons" && (
                  <div className="mt-0.5 grid w-[85%] gap-0.5">
                    {r.buttons.map((b) => (
                      <button
                        key={b.id}
                        disabled={!active}
                        onClick={() => send(b.title, { choiceId: b.id })}
                        className="rounded-lg bg-[#202c33] py-2 text-[14px] font-medium text-[#53bdeb] transition hover:bg-[#2a3942] disabled:opacity-50"
                      >
                        {b.title}
                      </button>
                    ))}
                  </div>
                )}
                {r.kind === "list" && (
                  <button
                    disabled={!active}
                    onClick={() => setSheet(r)}
                    className="mt-0.5 flex w-[85%] items-center justify-center gap-2 rounded-lg bg-[#202c33] py-2 text-[14px] font-medium text-[#53bdeb] transition hover:bg-[#2a3942] disabled:opacity-50"
                  >
                    <List className="size-4" /> {r.button}
                  </button>
                )}
              </div>
            );
          })}
          {pending && (
            <div className="flex w-fit gap-1 rounded-lg rounded-tl-none bg-[#202c33] px-3 py-2.5">
              {[0, 1, 2].map((i) => (
                <span key={i} className="size-1.5 animate-bounce rounded-full bg-[#8696a0]" style={{ animationDelay: `${i * 120}ms` }} />
              ))}
            </div>
          )}
        </div>

        {/* lista de opciones */}
        {sheet && (
          <div className="absolute inset-0 z-10 flex flex-col justify-end bg-black/50" onClick={() => setSheet(null)}>
            <div className="max-h-[75%] animate-[xp-up_.25s_both] overflow-y-auto rounded-t-2xl bg-[#202c33] pb-3" onClick={(e) => e.stopPropagation()}>
              <div className="sticky top-0 flex items-center gap-3 bg-[#202c33] px-4 py-3">
                <button onClick={() => setSheet(null)} className="text-[#aebac1]" aria-label="Cerrar">
                  <X className="size-5" />
                </button>
                <p className="font-medium text-[#e9edef]">{sheet.button}</p>
              </div>
              {sheet.rows.map((r) => (
                <button key={r.id} onClick={() => send(r.title, { choiceId: r.id })} className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-[#2a3942]">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] text-[#e9edef]">{r.title}</p>
                    {r.description && <p className="truncate text-[13px] text-[#8696a0]">{r.description}</p>}
                  </div>
                  <span className="size-4 shrink-0 rounded-full border-2 border-[#8696a0]" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* navegador de WhatsApp con la página de inscripción */}
        {browser && (
          <div className="absolute inset-0 z-20 flex animate-[xp-up_.35s_cubic-bezier(.2,.8,.2,1)_both] flex-col bg-white">
            <div className="flex items-center gap-3 border-b border-black/10 bg-[#f6f6f6] px-4 pt-4 pb-2.5 text-[#111]">
              <button onClick={() => setBrowser(null)} aria-label="Cerrar" className="rounded p-0.5 hover:bg-black/5">
                <X className="size-5" />
              </button>
              <p className="flex min-w-0 flex-1 items-center justify-center gap-1 text-[13px] font-medium">
                <Lock className="size-3 shrink-0" />
                <span className="truncate">{new URL(browser, window.location.href).host}</span>
              </p>
              <Share className="size-4 text-[#555]" />
            </div>
            <iframe src={browser} title="Inscripción" className="w-full flex-1 border-0" />
          </div>
        )}

        {/* caja de texto */}
        <form
          className="flex items-center gap-2 bg-[#202c33] px-2.5 py-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            const v = text.trim();
            if (!v || pending) return;
            setText("");
            send(v, { text: v });
          }}
        >
          <button
            type="button"
            disabled={pending}
            onClick={() => send("📷 Foto: captura del Yape", { choiceId: "media:image" })}
            className="flex size-10 shrink-0 items-center justify-center rounded-full text-[#aebac1] hover:bg-white/5 disabled:opacity-50"
            title="Enviar una foto (captura del pago)"
            aria-label="Enviar foto"
          >
            <Camera className="size-5" />
          </button>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Escribe un mensaje"
            className="h-10 flex-1 rounded-full bg-[#2a3942] px-4 text-[14px] text-[#e9edef] placeholder:text-[#8696a0] focus:outline-none"
          />
          <button type="submit" disabled={pending || !text.trim()} className="flex size-10 items-center justify-center rounded-full bg-[#00a884] text-[#0b141a] disabled:opacity-60" aria-label="Enviar">
            <SendHorizontal className="size-[18px]" />
          </button>
        </form>
      </div>
    </div>
  );
}
