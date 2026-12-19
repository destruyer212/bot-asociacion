"use client";

/* eslint-disable @next/next/no-img-element -- fotos locales pequeñas, sin optimizador */

import { ArrowLeft, ArrowRight, BadgeCheck, CalendarDays, Check, ChevronDown, Clock, Copy, GraduationCap, Loader2, MapPin, MessageCircle, Sparkles } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { capName, FAQ, fmtPhone, fmtStart, money, monthly, ORG, tallerById, TALLERES, type Taller } from "@/lib/info";
import { cn } from "@/lib/format";
import { enroll, type EnrollResult } from "./actions";

type Phase = "intro" | "taller" | "datos" | "resumen" | "done";
const STEPS: Phase[] = ["taller", "datos", "resumen"];
const LEVELS = [
  { id: "Básico", hint: "Empiezo de cero" },
  { id: "Intermedio", hint: "Ya tengo bases" },
  { id: "Avanzado", hint: "Quiero perfeccionar" },
] as const;

/** "lun 4 ene" */
const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00-05:00`).toLocaleDateString("es-PE", { timeZone: "America/Lima", weekday: "short", day: "numeric", month: "short" }).replace(/[.,]/g, "");

export function EnrollFlow(props: { token?: string; expired: boolean; waLocal?: string; knownName?: string; knownEmail?: string; initialTaller?: string; embed: boolean }) {
  const [phase, setPhase] = useState<Phase>("intro");
  const [tallerId, setTallerId] = useState(props.initialTaller ?? "");
  const [level, setLevel] = useState<(typeof LEVELS)[number]["id"]>("Básico");
  const [name, setName] = useState(props.knownName ?? "");
  const [age, setAge] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState(props.knownEmail ?? "");
  const [accept, setAccept] = useState(false);
  const [website, setWebsite] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<Extract<EnrollResult, { ok: true }> | null>(null);
  const [pending, start] = useTransition();
  const taller = tallerById(tallerId);

  // Portada con el escudo y directo al paso que toca
  useEffect(() => {
    const id = setTimeout(() => setPhase(props.initialTaller ? "datos" : "taller"), 1500);
    return () => clearTimeout(id);
  }, [props.initialTaller]);

  // Cada paso empieza arriba
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [phase]);

  const phoneOk = props.waLocal || /^9\d{8}$/.test(phone.replace(/\D/g, ""));
  const nameOk = name.trim().length >= 3 && !/\d/.test(name);
  const ageValue = Number(age);
  const ageOk = /^\d{1,3}$/.test(age) && Number.isInteger(ageValue) && ageValue >= 12 && ageValue <= 120;
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && email.length <= 254;

  function back() {
    setError("");
    const i = STEPS.indexOf(phase);
    if (i > 0) setPhase(STEPS[i - 1]!);
  }

  function submit() {
    if (!taller) return;
    setError("");
    start(async () => {
      const r = await enroll({ t: props.token, tallerId: taller.id, level, name, age: ageValue, phone, email, accept: accept as true, website }).catch(() => ({ ok: false as const, error: "Sin conexión. Inténtalo de nuevo." }));
      if (!r.ok) return setError(r.error);
      setResult(r);
      setPhase("done");
      if (props.embed && r.whatsapped) window.parent.postMessage({ type: "pat:enrolled" }, "*");
    });
  }

  /** Dudas que la página no resuelve: al chat con una persona */
  function askAdvisor() {
    if (props.embed) window.parent.postMessage({ type: "pat:asesor" }, "*");
    else window.location.href = `https://wa.me/51${ORG.phone}?text=${encodeURIComponent("Hola, tengo una duda sobre los talleres. Quiero hablar con un asesor.")}`;
  }

  function backToWhatsApp() {
    if (props.embed) window.parent.postMessage({ type: "pat:close" }, "*");
    else window.location.href = `https://wa.me/51${ORG.phone}`;
  }

  if (phase === "intro") return <Intro />;

  const step = STEPS.indexOf(phase);
  return (
    <div className="min-h-dvh bg-[#f3f5f9] pb-36 text-[#0d1b33]">
      {/* encabezado */}
      {phase !== "done" && (
        <header className="sticky top-0 z-20 bg-white/90 shadow-[0_1px_0_rgba(3,35,77,.08)] backdrop-blur">
          <div className="mx-auto flex h-16 max-w-md items-center gap-3 px-4">
            <button
              onClick={back}
              aria-label="Atrás"
              className={cn("flex size-9 items-center justify-center rounded-full text-[var(--pat-navy)] transition hover:bg-black/5", step <= 0 && "pointer-events-none opacity-0")}
            >
              <ArrowLeft className="size-5" />
            </button>
            <img src="/img/logo-h.png" alt={ORG.name} className="h-11 w-auto min-w-0 flex-1 object-contain object-left" />
            <span className="text-xs font-semibold tracking-wide text-[var(--pat-navy)]/60">PASO {step + 1}/3</span>
          </div>
          <div className="h-1 bg-[var(--pat-navy)]/8">
            <div className="h-full bg-[var(--pat-gold)] transition-all duration-500" style={{ width: `${((step + 1) / 3) * 100}%` }} />
          </div>
        </header>
      )}

      <main key={phase} className="mx-auto max-w-md animate-[xp-up_.45s_cubic-bezier(.2,.8,.2,1)_both] px-4 pt-5">
        {phase === "taller" && <PickTaller value={tallerId} onPick={setTallerId} onAsesor={askAdvisor} />}

        {phase === "datos" && taller && (
          <section className="space-y-6">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[var(--pat-navy)]">Cuéntanos de ti</h1>
              <p className="mt-1 text-sm text-[#55627a]">Así separamos tu cupo y te contactamos.</p>
            </div>

            <button onClick={() => setPhase("taller")} className="flex w-full items-center gap-3 rounded-2xl bg-white p-3 text-left shadow-sm ring-1 ring-[var(--pat-navy)]/8">
              <Thumb t={taller} className="size-12 rounded-xl text-xl" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold text-[var(--pat-navy)]">{taller.name}</span>
                <span className="block text-xs text-[#55627a]">
                  {taller.days} · inicia el {shortDate(taller.start)}
                </span>
              </span>
              <span className="text-xs font-semibold text-[var(--pat-gold)]">Cambiar</span>
            </button>

            <fieldset>
              <legend className="mb-2 text-sm font-bold text-[var(--pat-navy)]">Tu nivel</legend>
              <div className="grid grid-cols-3 gap-2">
                {LEVELS.map((l) => (
                  <button
                    key={l.id}
                    onClick={() => setLevel(l.id)}
                    className={cn(
                      "rounded-2xl px-2 py-3 text-center ring-1 transition",
                      level === l.id ? "bg-[var(--pat-navy)] text-white ring-[var(--pat-navy)]" : "bg-white text-[var(--pat-navy)] ring-[var(--pat-navy)]/10 hover:ring-[var(--pat-navy)]/30",
                    )}
                  >
                    <span className="block text-sm font-bold">{l.id}</span>
                    <span className={cn("mt-0.5 block text-[11px] leading-tight", level === l.id ? "text-white/70" : "text-[#55627a]")}>{l.hint}</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-[#55627a]">Cada nivel dura <b className="text-[var(--pat-navy)]">{ORG.levelMonths} meses</b>. ¿Nunca lo hiciste? Elige básico: no necesitas experiencia. Inscripciones desde los 12 años 💛</p>
            </fieldset>

            <label className="block">
              <span className="mb-2 block text-sm font-bold text-[var(--pat-navy)]">Nombre y apellido</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                placeholder="Ej: María Fernández"
                maxLength={60}
                className="h-13 w-full rounded-2xl bg-white px-4 text-[16px] ring-1 ring-[var(--pat-navy)]/12 outline-none placeholder:text-[#9aa5b8] focus:ring-2 focus:ring-[var(--pat-gold)]"
              />
            </label>

            <label className="block">
              <span className="mb-2 block text-sm font-bold text-[var(--pat-navy)]">Edad del alumno</span>
              <input
                value={age}
                onChange={(e) => setAge(e.target.value.replace(/\D/g, "").slice(0, 3))}
                inputMode="numeric"
                autoComplete="off"
                placeholder="Ej: 18"
                maxLength={3}
                className="h-13 w-full rounded-2xl bg-white px-4 text-[16px] ring-1 ring-[var(--pat-navy)]/12 outline-none placeholder:text-[#9aa5b8] focus:ring-2 focus:ring-[var(--pat-gold)]"
              />
              <span className="mt-1 block text-xs text-[#55627a]">Edad mínima: 12 años.</span>
            </label>

            {props.waLocal ? (
              <div className="flex items-center gap-3 rounded-2xl bg-[#e8f7ee] px-4 py-3 text-sm text-[#14532d]">
                <BadgeCheck className="size-5 shrink-0 text-[#16a34a]" />
                <span>
                  Tu WhatsApp <b>+51 {fmtPhone(props.waLocal)}</b> ya está verificado
                </span>
              </div>
            ) : (
              <label className="block">
                <span className="mb-2 block text-sm font-bold text-[var(--pat-navy)]">Celular (WhatsApp)</span>
                {props.expired && <span className="mb-2 block text-xs text-[#b45309]">Tu link de WhatsApp venció: déjanos tu número y listo.</span>}
                <div className="flex h-13 items-center rounded-2xl bg-white ring-1 ring-[var(--pat-navy)]/12 focus-within:ring-2 focus-within:ring-[var(--pat-gold)]">
                  <span className="pl-4 text-[16px] font-semibold text-[#55627a]">+51</span>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, "").slice(0, 11))}
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder="987 654 321"
                    className="h-full flex-1 bg-transparent px-2 text-[16px] outline-none placeholder:text-[#9aa5b8]"
                  />
                </div>
              </label>
            )}
            <label className="block">
              <span className="mb-2 block text-sm font-bold text-[var(--pat-navy)]">Correo electrónico</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value.trim().slice(0, 254))}
                autoComplete="email"
                placeholder="alumno@ejemplo.com"
                maxLength={254}
                className="h-13 w-full rounded-2xl bg-white px-4 text-[16px] ring-1 ring-[var(--pat-navy)]/12 outline-none placeholder:text-[#9aa5b8] focus:ring-2 focus:ring-[var(--pat-gold)]"
              />
              <span className="mt-1 block text-xs text-[#55627a]">Te enviaremos el estado de tu inscripción a este correo.</span>
            </label>
            {/* trampa para bots */}
            <input value={website} onChange={(e) => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
          </section>
        )}

        {phase === "resumen" && taller && (
          <section className="space-y-4">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[var(--pat-navy)]">Revisa tu preinscripción</h1>
              <p className="mt-1 text-sm text-[#55627a]">La inscripción se aprobará cuando verifiquemos el pago.</p>
            </div>
            <Ticket taller={taller} level={level} name={capName(name)} age={ageValue} phone={props.waLocal ?? phone} />

            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[var(--pat-navy)]/8">
              <p className="mb-2.5 text-xs font-bold tracking-[.14em] text-[var(--pat-gold)]">INCLUYE</p>
              <ul className="space-y-2">
                {[...ORG.includes, "Clases 100 % prácticas y teóricas"].map((i) => (
                  <li key={i} className="flex items-center gap-2.5 text-sm font-medium">
                    <span className="flex size-5 items-center justify-center rounded-full bg-[var(--pat-gold-soft)] text-[var(--pat-gold)]">
                      <Check className="size-3.5" strokeWidth={3} />
                    </span>
                    {i}
                  </li>
                ))}
              </ul>
            </div>

            <a href={ORG.maps} target="_blank" rel="noreferrer" className="flex items-start gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[var(--pat-navy)]/8">
              <MapPin className="mt-0.5 size-5 shrink-0 text-[var(--pat-gold)]" />
              <span className="text-sm">
                <b className="block text-[var(--pat-navy)]">{ORG.address}</b>
                <span className="text-[#55627a]">{ORG.reference}</span>
              </span>
            </a>

            <div className="flex items-center gap-3 rounded-2xl bg-[#f6eefa] p-4 text-sm ring-1 ring-[#742284]/15">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#742284] text-xs font-extrabold text-white">yape</span>
              <span className="text-[#3b1444]">
                Yapea tu <b>primer mes ({money(ORG.price)})</b> al <b>{fmtPhone(ORG.yape)}</b>. Debe aparecer <b>{ORG.yapeName}</b>. Verificaremos el ingreso antes de aprobar tu inscripción.
              </span>
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-[var(--pat-gold-soft)]/60 p-4 text-sm ring-1 ring-[var(--pat-gold)]/30">
              <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--pat-navy)]" />
              <span className="text-[#3d3420]">
                Entiendo que <b>una vez realizada la separación de matrícula, no hay cambio ni devolución.</b>
              </span>
            </label>
            {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
          </section>
        )}

        {phase === "done" && result && taller && (
          <Done result={result} taller={taller} onBack={backToWhatsApp} embed={props.embed} />
        )}
      </main>

      {/* botón principal */}
      {phase !== "done" && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-[#f3f5f9] via-[#f3f5f9]/95 to-transparent pt-10 pb-[max(1rem,env(safe-area-inset-bottom))] [&>*]:pointer-events-auto">
          <div className="mx-auto max-w-md px-4">
            {phase === "taller" && (
              <MainButton disabled={!taller} onClick={() => setPhase("datos")}>
                {taller ? `Continuar con ${taller.name.replace(/ profesional$/i, "")}` : "Elige un taller"}
              </MainButton>
            )}
            {phase === "datos" && (
              <MainButton disabled={!nameOk || !ageOk || !phoneOk || !emailOk} onClick={() => setPhase("resumen")}>
                {!nameOk ? "Escribe tu nombre" : !ageOk ? "Edad mínima: 12 años" : !phoneOk ? "Escribe tu celular" : !emailOk ? "Escribe un correo válido" : "Revisar inscripción"}
              </MainButton>
            )}
            {phase === "resumen" && (
              <MainButton disabled={!accept || pending} onClick={submit} gold>
                {pending ? <Loader2 className="size-5 animate-spin" /> : accept ? `Preinscribirme · ${monthly()}` : "Acepta las condiciones"}
              </MainButton>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────── piezas ───────── */

function Intro() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[radial-gradient(120%_80%_at_50%_0%,#0a3a7a_0%,var(--pat-navy)_55%,#011632_100%)] px-8 text-center text-white">
      <img src="/img/escudo.jpg" alt="" className="size-40 animate-[xp-zoom_.7s_cubic-bezier(.2,.8,.2,1)_both] rounded-full object-cover shadow-2xl shadow-black/40 ring-4 ring-white/10" />
      <p className="mt-7 animate-[xp-up_.6s_.2s_both] text-[11px] font-semibold tracking-[.32em] text-white/70">ASOCIACIÓN PRIVADA DE</p>
      <p className="animate-[xp-up_.6s_.3s_both] text-4xl font-extrabold tracking-tight">PATRONATO</p>
      <div className="mt-3 h-0.5 w-40 origin-left animate-[xp-bar_.9s_.45s_cubic-bezier(.2,.8,.2,1)_both] bg-[var(--pat-gold)]" />
      <p className="mt-3 max-w-[16rem] animate-[xp-up_.6s_.55s_both] text-sm text-white/75 italic">{ORG.tagline}</p>
    </div>
  );
}

function PickTaller({ value, onPick, onAsesor }: { value: string; onPick: (id: string) => void; onAsesor: () => void }) {
  return (
    <section className="space-y-5">
      <div className="relative h-40 overflow-hidden rounded-3xl bg-[var(--pat-navy)] shadow-lg shadow-[var(--pat-navy)]/20">
        <img src="/img/banner-foto.jpg" alt="" className="absolute inset-y-0 right-0 h-full w-[70%] object-cover object-[70%_30%]" />
        <div className="absolute inset-0 bg-gradient-to-r from-[var(--pat-navy)] from-35% via-[var(--pat-navy)]/70 via-55% to-transparent" />
        <div className="relative flex h-full flex-col justify-end p-5 text-white">
          <span className="mb-2 w-fit rounded-full bg-[var(--pat-gold)] px-2.5 py-1 text-[10px] font-bold tracking-[.14em] text-[var(--pat-navy)]">TALLERES DE VERANO</span>
          <p className="text-2xl leading-tight font-extrabold">
            Aprende y<br />emprende 🚀
          </p>
          <p className="mt-1 text-xs text-white/75">
            Solo {monthly()} · {ORG.hours.replace(" a ", " – ")}
          </p>
        </div>
      </div>

      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[var(--pat-navy)]">¿Qué quieres aprender?</h1>
        <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-[#b45309]">
          <Sparkles className="size-4" /> ¡Últimos cupos disponibles!
        </p>
      </div>

      <div className="space-y-2.5">
        {TALLERES.map((t, i) => {
          const on = value === t.id;
          return (
            <div
              key={t.id}
              style={{ animationDelay: `${80 + i * 60}ms` }}
              className={cn(
                "animate-[xp-up_.45s_both] overflow-hidden rounded-2xl bg-white ring-1 transition",
                on ? "shadow-lg shadow-[var(--pat-navy)]/10 ring-2 ring-[var(--pat-gold)]" : "shadow-sm ring-[var(--pat-navy)]/8 hover:ring-[var(--pat-navy)]/25",
              )}
            >
            <button onClick={() => onPick(t.id)} aria-expanded={on} className="flex w-full items-center gap-4 p-3.5 text-left">
              <Thumb t={t} className={cn("size-16 rounded-2xl text-2xl", on && "ring-2 ring-[var(--pat-gold)] ring-offset-2")} />
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-[var(--pat-navy)]">{t.name}</span>
                <span className="mt-0.5 block text-[13px] text-[#55627a]">
                  {t.days} · <b className="font-semibold text-[var(--pat-navy)]">{t.perMonth} clases al mes</b>
                </span>
                <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-[var(--pat-navy-2)]">
                  <CalendarDays className="size-3.5" /> Inicia el {shortDate(t.start)}
                </span>
              </span>
              <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition", on ? "border-[var(--pat-gold)] bg-[var(--pat-gold)] text-white" : "border-[#c5ccd8]")}>
                {on && <Check className="size-3.5" strokeWidth={3} />}
              </span>
            </button>
            {/* detalle del taller elegido */}
            {on && (
              <div className="animate-[xp-up_.3s_both] border-t border-dashed border-[var(--pat-navy)]/10 px-4 pt-3 pb-4">
                <p className="text-sm leading-relaxed text-[#3a4660]">{t.blurb}</p>
                <div className="mt-3 flex flex-wrap gap-1.5 text-[12px] font-semibold text-[var(--pat-navy)]">
                  <span className="flex items-center gap-1 rounded-full bg-[#f3f5f9] px-2.5 py-1">
                    <Clock className="size-3.5" /> {ORG.hours.replace(" a ", " – ")}
                  </span>
                  <span className="flex items-center gap-1 rounded-full bg-[#f3f5f9] px-2.5 py-1">
                    <GraduationCap className="size-3.5" /> 3 niveles · {ORG.levelMonths} meses c/u
                  </span>
                  <span className="flex items-center gap-1 rounded-full bg-[var(--pat-gold-soft)] px-2.5 py-1 text-[#8a6412]">
                    <BadgeCheck className="size-3.5" /> Certificado + PDF impreso
                  </span>
                  <span className="flex items-center gap-1 rounded-full bg-[#f3f5f9] px-2.5 py-1">
                    <Sparkles className="size-3.5" /> {monthly()} · trae tus propios materiales
                  </span>
                </div>
              </div>
            )}
            </div>
          );
        })}
      </div>
      <p className="px-1 text-center text-xs text-[#55627a]">Niveles básico, intermedio y avanzado · Con profesionales expertos</p>

      {/* dudas antes de inscribirse */}
      <div className="pt-4">
        <h2 className="text-lg font-extrabold tracking-tight text-[var(--pat-navy)]">Preguntas frecuentes</h2>
        <div className="mt-3 divide-y divide-[var(--pat-navy)]/8 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-[var(--pat-navy)]/8">
          {FAQ.map((f) => (
            <details key={f.q} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-sm font-bold text-[var(--pat-navy)] [&::-webkit-details-marker]:hidden">
                {f.q}
                <ChevronDown className="size-4 shrink-0 text-[var(--pat-gold)] transition group-open:rotate-180" />
              </summary>
              <p className="-mt-1 px-4 pb-4 text-sm leading-relaxed text-[#3a4660]">
                {f.a}{" "}
                {f.link && (
                  <a href={f.link.href} target="_blank" rel="noreferrer" className="font-semibold text-[var(--pat-navy-2)] underline">
                    {f.link.label}
                  </a>
                )}
              </p>
            </details>
          ))}
        </div>
        <button
          onClick={onAsesor}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-white py-3.5 text-sm font-bold text-[var(--pat-navy)] shadow-sm ring-1 ring-[var(--pat-navy)]/10 transition hover:ring-[var(--pat-navy)]/25"
        >
          <MessageCircle className="size-4 text-[#16a34a]" /> ¿Otra duda? Habla con un asesor
        </button>
      </div>
    </section>
  );
}

function Thumb({ t, className }: { t: Taller; className?: string }) {
  return t.photo ? (
    <span className={cn("relative shrink-0 overflow-hidden bg-[var(--pat-navy)] transition", className)}>
      <img src={t.photo} alt="" className="size-full object-cover" />
      <span className="absolute right-0.5 bottom-0.5 text-sm leading-none drop-shadow">{t.emoji}</span>
    </span>
  ) : (
    <span className={cn("flex shrink-0 items-center justify-center bg-[linear-gradient(140deg,#0a3a7a,var(--pat-navy))] transition", className)}>{t.emoji}</span>
  );
}

function Ticket({ taller, level, name, age, phone }: { taller: Taller; level: string; name: string; age: number; phone: string }) {
  const [wd, ...rest] = shortDate(taller.start).split(" ");
  return (
    <div className="relative overflow-hidden rounded-3xl bg-[linear-gradient(150deg,#0a3a7a,var(--pat-navy)_60%,#011632)] text-white shadow-xl shadow-[var(--pat-navy)]/25">
      <img src="/img/escudo.jpg" alt="" className="absolute -top-6 -right-6 size-36 rounded-full object-cover opacity-15" />
      <div className="relative p-5">
        <p className="text-[10px] font-bold tracking-[.2em] text-[var(--pat-gold)]">TU TALLER</p>
        <p className="mt-1 text-[22px] leading-tight font-extrabold">
          {taller.emoji} {taller.name}
        </p>
        <div className="mt-5 flex items-end gap-5">
          <div>
            <p className="text-[10px] font-semibold tracking-[.16em] text-white/60">INICIA</p>
            <p className="text-4xl leading-none font-extrabold tracking-tight uppercase">
              <span className="text-[var(--pat-gold)]">{wd}</span> {rest.join(" ")}
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <p className="flex items-center gap-2">
            <Clock className="size-4 text-[var(--pat-gold)]" /> 9:00 – 12:00
          </p>
          <p className="flex items-center gap-2">
            <GraduationCap className="size-4 text-[var(--pat-gold)]" /> Nivel {level.toLowerCase()}
          </p>
          <p className="col-span-2 flex items-center gap-2">
            <CalendarDays className="size-4 text-[var(--pat-gold)]" /> {taller.days}
          </p>
        </div>
      </div>
      {/* corte del ticket */}
      <div className="relative flex items-center">
        <span className="-ml-3 size-6 rounded-full bg-[#f3f5f9]" />
        <span className="flex-1 border-t-2 border-dashed border-white/20" />
        <span className="-mr-3 size-6 rounded-full bg-[#f3f5f9]" />
      </div>
      <div className="relative flex items-center justify-between gap-4 p-5 pt-3">
        <div className="min-w-0">
          <p className="truncate font-bold">{name}</p>
          <p className="text-xs text-white/60">{age} años · +51 {fmtPhone(phone)}</p>
        </div>
        <div className="text-right">
          <p className="text-[10px] font-semibold tracking-[.16em] text-white/60">MENSUAL</p>
          <p className="text-3xl font-extrabold text-[var(--pat-gold)]">{money(ORG.price)}</p>
          <p className="text-[10px] text-white/60">{taller.perMonth} clases al mes</p>
        </div>
      </div>
    </div>
  );
}

function Done({ result, taller, onBack, embed }: { result: Extract<EnrollResult, { ok: true }>; taller: Taller; onBack: () => void; embed: boolean }) {
  const first = result.name.split(/\s+/)[0];
  return (
    <section className="flex min-h-[calc(100dvh-2rem)] flex-col pt-8 text-center">
      <div className="mx-auto flex size-24 animate-[xp-pop_.7s_cubic-bezier(.2,.8,.2,1)_both] items-center justify-center rounded-full bg-[var(--pat-gold)] shadow-xl shadow-[var(--pat-gold)]/40">
        <Check className="size-12 text-white" strokeWidth={3.5} />
      </div>
      <h1 className="mt-6 animate-[xp-up_.5s_.15s_both] text-4xl font-extrabold tracking-tight text-[var(--pat-navy)]">{result.confirmed ? `¡Ya estás inscrita, ${first}!` : `¡Preinscrita, ${first}!`}</h1>
      <p className="mt-2 animate-[xp-up_.5s_.22s_both] text-[15px] text-[#55627a]">
        {result.confirmed ? "Tu pago ya fue aprobado para" : "Registramos tu solicitud para"} <b className="text-[var(--pat-navy)]">{taller.name}</b>
      </p>
      {!result.confirmed && <p className="mt-3 rounded-2xl bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-900">Validaremos tu pago. Por ahora estás preinscrita; te avisaremos cuando quedes inscrita.</p>}
      <div className="mx-auto mt-5 animate-[xp-up_.5s_.3s_both] rounded-2xl border-2 border-dashed border-[var(--pat-gold)]/60 bg-white px-6 py-3">
        <p className="text-[10px] font-bold tracking-[.2em] text-[#55627a]">TU CÓDIGO</p>
        <p className="font-[family-name:var(--font-geist-mono)] text-3xl font-bold tracking-[.2em] text-[var(--pat-navy)]">{result.code}</p>
      </div>

      {!result.confirmed && <YapeCard />}

      {!result.confirmed && <div className="mt-4 animate-[xp-up_.5s_.44s_both] rounded-3xl bg-white p-5 text-left shadow-sm ring-1 ring-[var(--pat-navy)]/8">
        <p className="text-xs font-bold tracking-[.14em] text-[var(--pat-gold)]">LO QUE SIGUE</p>
        <ol className="mt-3 space-y-3">
        {[
          <>
            Yapea tu <b>primer mes ({money(ORG.price)})</b> al <b>{fmtPhone(ORG.yape)}</b>, a nombre de <b>{ORG.yapeName}</b>. También puedes pagar en el local.
          </>,
          <>
            Envía la captura por WhatsApp junto con tu código <b>{result.code}</b>. Revisaremos el movimiento real en Yape.
          </>,
          <>
            Cuando aprobemos el pago, te avisaremos por WhatsApp. Entonces quedarás inscrita para iniciar el <b>{fmtStart(taller.start)}</b>.
          </>,
        ].map((t, i) => (
          <li key={i} className="flex gap-3 text-sm">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--pat-navy)] text-xs font-bold text-white">{i + 1}</span>
            <span className="pt-0.5">{t}</span>
          </li>
        ))}
        </ol>
      </div>}
      {result.whatsapped && <p className="mt-4 text-sm text-[#55627a]">Te mandamos los datos de tu preinscripción a WhatsApp 📲</p>}

      <div className="mt-auto space-y-2.5 pt-8 pb-6">
        <button onClick={onBack} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#25d366] text-[16px] font-bold text-[#053d1e] shadow-lg shadow-[#25d366]/30 transition active:scale-[.98]">
          <MessageCircle className="size-5" /> {embed || result.whatsapped ? "Volver a WhatsApp" : "Escríbenos por WhatsApp"}
        </button>
        <a href={ORG.maps} target="_blank" rel="noreferrer" className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold text-[var(--pat-navy)] ring-1 ring-[var(--pat-navy)]/15">
          <MapPin className="size-4" /> Cómo llegar
        </a>
      </div>
    </section>
  );
}

function YapeCard() {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-6 animate-[xp-up_.5s_.38s_both] overflow-hidden rounded-3xl bg-[linear-gradient(135deg,#742284,#5b1a6b)] p-5 text-left text-white shadow-xl shadow-[#742284]/30">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold tracking-[.2em] text-white/70">PAGA TU MATRÍCULA CON</p>
          <p className="text-3xl leading-none font-extrabold tracking-tight">yape</p>
        </div>
        <p className="text-right">
          <span className="block text-[10px] font-bold tracking-[.16em] text-white/70">PRIMER MES</span>
          <span className="text-2xl font-extrabold">{money(ORG.price)}</span>
        </p>
      </div>
      <div className="mt-4 flex items-center gap-3 rounded-2xl bg-white/12 p-3 ring-1 ring-white/15">
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] text-white/70">Número</span>
          <span className="block text-2xl font-extrabold tracking-wide">{fmtPhone(ORG.yape)}</span>
        </span>
        <button
          onClick={() => {
            void navigator.clipboard?.writeText(ORG.yape).then(() => setCopied(true));
            setTimeout(() => setCopied(false), 1800);
          }}
          className="flex h-10 items-center gap-1.5 rounded-xl bg-white px-3.5 text-sm font-bold text-[#742284] transition active:scale-95"
        >
          {copied ? <Check className="size-4" strokeWidth={3} /> : <Copy className="size-4" />} {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
      <p className="mt-3 text-sm font-bold">Titular: {ORG.yapeName}</p>
      <img src="/img/yape-qr.svg" alt={`QR oficial de Yape para pagar a ${ORG.yapeName}, ${fmtPhone(ORG.yape)}`} className="mx-auto mt-4 w-full max-w-72 rounded-2xl bg-white" />
      <p className="mt-3 text-xs text-white/80">Antes de pagar, comprueba que aparezca {ORG.yapeName}. Envía la captura y tu código por WhatsApp. Validaremos el ingreso antes de aprobar tu inscripción.</p>
    </div>
  );
}

function MainButton({ children, disabled, onClick, gold }: { children: React.ReactNode; disabled?: boolean; onClick: () => void; gold?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex h-14 w-full items-center justify-between gap-3 rounded-2xl px-5 text-[16px] font-bold shadow-lg transition active:scale-[.98] disabled:opacity-45 disabled:shadow-none",
        gold ? "bg-[var(--pat-gold)] text-[var(--pat-navy)] shadow-[var(--pat-gold)]/30" : "bg-[var(--pat-navy)] text-white shadow-[var(--pat-navy)]/25",
      )}
    >
      <span className="truncate">{children}</span>
      <ArrowRight className="size-5 shrink-0" />
    </button>
  );
}
