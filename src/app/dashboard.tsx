import { desc } from "drizzle-orm";
import { io } from "next/cache";
import { BadgeCheck, CalendarDays, Clock3, MessageCircle, Receipt, Search, UserRound, Users } from "lucide-react";
import { db } from "@/db";
import { patEnrollments, patSessions, type PatEnrollment } from "@/db/schema";
import { PAT_SIM } from "@/lib/bot";
import { fmtPhone, norm, tallerById, TALLERES } from "@/lib/info";
import { nowMs } from "@/lib/time";
import { enrollmentMailConfigured } from "@/lib/enrollment-mail";
import { ApproveButton, RetryEmailButton } from "./approve-button";
import { ReviewButton } from "./review-button";
import { CancelButton, ChatPauseButton } from "./bot-controls";

/* Tablero de gestión: prospectos, pagos por verificar, inscritas y chats,
   con buscador y filtro por fechas (todo por la URL, así se puede guardar o compartir el filtro). */

type Params = Promise<Record<string, string | string[] | undefined>>;
type Session = typeof patSessions.$inferSelect;

const TABS = [
  { id: "verificar", label: "Pagos por verificar", icon: Receipt },
  { id: "prospectos", label: "Prospectos", icon: Users },
  { id: "inscritas", label: "Inscritas", icon: BadgeCheck },
  { id: "chats", label: "Chats y bot", icon: MessageCircle },
  { id: "canceladas", label: "Canceladas", icon: UserRound },
] as const;
type Tab = (typeof TABS)[number]["id"];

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

export async function Dashboard({ searchParams }: { searchParams: Params }) {
  await io();
  const sp = await searchParams;
  const tab: Tab = (TABS.find((t) => t.id === one(sp.ver))?.id ?? "verificar") as Tab;
  const q = one(sp.q).trim().slice(0, 80);
  const taller = one(sp.taller);
  const rango = one(sp.rango);
  const now = nowMs();
  // Atajos de fecha: hoy, 7 días, 30 días; o «desde/hasta» a mano
  const today = limaDay(now);
  const quick: Record<string, string> = { hoy: today, "7d": limaDay(now - 6 * 86_400_000), "30d": limaDay(now - 29 * 86_400_000) };
  const desdeStr = quick[rango] ?? one(sp.desde);
  const hastaStr = quick[rango] ? today : one(sp.hasta);
  const from = day(desdeStr);
  const to = day(hastaStr, true);
  const inRange = (d: Date | null | undefined) => {
    if (!from && !to) return true;
    if (!d) return false;
    const t = d.getTime();
    return (!from || t >= from) && (!to || t <= to);
  };

  const [enrollments, sessions] = await Promise.all([
    db.query.patEnrollments.findMany({ orderBy: desc(patEnrollments.createdAt), limit: 2000 }),
    db.query.patSessions.findMany({ where: (t, { ne }) => ne(t.phone, PAT_SIM), orderBy: desc(patSessions.updatedAt), limit: 2000 }),
  ]);
  // Incluye las del simulador (marcadas «Prueba») para poder probar aprobar/cancelar
  const real = enrollments;
  const isTest = (e: PatEnrollment) => e.phone === PAT_SIM.slice(-9);
  const sessionBy = new Map(sessions.map((s) => [nine(s.phone), s]));
  const enrolledPhones = new Set(real.filter((e) => e.status !== "cancelada").map((e) => e.phone));

  const nq = norm(q);
  const digits = q.replace(/\D/g, "");
  const matchEnr = (e: PatEnrollment) =>
    (!taller || e.tallerId === taller) &&
    (!q || norm(`${e.name} ${e.code} ${e.email ?? ""}`).includes(nq) || (digits.length >= 3 && e.phone.includes(digits)));
  const matchSes = (s: Session) => !q || (digits.length >= 3 && s.phone.includes(digits)) || norm(s.lastText ?? "").includes(nq);

  const pre = real.filter((e) => e.status === "pre" && matchEnr(e) && inRange(e.createdAt));
  const receiptOf = (e: PatEnrollment) => {
    const r = sessionBy.get(e.phone)?.receiptAt;
    return r && r.getTime() >= e.createdAt.getTime() - 86_400_000 ? r : null;
  };
  // Primero las que ya mandaron foto del pago, luego las más recientes
  pre.sort((a, b) => Number(!!receiptOf(b)) - Number(!!receiptOf(a)) || b.createdAt.getTime() - a.createdAt.getTime());
  const confirmed = real.filter((e) => e.status === "confirmada" && matchEnr(e) && inRange(e.createdAt));
  const cancelled = real.filter((e) => e.status === "cancelada" && matchEnr(e) && inRange(e.createdAt));
  const firstSeen = (s: Session) => s.createdAt ?? s.updatedAt;
  const prospects = taller ? [] : sessions.filter((s) => !enrolledPhones.has(nine(s.phone)) && matchSes(s) && inRange(firstSeen(s)));
  const chats = sessions.filter((s) => matchSes(s) && inRange(s.lastInAt ?? s.updatedAt));
  const withReceipt = pre.filter((e) => receiptOf(e)).length;
  const humanPending = chats.filter((s) => s.humanUntil && s.humanUntil.getTime() > now && typeof s.state.handoffReason === "string").length;
  const counts: Record<Tab, number> = { verificar: pre.length, prospectos: prospects.length, inscritas: confirmed.length, chats: chats.length, canceladas: cancelled.length };

  const href = (patch: Record<string, string>) => {
    const p = new URLSearchParams();
    const base: Record<string, string> = { ver: tab, q, taller, rango, desde: quick[rango] ? "" : desdeStr, hasta: quick[rango] ? "" : hastaStr };
    for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) p.set(k, v);
    return `/?${p.toString()}`;
  };
  const filtered = !!(q || taller || from || to);
  const enrRows = tab === "verificar" ? pre : tab === "inscritas" ? confirmed : tab === "canceladas" ? cancelled : [];

  return (
    <section className="rounded-3xl bg-white p-5 text-[#0d1b33] shadow-2xl shadow-black/30">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[var(--pat-navy)]">Clientes e inscripciones</h2>
          <p className="text-xs text-[#55627a]">Aprueba solo tras comprobar el ingreso en Yape o el pago en caja. La captura sola no basta.</p>
          <p className={enrollmentMailConfigured() ? "mt-1 text-xs font-semibold text-emerald-700" : "mt-1 text-xs font-semibold text-amber-700"}>
            Correo: {enrollmentMailConfigured() ? "configurado" : "pendiente de configurar MAIL_USER y MAIL_APP_PASSWORD en Coolify"}
          </p>
        </div>
        <a href="/resena" target="_blank" className="text-xs font-bold text-[#8a6412] underline">⭐ Cartel con QR para reseñas</a>
      </div>

      {/* Contadores = pestañas */}
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {TABS.map((t) => (
          <a
            key={t.id}
            href={href({ ver: t.id })}
            className={
              tab === t.id
                ? "rounded-2xl bg-[var(--pat-navy)] p-3 text-white ring-2 ring-[var(--pat-gold)]"
                : "rounded-2xl bg-[#f3f5f9] p-3 text-[var(--pat-navy)] hover:bg-[#e8ecf3]"
            }
          >
            <t.icon className="size-4 opacity-80" />
            <p className="mt-2 text-2xl leading-none font-extrabold">{counts[t.id]}</p>
            <p className="mt-1 text-[11px] font-semibold opacity-80">{t.label}</p>
          </a>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-[#55627a]">
        {withReceipt} pago{withReceipt === 1 ? "" : "s"} con foto enviada por verificar · {humanPending} chat{humanPending === 1 ? "" : "s"} esperando respuesta del equipo
      </p>

      {/* Buscador y fechas */}
      <form action="/" className="mt-4 grid gap-2 rounded-2xl bg-[#f7f8fb] p-3 sm:grid-cols-[1fr_auto_auto_auto_auto]">
        <input type="hidden" name="ver" value={tab} />
        <label className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-[#8b95a7]" />
          <input name="q" defaultValue={q} placeholder="Nombre, celular, código o correo" className="w-full rounded-xl bg-white py-2 pr-3 pl-9 text-sm ring-1 ring-[#dfe4ec] outline-none focus:ring-[var(--pat-navy)]" />
        </label>
        <select name="taller" defaultValue={taller} className="rounded-xl bg-white px-2 py-2 text-sm ring-1 ring-[#dfe4ec]">
          <option value="">Todos los talleres</option>
          {TALLERES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.emoji} {t.name.replace(/ profesional$/i, "")}
            </option>
          ))}
        </select>
        <input type="date" name="desde" defaultValue={quick[rango] ? "" : desdeStr} title="Desde" className="rounded-xl bg-white px-2 py-2 text-sm ring-1 ring-[#dfe4ec]" />
        <input type="date" name="hasta" defaultValue={quick[rango] ? "" : hastaStr} title="Hasta" className="rounded-xl bg-white px-2 py-2 text-sm ring-1 ring-[#dfe4ec]" />
        <button className="rounded-xl bg-[var(--pat-navy)] px-4 py-2 text-sm font-bold text-white">Buscar</button>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-5">
          <CalendarDays className="size-4 text-[#8b95a7]" />
          {[
            ["hoy", "Hoy"],
            ["7d", "Últimos 7 días"],
            ["30d", "Últimos 30 días"],
          ].map(([id, label]) => (
            <a key={id} href={href({ rango: id!, desde: "", hasta: "" })} className={rango === id ? "rounded-full bg-[var(--pat-navy)] px-3 py-1 text-xs font-bold text-white" : "rounded-full bg-white px-3 py-1 text-xs font-semibold ring-1 ring-[#dfe4ec] hover:bg-[#eef1f6]"}>
              {label}
            </a>
          ))}
          {filtered && (
            <a href={`/?ver=${tab}`} className="text-xs font-bold text-red-700 underline">
              Quitar filtros
            </a>
          )}
          {(from || to) && (
            <span className="text-xs text-[#55627a]">
              {desdeStr || "inicio"} → {hastaStr || "hoy"}
            </span>
          )}
        </div>
      </form>

      {/* Por taller, según la pestaña actual */}
      {enrRows.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {TALLERES.map((t) => (
            <span key={t.id} className="rounded-full bg-[#f3f5f9] px-3 py-1 text-xs font-semibold text-[var(--pat-navy)]">
              {t.emoji} {t.name.replace(/ profesional$/i, "")} · {enrRows.filter((r) => r.tallerId === t.id).length}
            </span>
          ))}
        </div>
      )}

      {tab === "prospectos" || tab === "chats" ? (
        <ChatList rows={tab === "prospectos" ? prospects : chats} now={now} prospects={tab === "prospectos"} enrolledPhones={enrolledPhones} tallerFilter={!!taller} />
      ) : enrRows.length === 0 ? (
        <Empty text={filtered ? "No hay resultados con estos filtros" : tab === "verificar" ? "No hay pagos pendientes de verificar 🎉" : "Todavía no hay registros aquí"} />
      ) : (
        <ul className="mt-4 divide-y divide-[#eef1f6]">
          {enrRows.slice(0, 300).map((r) => {
            const t = tallerById(r.tallerId);
            const s = sessionBy.get(r.phone);
            const receipt = r.status === "pre" ? receiptOf(r) : null;
            return (
              <li key={r.id} className="flex items-center gap-3 py-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--pat-navy)] text-lg">{t?.emoji ?? <UserRound className="size-4 text-white" />}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">
                    {isTest(r) && <span className="mr-1 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold text-violet-700">PRUEBA</span>}
                    {r.name}{" "}
                    <a href={`https://wa.me/51${r.phone}`} target="_blank" rel="noreferrer" className="font-normal text-[#55627a] underline decoration-dotted">
                      · {fmtPhone(r.phone)}
                    </a>
                  </p>
                  <p className="truncate text-xs text-[#55627a]">
                    {t?.name ?? r.tallerId} · {r.level} · {r.age === null ? "Edad pendiente" : `${r.age} años`} · <span className="font-mono">{r.code}</span> · {r.source === "web" ? "Web" : "WhatsApp"}
                  </p>
                  <p className="truncate text-xs text-[#55627a]">{r.email ?? "Sin correo"}</p>
                  {receipt && <p className="mt-0.5 text-xs font-bold text-emerald-700">📷 Mandó foto del pago {ago(receipt, now)} · revisa Yape</p>}
                  {r.status === "pre" && !receipt && <p className="mt-0.5 text-xs text-amber-700">Aún no manda comprobante</p>}
                </div>
                <div className="flex flex-col items-end text-right">
                  <span
                    className={
                      r.status === "confirmada"
                        ? "rounded-full bg-[#e8f7ee] px-2 py-0.5 text-[11px] font-bold text-[#15803d]"
                        : r.status === "pre"
                          ? "rounded-full bg-[var(--pat-gold-soft)] px-2 py-0.5 text-[11px] font-bold text-[#8a6412]"
                          : "rounded-full bg-[#f3f5f9] px-2 py-0.5 text-[11px] font-bold text-[#8b95a7]"
                    }
                  >
                    {r.status === "confirmada" ? "Inscrita" : r.status === "pre" ? (receipt ? "Pagó · por verificar" : "Preinscrita") : "Cancelada"}
                  </span>
                  <p className="mt-1 flex items-center gap-1 text-[11px] text-[#8b95a7]" title={fmtDate(r.createdAt)}>
                    <Clock3 className="size-3" /> {ago(r.createdAt, now)}
                  </p>
                  {r.status === "pre" && <ApproveButton id={r.id} />}
                  {r.status === "pre" && <CancelButton id={r.id} />}
                  {r.status === "confirmada" && <ReviewButton id={r.id} asked={!!r.reviewAskedAt} />}
                  {r.email && r.status !== "cancelada" && !(r.status === "pre" ? r.preEmailSentAt : r.approvalEmailSentAt) && <RetryEmailButton id={r.id} />}
                  {r.status !== "cancelada" && !isTest(r) && <div className="mt-1"><ChatPauseButton phone={`51${r.phone}`} off={!!s?.botOff} /></div>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="mt-5 rounded-2xl border-2 border-dashed border-[#dfe4ec] py-10 text-center text-sm font-semibold text-[#55627a]">{text}</p>;
}

function ChatList({ rows, now, prospects, enrolledPhones, tallerFilter }: { rows: Session[]; now: number; prospects: boolean; enrolledPhones: Set<string>; tallerFilter: boolean }) {
  if (!rows.length) return <Empty text={prospects && tallerFilter ? "Los prospectos aún no eligieron taller: quita el filtro de taller" : "No hay conversaciones con estos filtros"} />;
  // Primero los que esperan a una persona
  const waiting = (s: Session) => !!s.humanUntil && s.humanUntil.getTime() > now && typeof s.state.handoffReason === "string";
  const sorted = [...rows].sort((a, b) => Number(waiting(b)) - Number(waiting(a)) || (b.lastInAt ?? b.updatedAt).getTime() - (a.lastInAt ?? a.updatedAt).getTime());
  return (
    <>
      <p className="mt-4 text-xs text-[#55627a]">
        {prospects
          ? "Personas que escribieron al WhatsApp pero todavía no se inscriben. Escríbeles para cerrar la venta."
          : "«Apagar bot» lo deja callado en ese chat hasta que lo prendas (aunque escriban «menú»). «Atención manual» es la pausa automática de 2 h cuando alguien del equipo responde."}
      </p>
      <ul className="mt-2 divide-y divide-[#eef1f6]">
        {sorted.slice(0, 300).map((s) => {
          const w = waiting(s);
          const manual = !!s.humanUntil && s.humanUntil.getTime() > now;
          const last = s.lastInAt ?? s.updatedAt;
          return (
            <li key={s.phone} className="flex items-center justify-between gap-3 py-3 text-sm">
              <div className="min-w-0">
                <p>
                  <a href={`https://wa.me/${s.phone}`} target="_blank" rel="noreferrer" className="font-semibold underline decoration-dotted">
                    {fmtPhone(s.phone)}
                  </a>
                  {!prospects && enrolledPhones.has(nine(s.phone)) && <span className="ml-2 rounded-full bg-[#e8f7ee] px-2 py-0.5 text-[10px] font-bold text-[#15803d]">Cliente</span>}
                  {s.receiptAt && <span className="ml-2 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">📷 Mandó foto</span>}
                </p>
                {s.lastText && <p className="truncate text-xs text-[#55627a]">“{s.lastText}”</p>}
                {w && <p className="mt-0.5 text-xs font-semibold text-amber-800">{String(s.state.handoffReason)}</p>}
                <p className="text-[11px] text-[#8b95a7]" title={fmtDate(last)}>
                  Último mensaje {ago(last, now)}
                  {s.createdAt ? ` · primer contacto ${fmtDate(s.createdAt)}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span
                  className={
                    s.botOff
                      ? "rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-700"
                      : w
                        ? "rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800"
                        : manual
                          ? "rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700"
                          : "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800"
                  }
                >
                  {s.botOff ? "Bot apagado" : w ? "Por revisar" : manual ? "Atención manual" : "Bot activo"}
                </span>
                <ChatPauseButton phone={s.phone} off={s.botOff} />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
