/* eslint-disable @next/next/no-img-element -- logos locales */
import { desc } from "drizzle-orm";
import { io } from "next/cache";
import Link from "next/link";
import type { ReactNode } from "react";
import { BadgeCheck, Bot, BotOff, CalendarDays, ChevronRight, Clock3, House, MessageCircle, Receipt, Search, SlidersHorizontal, UserRound, Users } from "lucide-react";
import { db } from "@/db";
import { patEnrollments, patSessions, type PatEnrollment } from "@/db/schema";
import { botPaused, PAT_SIM } from "@/lib/bot";
import { fmtPhone, norm, ORG, tallerById, TALLERES } from "@/lib/info";
import { nowMs } from "@/lib/time";
import { enrollmentMailConfigured } from "@/lib/enrollment-mail";
import { gatewayInfo } from "./actions";
import { ApproveButton, RetryEmailButton } from "./approve-button";
import { ReviewButton } from "./review-button";
import { CancelButton, ChatPauseButton, GlobalPauseButton, PausePhoneForm } from "./bot-controls";
import { GatewayCard } from "./gateway-card";
import { PatSimulator } from "./simulator";

/* Panel admin con menú: lateral en PC, barra inferior en el celular.
   La sección y los filtros van en la URL (?ver=pagos&q=…), así se puede guardar o compartir. */

export type Params = Promise<Record<string, string | string[] | undefined>>;
type Session = typeof patSessions.$inferSelect;

const SECTIONS = [
  { id: "inicio", label: "Inicio", icon: House },
  { id: "pagos", label: "Pagos", long: "Pagos por verificar", icon: Receipt },
  { id: "prospectos", label: "Prospectos", icon: Users },
  { id: "inscritas", label: "Inscritas", icon: BadgeCheck },
  { id: "chats", label: "Chats", icon: MessageCircle },
  { id: "bot", label: "Bot", long: "Bot y WhatsApp", icon: Bot },
] as const;
type Section = (typeof SECTIONS)[number]["id"];

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const nine = (p: string) => p.replace(/\D/g, "").slice(-9);
/** Fecha del filtro (YYYY-MM-DD) en hora de Perú */
const day = (s: string, end = false) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T${end ? "23:59:59.999" : "00:00:00"}-05:00`).getTime() : null);
const fmtDate = (d: Date) => d.toLocaleString("es-PE", { timeZone: "America/Lima", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const ago = (d: Date, now: number) => {
  const m = Math.max(1, Math.round((now - d.getTime()) / 60_000));
  return m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : fmtDate(d);
};
const limaDay = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Lima" });
const short = (name: string) => name.replace(/ profesional$/i, "");

/* ───────── datos ───────── */

async function load(sp: Record<string, string | string[] | undefined>) {
  const now = nowMs();
  const ver = SECTIONS.find((s) => s.id === one(sp.ver))?.id ?? "inicio";
  const q = one(sp.q).trim().slice(0, 80);
  const taller = one(sp.taller);
  const rango = one(sp.rango);
  const estado = one(sp.estado) === "canceladas" ? "canceladas" : "";
  const today = limaDay(now);
  const quick: Record<string, string> = { hoy: today, "7d": limaDay(now - 6 * 86_400_000), "30d": limaDay(now - 29 * 86_400_000) };
  const desde = quick[rango] ?? one(sp.desde);
  const hasta = quick[rango] ? today : one(sp.hasta);
  const from = day(desde);
  const to = day(hasta, true);
  const inRange = (d: Date | null | undefined) => (!from && !to) || (!!d && (!from || d.getTime() >= from) && (!to || d.getTime() <= to));

  const [enrollments, allSessions, paused] = await Promise.all([
    db.query.patEnrollments.findMany({ orderBy: desc(patEnrollments.createdAt), limit: 2000 }),
    db.query.patSessions.findMany({ where: (t, { ne }) => ne(t.phone, PAT_SIM), orderBy: desc(patSessions.updatedAt), limit: 2000 }),
    botPaused(),
  ]);
  // El propio WhatsApp del Patronato no es un cliente
  const sessions = allSessions.filter((s) => nine(s.phone) !== ORG.phone);
  const sessionBy = new Map(sessions.map((s) => [nine(s.phone), s]));
  const enrolledPhones = new Set(enrollments.filter((e) => e.status !== "cancelada").map((e) => e.phone));
  const receiptOf = (e: PatEnrollment) => {
    const r = sessionBy.get(e.phone)?.receiptAt;
    return r && r.getTime() >= e.createdAt.getTime() - 86_400_000 ? r : null;
  };
  const waiting = (s: Session) => !!s.humanUntil && s.humanUntil.getTime() > now && typeof s.state.handoffReason === "string";
  const firstSeen = (s: Session) => s.createdAt ?? s.updatedAt;

  const nq = norm(q);
  const digits = q.replace(/\D/g, "");
  const matchEnr = (e: PatEnrollment) =>
    (!taller || e.tallerId === taller) && (!q || norm(`${e.name} ${e.code} ${e.email ?? ""}`).includes(nq) || (digits.length >= 3 && e.phone.includes(digits))) && inRange(e.createdAt);
  const matchSes = (s: Session, d: Date) => (!q || (digits.length >= 3 && s.phone.includes(digits)) || norm(s.lastText ?? "").includes(nq)) && inRange(d);

  // Totales sin filtros (para el menú y el inicio)
  const allPre = enrollments.filter((e) => e.status === "pre");
  allPre.sort((a, b) => Number(!!receiptOf(b)) - Number(!!receiptOf(a)) || b.createdAt.getTime() - a.createdAt.getTime());
  const allProspects = sessions.filter((s) => !enrolledPhones.has(nine(s.phone)));
  const totals = {
    pagos: allPre.length,
    conFoto: allPre.filter((e) => receiptOf(e)).length,
    prospectos: allProspects.length,
    prospectos7d: allProspects.filter((s) => firstSeen(s).getTime() >= now - 7 * 86_400_000).length,
    inscritas: enrollments.filter((e) => e.status === "confirmada").length,
    inscritasMes: enrollments.filter((e) => e.status === "confirmada" && limaDay(e.createdAt.getTime()).slice(0, 7) === today.slice(0, 7)).length,
    esperando: sessions.filter(waiting).length,
    apagados: sessions.filter((s) => s.botOff).length,
  };

  return {
    now, ver: ver as Section, q, taller, rango, estado, desde, hasta, filtered: !!(q || taller || from || to), quick,
    paused, totals, sessionBy, enrolledPhones, receiptOf, waiting,
    pre: allPre.filter(matchEnr),
    confirmed: enrollments.filter((e) => e.status === "confirmada" && matchEnr(e)),
    cancelled: enrollments.filter((e) => e.status === "cancelada" && matchEnr(e)),
    prospects: taller ? [] : allProspects.filter((s) => matchSes(s, firstSeen(s))),
    chats: sessions.filter((s) => matchSes(s, s.lastInAt ?? s.updatedAt)),
    allPre, allProspects,
  };
}
type Data = Awaited<ReturnType<typeof load>>;

/* ───────── armazón ───────── */

export async function AdminApp({ searchParams }: { searchParams: Params }) {
  await io();
  const d = await load(await searchParams);
  const badge: Partial<Record<Section, number>> = { pagos: d.totals.pagos, chats: d.totals.esperando };
  const section = SECTIONS.find((s) => s.id === d.ver)!;

  return (
    <div className="min-h-dvh bg-[#f3f5f9] lg:pl-64">
      {/* Menú lateral (PC) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-[var(--pat-navy)] text-white lg:flex">
        <div className="flex items-center gap-3 px-5 pt-6 pb-5">
          <img src="/img/escudo.jpg" alt="" className="size-11 rounded-xl ring-1 ring-white/15" />
          <div>
            <p className="text-[9px] font-semibold tracking-[.25em] text-white/55">ASOCIACIÓN PRIVADA DE</p>
            <p className="text-lg leading-none font-extrabold tracking-tight">PATRONATO</p>
            <p className="mt-0.5 text-[10px] font-semibold text-[var(--pat-gold)]">Panel admin</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 px-3">
          {SECTIONS.map((s) => {
            const active = s.id === d.ver;
            return (
              <Link
                key={s.id}
                href={`/?ver=${s.id}`}
                className={active ? "flex items-center gap-3 rounded-xl bg-white/12 px-3 py-2.5 text-sm font-bold text-white ring-1 ring-white/10" : "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-white/70 hover:bg-white/[.06] hover:text-white"}
              >
                <s.icon className={active ? "size-[18px] text-[var(--pat-gold)]" : "size-[18px]"} />
                <span className="flex-1">{"long" in s ? s.long : s.label}</span>
                {!!badge[s.id] && <span className="rounded-full bg-[var(--pat-gold)] px-2 py-0.5 text-[11px] font-extrabold text-[var(--pat-navy)]">{badge[s.id]}</span>}
              </Link>
            );
          })}
        </nav>
        <div className="p-3">
          <BotPill paused={d.paused} />
          <Link href={`https://wa.me/51${ORG.phone}`} target="_blank" rel="noreferrer" className="mt-2 flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-white/60 hover:text-white">
            <MessageCircle className="size-3.5" /> WhatsApp {fmtPhone(ORG.phone)}
          </Link>
        </div>
      </aside>

      {/* Barra superior (celular) */}
      <header className="sticky top-0 z-20 flex items-center gap-3 bg-[var(--pat-navy)] px-4 pt-[max(env(safe-area-inset-top),12px)] pb-3 text-white lg:hidden">
        <img src="/img/escudo.jpg" alt="" className="size-9 rounded-lg ring-1 ring-white/15" />
        <div className="min-w-0 flex-1">
          <p className="text-[9px] font-semibold tracking-[.2em] text-white/55">PATRONATO</p>
          <p className="truncate text-base leading-tight font-extrabold">{"long" in section ? section.long : section.label}</p>
        </div>
        <BotPill paused={d.paused} compact />
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-5 pb-[calc(env(safe-area-inset-bottom)+92px)] sm:px-6 lg:px-8 lg:pt-8 lg:pb-12">
        {d.paused && d.ver !== "bot" && (
          <Link href="/?ver=bot" className="mb-4 flex items-center gap-3 rounded-2xl bg-red-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-red-600/20">
            <BotOff className="size-5 shrink-0" /> <span className="flex-1">El bot está APAGADO en todos los chats</span> <ChevronRight className="size-4" />
          </Link>
        )}
        {d.ver === "inicio" && <Home d={d} />}
        {d.ver === "pagos" && <ListSection d={d} title="Pagos por verificar" hint="Aprueba solo tras comprobar el ingreso en Yape o el pago en caja. La captura sola no basta. Arriba salen las que ya mandaron foto." rows={d.pre} empty="No hay pagos pendientes de verificar 🎉" />}
        {d.ver === "inscritas" && (
          <ListSection
            d={d}
            title={d.estado ? "Canceladas" : "Inscritas"}
            hint={d.estado ? "Preinscripciones que se cancelaron." : "Pago verificado. Desde aquí puedes pedirles la reseña en Google."}
            rows={d.estado ? d.cancelled : d.confirmed}
            empty="Todavía no hay registros aquí"
            toggle={
              <div className="inline-flex rounded-xl bg-white p-1 ring-1 ring-[#e3e8ef]">
                <Link href={link(d, { estado: "" })} className={!d.estado ? "rounded-lg bg-[var(--pat-navy)] px-3 py-1.5 text-xs font-bold text-white" : "rounded-lg px-3 py-1.5 text-xs font-semibold text-[#55627a]"}>Inscritas · {d.confirmed.length}</Link>
                <Link href={link(d, { estado: "canceladas" })} className={d.estado ? "rounded-lg bg-[var(--pat-navy)] px-3 py-1.5 text-xs font-bold text-white" : "rounded-lg px-3 py-1.5 text-xs font-semibold text-[#55627a]"}>Canceladas · {d.cancelled.length}</Link>
              </div>
            }
          />
        )}
        {d.ver === "prospectos" && <ChatSection d={d} prospects />}
        {d.ver === "chats" && <ChatSection d={d} />}
        {d.ver === "bot" && <BotSection d={d} />}
      </main>

      {/* Menú inferior (celular) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-[#e3e8ef] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {SECTIONS.map((s) => {
          const active = s.id === d.ver;
          return (
            <Link key={s.id} href={`/?ver=${s.id}`} className={active ? "relative flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-bold text-[var(--pat-navy)]" : "relative flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-semibold text-[#8b95a7]"}>
              {active && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-[var(--pat-gold)]" />}
              <s.icon className="size-5" />
              {s.label}
              {!!badge[s.id] && <span className="absolute top-1 left-1/2 ml-2 min-w-4 rounded-full bg-red-500 px-1 text-center text-[9px] leading-4 font-extrabold text-white">{badge[s.id]}</span>}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function BotPill({ paused, compact = false }: { paused: boolean; compact?: boolean }) {
  return (
    <Link
      href="/?ver=bot"
      className={
        compact
          ? paused
            ? "flex items-center gap-1.5 rounded-full bg-red-500 px-3 py-1.5 text-[11px] font-extrabold"
            : "flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1.5 text-[11px] font-bold text-emerald-300 ring-1 ring-emerald-400/30"
          : paused
            ? "flex items-center gap-2 rounded-xl bg-red-500 px-3 py-2.5 text-xs font-extrabold"
            : "flex items-center gap-2 rounded-xl bg-emerald-500/15 px-3 py-2.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-400/25"
      }
    >
      <span className={paused ? "size-2 rounded-full bg-white" : "size-2 animate-pulse rounded-full bg-emerald-400"} />
      {paused ? (compact ? "Bot apagado" : "Bot apagado en todos los chats") : compact ? "Bot activo" : "Bot respondiendo"}
    </Link>
  );
}

const link = (d: Data, patch: Record<string, string>) => {
  const p = new URLSearchParams();
  const base: Record<string, string> = { ver: d.ver, q: d.q, taller: d.taller, estado: d.estado, rango: d.rango, desde: d.quick[d.rango] ? "" : d.desde, hasta: d.quick[d.rango] ? "" : d.hasta };
  for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) p.set(k, v);
  return `/?${p.toString()}`;
};

function Title({ title, hint, right }: { title: string; hint?: string; right?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="hidden text-2xl font-extrabold tracking-tight text-[var(--pat-navy)] lg:block">{title}</h1>
        {hint && <p className="mt-1 max-w-2xl text-xs text-[#55627a] sm:text-sm">{hint}</p>}
      </div>
      {right}
    </div>
  );
}

const card = "rounded-2xl bg-white ring-1 ring-[#e3e8ef] shadow-sm shadow-[#03234d]/[.03]";

/* ───────── inicio ───────── */

function Home({ d }: { d: Data }) {
  const kpis = [
    { href: "/?ver=pagos", label: "Pagos por verificar", value: d.totals.pagos, sub: `${d.totals.conFoto} con foto del pago`, icon: Receipt, tone: "bg-amber-100 text-amber-700" },
    { href: "/?ver=prospectos", label: "Prospectos", value: d.totals.prospectos, sub: `${d.totals.prospectos7d} nuevos en 7 días`, icon: Users, tone: "bg-sky-100 text-sky-700" },
    { href: "/?ver=inscritas", label: "Inscritas", value: d.totals.inscritas, sub: `${d.totals.inscritasMes} este mes`, icon: BadgeCheck, tone: "bg-emerald-100 text-emerald-700" },
    { href: "/?ver=chats", label: "Chats por responder", value: d.totals.esperando, sub: d.totals.apagados ? `Bot apagado en ${d.totals.apagados}` : "Derivados al equipo", icon: MessageCircle, tone: "bg-violet-100 text-violet-700" },
  ];
  return (
    <>
      <div className="mb-5 hidden lg:block">
        <p className="text-xs font-bold tracking-[.2em] text-[var(--pat-gold)] uppercase">Centro de control</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-[var(--pat-navy)]">Hola 👋</h1>
        <p className="text-sm text-[#55627a]">Esto es lo que necesita tu atención hoy.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((k) => (
          <Link key={k.label} href={k.href} className={`${card} p-4 transition hover:-translate-y-0.5 hover:shadow-md`}>
            <span className={`inline-flex size-9 items-center justify-center rounded-xl ${k.tone}`}>
              <k.icon className="size-[18px]" />
            </span>
            <p className="mt-3 text-3xl leading-none font-extrabold text-[var(--pat-navy)]">{k.value}</p>
            <p className="mt-1 text-xs font-bold text-[#0d1b33]">{k.label}</p>
            <p className="text-[11px] text-[#8b95a7]">{k.sub}</p>
          </Link>
        ))}
      </div>

      <div className={`${card} mt-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-center`}>
        <span className={d.paused ? "flex size-11 shrink-0 items-center justify-center rounded-2xl bg-red-100 text-red-600" : "flex size-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700"}>
          {d.paused ? <BotOff className="size-5" /> : <Bot className="size-5" />}
        </span>
        <div className="flex-1">
          <p className="font-extrabold text-[var(--pat-navy)]">{d.paused ? "Bot apagado en todos los chats" : "El bot está respondiendo"}</p>
          <p className="text-xs text-[#55627a]">{d.paused ? "Los mensajes quedan sin leer en el celular para que el equipo responda." : "Puedes apagarlo en todos los chats o solo en uno desde «Chats»."}</p>
        </div>
        <GlobalPauseButton paused={d.paused} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Preview title="Pagos por verificar" href="/?ver=pagos" empty="Nada pendiente 🎉">
          {d.allPre.slice(0, 5).map((e) => {
            const t = tallerById(e.tallerId);
            const r = d.receiptOf(e);
            return (
              <PreviewRow key={e.id} emoji={t?.emoji} title={e.name} sub={`${short(t?.name ?? e.tallerId)} · ${e.code}`} right={r ? <Tag tone="green">📷 Mandó foto</Tag> : <Tag tone="gold">Sin foto</Tag>} />
            );
          })}
        </Preview>
        <Preview title="Prospectos recientes" href="/?ver=prospectos" empty="Todavía no hay prospectos">
          {[...d.allProspects]
            .sort((a, b) => (b.lastInAt ?? b.updatedAt).getTime() - (a.lastInAt ?? a.updatedAt).getTime())
            .slice(0, 5)
            .map((s) => (
              <PreviewRow key={s.phone} title={fmtPhone(s.phone)} sub={s.lastText ? `“${s.lastText}”` : "Sin mensaje guardado"} right={<span className="text-[11px] text-[#8b95a7]">{ago(s.lastInAt ?? s.updatedAt, d.now)}</span>} />
            ))}
        </Preview>
      </div>
    </>
  );
}

function Preview({ title, href, empty, children }: { title: string; href: string; empty: string; children: ReactNode[] }) {
  return (
    <section className={`${card} p-4`}>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-extrabold text-[var(--pat-navy)]">{title}</h2>
        <Link href={href} className="flex items-center text-xs font-bold text-[#8a6412]">
          Ver todos <ChevronRight className="size-3.5" />
        </Link>
      </div>
      {children.length ? <ul className="divide-y divide-[#eef1f6]">{children}</ul> : <p className="py-6 text-center text-sm text-[#8b95a7]">{empty}</p>}
    </section>
  );
}

function PreviewRow({ emoji, title, sub, right }: { emoji?: string; title: string; sub: string; right: ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#f3f5f9] text-base">{emoji ?? <UserRound className="size-4 text-[#8b95a7]" />}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold">{title}</p>
        <p className="truncate text-xs text-[#55627a]">{sub}</p>
      </div>
      <div className="shrink-0">{right}</div>
    </li>
  );
}

function Tag({ tone, children }: { tone: "green" | "gold" | "gray" | "red" | "amber" | "slate" | "sky" | "violet"; children: ReactNode }) {
  const tones = {
    green: "bg-emerald-100 text-emerald-800",
    gold: "bg-[var(--pat-gold-soft)] text-[#8a6412]",
    gray: "bg-[#f3f5f9] text-[#8b95a7]",
    red: "bg-red-100 text-red-700",
    amber: "bg-amber-100 text-amber-800",
    slate: "bg-slate-100 text-slate-700",
    sky: "bg-sky-100 text-sky-800",
    violet: "bg-violet-100 text-violet-700",
  };
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${tones[tone]}`}>{children}</span>;
}

/* ───────── filtros ───────── */

function Filters({ d, withTaller = true }: { d: Data; withTaller?: boolean }) {
  const active = [d.q && `“${d.q}”`, d.taller && short(tallerById(d.taller)?.name ?? d.taller), (d.desde || d.hasta) && `${d.desde || "inicio"} → ${d.hasta || "hoy"}`].filter(Boolean);
  return (
    <div className="mb-4 space-y-2">
      <form action="/" className="flex gap-2">
        <input type="hidden" name="ver" value={d.ver} />
        {d.estado && <input type="hidden" name="estado" value={d.estado} />}
        {d.taller && <input type="hidden" name="taller" value={d.taller} />}
        {d.rango && <input type="hidden" name="rango" value={d.rango} />}
        {!d.rango && d.desde && <input type="hidden" name="desde" value={d.desde} />}
        {!d.rango && d.hasta && <input type="hidden" name="hasta" value={d.hasta} />}
        <label className="relative flex-1">
          <Search className="pointer-events-none absolute top-3 left-3 size-4 text-[#8b95a7]" />
          <input name="q" defaultValue={d.q} placeholder="Buscar nombre, celular, código…" className="w-full rounded-xl bg-white py-2.5 pr-3 pl-9 text-base ring-1 ring-[#e3e8ef] outline-none focus:ring-2 focus:ring-[var(--pat-navy)] sm:text-sm" />
        </label>
        <button className="rounded-xl bg-[var(--pat-navy)] px-4 text-sm font-bold text-white">Buscar</button>
      </form>

      <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        <CalendarDays className="size-4 shrink-0 text-[#8b95a7]" />
        {[
          ["", "Todo"],
          ["hoy", "Hoy"],
          ["7d", "7 días"],
          ["30d", "30 días"],
        ].map(([id, label]) => {
          const on = id ? d.rango === id : !d.rango && !d.desde && !d.hasta;
          return (
            <Link key={id || "todo"} href={link(d, { rango: id!, desde: "", hasta: "" })} className={on ? "shrink-0 rounded-full bg-[var(--pat-navy)] px-3 py-1.5 text-xs font-bold text-white" : "shrink-0 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#55627a] ring-1 ring-[#e3e8ef]"}>
              {label}
            </Link>
          );
        })}
        <details className="group relative shrink-0">
          <summary className="flex cursor-pointer list-none items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#55627a] ring-1 ring-[#e3e8ef] [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal className="size-3.5" /> Más filtros
          </summary>
          <form action="/" className="fixed inset-x-4 top-24 z-40 space-y-3 rounded-2xl bg-white p-4 shadow-2xl ring-1 ring-[#e3e8ef] sm:absolute sm:inset-x-auto sm:top-9 sm:left-0 sm:w-80">
            <input type="hidden" name="ver" value={d.ver} />
            {d.estado && <input type="hidden" name="estado" value={d.estado} />}
            {d.q && <input type="hidden" name="q" value={d.q} />}
            {withTaller && (
              <label className="block text-xs font-bold text-[#55627a]">
                Taller
                <select name="taller" defaultValue={d.taller} className="mt-1 w-full rounded-xl bg-[#f3f5f9] px-3 py-2.5 text-base font-normal text-[#0d1b33] ring-1 ring-[#e3e8ef] sm:text-sm">
                  <option value="">Todos los talleres</option>
                  {TALLERES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.emoji} {short(t.name)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-bold text-[#55627a]">
                Desde
                <input type="date" name="desde" defaultValue={d.quick[d.rango] ? "" : d.desde} className="mt-1 w-full rounded-xl bg-[#f3f5f9] px-2 py-2 text-base font-normal text-[#0d1b33] ring-1 ring-[#e3e8ef] sm:text-sm" />
              </label>
              <label className="block text-xs font-bold text-[#55627a]">
                Hasta
                <input type="date" name="hasta" defaultValue={d.quick[d.rango] ? "" : d.hasta} className="mt-1 w-full rounded-xl bg-[#f3f5f9] px-2 py-2 text-base font-normal text-[#0d1b33] ring-1 ring-[#e3e8ef] sm:text-sm" />
              </label>
            </div>
            <button className="w-full rounded-xl bg-[var(--pat-navy)] py-2.5 text-sm font-bold text-white">Aplicar</button>
          </form>
        </details>
      </div>

      {d.filtered && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-[#55627a]">
          Filtrando: <span className="font-semibold text-[#0d1b33]">{active.join(" · ")}</span>
          <Link href={`/?ver=${d.ver}${d.estado ? `&estado=${d.estado}` : ""}`} className="font-bold text-red-700 underline">
            Quitar filtros
          </Link>
        </p>
      )}
    </div>
  );
}

/* ───────── inscripciones ───────── */

function ListSection({ d, title, hint, rows, empty, toggle }: { d: Data; title: string; hint: string; rows: PatEnrollment[]; empty: string; toggle?: ReactNode }) {
  return (
    <>
      <Title title={title} hint={hint} right={toggle} />
      <Filters d={d} />
      {rows.length > 0 && (
        <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
          {TALLERES.map((t) => (
            <Link key={t.id} href={link(d, { taller: d.taller === t.id ? "" : t.id })} className={d.taller === t.id ? "shrink-0 rounded-full bg-[var(--pat-gold)] px-3 py-1 text-xs font-bold text-[var(--pat-navy)]" : "shrink-0 rounded-full bg-white px-3 py-1 text-xs font-semibold text-[var(--pat-navy)] ring-1 ring-[#e3e8ef]"}>
              {t.emoji} {short(t.name)} · {rows.filter((r) => r.tallerId === t.id).length}
            </Link>
          ))}
        </div>
      )}
      {rows.length === 0 ? (
        <Empty text={d.filtered ? "No hay resultados con estos filtros" : empty} />
      ) : (
        <ul className="grid gap-3 xl:grid-cols-2">
          {rows.slice(0, 300).map((r) => (
            <EnrollmentCard key={r.id} r={r} d={d} />
          ))}
        </ul>
      )}
    </>
  );
}

function EnrollmentCard({ r, d }: { r: PatEnrollment; d: Data }) {
  const t = tallerById(r.tallerId);
  const s = d.sessionBy.get(r.phone);
  const receipt = r.status === "pre" ? d.receiptOf(r) : null;
  const test = r.phone === PAT_SIM.slice(-9);
  return (
    <li className={`${card} p-4`}>
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[var(--pat-navy)] text-xl">{t?.emoji ?? <UserRound className="size-4 text-white" />}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[15px] leading-snug font-extrabold text-[#0d1b33]">
              {test && <span className="mr-1 rounded bg-violet-100 px-1.5 py-0.5 align-middle text-[10px] font-bold text-violet-700">PRUEBA</span>}
              {r.name}
            </p>
            {r.status === "confirmada" ? <Tag tone="green">Inscrita</Tag> : r.status === "pre" ? receipt ? <Tag tone="green">Pagó · verificar</Tag> : <Tag tone="gold">Preinscrita</Tag> : <Tag tone="gray">Cancelada</Tag>}
          </div>
          <p className="mt-0.5 text-xs text-[#55627a]">
            {short(t?.name ?? r.tallerId)} · {r.level} · {r.age === null ? "edad pendiente" : `${r.age} años`}
          </p>
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-xl bg-[#f7f8fb] p-3 text-xs">
        <div>
          <dt className="text-[10px] font-semibold text-[#8b95a7] uppercase">Celular</dt>
          <dd>
            <Link href={`https://wa.me/51${r.phone}`} target="_blank" rel="noreferrer" className="font-bold text-[var(--pat-navy)] underline decoration-dotted">
              {fmtPhone(r.phone)}
            </Link>
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold text-[#8b95a7] uppercase">Código</dt>
          <dd className="font-mono font-bold">{r.code}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[10px] font-semibold text-[#8b95a7] uppercase">Correo</dt>
          <dd className="truncate">{r.email ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold text-[#8b95a7] uppercase">Fecha · origen</dt>
          <dd title={fmtDate(r.createdAt)}>
            {ago(r.createdAt, d.now)} · {r.source === "web" ? "Web" : "WhatsApp"}
          </dd>
        </div>
      </dl>

      {receipt && <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">📷 Mandó foto del pago {ago(receipt, d.now)} · revisa que haya entrado en Yape</p>}
      {r.status === "pre" && !receipt && <p className="mt-2 text-xs font-semibold text-amber-700">Aún no manda comprobante</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#eef1f6] pt-3 [&>div]:mt-0">
        {r.status === "pre" && <ApproveButton id={r.id} />}
        {r.status === "pre" && <CancelButton id={r.id} />}
        {r.status === "confirmada" && <ReviewButton id={r.id} asked={!!r.reviewAskedAt} />}
        {r.email && r.status !== "cancelada" && !(r.status === "pre" ? r.preEmailSentAt : r.approvalEmailSentAt) && <RetryEmailButton id={r.id} />}
        {r.status !== "cancelada" && !test && <ChatPauseButton phone={`51${r.phone}`} off={!!s?.botOff} />}
      </div>
    </li>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-2xl border-2 border-dashed border-[#dfe4ec] bg-white/50 py-14 text-center text-sm font-semibold text-[#55627a]">{text}</p>;
}

/* ───────── chats y prospectos ───────── */

function ChatSection({ d, prospects = false }: { d: Data; prospects?: boolean }) {
  const rows = [...(prospects ? d.prospects : d.chats)].sort(
    (a, b) => Number(d.waiting(b)) - Number(d.waiting(a)) || (b.lastInAt ?? b.updatedAt).getTime() - (a.lastInAt ?? a.updatedAt).getTime(),
  );
  return (
    <>
      <Title
        title={prospects ? "Prospectos" : "Chats"}
        hint={
          prospects
            ? "Personas que escribieron al WhatsApp pero todavía no se inscriben. Escríbeles para cerrar la venta."
            : "«Apagar bot» lo deja callado en ese chat hasta que lo prendas, aunque escriban «menú». «Atención manual» es la pausa de 2 h cuando alguien del equipo responde desde el celular."
        }
      />
      <Filters d={d} withTaller={false} />
      {rows.length === 0 ? (
        <Empty text={d.filtered ? "No hay resultados con estos filtros" : prospects ? "Todavía no hay prospectos" : "Todavía no hay conversaciones"} />
      ) : (
        <ul className="grid gap-3 xl:grid-cols-2">
          {rows.slice(0, 300).map((s) => {
            const w = d.waiting(s);
            const manual = !!s.humanUntil && s.humanUntil.getTime() > d.now;
            const last = s.lastInAt ?? s.updatedAt;
            return (
              <li key={s.phone} className={`${card} p-4`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`https://wa.me/${s.phone}`} target="_blank" rel="noreferrer" className="text-[15px] font-extrabold text-[var(--pat-navy)] underline decoration-dotted">
                      {fmtPhone(s.phone)}
                    </Link>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {!prospects && d.enrolledPhones.has(nine(s.phone)) && <Tag tone="green">Cliente</Tag>}
                      {s.receiptAt && <Tag tone="sky">📷 Mandó foto</Tag>}
                    </div>
                  </div>
                  {s.botOff ? <Tag tone="red">Bot apagado</Tag> : w ? <Tag tone="amber">Por responder</Tag> : manual ? <Tag tone="slate">Atención manual</Tag> : <Tag tone="green">Bot activo</Tag>}
                </div>
                {s.lastText && <p className="mt-2 line-clamp-2 rounded-xl bg-[#f7f8fb] px-3 py-2 text-sm text-[#0d1b33]">“{s.lastText}”</p>}
                {w && <p className="mt-2 text-xs font-bold text-amber-800">⚠️ {String(s.state.handoffReason)}</p>}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#eef1f6] pt-3">
                  <p className="flex items-center gap-1 text-[11px] text-[#8b95a7]" title={s.createdAt ? `Primer contacto ${fmtDate(s.createdAt)}` : undefined}>
                    <Clock3 className="size-3" /> {ago(last, d.now)}
                    {s.createdAt ? ` · desde ${fmtDate(s.createdAt)}` : ""}
                  </p>
                  <ChatPauseButton phone={s.phone} off={s.botOff} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/* ───────── bot ───────── */

async function BotSection({ d }: { d: Data }) {
  const gw = await gatewayInfo();
  return (
    <>
      <Title title="Bot y WhatsApp" hint="Prende o apaga el bot, revisa la conexión del WhatsApp y prueba las respuestas en el simulador." />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={d.paused ? "rounded-2xl bg-red-50 p-5 ring-2 ring-red-400" : `${card} p-5`}>
          <div className="flex items-center gap-3">
            <span className={d.paused ? "flex size-11 items-center justify-center rounded-2xl bg-red-500 text-white" : "flex size-11 items-center justify-center rounded-2xl bg-emerald-500 text-white"}>
              {d.paused ? <BotOff className="size-5" /> : <Bot className="size-5" />}
            </span>
            <div>
              <p className="font-extrabold text-[var(--pat-navy)]">{d.paused ? "Apagado en todos los chats" : "Prendido"}</p>
              <p className="text-xs text-[#55627a]">
                {d.paused ? "Nadie recibe respuestas automáticas. Los mensajes quedan sin leer en el celular." : `Responde solo${d.totals.apagados ? ` · apagado a mano en ${d.totals.apagados} chat${d.totals.apagados === 1 ? "" : "s"}` : " en todos los chats"}.`}
              </p>
            </div>
          </div>
          <div className="mt-4">
            <GlobalPauseButton paused={d.paused} full />
          </div>
        </section>

        <section className={`${card} p-5`}>
          <p className="font-extrabold text-[var(--pat-navy)]">Apagar o prender en un número</p>
          <p className="mb-3 text-xs text-[#55627a]">También puedes hacerlo desde cada chat en «Chats».</p>
          <PausePhoneForm />
        </section>
      </div>

      <div className="mt-4 rounded-2xl bg-[var(--pat-navy)] p-1 text-white">
        <GatewayCard initial={gw} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_380px]">
        <section className={`${card} space-y-3 p-5 text-sm`}>
          <p className="font-extrabold text-[var(--pat-navy)]">Ajustes y herramientas</p>
          <p className={enrollmentMailConfigured() ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"}>
            ✉️ Correo: {enrollmentMailConfigured() ? "configurado" : "pendiente (MAIL_USER y MAIL_APP_PASSWORD en Coolify)"}
          </p>
          <Link href="/resena" target="_blank" className="block font-bold text-[#8a6412] underline">
            ⭐ Cartel con QR para reseñas en Google
          </Link>
          <Link href="/inscripcion" target="_blank" className="block font-bold text-[#8a6412] underline">
            📝 Página pública de inscripción
          </Link>
          <div className="rounded-xl bg-[#f7f8fb] p-3 text-xs text-[#55627a]">
            <p className="font-bold text-[#0d1b33]">📱 Instalar en el iPhone</p>
            Abre este panel en Safari → botón Compartir → «Agregar a inicio». Se abre como app, a pantalla completa.
          </div>
        </section>
        <div>
          <PatSimulator />
          <p className="mt-2 text-center text-xs text-[#8b95a7]">Simulador: lo que inscribas aquí sale como «PRUEBA». Si el bot está apagado en todos los chats, aquí tampoco responde.</p>
        </div>
      </div>
    </>
  );
}
