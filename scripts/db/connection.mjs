import pg from "pg";

const { Pool } = pg;

function positiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function sslConfiguration() {
  const mode = (process.env.DATABASE_SSL ?? process.env.PGSSLMODE ?? "").toLowerCase();
  if (mode === "disable") return undefined;
  if (mode === "require" || mode === "no-verify") return { rejectUnauthorized: false };
  return undefined;
}

export function databaseConfig() {
  const common = {
    max: positiveInteger(process.env.DATABASE_POOL_MAX, 5),
    connectionTimeoutMillis: positiveInteger(process.env.DATABASE_CONNECT_TIMEOUT_MS, 5000),
    idleTimeoutMillis: positiveInteger(process.env.DATABASE_IDLE_TIMEOUT_MS, 30000),
    ssl: sslConfiguration(),
  };
  if (process.env.DATABASE_URL) return { ...common, connectionString: process.env.DATABASE_URL };
  if (process.env.PGHOST && process.env.PGUSER && process.env.PGDATABASE) {
    return {
      ...common,
      host: process.env.PGHOST,
      port: positiveInteger(process.env.PGPORT, 5432),
      database: process.env.PGDATABASE,
      user: process.env.PGUSER,
      password: process.env.PGPASSWORD,
    };
  }
  throw new Error("DATABASE_URL 또는 PGHOST/PGUSER/PGDATABASE 설정이 필요합니다.");
}

export function createPool() {
  return new Pool(databaseConfig());
}
