import { neonConfig, Pool } from "@neondatabase/serverless";
import ws from "ws";
import { drizzle, NeonDatabase } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

neonConfig.webSocketConstructor = ws;

export type TransactionDatabase = Parameters<Parameters<NeonDatabase<typeof schema>["transaction"]>[0]>[0];

/**
 * Transaction boundary for workflows that must commit several writes together.
 * Ordinary reads/writes intentionally continue using the neon-http singleton.
 */
export async function withTransaction<T>(callback: (tx: TransactionDatabase) => Promise<T>) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required for transactions.");

  const pool = new Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  try {
    return await database.transaction(callback);
  } finally {
    await pool.end();
  }
}
