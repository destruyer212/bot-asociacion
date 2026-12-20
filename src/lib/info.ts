/* Datos de la Asociación Privada de Patronato: talleres, precio, local.
   Todo lo que responde el bot y muestra la página de inscripción sale de aquí:
   para cambiar un taller, un precio o una fecha se edita solo este archivo. */

export const ORG = {
  name: "Asociación Privada de Patronato",
  short: "Patronato",
  since: 1973,
  tagline: "Transformando vidas mediante la educación y el emprendimiento",
  phone: "933221981",
  /** La matrícula se paga por Yape a este número */
  yape: "971107501",
  yapeName: "Karla Riega",
  address: "Av. Alejandro Bertello Bollati Mz. A Lote 1, Callao – Lima",
  reference: "Al costado de Revisiones Técnicas Cedive, cerca al Mercado Santa Rosa",
  maps: "https://maps.app.goo.gl/BTCdPFge6ybPXbcB9",
  /** Abre directo «Escribir una reseña» en la ficha de Google Maps del Patronato */
  review: "https://search.google.com/local/writereview?placeid=ChIJaY8p5_XNBZERAt7KPP7c3vI",
  facebook: "Asociación Privada de Patronato 2027",
  price: 50,
  hours: "9:00 a. m. a 12:00 m.",
  includes: ["Certificado de participación", "Asesoría constante", "PDF impreso"],
  levels: ["Básico", "Intermedio", "Avanzado"],
  /** Cada nivel dura 2 meses (básico → intermedio → avanzado) */
  levelMonths: 2,
  policy: "Una vez realizada la separación de matrícula, no hay cambio ni devolución.",
  /** Talleres que ya no se dictan: el bot responde con amabilidad y ofrece los actuales */
  retired: /panader|pasteler|reposter|cocina|torta|pan\b/,
} as const;

export type Taller = {
  id: string;
  name: string;
  emoji: string;
  /** Días de clase, para mostrar */
  days: string;
  /** Clases al mes (lunes y jueves = 8, un día a la semana = 4) */
  perMonth: number;
  /** Primer día de clases (fecha local, AAAA-MM-DD) */
  start: string;
  blurb: string;
  /** Técnicas que se aprenden (contenido oficial del curso) */
  learn?: string[];
  /** Foto cuadrada en /public (sale del banner) */
  photo?: string;
  /** Palabras con las que la gente lo pide por WhatsApp */
  match: RegExp;
};

export const TALLERES: Taller[] = [
  {
    id: "manicure",
    name: "Manicurista profesional",
    emoji: "💅",
    days: "Lunes y jueves",
    perMonth: 8,
    start: "2027-01-04",
    photo: "/img/t-manicure.jpg",
    blurb: "Aprende las técnicas que más piden las clientas y empieza a ganar dinero con tus manos.",
    learn: ["Nail art", "Manicure en gel", "Rubber", "Acrílico básico, intermedio y avanzado", "Flores 3D en acrílico", "Soft gel (sistema híbrido) y gel de construcción", "¡Y mucho más!"],
    match: /manicur|\bunas\b|nail|acrilic|esmalt/,
  },
  {
    id: "lashista",
    name: "Lashista profesional",
    emoji: "👁️",
    days: "Martes",
    perMonth: 4,
    start: "2027-01-05",
    photo: "/img/t-lashista.jpg",
    blurb: "Extensión de pestañas paso a paso, con las técnicas y la bioseguridad correctas.",
    match: /lash|pestan|ceja/,
  },
  {
    id: "caritas",
    name: "Caritas pintadas",
    emoji: "🎨",
    days: "Miércoles",
    perMonth: 4,
    start: "2027-01-06",
    photo: "/img/t-caritas.jpg",
    blurb: "Pintura facial para fiestas y eventos infantiles. Ideal para emprender los fines de semana.",
    match: /carita|pinta ?cara|face ?paint|pintura facial/,
  },
  {
    id: "maquillaje",
    name: "Maquillaje profesional",
    emoji: "💄",
    days: "Miércoles",
    perMonth: 4,
    start: "2027-01-06",
    photo: "/img/t-maquillaje.jpg",
    blurb: "Maquillaje social y para eventos: preparación de piel, ojos y acabado profesional.",
    match: /maquill|make ?up/,
  },
  {
    id: "trenzas",
    name: "Trenzas africanas",
    emoji: "✨",
    days: "Viernes",
    perMonth: 4,
    start: "2027-01-08",
    blurb: "Trenzado desde lo básico hasta diseños con extensiones.",
    match: /trenz|braid|africana/,
  },
];

export const tallerById = (id: string | null | undefined) => TALLERES.find((t) => t.id === id);

/** "lunes 4 de enero" */
export function fmtStart(iso: string, opts: { weekday?: boolean } = { weekday: true }) {
  const d = new Date(`${iso}T12:00:00-05:00`);
  return d.toLocaleDateString("es-PE", { timeZone: "America/Lima", ...(opts.weekday ? { weekday: "long" } : {}), day: "numeric", month: "long" }).replace(",", "");
}

export const money = (n: number) => `S/ ${Number.isInteger(n) ? n : n.toFixed(2)}`;
/** "S/ 50 al mes" */
export const monthly = () => `${money(ORG.price)} al mes`;
/** "Básico 2 meses → Intermedio 2 meses → Avanzado 2 meses" */
export const levelsPath = () => ORG.levels.map((l) => `${l} ${ORG.levelMonths} meses`).join(" → ");
/** "maría fernández" → "María Fernández" */
export const capName = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, sp: string, c: string) => sp + c.toUpperCase());
export const fmtPhone = (p: string) => p.replace(/\D/g, "").slice(-9).replace(/(\d{3})(\d{3})(\d{3})/, "$1 $2 $3");

/** Sin tildes y en minúsculas, para entender lo que escribe la gente */
export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s:/-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Preguntas frecuentes de la página de inscripción (todo sale del flyer) */
export const FAQ: { q: string; a: string; link?: { href: string; label: string } }[] = [
  { q: "¿Necesito experiencia previa?", a: "No. No necesitas conocimientos previos: empiezas en el nivel básico y avanzas a intermedio y avanzado, de la mano de profesionales expertos." },
  { q: "¿Hay límite de edad?", a: "Los talleres son para alumnos desde los 12 años. Te pediremos la edad al inscribirte." },
  { q: "¿Qué incluye?", a: `${ORG.includes.join(", ")}. Los cursos son 100 % prácticos y teóricos.` },
  { q: "¿Debo llevar materiales?", a: "Sí. Cada alumno debe traer sus propios materiales; el Patronato no los proporciona." },
  {
    q: "¿Cuánto cuesta y cómo pago?",
    a: `Solo S/ ${ORG.price} al mes. Yapea al ${fmtPhone(ORG.yape)} (debe aparecer ${ORG.yapeName}) y manda la captura por WhatsApp con tu código. Quedarás preinscrita hasta que verifiquemos el pago; también puedes pagar en el local.`,
  },
  {
    q: "¿Cuántas clases son y cuánto dura?",
    a: `Manicurista tiene 8 clases al mes (lunes y jueves); los demás talleres, 4 clases al mes. Cada nivel dura ${ORG.levelMonths} meses: básico, intermedio y avanzado. Puedes empezar por el básico y seguir avanzando.`,
  },
  { q: "¿Qué días y a qué hora son las clases?", a: `Cada taller tiene su día (lo ves en su tarjeta). Todas las clases son de ${ORG.hours}` },
  { q: "¿Dónde son las clases?", a: `${ORG.address} (${ORG.reference.charAt(0).toLowerCase() + ORG.reference.slice(1)}).`, link: { href: ORG.maps, label: "Ver en el mapa" } },
  { q: "¿Puedo cambiarme de taller o pedir devolución?", a: ORG.policy },
];
