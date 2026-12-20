import "server-only";
import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { patEnrollments, patSessions, patSettings, type PatEnrollment } from "@/db/schema";
import { bookingToken } from "./link-token";
import { sendVia } from "./wa-cloud";
import { gatewayEnabled, gatewaySend } from "./gateway";
import type { BotInput, BotReply } from "./types";
import { fmtPhone, fmtStart, levelsPath, money, monthly, norm, ORG, tallerById, TALLERES, type Taller } from "./info";

/* ─────────────────────────────────────────────────────────────
   Bot de WhatsApp de la Asociación Privada de Patronato.
   Saluda con la foto del banner y un
   botón «Inscribirme» que abre la página de inscripción con su número ya
   firmado. Responde solo lo típico (precio, días, dirección, certificado…)
   y pasa a una persona cuando se lo piden.
   ───────────────────────────────────────────────────────────── */

export const PAT_SIM = "51900000001";
/** Firma de los links de inscripción */
export const PAT_KEY = "patronato";

type State = {
  greeted?: boolean;
  /** Cuándo recibió el saludo completo (banner + link). Solo se envía en el primer contacto. */
  welcomedAt?: number;
  /** Mensajes seguidos que el bot no entendió (al 2.º pasa a un asesor) */
  misses?: number;
  missAt?: number;
  handoffReason?: string;
  handoffAt?: number;
  outbox?: BotReply[];
  /** Curso que le interesa (por el anuncio del que vino o porque lo nombró) */
  taller?: string;
  /** Título del anuncio de Facebook/Instagram del que vino */
  ad?: string;
};

const HOUR = 3600_000;

/** Dirección pública de esta web (APP_URL), ej. https://inscripciones.patronato.pe */
function origin() {
  return (process.env.APP_URL ?? "http://localhost:3100").replace(/\/$/, "");
}

const baseUrl = origin;

export function enrollUrl(wa: string, extra = "") {
  return `${baseUrl()}/inscripcion?t=${bookingToken(PAT_KEY, wa)}${extra}`;
}

export const waConfig = () => ({ phoneId: process.env.WA_PHONE_ID ?? "", token: process.env.WA_ACCESS_TOKEN ?? "" });

/* ───────── sesión ───────── */

async function load(wa: string) {
  const row = await db.query.patSessions.findFirst({ where: eq(patSessions.phone, wa) });
  return { state: (row?.state ?? {}) as State, humanUntil: row?.humanUntil?.getTime() ?? 0, botOff: !!row?.botOff, exists: !!row };
}

/* ───────── pausas desde el panel ───────── */

const PAUSE_KEY = "bot_paused";

/** ¿El bot está apagado en todos los chats? */
export async function botPaused() {
  const row = await db.query.patSettings.findFirst({ where: eq(patSettings.key, PAUSE_KEY) });
  return row?.value === "1";
}

export async function setBotPaused(paused: boolean) {
  const set = { value: paused ? "1" : "0", updatedAt: new Date() };
  await db.insert(patSettings).values({ key: PAUSE_KEY, ...set }).onConflictDoUpdate({ target: patSettings.key, set });
}

/** Apaga o reactiva el bot en un chat. Queda guardado aunque el conector se reinicie. */
export async function setChatBotOff(wa: string, off: boolean, now = Date.now()) {
  // Al reactivarlo también se quita la pausa temporal de 2 h para que responda ya
  const set = { botOff: off, updatedAt: new Date(now), ...(off ? {} : { humanUntil: null }) };
  await db
    .insert(patSessions)
    .values({ phone: wa, state: {}, createdAt: new Date(now), ...set })
    .onConflictDoUpdate({ target: patSessions.phone, set });
}

/** Guarda lo que escribió la persona aunque el bot esté apagado: así el panel ve prospectos y comprobantes. */
async function track(wa: string, input: BotInput, now: number) {
  const choice = input.choiceId ?? "";
  const media = choice.startsWith("media:");
  const label = choice === "media:image" ? "📷 Foto" : choice === "media:audio" ? "🎤 Audio" : choice === "media:attachment" ? "📎 Archivo" : "";
  const text = (input.text ?? "").trim();
  const lastText = (media ? [label, text].filter(Boolean).join(" · ") : text || (choice ? `Opción: ${choice}` : "")).slice(0, 300);
  const set = {
    lastInAt: new Date(now),
    ...(lastText ? { lastText } : {}),
    ...(choice === "media:image" || choice === "media:attachment" ? { receiptAt: new Date(now) } : {}),
  };
  await db
    .insert(patSessions)
    .values({ phone: wa, state: {}, createdAt: new Date(now), updatedAt: new Date(now), ...set })
    .onConflictDoUpdate({ target: patSessions.phone, set });
}

async function save(wa: string, state: State, now: number, humanUntil?: number | null) {
  const set = { state, updatedAt: new Date(now), ...(humanUntil !== undefined ? { humanUntil: humanUntil ? new Date(humanUntil) : null } : {}) };
  await db
    .insert(patSessions)
    .values({ phone: wa, createdAt: new Date(now), ...set })
    .onConflictDoUpdate({ target: patSessions.phone, set });
}

/* ───────── respuestas ───────── */

const short = (t: Taller) => t.name.replace(/ profesional$/i, "");
const startShort = (t: Taller) => fmtStart(t.start, { weekday: false }).replace(/ de (\w{3})\w*/, " $1");
const firstStart = () => [...TALLERES].sort((a, b) => a.start.localeCompare(b.start))[0]!;

function inscribir(wa: string, body: string, taller?: Taller): BotReply {
  return {
    kind: "cta",
    body,
    button: "Inscribirme",
    url: enrollUrl(wa, taller ? `&taller=${taller.id}` : ""),
    footer: "Escribe «menú» para ver más opciones",
  };
}

const infoList = (body = "¿Tienes alguna duda? 🤔 Elige una opción o escríbeme tu pregunta."): BotReply => ({
  kind: "list",
  body,
  button: "Ver más info",
  rows: [
    { id: "info:talleres", title: "📚 Talleres y días", description: "Qué aprenderás y cuándo empieza cada uno" },
    { id: "info:precio", title: "💰 Precio y qué incluye", description: `${monthly()} · certificado, asesoría y PDF` },
    { id: "info:pago", title: "💜 Pago con Yape", description: `Yapea tu primer mes al ${fmtPhone(ORG.yape)}` },
    { id: "info:ubicacion", title: "📍 Ubicación", description: "Callao – Lima, cerca al Mercado Santa Rosa" },
    { id: "info:requisitos", title: "🙋 Requisitos y edad", description: "Desde los 12 años; trae tus materiales" },
    { id: "info:certificado", title: "🎓 Certificado", description: "Certificado de participación" },
    { id: "info:mias", title: "📝 Mis inscripciones", description: "Revisa los talleres que separaste" },
    { id: "info:asesor", title: "💬 Hablar con un asesor", description: "Te responde una persona del equipo" },
  ],
});

function welcome(wa: string): BotReply[] {
  const first = firstStart();
  return [
    {
      kind: "image",
      url: `${origin()}/img/banner.jpg`,
      body:
        `¡Hola! 👋 Bienvenid@ a la *${ORG.name}* 💛\n\n` +
        `Este verano te traemos talleres a bajo costo para que puedas *aprender y emprender* 🚀\n\n` +
        TALLERES.map((t) => `${t.emoji} ${t.name}`).join("\n"),
    },
    inscribir(
      wa,
      `🔥 *Solo ${monthly()}* · cada alumno trae sus materiales\n🙋 Para alumnos desde los *12 años*\n📅 Inicio de clases: *${fmtStart(first.start, { weekday: false })}*\n⏰ Horario: ${ORG.hours}\n📈 Básico, intermedio y avanzado: ${ORG.levelMonths} meses cada nivel\n🎓 Incluye certificado de participación\n\nElige tu taller y separa tu cupo aquí 👇`,
    ),
  ];
}

function talleresList(body = "Estos son nuestros talleres de verano 👇 Toca uno para ver el detalle."): BotReply {
  return {
    kind: "list",
    body,
    button: "Ver talleres",
    rows: TALLERES.map((t) => ({ id: `t:${t.id}`, title: `${t.emoji} ${short(t)}`, description: `${t.days} · inicia el ${startShort(t)}` })),
  };
}

/** Cierre de venta: urgencia real (inicio y cupos) y una pregunta que invita a inscribirse ya */
const closing = (t: Taller) => `🔥 *Cupos limitados* para el inicio del ${fmtStart(t.start, { weekday: false })}.\n¿Te separo tu cupo? Llena tus datos aquí 👇`;

function tallerDetail(wa: string, t: Taller): BotReply {
  const learn = t.learn?.length ? `\n\n✨ *Aprenderás:*\n${t.learn.map((x) => `✅ ${x}`).join("\n")}` : "";
  return inscribir(
    wa,
    `${t.emoji} *${t.name}*\n\n${t.blurb}${learn}\n\n💰 *Solo ${monthly()}* · ${t.perMonth} clases al mes\n🗓️ ${t.days} · ${ORG.hours}\n📅 Inicia el *${fmtStart(t.start)}*\n📍 Clases presenciales en Callao\n🎓 Incluye certificado, asesoría constante y PDF impreso\n🧰 Cada alumno trae sus propios materiales\n\n${closing(t)}`,
    t,
  );
}

/** «¿Cuánto cuesta?» cuando ya sabemos qué curso le interesa (por el anuncio o porque lo nombró) */
function precioTaller(wa: string, t: Taller): BotReply {
  return inscribir(
    wa,
    `💰 *${short(t)}: solo ${monthly()}*\n\n📚 ${t.perMonth} clases al mes · ${t.days.toLowerCase()}, de ${ORG.hours}\n📅 Inicia el *${fmtStart(t.start)}*\n\n📈 *Cada nivel dura ${ORG.levelMonths} meses* (${t.perMonth * ORG.levelMonths} clases) = *${money(ORG.price * ORG.levelMonths)} en total por nivel*\nPagas mes a mes: ${money(ORG.price)} cada mes. Niveles: básico → intermedio → avanzado\n\n🎓 Incluye certificado, asesoría constante y PDF impreso\n🧰 Cada alumno trae sus propios materiales\n\n💜 Separas tu cupo yapeando tu primer mes (*${money(ORG.price)}*).\n\n${closing(t)}`,
    t,
  );
}

function horarioTaller(wa: string, t: Taller): BotReply {
  return inscribir(
    wa,
    `🗓️ *${short(t)}*\n\n📆 ${t.days} (${t.perMonth} clases al mes)\n⏰ De ${ORG.hours}\n📅 Inicia el *${fmtStart(t.start)}*\n📍 ${ORG.address}\n\n${closing(t)}`,
    t,
  );
}

const ANSWERS = {
  precio: (wa: string) =>
    inscribir(
      wa,
      `💰 *Solo ${monthly()}*\n\n${TALLERES.map((x) => `${x.emoji} ${short(x)}: ${x.perMonth} clases al mes`).join("\n")}\n\n📈 Cada nivel dura ${ORG.levelMonths} meses = *${money(ORG.price * ORG.levelMonths)} por nivel* (pagas ${money(ORG.price)} cada mes)\n\n🧰 Cada alumno trae sus propios materiales; el Patronato no los proporciona.\n\n🔴 Incluye:\n${ORG.includes.map((i) => `↪ ${i}`).join("\n")}\n\n📈 ${levelsPath()}. Cursos 100 % prácticos y teóricos, de la mano de profesionales.\n\n💜 Separas tu cupo yapeando tu primer mes al *${fmtPhone(ORG.yape)}*\n\n⚠️ ${ORG.policy}`,
    ),
  horario: (wa: string) =>
    inscribir(
      wa,
      `🗓️ *Días e inicio de clases*\n\n${TALLERES.map((t) => `${t.emoji} ${short(t)}: ${t.days.toLowerCase()} (${t.perMonth} clases al mes), desde el ${startShort(t)}`).join("\n")}\n\n⏰ Todas las clases son de *${ORG.hours}*\n📈 Cada nivel dura *${ORG.levelMonths} meses*: básico → intermedio → avanzado`,
    ),
  certificado: (wa: string) =>
    inscribir(wa, `🎓 ¡Sí! Al terminar recibes tu *certificado de participación* de la ${ORG.name}.\n\nAdemás incluye *asesoría constante* y *PDF impreso* 📘`),
  requisitos: (wa: string) =>
    inscribir(
      wa,
      `🙋 *Inscripciones desde los 12 años*\n\nTe pediremos la edad al inscribirte. No necesitas experiencia previa: empiezas en el nivel básico y avanzas a intermedio y avanzado 💪\n\n🧰 Cada alumno debe traer sus propios materiales; el Patronato no los proporciona.`,
    ),
  materiales: (wa: string) =>
    inscribir(wa, "🧰 *Materiales para las clases*\n\nCada alumno debe traer sus propios materiales. El Patronato no los proporciona. Si necesitas la lista para un taller específico, escribe *asesor* y el equipo te orientará."),
  ubicacion: (): BotReply => ({
    kind: "buttons",
    body: `📍 *Nos encontramos en:*\n${ORG.address}\n(Referencia: ${ORG.reference.charAt(0).toLowerCase() + ORG.reference.slice(1)})\n\n🗺️ Cómo llegar: ${ORG.maps}\n\n⏰ Clases de ${ORG.hours}`,
    buttons: [
      { id: "insc", title: "📝 Inscribirme" },
      { id: "info:talleres", title: "📚 Ver talleres" },
      { id: "info:asesor", title: "💬 Hablar con asesor" },
    ],
  }),
  pago: (): BotReply => ({
    kind: "buttons",
    body: `💜 *Paga tu primer mes por Yape*\n\n📲 Número oficial: *${fmtPhone(ORG.yape)}*\n👤 Debe aparecer: *${ORG.yapeName}*\n💰 Monto: *${money(ORG.price)}* (mensualidad)\n\nEnvía por aquí la captura con tu *código de preinscripción*. Verificaremos el pago en Yape antes de aprobar tu inscripción; una captura por sí sola no la confirma. También puedes pagar en el local.`,
    buttons: [
      { id: "insc", title: "📝 Inscribirme" },
      { id: "info:asesor", title: "💬 Hablar con asesor" },
    ],
  }),
  devolucion: (): BotReply => ({
    kind: "buttons",
    body: `⚠️ Importante: ${ORG.policy}\n\nSi tienes alguna duda antes de separar tu cupo, con gusto te ayudamos 💛`,
    buttons: [
      { id: "insc", title: "📝 Inscribirme" },
      { id: "info:asesor", title: "💬 Hablar con asesor" },
    ],
  }),
};

/* ───────── motor ───────── */

const has = (t: string, re: RegExp) => re.test(t);

export async function runPatBot(fromRaw: string, input: BotInput, now = Date.now()): Promise<BotReply[]> {
  const wa = fromRaw.replace(/\D/g, "");
  const choice = input.choiceId ?? "";
  if (choice !== "human:takeover") await track(wa, input, now);
  const { state, humanUntil, botOff } = await load(wa);
  // Apagado desde el panel (en todos los chats o solo en este): no responde nada, ni con «menú».
  // Lo que escribió ya quedó guardado arriba para que el equipo lo vea.
  if (botOff || (await botPaused())) return [];
  const t = norm(input.text ?? "");
  /** Solo «menú» reactiva al bot si está en pausa (un «hola» en medio de una conversación con una persona no) */
  const wantsMenu = /^(menu|inicio)$/.test(t);

  // Pausa (lo atiende una persona): el bot calla. Solo «menú» o confirmar asistencia pasan.
  if (humanUntil > now && !wantsMenu && choice !== "human:takeover" && !choice.startsWith("ok:")) return [];

  const first = !state.greeted;
  state.greeted = true;
  // ¿Qué curso le interesa? El anuncio del que vino o el que nombra ahora
  const fromAd = input.ad ? TALLERES.find((x) => x.match.test(norm(input.ad!))) : undefined;
  if (input.ad) state.ad = input.ad.slice(0, 120);
  const named = TALLERES.find((x) => x.match.test(t));
  if (named ?? fromAd) state.taller = (named ?? fromAd)!.id;
  const focus = tallerById(state.taller);
  /** Guarda la sesión y responde. El saludo de primer contacto va dentro del primer mensaje, no aparte. */
  const reply = async (r: BotReply[], human?: number | null, missed = false) => {
    if (!missed) state.misses = 0;
    if (wantsMenu) {
      delete state.handoffReason;
      delete state.handoffAt;
    }
    await save(wa, state, now, human === undefined ? (wantsMenu ? null : undefined) : human);
    const [head, ...rest] = r;
    if (first && head && head.kind !== "image" && !head.body.startsWith("¡Hola")) return [{ ...head, body: `¡Hola! 👋 Gracias por escribir a la *${ORG.name}* 💛\n\n${head.body}` }, ...rest];
    return r;
  };
  const handoff = (body: string, hours = 2, reason = "Consulta para el equipo") => {
    state.handoffReason = reason;
    state.handoffAt = now;
    return reply([{ kind: "text", body }], now + hours * HOUR);
  };

  // Alguien del equipo contestó a mano desde el celular: el bot se hace a un lado 2 horas
  if (choice === "human:takeover") {
    delete state.handoffReason;
    delete state.handoffAt;
    await save(wa, state, now, now + 2 * HOUR);
    return [];
  }

  // Una imagen no prueba por sí sola que se pagó: la revisa una persona.
  if (choice === "media:image") return handoff("Recibimos tu imagen. Si es tu comprobante, envía también tu código de preinscripción. Verificaremos que el pago ingresó en Yape antes de aprobar tu inscripción 💛", 12, "Comprobante por verificar");
  if (choice === "media:audio") return handoff("Recibimos tu audio, pero el bot no puede escucharlo. Una persona del equipo podrá revisarlo; si prefieres una respuesta automática, escribe *menú* y luego tu consulta 💛", 2, "Audio por revisar");
  if (choice === "media:attachment") return handoff("Recibimos tu archivo. Una persona del equipo debe revisarlo antes de confirmar cualquier dato o pago 💛", 12, "Archivo por revisar");

  // Botones de los mensajes
  if (choice.startsWith("ok:")) return reply(await confirmAttendance(wa, choice.slice(3)));
  if (choice.startsWith("t:")) {
    const tl = tallerById(choice.slice(2));
    return reply(tl ? [tallerDetail(wa, tl)] : [talleresList()]);
  }
  const key = choice === "insc" ? "inscribir" : choice.startsWith("info:") ? choice.slice(5) : intent(t);

  // Ya está inscrita: sus dudas las ve una persona (no más menús ni links)
  if (!choice && t && !wantsMenu && key !== "gracias" && key !== "mias") {
    const enr = await activeEnrollment(wa);
    if (enr) {
      const tl = tallerById(enr.tallerId);
      return handoff(
        `¡Bienvenid@ de nuevo, ${enr.name.split(/\s+/)[0]}! 👋 ¿Cómo estás? ${enr.status === "confirmada" ? "Ya estás inscrita" : "Tu preinscripción sigue pendiente de verificar el pago"} en ${tl?.emoji ?? "📘"} *${tl?.name ?? "tu taller"}*` +
          `${tl ? ` (inicia el ${fmtStart(tl.start)})` : ""} · código *${enr.code}*.\n\n` +
          `Dejamos este chat para que una persona del equipo pueda revisar tu consulta 💛`,
        12,
        "Alumna inscrita con consulta",
      );
    }
  }

  switch (key) {
    case "asesor":
      return handoff("Listo 🙌 Dejo este chat para que una persona del equipo pueda atenderte.\n\nSi quieres volver a las opciones automáticas, escribe *menú*.", 2, "Pidió hablar con asesor");
    case "retirado":
      return reply([talleresList(`🙏 Por ahora *ya no dictamos el taller de panadería*.\n\nPero este verano tenemos estos talleres para que aprendas y emprendas 👇`)]);
    case "mias":
      return reply(await myEnrollments(wa));
    case "talleres":
      return reply([talleresList()]);
    case "interes":
      if (focus) return reply([tallerDetail(wa, focus)]);
      return reply(first ? welcome(wa) : [talleresList()]);
    case "duracion":
      return reply([
        inscribir(
          wa,
          `📈 *¿Cuánto dura?*\n\nCada nivel dura *${ORG.levelMonths} meses*:\n🟢 Básico · ${ORG.levelMonths} meses\n🟡 Intermedio · ${ORG.levelMonths} meses\n🔴 Avanzado · ${ORG.levelMonths} meses\n\n${TALLERES.map((x) => `${x.emoji} ${short(x)}: ${x.perMonth} clases al mes`).join("\n")}\n\n💰 Todo a *${monthly()}*. Empiezas desde cero y vas subiendo de nivel 💪`,
        ),
      ]);
    case "precio":
      return reply([focus ? precioTaller(wa, focus) : ANSWERS.precio(wa)]);
    case "horario":
      return reply([focus ? horarioTaller(wa, focus) : ANSWERS.horario(wa)]);
    case "certificado":
    case "requisitos":
    case "materiales":
      return reply([ANSWERS[key](wa)]);
    case "ubicacion":
    case "pago":
    case "devolucion":
      return reply([ANSWERS[key]()]);
    case "inscribir":
      return reply([
        inscribir(
          wa,
          focus
            ? `¡Buenísimo! 🙌 Te separo tu cupo en ${focus.emoji} *${focus.name}*. Solo te pediremos nombre, edad (mínimo 12 años) y celular aquí 👇`
            : "¡Buenísimo! 🙌 Elige tu taller y tu nivel. Te pediremos nombre, edad (mínimo 12 años) y celular para separar tu cupo aquí 👇",
          focus,
        ),
      ]);
    case "resena":
      return reply([reviewAsk()]);
    case "gracias":
      return reply([{ kind: "text", body: "¡Con gusto! 💛 Cualquier duda, aquí estamos." }]);
    case "menu":
      return reply([infoList("¿En qué te ayudo? 👇")]);
    case "saludo":
      // Banner solo para una persona nueva; al volver recibe un saludo corto.
      if (first) {
        state.welcomedAt = now;
        // Vino de un anuncio de un curso: va directo a ese curso, no al menú general
        return reply(focus && fromAd ? [tallerDetail(wa, focus)] : welcome(wa));
      }
      return reply([infoList("¡Hola, bienvenid@ de nuevo! 👋 ¿Cómo estás? ¿En qué te ayudo hoy?")]);
  }

  // ¿Nombró un taller?
  const tl = TALLERES.find((x) => x.match.test(t));
  if (tl) return reply([tallerDetail(wa, tl)]);

  // Primer mensaje desde un anuncio («Más información», «¿Sigue disponible?»…): se le muestra ese curso
  if (first && fromAd) return reply([tallerDetail(wa, fromAd)]);

  // Fuera de los temas conocidos: no inventa información ni muestra una oferta como respuesta.
  state.misses = state.missAt && now - state.missAt < 30 * 60_000 ? (state.misses ?? 0) + 1 : 1;
  state.missAt = now;
  if (state.misses >= 2) {
    state.misses = 0;
    return handoff("No tengo una respuesta segura para eso. Dejo este chat para que una persona del equipo pueda revisarlo. Si quieres volver al menú automático, escribe *menú*.", 2, "Pregunta no entendida");
  }
  return reply([infoList("Solo puedo ayudarte con los talleres, inscripciones, pagos y ubicación del Patronato. Elige una opción o escribe *asesor* para hablar con una persona.")], undefined, true);
}

/** Inscripción vigente de ese número (cupo separado o asistencia confirmada) */
async function activeEnrollment(wa: string) {
  if (!/^519\d{8}$/.test(wa)) return null;
  return db.query.patEnrollments.findFirst({
    where: and(eq(patEnrollments.phone, wa.slice(-9)), ne(patEnrollments.status, "cancelada")),
    orderBy: desc(patEnrollments.createdAt),
  });
}

function intent(t: string) {
  if (!t) return "";
  t = t.replace(/^(hola|ola|buenas|buenas tardes|buenas noches|buenos dias|hey|alo|holi|hello)\s+/, "").replace(/\s+por favor$/, "");
  const aboutPatronato = has(t, /patronato|taller|curso|clase|inscrip|matricul|cupo|vacante|manicur|unas\b|lash|pestan|carita|maquill|trenz|yape|certific/);
  if (has(t, /\b(asesor|asesora|humano|hablar con (una? )?persona|atencion humana)\b/) || /^(quiero|necesito) hablar con alguien$/.test(t)) return "asesor";
  if (ORG.retired.test(t) && (aboutPatronato || /^(panaderia|pasteleria|reposteria|cocina|(hay|tienen|dictan|ensenan) (curso de |taller de )?(panaderia|pasteleria|reposteria|cocina))$/.test(t))) return "retirado";
  if (has(t, /\bmis? (inscripcion|matricula|cupo)/)) return "mias";
  if (has(t, /devol|reembols|devuelv|cambio de taller/) && aboutPatronato) return "devolucion";
  if (has(t, /resena|opinion|calific|estrellas|comentario en google/) && aboutPatronato) return "resena";
  if (has(t, /certific|diploma|constancia/) && aboutPatronato) return "certificado";
  if (has(t, /material|herramienta|insumo/)) return "materiales";
  if (has(t, /edad|cuantos anos|desde que edad|a partir de que edad/) || (has(t, /requisit|experiencia|conocimiento|principiante|desde cero/) && aboutPatronato)) return "requisitos";
  if (/^(ubicacion|direccion|donde quedan|donde estan|donde se ubican|donde es|como llego)$/.test(t) || (aboutPatronato && has(t, /donde|direccion|ubica|llegar|mapa|queda|local\b/))) return "ubicacion";
  if (/^(yape|pago|pagar|como pago|donde pago|formas de pago|numero de yape)$/.test(t) || (aboutPatronato && has(t, /yape|yapear|yapeo|plin|pago|pagar|pague|deposit|transfer/))) return "pago";
  if (/^(duracion|cuanto dura|cuantos meses|cuantas clases|clases al mes)$/.test(t) || (aboutPatronato && has(t, /cuanto dura|duracion|cuantos meses|cuantas clases|clases al mes|niveles?\b/))) return "duracion";
  if (/^(precio|precios|costo|costos|cuanto cuesta|cuanto vale|mensualidad|cuanto es|que precio tienen)$/.test(t) || (aboutPatronato && has(t, /precio|costo|cuanto|cuesta|vale|soles|tarifa|mensualidad|mensual/))) return "precio";
  if (/^(horario|horarios|que dias son|cuando empiezan|a que hora)$/.test(t) || (aboutPatronato && has(t, /horario|hora|dias?\b|cuando|inicio|inicia|empieza|comienza|fecha|turno/))) return "horario";
  if (has(t, /inscrib|matricul|separar (un |mi )?cupo|vacante/) && aboutPatronato) return "inscribir";
  if (TALLERES.some((x) => x.match.test(t))) return "";
  // Mensajes típicos de los anuncios: «¡Hola! Quiero más información», «¿Sigue disponible?»
  if (has(t, /\b(mas info|mas informacion|informes?|detalles|sigue disponible|esta disponible|me interesa|quiero saber)\b/)) return "interes";
  if (has(t, /taller|curso|clase/) || /^(que ofrecen|que ensenan|que tienen)$/.test(t)) return "talleres";
  if (/^(gracias|muchas gracias|ok|okey|listo|perfecto|genial|chevere|dale)$/.test(t)) return "gracias";
  if (/^(menu|inicio|opciones|info|informacion)$/.test(t)) return "menu";
  if (/^(hola|ola|buenas|buenas tardes|buenas noches|buenos dias|hey|alo|holi|hello)$/.test(t)) return "saludo";
  return "";
}

/* ───────── reseñas ───────── */

/** Pide la opinión real en Google: a todas por igual, sin premios ni pedir 5 estrellas (lo que Google prohíbe) */
export function reviewAsk(name?: string): BotReply {
  return {
    kind: "cta",
    body:
      `${name ? `¡Hola, ${name.split(/\s+/)[0]}! 👋 ` : ""}Gracias por ser parte de los talleres de la *${ORG.name}* 💛\n\n` +
      `¿Nos ayudas contando cómo te fue? Tu opinión en *Google* ayuda a que más personas se animen a aprender y emprender 🙏\n\n` +
      `Te toma un minuto ⭐`,
    button: "Dejar mi opinión",
    url: ORG.review,
    footer: "Puedes escribir lo que quieras, nos ayuda a mejorar",
  };
}

/* ───────── inscripciones ───────── */

async function myEnrollments(wa: string): Promise<BotReply[]> {
  const rows = await db.query.patEnrollments.findMany({
    where: and(eq(patEnrollments.phone, wa.slice(-9)), ne(patEnrollments.status, "cancelada")),
    orderBy: desc(patEnrollments.createdAt),
    limit: 5,
  });
  if (!rows.length) return [inscribir(wa, "Aún no tienes talleres separados con este número 📭\n\n¿Te inscribimos ahora?")];
  return [
    {
      kind: "text",
      body: `📝 *Tus inscripciones*\n\n${rows
        .map((r) => {
          const tl = tallerById(r.tallerId);
          return `${tl?.emoji ?? "📘"} *${tl?.name ?? r.tallerId}* (${r.level})\n🗓️ ${tl?.days ?? ""} · desde el ${tl ? fmtStart(tl.start) : ""}\n🎟️ Código ${r.code} · ${r.status === "confirmada" ? "✅ inscripción aprobada" : "⏳ preinscrita: verificaremos tu pago"}`;
        })
        .join("\n\n")}`,
    },
  ];
}

export function enrolledReplies(e: Pick<PatEnrollment, "code" | "name" | "age" | "tallerId" | "level">): BotReply[] {
  const t = tallerById(e.tallerId)!;
  const first = e.name.split(/\s+/)[0];
  return [
    {
      kind: "text",
      body:
        `📝 *¡Preinscripción registrada, ${first}!*\n\n${t.emoji} *${t.name}* · nivel ${e.level.toLowerCase()}${e.age ? ` · ${e.age} años` : ""}\n🗓️ ${t.days} · inicia el *${fmtStart(t.start)}*\n⏰ ${ORG.hours}\n📍 ${ORG.address}\n🎟️ Código: *${e.code}*\n\n` +
        `💜 Yapea tu primer mes (*${money(ORG.price)}*) al *${fmtPhone(ORG.yape)}*. Debe aparecer *${ORG.yapeName}*. Envíanos la captura con tu código. *Validaremos que el pago ingresó antes de aprobar tu inscripción.*`,
    },
  ];
}

async function confirmAttendance(wa: string, code: string): Promise<BotReply[]> {
  const e = await db.query.patEnrollments.findFirst({ where: and(eq(patEnrollments.code, code), eq(patEnrollments.phone, wa.slice(-9))) });
  if (!e || e.status === "cancelada") return [{ kind: "text", body: "No encuentro esa inscripción 🤔 Escribe *menú* para inscribirte." }];
  return [
    {
      kind: "text",
      body: e.status === "confirmada" ? `Tu inscripción *${e.code}* ya está aprobada ✅` : `Tu preinscripción *${e.code}* está pendiente de verificación. Si ya yapeaste, envíanos la captura. Revisaremos que el pago ingresó a nombre de *${ORG.yapeName}* antes de aprobarla 💛`,
    },
  ];
}

/** Manda mensajes al chat de esa persona. En el simulador quedan en cola para la pantalla. */
export async function pushPat(wa: string, replies: BotReply[], now = Date.now()) {
  if (wa === PAT_SIM) {
    const { state } = await load(wa);
    state.outbox = [...(state.outbox ?? []), ...replies];
    await save(wa, state, now);
    return true;
  }
  // WhatsApp vinculado con Baileys (QR) o, si no, la API oficial de Meta
  if (gatewayEnabled() && (await gatewaySend(wa, replies))) return true;
  const { phoneId, token } = waConfig();
  return sendVia(phoneId, token, wa, replies);
}

export async function takePatOutbox(wa: string, now = Date.now()) {
  const { state } = await load(wa);
  const out = state.outbox ?? [];
  if (out.length) {
    state.outbox = [];
    await save(wa, state, now);
  }
  return out;
}

export async function resetPat(wa: string, withEnrollments = false) {
  await db.delete(patSessions).where(eq(patSessions.phone, wa));
  // Reiniciar el simulador a mano también borra sus inscripciones de prueba
  if (withEnrollments && wa === PAT_SIM) await db.delete(patEnrollments).where(eq(patEnrollments.phone, PAT_SIM.slice(-9)));
}
