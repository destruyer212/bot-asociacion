import "server-only";
import { timingSafeEqual } from "node:crypto";
import type { BotReply } from "./types";

/* Comunicación con el conector de Baileys (scripts/wa-gateway.ts). */

const URL_ = () => (process.env.WA_GATEWAY_URL ?? "").replace(/\/$/, "");
const SECRET = () => process.env.WA_GATEWAY_SECRET ?? "";

export const gatewayEnabled = () => Boolean(URL_() && SECRET().length >= 16);

/** ¿La petición viene del conector? */
export function fromGateway(req: Request) {
  const want = Buffer.from(SECRET());
  const got = Buffer.from(req.headers.get("x-gateway-key") ?? "");
  return want.length >= 16 && got.length === want.length && timingSafeEqual(got, want);
}

export type GatewayStatus = {
  status: "iniciando" | "qr" | "conectado" | "desconectado" | "apagado";
  me: string | null;
  qr: string | null;
  startedAt?: number;
  metrics?: { received: number; sent: number; groupsIgnored: number; errors: number };
  activity?: { at: string; kind: "received" | "sent" | "group" | "error" | "connection"; detail: string }[];
};

export async function gatewayStatus(): Promise<GatewayStatus> {
  if (!gatewayEnabled()) return { status: "apagado", me: null, qr: null };
  try {
    const res = await fetch(`${URL_()}/status`, { headers: { "x-gateway-key": SECRET() }, cache: "no-store", signal: AbortSignal.timeout(2500) });
    if (!res.ok) return { status: "apagado", me: null, qr: null };
    return (await res.json()) as GatewayStatus;
  } catch {
    return { status: "apagado", me: null, qr: null };
  }
}

/** Manda mensajes a un chat por el WhatsApp vinculado. Devuelve false si el conector no está. */
export async function gatewaySend(to: string, replies: BotReply[]) {
  if (!gatewayEnabled()) return false;
  try {
    const res = await fetch(`${URL_()}/send`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-gateway-key": SECRET() },
      body: JSON.stringify({ to, replies }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
