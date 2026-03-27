import { drizzle } from "drizzle-orm/libsql";
import { createClient } from "@libsql/client";

const dbFilePath = process.env.DATABASE_URL ?? "file:./ellinia.db";

const client = createClient({
  url: dbFilePath
});

export const db = drizzle(client);
