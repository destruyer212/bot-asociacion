/* ─────────────────────────────────────────────────────────────
   Conector de WhatsApp con Baileys (sin API de Facebook).

   Se vincula a un WhatsApp normal o Business como "dispositivo vinculado"
   (igual que WhatsApp Web): escaneas un QR una vez y queda conectado.
   Recibe los mensajes, se los pasa al bot de la app (/api/inbound)
   y envía las respuestas como texto, con opciones numeradas.

   Uso:   pnpm wa         → abre http://localhost:4010 para ver el QR
   Variables (.env.local):
     WA_GATEWAY_SECRET  clave compartida con la app (obligatoria)
     WA_GATEWAY_PORT    puerto del conector (4010)
     WA_GATEWAY_HOST    127.0.0.1 = solo esta PC (recomendado)
     APP_URL            dónde corre la app (http://localhost:3100)
   ───────────────────────────────────────────────────────────── */

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdirSync, rmSync } from "node:fs";
import { timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  isJidBroadcast,
  isJidGroup,
  isJidNewsletter,
  isLidUser,
  isPnUser,
  jidNormalizedUser,
  normalizeMessageContent,
  useSqliteAuthState as openAuthState,
  type WAMessage,
  type WASocket,
} from "baileys";
import { pickOption, renderAsText, type Options } from "../src/lib/wa-text";
import type { BotReply } from "../src/lib/types";

const SECRET = process.env.WA_GATEWAY_SECRET ?? "";
const PORT = Number(process.env.WA_GATEWAY_PORT ?? 4010);
const HOST = process.env.WA_GATEWAY_HOST ?? "127.0.0.1";
const APP = (process.env.APP_URL ?? "http://localhost:3100").replace(/\/$/, "");
const AUTH_DB = "data/wa-patronato-auth.db";

if (SECRET.length < 16) {
  console.error("✗ Falta WA_GATEWAY_SECRET (mínimo 16 caracteres) en .env.local");
  process.exit(1);
}

/* ───────── estado ───────── */

type Status = "iniciando" | "qr" | "conectado" | "desconectado";
let status: Status = "iniciando";
let qrDataUrl: string | null = null;
let me: string | null = null;
let sock: WASocket | null = null;
const startedAt = Date.now();
const metrics = { received: 0, sent: 0, groupsIgnored: 0, errors: 0 };
const activity: { at: string; kind: "received" | "sent" | "group" | "error" | "connection"; detail: string }[] = [];
function record(kind: (typeof activity)[number]["kind"], detail: string) {
  activity.unshift({ at: new Date().toISOString(), kind, detail });
  if (activity.length > 30) activity.length = 30;
}
const safePhone = (phone: string) => `••• ${phone.slice(-4)}`;

/** Por chat: opciones numeradas vigentes y el JID real al que responder (puede ser @lid) */
const chats = new Map<string, { options: Options | null; jid: string }>();
/** Mensajes que mandó el bot (para distinguirlos de los que escribe una persona desde el celular) */
const sentByBot = new Set<string>();
/** Mientras el bot escribe en un chat, los mensajes "propios" de ese chat son del bot */
const botBusyUntil = new Map<string, number>();
/** Mensajes recibidos que aún no se marcan como leídos (se marcan cuando el bot contesta) */
const unread = new Map<string, WAMessage["key"][]>();
/** Mensajes de texto seguidos ("hola" "buenas" "info"): se juntan y se responde una sola vez */
const pending = new Map<string, { texts: string[]; timer: NodeJS.Timeout; firstAt: number; ad?: string }>();
const QUIET_MS = 3500; // espera a que deje de escribir
const MAX_WAIT_MS = 9000; // pero nunca más que esto
/** Mensajes ya procesados (WhatsApp a veces los entrega dos veces) */
const seen = new Set<string>();
const remember = (set: Set<string>, id: string) => {
  set.add(id);
  if (set.size > 2000) set.delete(set.values().next().value!);
};

type Logger = NonNullable<Parameters<typeof makeWASocket>[0]["logger"]>;
const quiet: Logger = {
  level: "warn",
  child: () => quiet,
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error: (o: unknown, m?: string) => console.error("[baileys]", m ?? "", o instanceof Error ? o.message : ""),
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (...a: unknown[]) => console.log(new Date().toLocaleTimeString("es-PE"), ...a);
let reconnectTimer: NodeJS.Timeout | null = null;
let connectTimeout: NodeJS.Timeout | null = null;
let reconnectAttempts = 0;
let connecting = false;

function scheduleReconnect(reason: string, immediate = false) {
  if (reconnectTimer) return;
  const delay = immediate ? 1500 : Math.min(30_000, 3000 * 2 ** Math.min(reconnectAttempts++, 6));
  status = "desconectado";
  log(`↻ ${reason}. Reintento en ${Math.ceil(delay / 1000)} s`);
  record("connection", `${reason}; reintento en ${Math.ceil(delay / 1000)} s`);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void connect();
  }, delay);
}

/* ───────── WhatsApp ───────── */

async function connect() {
  if (connecting || (sock && status === "conectado")) return;
  connecting = true;
  status = "iniciando";
  qrDataUrl = null;
  let state: Awaited<ReturnType<typeof openAuthState>>;
  let s: WASocket;
  try {
    mkdirSync("data", { recursive: true });
    state = await openAuthState({ dbPath: AUTH_DB, driver: "node:sqlite" });
    s = makeWASocket({
      auth: state.state,
      logger: quiet,
      browser: Browsers.windows("Patronato Bot"),
      markOnlineOnConnect: false, // así el celular sigue recibiendo notificaciones
      syncFullHistory: false,
    });
  } catch (e) {
    connecting = false;
    metrics.errors++;
    const reason = e instanceof Error ? e.message : "Error al iniciar WhatsApp";
    record("error", reason.slice(0, 120));
    scheduleReconnect(`No se pudo iniciar WhatsApp: ${reason}`);
    return;
  }
  sock = s;
  connecting = false;
  s.ev.on("creds.update", state.saveCreds);
  connectTimeout = setTimeout(() => {
    if (sock === s && status === "iniciando") {
      log("⚠️ WhatsApp no terminó de conectar en 90 s");
      void s.end(new Error("Tiempo de conexión agotado")).finally(() => {
        if (sock === s) {
          sock = null;
          scheduleReconnect("Tiempo de conexión agotado");
        }
      }).catch((e) => log("✗ Error al cerrar conexión agotada:", e instanceof Error ? e.message : e));
    }
  }, 90_000);

  s.ev.on("connection.update", async (u) => {
    if (sock !== s) return;
    if (u.qr) {
      status = "qr";
      if (connectTimeout) clearTimeout(connectTimeout);
      connectTimeout = null;
      try {
        qrDataUrl = await QRCode.toDataURL(u.qr, { margin: 1, width: 320 });
        console.log(await QRCode.toString(u.qr, { type: "terminal", small: true }));
        log(`📱 Escanea el QR: WhatsApp → Dispositivos vinculados → Vincular un dispositivo  (o abre http://localhost:${PORT})`);
      } catch (e) {
        metrics.errors++;
        log("✗ No se pudo mostrar el QR:", e instanceof Error ? e.message : e);
      }
    }
    if (u.connection === "open") {
      if (connectTimeout) clearTimeout(connectTimeout);
      connectTimeout = null;
      status = "conectado";
      reconnectAttempts = 0;
      qrDataUrl = null;
      me = jidNormalizedUser(s.user?.id);
      log(`✅ Conectado como +${me.split("@")[0]}`);
      record("connection", "WhatsApp conectado");
    }
    if (u.connection === "close") {
      if (connectTimeout) clearTimeout(connectTimeout);
      connectTimeout = null;
      const code = (u.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
      const wasQr = status === "qr";
      status = "desconectado";
      me = null;
      sock = null;
      record("connection", `Conexión interrumpida (${code ?? "sin código"})`);
      if (code === DisconnectReason.loggedOut) {
        log("⚠️ Se cerró la sesión desde el celular. Genero un QR nuevo…");
        try {
          rmSync(AUTH_DB, { force: true });
        } catch {}
        scheduleReconnect("Sesión cerrada; se necesita escanear un QR nuevo", true);
      } else if (code === DisconnectReason.restartRequired) {
        // 515: pasa justo después de escanear el QR. WhatsApp pide reconectar YA con la sesión nueva;
        // si se espera (antes hasta 120 s) la vinculación parece colgada en "Conectando…".
        reconnectAttempts = 0;
        log("🔗 QR escaneado; WhatsApp pide reiniciar la conexión");
        scheduleReconnect("QR escaneado, terminando de vincular", true);
      } else if (wasQr && code === DisconnectReason.timedOut) {
        // 408 mientras se mostraba el QR: nadie lo escaneó a tiempo. Se genera otro enseguida
        // para que el QR esté siempre visible en el panel.
        reconnectAttempts = 0;
        scheduleReconnect("El QR venció sin escanearse; genero uno nuevo", true);
      } else if (code === DisconnectReason.connectionReplaced) {
        log("⚠️ Otra instancia abrió esta sesión. No compito con ella; apágala para recuperar producción.");
        record("error", "Otra instancia de WhatsApp reemplazó la sesión de producción");
      } else {
        scheduleReconnect(`Conexión perdida (${code ?? "sin código"})`);
      }
    }
  });

  s.ev.on("messages.upsert", async ({ messages, type }) => {
    if (sock !== s) return;
    if (type === "notify") log(`📨 WhatsApp entregó ${messages.length} mensaje(s) nuevos`);
    for (const m of messages) {
      try {
        await handle(s, m, type);
      } catch (e) {
        metrics.errors++;
        record("error", e instanceof Error ? e.message.slice(0, 120) : "Error al procesar un mensaje");
        log("✗ Error procesando un mensaje:", e instanceof Error ? e.message : e);
      }
    }
  });
}

/** Número internacional (51987654321) de quien escribe. Si WhatsApp solo da el LID, se usa ese. */
async function senderOf(s: WASocket, m: WAMessage): Promise<{ key: string; jid: string } | null> {
  const jid = m.key.remoteJid;
  if (!jid || isJidGroup(jid) || isJidBroadcast(jid) || isJidNewsletter(jid)) return null;
  const alt = m.key.remoteJidAlt;
  if (isPnUser(jid)) return { key: jid.split("@")[0]!, jid };
  if (alt && isPnUser(alt)) return { key: alt.split("@")[0]!.split(":")[0]!, jid };
  if (isLidUser(jid)) {
    const pn = await s.signalRepository.lidMapping.getPNForLID(jid).catch(() => null);
    if (pn) return { key: pn.split("@")[0]!.split(":")[0]!, jid };
    return { key: jid.split("@")[0]!.split(":")[0]!, jid };
  }
  return null;
}

async function handle(s: WASocket, m: WAMessage, type: string) {
  const id = m.key.id;
  if (!id || seen.has(id)) return;
  remember(seen, id);
  // Los grupos nunca pasan al bot ni se marcan como leídos.
  if (isJidGroup(m.key.remoteJid ?? "")) {
    if (type === "notify" && !m.key.fromMe) {
      metrics.groupsIgnored++;
      record("group", "Mensaje de grupo ignorado");
    }
    return;
  }
  const who = await senderOf(s, m);
  if (!who) return;
  chats.set(who.key, { options: chats.get(who.key)?.options ?? null, jid: who.jid });

  if (type !== "notify") return; // historial o sincronización, no mensajes nuevos

  // Lo escribió una persona del equipo desde el celular → el bot se hace a un lado 2 horas
  if (m.key.fromMe) {
    const botWriting = (botBusyUntil.get(who.key) ?? 0) > Date.now();
    if (!sentByBot.has(id) && !botWriting) {
      log(`👤 Alguien del equipo respondió a +${who.key}: el bot se pausa 2 horas en ese chat`);
      await ask(who.key, { choiceId: "human:takeover" });
    }
    return;
  }
  const c = normalizeMessageContent(m.message);
  if (!c || c.protocolMessage || c.reactionMessage) return;
  const text = c.conversation ?? c.extendedTextMessage?.text ?? c.imageMessage?.caption ?? c.buttonsResponseMessage?.selectedDisplayText ?? "";
  const media = c.imageMessage ? "media:image" : c.audioMessage ? "media:audio" : c.documentMessage || c.videoMessage ? "media:attachment" : null;

  // Llegó desde un anuncio de Facebook/Instagram («Enviar mensaje»): WhatsApp adjunta el título del anuncio
  const adInfo = (c.extendedTextMessage?.contextInfo ?? c.imageMessage?.contextInfo ?? c.videoMessage?.contextInfo)?.externalAdReply;
  const ad = adInfo ? [adInfo.title, adInfo.body].filter(Boolean).join(" · ").slice(0, 300) : "";

  const choiceId = media ?? pickOption(text, chats.get(who.key)?.options);
  log(`← +${who.key}: ${media ? `[${media.slice(6)}]` : text.slice(0, 80)}${ad ? `  (anuncio: ${ad.slice(0, 60)})` : ""}`);
  metrics.received++;
  record("received", `Mensaje privado de ${safePhone(who.key)}`);
  // Se marca como leído solo si el bot contesta: con el bot en pausa queda sin leer para el equipo
  unread.set(who.key, [...(unread.get(who.key) ?? []), m.key].slice(-50));

  // Eligió una opción o mandó un adjunto: se responde ya (y se descarta lo que estaba esperando)
  if (choiceId) {
    const p = pending.get(who.key);
    if (p) clearTimeout(p.timer);
    pending.delete(who.key);
    return deliver(who.key, await ask(who.key, { choiceId, ...(media && text.trim() ? { text: text.trim() } : {}), ...(ad ? { ad } : {}) }));
  }
  if (!text.trim() && !ad) return;

  // Texto: se espera un momento por si manda más mensajes seguidos
  const p = pending.get(who.key) ?? { texts: [], timer: setTimeout(() => {}, 0), firstAt: Date.now() };
  clearTimeout(p.timer);
  if (text.trim()) p.texts.push(text.trim());
  if (ad) p.ad = ad;
  const wait = Math.max(0, Math.min(QUIET_MS, p.firstAt + MAX_WAIT_MS - Date.now()));
  p.timer = setTimeout(() => {
    pending.delete(who.key);
    const joined = p.texts.join("\n");
    void ask(who.key, { text: joined, ...(p.ad ? { ad: p.ad } : {}) })
      .then((replies) => deliver(who.key, replies))
      .catch((e) => {
        metrics.errors++;
        record("error", e instanceof Error ? e.message.slice(0, 120) : "Error al responder");
        log("✗ Error respondiendo:", e instanceof Error ? e.message : e);
      });
  }, wait);
  pending.set(who.key, p);
}

/** Le pregunta al bot de la app qué responder */
async function ask(from: string, input: { text?: string; choiceId?: string; ad?: string }): Promise<BotReply[]> {
  const res = await fetch(`${APP}/api/inbound`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-gateway-key": SECRET },
    body: JSON.stringify({ from, ...input }),
  });
  if (!res.ok) throw new Error(`la app respondió ${res.status}`);
  return ((await res.json()) as { replies: BotReply[] }).replies;
}

/** Envía las respuestas como texto, con "escribiendo…" y pausas humanas entre mensajes */
async function deliver(key: string, replies: BotReply[]) {
  const s = sock;
  if (!s || status !== "conectado" || !replies.length) return;
  const keys = unread.get(key);
  unread.delete(key);
  if (keys?.length) await s.readMessages(keys).catch(() => {});
  const chat = chats.get(key) ?? { options: null, jid: `${key}@s.whatsapp.net` };
  const { out, options } = renderAsText(replies);
  botBusyUntil.set(key, Date.now() + 60_000);
  if (options) chat.options = options;
  chats.set(key, chat);

  for (const msg of out) {
    await s.sendPresenceUpdate("composing", chat.jid).catch(() => {});
    await sleep(Math.min(2600, 700 + msg.body.length * 6 + Math.random() * 500));
    let sent;
    if (msg.kind === "image") {
      sent = await s.sendMessage(chat.jid, { image: { url: msg.url }, caption: msg.body }).catch(() => null);
      if (!sent) sent = await s.sendMessage(chat.jid, { text: msg.body }); // si la imagen no carga, va el texto
    } else {
      sent = await s.sendMessage(chat.jid, { text: msg.body });
    }
    if (sent?.key.id) remember(sentByBot, sent.key.id);
  }
  await s.sendPresenceUpdate("paused", chat.jid).catch(() => {});
  botBusyUntil.set(key, Date.now() + 4000); // margen para los ecos de WhatsApp
  log(`→ +${key}: ${out.length} mensaje(s)`);
  metrics.sent += out.length;
  record("sent", `${out.length} respuesta(s) a ${safePhone(key)}`);
}

/* ───────── HTTP: QR, estado y envíos desde la app ───────── */

const okKey = (req: IncomingMessage, url: URL) => {
  const got = Buffer.from(String(req.headers["x-gateway-key"] ?? url.searchParams.get("key") ?? ""));
  const want = Buffer.from(SECRET);
  return got.length === want.length && timingSafeEqual(got, want);
};
const isLocal = (req: IncomingMessage) => ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "");

function json(res: ServerResponse, code: number, body: unknown) {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 200_000) throw new Error("muy grande");
  }
  return JSON.parse(raw || "{}") as Record<string, unknown>;
}

const page = () => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>WhatsApp · Patronato</title><meta http-equiv="refresh" content="4">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#03234d;color:#fff;font:16px system-ui,sans-serif}
.c{background:#fff;color:#0d1b33;border-radius:24px;padding:32px;max-width:380px;text-align:center;box-shadow:0 20px 60px #0006}
h1{font-size:20px;margin:0 0 6px}p{color:#55627a;font-size:14px;margin:6px 0}img{width:280px;height:280px;margin:16px auto;display:block}
.ok{font-size:56px}.b{display:inline-block;margin-top:10px;padding:6px 12px;border-radius:99px;background:#f6ecd5;font-weight:700;font-size:13px}</style></head>
<body><div class="c">${
  status === "conectado"
    ? `<div class="ok">✅</div><h1>WhatsApp conectado</h1><p>+${me?.split("@")[0]}</p><p>El bot del Patronato está respondiendo.</p>`
    : status === "qr" && qrDataUrl
      ? `<h1>Vincula el WhatsApp del Patronato</h1><img src="${qrDataUrl}" alt="QR"><p>En el celular: <b>WhatsApp → ⋮ → Dispositivos vinculados → Vincular un dispositivo</b> y escanea este código.</p>`
      : `<h1>Conectando…</h1><p>Espera unos segundos.</p>`
}<span class="b">${status}</span></div></body></html>`;

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  try {
    if (req.method === "GET" && url.pathname === "/") {
      if (!isLocal(req) && !okKey(req, url)) return json(res, 401, { error: "no autorizado" });
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(page());
    }
    if (!okKey(req, url)) return json(res, 401, { error: "no autorizado" });
    if (req.method === "GET" && url.pathname === "/status") return json(res, 200, { status, me: me?.split("@")[0] ?? null, qr: qrDataUrl, startedAt, metrics, activity });
    if (req.method === "POST" && url.pathname === "/send") {
      const body = await readBody(req);
      const to = String(body.to ?? "").replace(/\D/g, "");
      if (!to || !Array.isArray(body.replies)) return json(res, 400, { error: "faltan datos" });
      if (status !== "conectado") return json(res, 503, { error: "WhatsApp no está conectado" });
      void deliver(to, body.replies as BotReply[]).catch((e) => log("✗ Envío falló:", e instanceof Error ? e.message : e));
      return json(res, 202, { ok: true });
    }
    if (req.method === "POST" && url.pathname === "/logout") {
      await sock?.logout().catch(() => {});
      return json(res, 200, { ok: true });
    }
    json(res, 404, { error: "no existe" });
  } catch (e) {
    json(res, 500, { error: e instanceof Error ? e.message : "error" });
  }
}).listen(PORT, HOST, () => log(`🔌 Conector de WhatsApp en http://localhost:${PORT}  ·  app: ${APP}`));

void connect();
