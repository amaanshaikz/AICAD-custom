import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/** Applies the SQL migrations in ./drizzle. Runs once at server start. */
export async function runMigrations() {
  const url = process.env.DATABASE_URL ?? "postgres://draftsman:draftsman@localhost:5433/draftsman";
  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(client), { migrationsFolder: path.join(process.cwd(), "drizzle") });
    console.log("[db] migrations applied");
  } catch (err) {
    console.error("[db] migration failed. Is Postgres running? (docker compose up -d db)", err);
  } finally {
    await client.end();
  }
}
