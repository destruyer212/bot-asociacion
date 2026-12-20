import { runPatBot } from "@/lib/bot";
import { fromGateway } from "@/lib/gateway";

/* El conector de Baileys (scripts/wa-gateway.ts) manda aquí cada mensaje
   que llega al WhatsApp del Patronato y recibe qué responder. */

export async function POST(req: Request) {
  if (!fromGateway(req)) return Response.json({ error: "no autorizado" }, { status: 401 });
  let body: { from?: unknown; text?: unknown; choiceId?: unknown; ad?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const from = String(body.from ?? "").replace(/\D/g, "");
  if (from.length < 8 || from.length > 20) return Response.json({ error: "número inválido" }, { status: 400 });
  const replies = await runPatBot(from, {
    text: typeof body.text === "string" ? body.text.slice(0, 1000) : undefined,
    choiceId: typeof body.choiceId === "string" ? body.choiceId.slice(0, 80) : undefined,
    ad: typeof body.ad === "string" ? body.ad.slice(0, 300) : undefined,
  });
  return Response.json({ replies });
}
