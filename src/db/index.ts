import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";

import * as schema from "./schema";

export type DbClient = PostgresJsDatabase<typeof schema>;
export type DbTransaction = Parameters<Parameters<DbClient["transaction"]>[0]>[0];
export type DbOrTransaction = DbClient | DbTransaction;

const globalForDb = globalThis as unknown as {
  __gymflowSql?: Sql;
  __gymflowDb?: DbClient;
};

function createDbInstance(): DbClient {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL environment variable is not set. Configure it before querying PostgreSQL."
    );
  }

  const sqlClient =
    globalForDb.__gymflowSql ??
    postgres(databaseUrl, {
      prepare: false, // Mandatory for Supabase PgBouncer Transaction Pooler (:6543)
      max: 3, // Keep per-lambda connection footprint minimal on free tier
      idle_timeout: 20,
      connect_timeout: 10,
    });

  if (!globalForDb.__gymflowSql) {
    globalForDb.__gymflowSql = sqlClient;
  }

  const dbInstance =
    globalForDb.__gymflowDb ?? drizzle(sqlClient, { schema });

  if (!globalForDb.__gymflowDb) {
    globalForDb.__gymflowDb = dbInstance;
  }

  return dbInstance;
}

/**
 * Returns the singleton Drizzle client, lazily initializing the postgres.js pool on first query.
 */
export function getDb(): DbClient {
  return globalForDb.__gymflowDb ?? createDbInstance();
}

/**
 * Closes the active postgres.js pool (used by CLI seed/migration scripts).
 */
export async function closeDb(): Promise<void> {
  if (globalForDb.__gymflowSql) {
    await globalForDb.__gymflowSql.end({ timeout: 5 });
    globalForDb.__gymflowSql = undefined;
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
