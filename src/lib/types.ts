/* Lo que el bot puede responder y lo que recibe. */

export type BotReply =
  | { kind: "text"; body: string }
  | { kind: "buttons"; body: string; buttons: { id: string; title: string }[] }
  | { kind: "list"; body: string; button: string; rows: { id: string; title: string; description?: string }[] }
  /** Botón que abre un link (en Baileys sale como texto con el link) */
  | { kind: "cta"; body: string; button: string; url: string; footer?: string }
  /** Foto con texto (body = pie de foto). url absoluta y pública. */
  | { kind: "image"; url: string; body: string };

/** ad = título del anuncio de Facebook/Instagram desde el que escribió (si vino de uno) */
export type BotInput = { text?: string; choiceId?: string; ad?: string };
