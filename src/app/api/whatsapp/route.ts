import { after } from "next/server";
import { runPatBot, waConfig } from "@/lib/bot";
import type { BotInput } from "@/lib/types";
import { sendVia, validSignature } from "@/lib/wa-cloud";

/* Webhook de la API oficial de WhatsApp (Meta), por si algún día se usa en vez del QR.
   Con el conector de Baileys (pnpm wa) no hace falta. */

// Verificación inicial que hace Meta al registrar el webhook
export async function GET(req: Request) {
  const u = new URL(req.url);
  const ok = u.searchParams.get("hub.mode") === "subscribe" && !!process.env.WA_VERIFY_TOKEN && u.searchParams.get("hub.verify_token") === process.env.WA_VERIFY_TOKEN;
  return ok ? new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 }) : new Response("Forbidden", { status: 403 });
}

type Msg = { from: string; type: string; text?: { body: string }; interactive?: { button_reply?: { id: string }; list_reply?: { id: string } }; button?: { text: string } };
type Change = { value?: { metadata?: { phone_number_id?: string }; messages?: Msg[] } };

export async function POST(req: Request) {
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get("x-hub-signature-256"))) return new Response("Bad signature", { status: 401 });
  let body: { entry?: { changes?: Change[] }[] };
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const wa = waConfig();
  // Meta exige responder rápido: se procesa después de contestar 200
  after(async () => {
    for (const entry of body.entry ?? [])
      for (const change of entry.changes ?? []) {
        if (!wa.phoneId || change.value?.metadata?.phone_number_id !== wa.phoneId) continue;
        for (const m of change.value?.messages ?? []) {
          const input: BotInput =
            m.type === "interactive"
              ? { choiceId: m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id }
              : m.type === "image" || m.type === "document"
                ? { choiceId: "media:image" }
                : { text: m.text?.body ?? m.button?.text ?? "" };
          try {
            await sendVia(wa.phoneId, wa.token, m.from, await runPatBot(m.from, input));
          } catch (e) {
            console.error("[whatsapp] error del bot", e);
          }
        }
      }
  });
  return new Response("OK", { status: 200 });
}
