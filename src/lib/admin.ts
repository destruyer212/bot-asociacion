import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/* Acceso al panel (inscripciones, QR del WhatsApp, pedir reseñas).
   Una sola clave: ADMIN_PASSWORD. En tu PC (desarrollo) el panel queda abierto. */

const COOKIE = "pat_admin";
const MAX_AGE = 30 * 24 * 3600; // 30 días

const sign = () =>
  createHmac("sha256", process.env.SESSION_SECRET ?? "")
    .update(`pat-admin:${process.env.ADMIN_PASSWORD ?? ""}`)
    .digest("base64url");

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** ¿Quien está mirando puede ver el panel? */
export async function isAdmin() {
  if (process.env.NODE_ENV !== "production") return true;
  if (!process.env.ADMIN_PASSWORD || (process.env.SESSION_SECRET ?? "").length < 16) return false;
  const got = (await cookies()).get(COOKIE)?.value ?? "";
  return same(got, sign());
}

/** Revisa la clave y deja la sesión abierta 30 días */
export async function signIn(password: string) {
  const real = process.env.ADMIN_PASSWORD ?? "";
  if (!real || (process.env.SESSION_SECRET ?? "").length < 16 || !same(password, real)) return false;
  (await cookies()).set(COOKIE, sign(), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: MAX_AGE });
  return true;
}
