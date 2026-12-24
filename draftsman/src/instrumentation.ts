export async function register() {
  // Node.js server only (not the Edge runtime): bring the database schema up to date.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { runMigrations } = await import("./db/migrate");
    await runMigrations();
  }
}
