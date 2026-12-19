import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/* Link de inscripción que manda el bot de WhatsApp.
   Lleva el número de la persona firmado: la página sabe quién es sin pedirle
   datos, y nadie puede inscribirse a nombre de otro número cambiando la URL. */

const TTL = 48 * 3600_000;

function sig(key: string, wa: string, exp: string) {
  return createHmac("sha256", process.env.SESSION_SECRET ?? "")
    .update(`wa-book:${key}:${wa}:${exp}`)
    .digest("base64url")
    .slice(0, 20);
}

/** wa = número internacional como llega de Meta (51987654321). */
export function bookingToken(key: string, wa: string, now = Date.now()) {
  const digits = wa.replace(/\D/g, "");
  const exp = Math.floor((now + TTL) / 1000).toString(36);
  return `${digits}.${exp}.${sig(key, digits, exp)}`;
}

/** Devuelve el número internacional si el token es válido y no venció. */
export function verifyBookingToken(key: string, token: string | undefined, now = Date.now()): string | null {
  if (!token) return null;
  const [wa, exp, s] = token.split(".");
  if (!wa || !exp || !s || !/^\d{8,15}$/.test(wa)) return null;
  if (parseInt(exp, 36) * 1000 < now) return null;
  const a = Buffer.from(sig(key, wa, exp));
  const b = Buffer.from(s);
  return a.length === b.length && timingSafeEqual(a, b) ? wa : null;
}
