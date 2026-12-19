import { DatabaseSync } from "node:sqlite";

const url = process.env.DATABASE_URL ?? "file:./data/patronato.db";
if (!url.startsWith("file:")) throw new Error("db:migrate requiere DATABASE_URL de SQLite local");

const db = new DatabaseSync(url.slice(5));
try {
  const columns = db.prepare("PRAGMA table_info(pat_enrollments)").all();
  if (!columns.length) throw new Error("Falta pat_enrollments; ejecuta pnpm db:push primero");
  const add = [
    ["age", "INTEGER"],
    ["email", "TEXT"],
    ["pre_email_sent_at", "INTEGER"],
    ["approval_email_sent_at", "INTEGER"],
  ];
  for (const [name, type] of add) {
    if (!columns.some((column) => column.name === name)) {
      db.exec(`ALTER TABLE pat_enrollments ADD COLUMN ${name} ${type}`);
      console.log(`Migración aplicada: ${name}`);
    }
  }
  console.log("Base de datos actualizada");
} finally {
  db.close();
}
