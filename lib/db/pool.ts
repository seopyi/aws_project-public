import { Pool, type PoolClient, type PoolConfig, type QueryResult, type QueryResultRow } from "pg";

export class DatabaseConfigError extends Error {
  constructor(message = "PostgreSQL 연결 설정이 없습니다.") {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function sslConfiguration(connectionString?: string): PoolConfig["ssl"] {
  const explicit = (process.env.DATABASE_SSL ?? process.env.PGSSLMODE ?? "").toLowerCase();
  if (explicit === "disable") return undefined;
  if (explicit === "require" || explicit === "no-verify") return { rejectUnauthorized: false };
  if (connectionString) {
    try {
      const mode = new URL(connectionString).searchParams.get("sslmode")?.toLowerCase();
      if (mode === "require" || mode === "no-verify") return { rejectUnauthorized: false };
    } catch {
      // pg가 원래 연결 문자열 오류를 더 정확하게 보고하도록 여기서는 설정만 건너뛴다.
    }
  }
  return undefined;
}

export function databasePoolConfig(): PoolConfig {
  const connectionString = process.env.DATABASE_URL;
  const common: PoolConfig = {
    max: positiveInteger(process.env.DATABASE_POOL_MAX, 5),
    connectionTimeoutMillis: positiveInteger(process.env.DATABASE_CONNECT_TIMEOUT_MS, 5000),
    idleTimeoutMillis: positiveInteger(process.env.DATABASE_IDLE_TIMEOUT_MS, 30000),
    ssl: sslConfiguration(connectionString),
    application_name: process.env.DATABASE_APPLICATION_NAME ?? "eatsafe-korea",
  };
  if (connectionString) return { ...common, connectionString };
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
  throw new DatabaseConfigError("DATABASE_URL 또는 PGHOST/PGUSER/PGDATABASE를 설정해 주세요.");
}

declare global {
  var eatsafePostgresPool: Pool | undefined;
}

export function getDatabasePool(): Pool {
  if (!globalThis.eatsafePostgresPool) {
    const pool = new Pool(databasePoolConfig());
    pool.on("error", (error) => console.error("Unexpected PostgreSQL pool error", error));
    globalThis.eatsafePostgresPool = pool;
  }
  return globalThis.eatsafePostgresPool;
}

export function queryDatabase<Row extends QueryResultRow = QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<QueryResult<Row>> {
  return getDatabasePool().query<Row>(text, values);
}

export async function withDatabaseTransaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getDatabasePool().connect();
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function checkDatabaseConnection(): Promise<{ database: string; version: string }> {
  const result = await queryDatabase<{ database: string; version: string }>(
    "SELECT current_database() AS database, current_setting('server_version') AS version",
  );
  return result.rows[0];
}

export async function closeDatabasePool(): Promise<void> {
  const pool = globalThis.eatsafePostgresPool;
  globalThis.eatsafePostgresPool = undefined;
  if (pool) await pool.end();
}
