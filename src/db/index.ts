import "server-only";
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

const g = globalThis as unknown as { __patDb?: Client };

const client =
  g.__patDb ??
  createClient({
    url: process.env.DATABASE_URL ?? "file:./data/patronato.db",
    authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
  });

if (process.env.NODE_ENV !== "production") g.__patDb = client;

export const db = drizzle(client, { schema });
