"use server";

import { and, eq, ne } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { patEnrollments } from "@/db/schema";
import { enrolledReplies, PAT_KEY, PAT_SIM, pushPat } from "@/lib/bot";
import { capName, ORG, tallerById } from "@/lib/info";
import { sendEnrollmentMail } from "@/lib/enrollment-mail";
import { verifyBookingToken } from "@/lib/link-token";

const schema = z.object({
  t: z.string().max(80).optional(),
  tallerId: z.string().max(40),
  level: z.enum(ORG.levels),
  name: z.string().trim().min(3).max(60),
  age: z.number().int().min(12).max(120),
  phone: z.string().max(20).optional(),
  email: z.email().max(254),
  accept: z.literal(true),
  /** trampa para bots: los humanos no lo ven */
  website: z.string().max(0).optional(),
});

export type EnrollResult =
  | { ok: true; code: string; name: string; tallerId: string; level: string; whatsapped: boolean; already: boolean; confirmed: boolean }
  | { ok: false; error: string };

const ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPHA[b % ALPHA.length]).join("");

export async function enroll(raw: z.input<typeof schema>): Promise<EnrollResult> {
  const p = schema.safeParse(raw);
  if (!p.success) return { ok: false, error: "Revisa tus datos. La edad mínima es 12 años 🙏" };
  const input = p.data;
  const taller = tallerById(input.tallerId);
  if (!taller) return { ok: false, error: "Ese taller ya no está disponible" };
  if (/\d/.test(input.name)) return { ok: false, error: "Escribe tu nombre sin números" };

  const wa = input.t ? verifyBookingToken(PAT_KEY, input.t) : null;
  if (input.t && !wa) return { ok: false, error: "Este link venció. Escríbenos «hola» por WhatsApp y te mandamos uno nuevo." };
  // El número de WhatsApp sirve como celular si es peruano; si no (o es un LID), usamos el que escribió
  const digits = wa && /^519\d{8}$/.test(wa) ? wa : (input.phone ?? "").replace(/\D/g, "");
  const phone = digits.slice(-9);
  if (!/^9\d{8}$/.test(phone)) return { ok: false, error: "Escribe tu celular de 9 dígitos" };
  const name = capName(input.name);
  const email = input.email.toLowerCase();

  // Si ya separó ese taller con este número, no se duplica
  const prev = await db.query.patEnrollments.findFirst({
    where: and(eq(patEnrollments.phone, phone), eq(patEnrollments.tallerId, taller.id), ne(patEnrollments.status, "cancelada")),
  });
  let code = prev?.code ?? "";
  let enrollmentId = prev?.id ?? "";
  const shouldSendPre = !prev || (prev.status === "pre" && (!prev.preEmailSentAt || prev.email !== email));
  if (prev?.status === "pre") {
    await db.update(patEnrollments).set({ name, age: input.age, level: input.level, email, ...(prev.email !== email ? { preEmailSentAt: null } : {}) }).where(eq(patEnrollments.id, prev.id));
  } else if (!prev) {
    for (let i = 0; i < 5 && !code; i++) {
      const c = newCode();
      const newId = crypto.randomUUID();
      try {
        await db.insert(patEnrollments).values({ id: newId, code: c, tallerId: taller.id, name, phone, email, age: input.age, level: input.level, source: wa ? "whatsapp" : "web" });
        code = c;
        enrollmentId = newId;
      } catch {
        /* código repetido: se intenta con otro */
      }
    }
    if (!code) return { ok: false, error: "No pudimos guardar tu inscripción. Inténtalo de nuevo." };
  }
  if (shouldSendPre) after(() => sendEnrollmentMail(enrollmentId, "pre"));

  // Confirmación al chat de WhatsApp de esa persona
  if (wa && prev?.status !== "confirmada") {
    const replies = enrolledReplies({ code, name, age: input.age, tallerId: taller.id, level: input.level });
    if (wa === PAT_SIM) await pushPat(wa, replies);
    else after(() => pushPat(wa, replies));
  }
  return { ok: true, code, name: prev?.status === "confirmada" ? prev.name : name, tallerId: taller.id, level: prev?.status === "confirmada" ? prev.level : input.level, whatsapped: !!wa && prev?.status !== "confirmada", already: !!prev, confirmed: prev?.status === "confirmada" };
}
