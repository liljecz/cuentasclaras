import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool, types } from "pg";

// Devolver TIMESTAMPTZ (1184) y TIMESTAMP (1114) siempre como string ISO-8601
types.setTypeParser(1184, (val) => new Date(val).toISOString());
types.setTypeParser(1114, (val) => new Date(val + "Z").toISOString());

const globalForDb = globalThis as unknown as {
  ccPool?: Pool;
  ccSchemaReady?: Promise<void>;
};

export function getPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("Falta configurar DATABASE_URL en las variables de entorno.");
  }
  if (!globalForDb.ccPool) {
    const sslMode = process.env.DATABASE_SSL === "true";
    globalForDb.ccPool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ssl: sslMode ? { rejectUnauthorized: false } : undefined,
    });
  }
  return globalForDb.ccPool;
}

/**
 * Inicializa tablas, índices, triggers y funciones automáticamente la primera vez
 * que el servidor recibe una consulta (con advisory lock para evitar condiciones de carrera).
 */
export async function getDb(): Promise<Pool> {
  const pool = getPool();
  if (!globalForDb.ccSchemaReady) {
    globalForDb.ccSchemaReady = (async () => {
      const client = await pool.connect();
      try {
        await client.query("select pg_advisory_lock(884210)");
        const sqlPath = join(process.cwd(), "db", "schema.sql");
        const sql = readFileSync(sqlPath, "utf8");
        await client.query(sql);
      } finally {
        await client.query("select pg_advisory_unlock(884210)").catch(() => {});
        client.release();
      }
    })().catch((err) => {
      globalForDb.ccSchemaReady = undefined;
      throw err;
    });
  }
  await globalForDb.ccSchemaReady;
  return pool;
}
