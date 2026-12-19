import type { BotReply } from "./types";

/* ─────────────────────────────────────────────────────────────
   WhatsApp "normal" (Baileys / WhatsApp Web) no muestra botones ni listas:
   eso es solo de la API oficial. Aquí se convierten a texto con opciones
   numeradas ("responde 1, 2, 3…") y el botón de link pasa a ser un enlace.
   Lo usan el conector (scripts/wa-gateway.ts) y el simulador en modo texto.
   ───────────────────────────────────────────────────────────── */

export type TextOut = { kind: "text"; body: string } | { kind: "image"; url: string; body: string };
export type Options = { ids: string[]; titles: string[] };

const NUM = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];

/** Quita emojis y símbolos para comparar lo que escribió la persona con el texto de una opción */
const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

/** Convierte las respuestas del bot a mensajes de texto. Devuelve también las opciones numeradas vigentes. */
export function renderAsText(replies: BotReply[]): { out: TextOut[]; options: Options | null } {
  const out: TextOut[] = [];
  let options: Options | null = null;
  for (const r of replies) {
    if (r.kind === "text") out.push({ kind: "text", body: r.body });
    else if (r.kind === "image") out.push({ kind: "image", url: r.url, body: r.body });
    else if (r.kind === "cta") out.push({ kind: "text", body: `${r.body}\n\n👉 *${r.button}:*\n${r.url}${r.footer ? `\n\n_${r.footer}_` : ""}` });
    else {
      const items = r.kind === "buttons" ? r.buttons.map((b) => ({ id: b.id, title: b.title, desc: "" })) : r.rows.map((x) => ({ id: x.id, title: x.title, desc: x.description ?? "" }));
      // Solo el título: en texto plano las descripciones alargan demasiado el mensaje
      const lines = items.map((it, i) => `${NUM[i] ?? `${i + 1}.`} ${it.title}`);
      out.push({ kind: "text", body: `${r.body}\n\n${lines.join("\n")}\n\n_Responde con el número de tu opción_` });
      options = { ids: items.map((x) => x.id), titles: items.map((x) => plain(x.title)) };
    }
  }
  return { out, options };
}

/** "2" → id de la opción 2 · "Sí, asistiré" → id de esa opción · si no, null */
export function pickOption(text: string, options: Options | null | undefined): string | null {
  if (!options) return null;
  const m = text.trim().match(/^(\d{1,2})[.)]?$/);
  if (m) return options.ids[Number(m[1]) - 1] ?? null;
  const t = plain(text);
  if (!t) return null;
  const i = options.titles.indexOf(t);
  return i >= 0 ? options.ids[i]! : null;
}
