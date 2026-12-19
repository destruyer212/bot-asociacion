import { DatabaseSync } from "node:sqlite";

const url = process.env.DATABASE_URL ?? "file:./data/patronato.db";
if (!url.startsWith("file:")) throw new Error("db:migrate requiere DATABASE_URL de SQLite local");

const db = new DatabaseSync(url.slice(5));

/** Agrega las columnas que falten, sin tocar los datos */
function addColumns(table, add) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.length) throw new Error(`Falta ${table}; ejecuta pnpm db:push primero`);
  for (const [name, type] of add) {
    if (!columns.some((column) => column.name === name)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
      console.log(`Migración aplicada: ${table}.${name}`);
    }
  }
}

try {
  addColumns("pat_enrollments", [
    ["age", "INTEGER"],
    ["email", "TEXT"],
    ["pre_email_sent_at", "INTEGER"],
    ["approval_email_sent_at", "INTEGER"],
  ]);
  addColumns("pat_sessions", [
    ["bot_off", "INTEGER NOT NULL DEFAULT 0"],
    ["last_text", "TEXT"],
    ["last_in_at", "INTEGER"],
    ["receipt_at", "INTEGER"],
    ["created_at", "INTEGER"],
  ]);
  db.exec(`CREATE TABLE IF NOT EXISTS pat_settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`);
  // Conversaciones anteriores: su primera fecha conocida es la última actualización
  db.exec("UPDATE pat_sessions SET created_at = updated_at WHERE created_at IS NULL");
  console.log("Base de datos actualizada");
} finally {
  db.close();
}
