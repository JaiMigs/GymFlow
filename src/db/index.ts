import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "./schema";

export type DbClient = NodePgDatabase<typeof schema>;
export type DbTransaction = Parameters<Parameters<DbClient["transaction"]>[0]>[0];
export type DbOrTransaction = DbClient | DbTransaction;

const globalForDb = globalThis as unknown as {
  __gymflowPool?: Pool;
  __gymflowDb?: DbClient;
};

function createDbInstance(): DbClient {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL environment variable is not set. Configure it before querying PostgreSQL."
    );
  }

  const isLocal =
    databaseUrl.includes("localhost") || databaseUrl.includes("127.0.0.1");

  const pool =
    globalForDb.__gymflowPool ??
    new Pool({
      connectionString: databaseUrl,
      max: 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
      allowExitOnIdle: true,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
    });

  if (!globalForDb.__gymflowPool) {
    globalForDb.__gymflowPool = pool;
  }

  const dbInstance = globalForDb.__gymflowDb ?? drizzle(pool, { schema });

  if (!globalForDb.__gymflowDb) {
    globalForDb.__gymflowDb = dbInstance;
  }

  return dbInstance;
}

/**
 * Returns the singleton Drizzle client, lazily initializing the node-postgres pool on first query.
 */
export function getDb(): DbClient {
  return globalForDb.__gymflowDb ?? createDbInstance();
}

/**
 * Closes the active node-postgres pool (used by CLI seed/migration scripts).
 */
export async function closeDb(): Promise<void> {
  if (globalForDb.__gymflowPool) {
    await globalForDb.__gymflowPool.end();
    globalForDb.__gymflowPool = undefined;
    globalForDb.__gymflowDb = undefined;
  }
}

/**
 * Lazy proxy over the singleton Drizzle client so importing `@/db` during
 * `next build` never crashes when `DATABASE_URL` is unset at build time.
 */
export const db: DbClient = new Proxy({} as DbClient, {
  get(_target, prop) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export { schema };
