import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createPool } from "./connection.mjs";

const migrationsDirectory = path.resolve(process.cwd(), "db/migrations");
const pool = createPool();
const client = await pool.connect();

try {
  await client.query("SELECT pg_advisory_lock($1)", [761348210]);
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  const files = (await fs.readdir(migrationsDirectory))
    .filter((file) => /^\d+.*\.sql$/.test(file))
    .sort();

  for (const file of files) {
    const sql = await fs.readFile(path.join(migrationsDirectory, file), "utf8");
    const checksum = createHash("sha256").update(sql).digest("hex");
    const existing = await client.query("SELECT checksum FROM schema_migrations WHERE id = $1", [file]);
    if (existing.rowCount) {
      if (existing.rows[0].checksum !== checksum) {
        throw new Error(`이미 적용한 migration이 변경되었습니다: ${file}`);
      }
      process.stdout.write(`skip ${file}\n`);
      continue;
    }

    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations(id, checksum) VALUES ($1, $2)", [file, checksum]);
      await client.query("COMMIT");
      process.stdout.write(`applied ${file}\n`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }
} finally {
  await client.query("SELECT pg_advisory_unlock($1)", [761348210]).catch(() => undefined);
  client.release();
  await pool.end();
}
