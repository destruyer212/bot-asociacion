# Asociación Privada de Patronato · Bot de WhatsApp e inscripciones

Proyecto independiente: no comparte nada con otros proyectos.

- **`/`** — Panel: estado del WhatsApp, contadores y actividad del conector, conversaciones recientes, guía de diagnóstico, simulador e inscripciones. Pide la clave `ADMIN_PASSWORD` cuando está publicado; en tu PC queda abierto.
- **`/inscripcion`** — Página a la que llega la gente desde el link del bot.
- **`/resena`** — Cartel con QR para pedir opiniones en Google Maps.

## Arrancar en tu PC

```bash
pnpm install
pnpm db:push      # crea data/patronato.db
pnpm dev          # http://localhost:3100
```

## Conectar el WhatsApp (QR, sin API de Meta)

En otra terminal, en esta misma carpeta:

```bash
pnpm wa
```

Escanea el QR (panel o http://localhost:4010): WhatsApp → ⋮ → Dispositivos vinculados → Vincular un dispositivo.

- Las opciones salen numeradas (1️⃣ 2️⃣ 3️⃣); «Inscribirme» va como link.
- Si alguien del equipo responde a mano, el bot se calla 2 h en ese chat. «menú» lo reactiva.
- El bot solo procesa chats privados. Los mensajes de grupos se ignoran antes de consultar el bot y aparecen en el contador «Grupos ignorados».
- Quien ya está inscrita y escribe → pasa a un asesor (el bot no la vuelve a molestar por 12 h).
- El banner de bienvenida se envía solo en el primer saludo. Cuando la persona vuelve a saludar, recibe un mensaje breve de bienvenida de nuevo.
- El bot usa respuestas escritas para temas del Patronato. Si no entiende, ofrece opciones; si vuelve a no entender, deja el chat para revisión humana. Imágenes, audios y archivos se derivan sin inventar su contenido. Nunca confirma un pago solo por recibir un adjunto.
- Las consultas derivadas aparecen como «Por revisar» en el panel. Una respuesta manual desde el WhatsApp vinculado retira esa marca.
- La sesión queda en `data/wa-patronato-auth.db`: vale como la contraseña de la cuenta, no la compartas.
- El conector debe quedar encendido (PC prendida o un VPS). Baileys no es oficial: úsalo solo para responder, no para mandar masivos.
- Los contadores y la actividad reciente se reinician al volver a iniciar `pnpm wa`. Las inscripciones y sesiones de conversación quedan guardadas en la base de datos.
- WhatsApp de atención: **933 221 981**. Yape para pagos: **971 107 501**.
- Para recibir inscripciones desde otros celulares, configura `APP_URL` con una dirección pública HTTPS. Con `http://localhost:3100`, el enlace que manda el bot solo abre en esta PC.

## Cambiar talleres, precios o fechas

Todo sale de `src/lib/info.ts`: talleres, días, clases al mes, precio mensual, dirección, Yape, preguntas frecuentes.

## Variables

Ver `.env.example`. `.env.local` ya viene generado para tu PC.

## Correos de inscripción

El formulario pide un correo al alumno. Envía un aviso al quedar **preinscrita** y otro solo cuando el administrador verifica el pago y pulsa **Aprobar pago**. Una captura de Yape nunca confirma automáticamente la inscripción. El panel indica si un correo quedó pendiente y permite reintentarlo. Los registros anteriores sin correo se conservan.

Para enviar desde `asociacionprivada2027@gmail.com`, activa la verificación en dos pasos de esa cuenta y crea una contraseña de aplicación en Google. Guarda `MAIL_USER=asociacionprivada2027@gmail.com` y `MAIL_APP_PASSWORD` en las variables del recurso de Coolify; marca la contraseña como secreta. No uses la contraseña normal de Gmail ni la subas al repositorio. En local, ponlas en `.env.local`. El arranque aplica las columnas nuevas con `pnpm db:migrate`; respalda `patronato.db` antes de actualizar producción.

## Despliegue privado con Coolify

El repositorio contiene `Dockerfile` y `compose.yaml`. En Coolify, crea una **Application** desde este repositorio GitHub con estrategia **Docker Compose** y archivo `compose.yaml`. La web escucha en el puerto interno **3100** y, en la prueba privada, se publica únicamente en la IP Tailscale del servidor, puerto **18110**. El conector `wa` escucha internamente en **4010** y no publica ese puerto.

Configura `APP_URL`, `SESSION_SECRET`, `ADMIN_PASSWORD` y `WA_GATEWAY_SECRET` en el recurso de Coolify. Para la prueba privada, `APP_URL=http://100.65.154.116:18110`. Tras el primer despliegue, ejecuta una sola vez `pnpm db:push` dentro del contenedor `web` para crear las tablas. El volumen `patronato_data` guarda `patronato.db` y `wa-patronato-auth.db`; inclúyelo en el respaldo. Vincula WhatsApp desde el QR del panel cuando se decida pasar el conector al servidor.

Al publicar una URL HTTPS, la raíz pública redirige a `/inscripcion` y las acciones del panel rechazan ese host. El panel sigue disponible por la IP privada de Tailscale, protegido por `ADMIN_PASSWORD`.
