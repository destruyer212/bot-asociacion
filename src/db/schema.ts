import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/* Base de datos del Patronato: conversaciones del bot e inscripciones. */

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);

export const patSessions = sqliteTable("pat_sessions", {
  /** Número internacional como llega de WhatsApp (51987654321) */
  phone: text("phone").primaryKey(),
  state: text("state", { mode: "json" }).$type<Record<string, unknown>>().notNull().default({}),
  humanUntil: integer("human_until", { mode: "timestamp_ms" }),
  /** Apagado a mano desde el panel: el bot no responde en este chat hasta que lo reactiven */
  botOff: integer("bot_off", { mode: "boolean" }).notNull().default(false),
  /** Último mensaje que escribió la persona (para el panel) */
  lastText: text("last_text"),
  lastInAt: integer("last_in_at", { mode: "timestamp_ms" }),
  /** Cuándo mandó una foto o archivo (posible comprobante de pago) */
  receiptAt: integer("receipt_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/** Ajustes generales del bot (bot_paused = "1" apaga el bot en todos los chats) */
export const patSettings = sqliteTable("pat_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const patEnrollments = sqliteTable(
  "pat_enrollments",
  {
    id: id(),
    code: text("code").notNull(),
    tallerId: text("taller_id").notNull(),
    name: text("name").notNull(),
    /** Celular de 9 dígitos */
    phone: text("phone").notNull(),
    /** Correo para avisar cuando queda preinscrita y cuando se aprueba el pago */
    email: text("email"),
    /** Edad declarada al inscribirse; las inscripciones anteriores quedan sin dato */
    age: integer("age"),
    level: text("level").notNull().default("Básico"),
    /** pre = preinscrita, pago por verificar · confirmada = pago aprobado por administración · cancelada */
    status: text("status", { enum: ["pre", "confirmada", "cancelada"] }).notNull().default("pre"),
    source: text("source", { enum: ["whatsapp", "web"] }).notNull().default("whatsapp"),
    /** Cuándo se le pidió la reseña en Google (una sola vez por alumna) */
    reviewAskedAt: integer("review_asked_at", { mode: "timestamp_ms" }),
    preEmailSentAt: integer("pre_email_sent_at", { mode: "timestamp_ms" }),
    approvalEmailSentAt: integer("approval_email_sent_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("pat_enrollments_code").on(t.code), index("pat_enrollments_phone").on(t.phone)],
);

export type PatEnrollment = typeof patEnrollments.$inferSelect;
