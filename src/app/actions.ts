"use server";

import type { BotInput } from "@/lib/types";
import type { GatewayStatus } from "@/lib/gateway";
import { redirect } from "next/navigation";
import { isAdmin, signIn } from "@/lib/admin";
import { PAT_SIM, resetPat, runPatBot, takePatOutbox } from "@/lib/bot";

/* Simulador del chat del Patronato: conversa como si fuera un número de WhatsApp de prueba. */

export async function simulate(input: BotInput) {
  if (!(await isAdmin())) throw new Error("No autorizado");
  const text = input.text?.slice(0, 500);
  const choiceId = input.choiceId?.slice(0, 80);
  return runPatBot(PAT_SIM, { text, choiceId });
}

export async function resetSimulator(withEnrollments = false) {
  if (!(await isAdmin())) throw new Error("No autorizado");
  await resetPat(PAT_SIM, withEnrollments === true);
}

export async function pullOutbox() {
  if (!(await isAdmin())) throw new Error("No autorizado");
  return takePatOutbox(PAT_SIM);
}

/** Estado del WhatsApp vinculado por QR. El QR solo se entrega a quien puede vincular la cuenta. */
export async function gatewayInfo() {
  const { gatewayStatus, gatewayEnabled } = await import("@/lib/gateway");
  const canLink = await isAdmin();
  const s: GatewayStatus = canLink ? await gatewayStatus() : { status: "apagado", me: null, qr: null };
  const appUrl = process.env.APP_URL ?? "http://localhost:3100";
  return { ...s, qr: canLink ? s.qr : null, canLink, configured: gatewayEnabled(), appUrl: canLink ? appUrl : "" };
}

/** Le manda a la alumna, por WhatsApp, el link para dejar su opinión en Google (una sola vez) */
export async function askReview(id: string) {
  const { db } = await import("@/db");
  const { patEnrollments } = await import("@/db/schema");
  const { eq } = await import("drizzle-orm");
  const { pushPat, reviewAsk } = await import("@/lib/bot");
  const { revalidatePath } = await import("next/cache");

  const row = await db.query.patEnrollments.findFirst({ where: eq(patEnrollments.id, id.slice(0, 64)) });
  if (!row) return { ok: false, error: "No existe esa inscripción" };
  if (row.status !== "confirmada") return { ok: false, error: "Primero aprueba el pago" };
  // Fuera del simulador, solo quien administra puede escribirle a una alumna real
  if (`51${row.phone}` !== PAT_SIM && !(await isAdmin())) return { ok: false, error: "Solo el administrador puede pedir reseñas" };
  if (row.reviewAskedAt) return { ok: false, error: "Ya se le pidió" };

  await pushPat(`51${row.phone}`, [reviewAsk(row.name)]);
  await db.update(patEnrollments).set({ reviewAskedAt: new Date() }).where(eq(patEnrollments.id, row.id));
  revalidatePath("/");
  return { ok: true };
}

/** Aprobar solo después de comprobar el movimiento real en Yape o el pago en caja. */
export async function approveEnrollment(id: string) {
  if (!(await isAdmin())) return { ok: false, error: "Solo el administrador puede aprobar pagos" };
  const { db } = await import("@/db");
  const { patEnrollments } = await import("@/db/schema");
  const { and, eq } = await import("drizzle-orm");
  const { pushPat } = await import("@/lib/bot");
  const { sendEnrollmentMail } = await import("@/lib/enrollment-mail");
  const { tallerById } = await import("@/lib/info");
  const { revalidatePath } = await import("next/cache");

  const row = await db.query.patEnrollments.findFirst({ where: eq(patEnrollments.id, id.slice(0, 64)) });
  if (!row || row.status === "cancelada") return { ok: false, error: "No existe una preinscripción activa" };
  if (row.status === "confirmada") return { ok: false, error: "Ya estaba aprobada" };
  const updated = await db.update(patEnrollments).set({ status: "confirmada" }).where(and(eq(patEnrollments.id, row.id), eq(patEnrollments.status, "pre")));
  if (!updated.rowsAffected) return { ok: false, error: "El estado cambió. Actualiza el panel" };
  revalidatePath("/");

  const taller = tallerById(row.tallerId);
  const [notified, emailNotified] = await Promise.all([
    pushPat(`51${row.phone}`, [{ kind: "text", body: `✅ *¡Inscripción aprobada, ${row.name.split(/\s+/)[0]}!*\n\nVerificamos tu pago para *${taller?.name ?? "tu taller"}*. Tu código es *${row.code}*. ¡Te esperamos! 💛` }]).catch((error) => {
      console.error("[inscripción] aprobada, pero no se pudo avisar por WhatsApp", error);
      return false;
    }),
    sendEnrollmentMail(row.id, "approved"),
  ]);
  return { ok: true, notified, emailNotified };
}

/** Reintento manual si el correo no salió; el panel solo lo ofrece mientras figure pendiente. */
export async function retryEnrollmentEmail(id: string) {
  if (!(await isAdmin())) return { ok: false, error: "Solo el administrador puede enviar avisos" };
  const { db } = await import("@/db");
  const { patEnrollments } = await import("@/db/schema");
  const { eq } = await import("drizzle-orm");
  const { enrollmentMailConfigured, sendEnrollmentMail } = await import("@/lib/enrollment-mail");
  const { revalidatePath } = await import("next/cache");
  const row = await db.query.patEnrollments.findFirst({ where: eq(patEnrollments.id, id.slice(0, 64)) });
  if (!row?.email || row.status === "cancelada") return { ok: false, error: "No hay un correo activo" };
  if (!enrollmentMailConfigured()) return { ok: false, error: "Configura MAIL_APP_PASSWORD en Coolify" };
  const stage = row.status === "confirmada" ? "approved" : "pre";
  if (await sendEnrollmentMail(row.id, stage)) {
    revalidatePath("/");
    return { ok: true };
  }
  return { ok: false, error: "No se pudo enviar. Revisa los logs del servidor" };
}

/** Apaga o prende el bot en TODOS los chats. */
export async function setGlobalPause(paused: boolean) {
  if (!(await isAdmin())) return { ok: false, error: "No autorizado" };
  const { setBotPaused } = await import("@/lib/bot");
  const { revalidatePath } = await import("next/cache");
  await setBotPaused(paused === true);
  revalidatePath("/");
  return { ok: true };
}

/** Apaga o prende el bot en un chat. Acepta 9 dígitos (se asume Perú) o el número internacional. */
export async function setChatPause(phone: string, off: boolean) {
  if (!(await isAdmin())) return { ok: false, error: "No autorizado" };
  const digits = String(phone ?? "").replace(/\D/g, "");
  const wa = digits.length === 9 ? `51${digits}` : digits;
  if (wa.length < 10 || wa.length > 15) return { ok: false, error: "Número inválido (usa 9 dígitos, ej. 987654321)" };
  const { setChatBotOff } = await import("@/lib/bot");
  const { revalidatePath } = await import("next/cache");
  await setChatBotOff(wa, off === true);
  revalidatePath("/");
  return { ok: true };
}

/** Cancela una preinscripción (no pagó o se dio de baja). No avisa a la alumna. */
export async function cancelEnrollment(id: string) {
  if (!(await isAdmin())) return { ok: false, error: "No autorizado" };
  const { db } = await import("@/db");
  const { patEnrollments } = await import("@/db/schema");
  const { and, eq } = await import("drizzle-orm");
  const { revalidatePath } = await import("next/cache");
  const r = await db.update(patEnrollments).set({ status: "cancelada" }).where(and(eq(patEnrollments.id, String(id).slice(0, 64)), eq(patEnrollments.status, "pre")));
  if (!r.rowsAffected) return { ok: false, error: "Solo se cancelan preinscripciones pendientes" };
  revalidatePath("/");
  return { ok: true };
}

/** Entrada al panel con la clave de ADMIN_PASSWORD */
export async function login(_: { error: string }, form: FormData): Promise<{ error: string }> {
  const ok = await signIn(String(form.get("password") ?? "").slice(0, 200));
  if (!ok) return { error: "Clave incorrecta" };
  redirect("/");
}
