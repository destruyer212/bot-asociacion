import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { BotReply } from "./types";

/* Envío por la API oficial de WhatsApp (Meta Cloud API). */

const GRAPH = "https://graph.facebook.com/v21.0";

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function payload(to: string, r: BotReply) {
  const base = { messaging_product: "whatsapp", recipient_type: "individual", to };
  if (r.kind === "image") return { ...base, type: "image", image: { link: r.url, ...(r.body ? { caption: cut(r.body, 1024) } : {}) } };
  if (r.kind === "text") return { ...base, type: "text", text: { body: cut(r.body, 4096), preview_url: true } };
  if (r.kind === "cta")
    return {
      ...base,
      type: "interactive",
      interactive: {
        type: "cta_url",
        body: { text: cut(r.body, 1024) },
        ...(r.footer ? { footer: { text: cut(r.footer, 60) } } : {}),
        action: { name: "cta_url", parameters: { display_text: cut(r.button, 20), url: r.url } },
      },
    };
  if (r.kind === "buttons")
    return {
      ...base,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: cut(r.body, 1024) },
        action: { buttons: r.buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: cut(b.title, 20) } })) },
      },
    };
  return {
    ...base,
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: cut(r.body, 1024) },
      action: {
        button: cut(r.button, 20),
        sections: [{ title: "Opciones", rows: r.rows.slice(0, 10).map((x) => ({ id: x.id, title: cut(x.title, 24), ...(x.description ? { description: cut(x.description, 72) } : {}) })) }],
      },
    },
  };
}

/** Envía por la API oficial de WhatsApp Business. En orden, uno por uno. */
export async function sendVia(phoneNumberId: string | null | undefined, token: string, to: string, replies: BotReply[]) {
  if (!phoneNumberId || !token) return false;
  let delivered = true;
  for (const r of replies) {
    const res = await fetch(`${GRAPH}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload(to, r)),
    });
    if (!res.ok) {
      delivered = false;
      console.error("[whatsapp] envío falló", res.status, await res.text().catch(() => ""));
    }
  }
  return delivered;
}

/** Verifica que el webhook venga de Meta (cabecera X-Hub-Signature-256). */
export function validSignature(raw: string, header: string | null) {
  const secret = process.env.WA_APP_SECRET;
  if (!secret) return process.env.NODE_ENV !== "production"; // en producción es obligatorio
  if (!header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(raw).digest("hex"));
  const got = Buffer.from(header.slice(7));
  return expected.length === got.length && timingSafeEqual(expected, got);
}
