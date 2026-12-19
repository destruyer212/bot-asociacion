import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import nodemailer from "nodemailer";
import { db } from "@/db";
import { patEnrollments } from "@/db/schema";
import { fmtStart, money, ORG, tallerById } from "./info";

export type MailStage = "pre" | "approved";

export function enrollmentMailConfigured() {
  return !!process.env.MAIL_USER && !!process.env.MAIL_APP_PASSWORD;
}

/** Envía una sola vez por etapa; los registros anteriores sin correo quedan intactos. */
export async function sendEnrollmentMail(id: string, stage: MailStage): Promise<boolean> {
  const row = await db.query.patEnrollments.findFirst({ where: eq(patEnrollments.id, id) });
  if (!row?.email || row.phone === "900000001") return false; // no enviar desde el simulador
  if (stage === "pre" && (row.status !== "pre" || row.preEmailSentAt)) return false;
  if (stage === "approved" && (row.status !== "confirmada" || row.approvalEmailSentAt)) return false;
  if (!enrollmentMailConfigured()) return false;

  const taller = tallerById(row.tallerId);
  const first = row.name.split(/\s+/)[0];
  const subject = stage === "pre" ? `Preinscripción recibida · ${ORG.name}` : `Inscripción aprobada · ${ORG.name}`;
  const text = stage === "pre"
    ? `Hola, ${first}:\n\nGracias por preinscribirte en ${ORG.name}.\n\nTaller: ${taller?.name ?? row.tallerId}\nNivel: ${row.level}\nCódigo: ${row.code}\n\nTu pago será verificado. Por ahora tu estado es PREINSCRITA; la captura por sí sola no confirma el pago. Yapea tu primer mes (${money(ORG.price)}) al ${ORG.yape}, a nombre de ${ORG.yapeName}, y envía la captura con tu código al WhatsApp ${ORG.phone}. También puedes pagar en el local.\n\nCuando verifiquemos el ingreso, te avisaremos que ya estás inscrita.\n\n${ORG.name}`
    : `Hola, ${first}:\n\n¡Gracias por inscribirte en ${ORG.name}! Ya verificamos tu pago y tu estado es INSCRITA.\n\nTaller: ${taller?.name ?? row.tallerId}\nNivel: ${row.level}\nCódigo: ${row.code}${taller ? `\nInicio: ${fmtStart(taller.start)}` : ""}\nDirección: ${ORG.address}\n\nGuarda este correo y tu código. ¡Te esperamos!\n\n${ORG.name}`;

  try {
    const mailer = nodemailer.createTransport({
      host: "smtp.gmail.com", port: 465, secure: true,
      auth: { user: process.env.MAIL_USER!, pass: process.env.MAIL_APP_PASSWORD! },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    });
    await mailer.sendMail({
      from: { name: ORG.name, address: process.env.MAIL_USER! },
      to: row.email,
      subject,
      text,
    });
    const field = stage === "pre" ? patEnrollments.preEmailSentAt : patEnrollments.approvalEmailSentAt;
    await db.update(patEnrollments)
      .set(stage === "pre" ? { preEmailSentAt: new Date() } : { approvalEmailSentAt: new Date() })
      .where(and(eq(patEnrollments.id, id), eq(patEnrollments.email, row.email), isNull(field)));
    return true;
  } catch (error) {
    console.error(`[correo] No se pudo enviar aviso ${stage} para ${row.code}`, error);
    return false;
  }
}
