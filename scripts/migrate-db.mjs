import { DatabaseSync } from "node:sqlite";

const url = process.env.DATABASE_URL ?? "file:./data/patronato.db";
if (!url.startsWith("file:")) throw new Error("db:migrate requiere DATABASE_URL de SQLite local");

const db = new DatabaseSync(url.slice(5));
try {
  const columns = db.prepare("PRAGMA table_info(pat_enrollments)").all();
  if (!columns.length) throw new Error("Falta pat_enrollments; ejecuta pnpm db:push primero");
  if (!columns.some((column) => column.name === "age")) {
    db.exec("ALTER TABLE pat_enrollments ADD COLUMN age INTEGER");
    console.log("Migración aplicada: edad de los alumnos");
  } else {
    console.log("Base de datos actualizada");
  }
} finally {
  db.close();
}
