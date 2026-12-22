import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";

import { getDb } from "@/db/client";

/**
 * Banco libSQL descartável em arquivo, já migrado. Cada arquivo de teste tem o
 * próprio registro de módulos no Vitest, portanto o próprio `getDb()`.
 */
export async function createTestDatabase(name: string) {
  const directory = mkdtempSync(join(tmpdir(), `${name}-`));
  process.env.TURSO_DATABASE_URL = `file:${join(directory, "test.db")}`;
  const db = getDb();
  await migrate(db, { migrationsFolder: "./db/migrations" });

  return {
    db,
    cleanup() {
      db.$client.close();
      try {
        rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
      } catch (error) {
        // No Windows o driver nativo pode segurar o arquivo até o processo sair.
        if ((error as NodeJS.ErrnoException).code !== "EPERM" &&
            (error as NodeJS.ErrnoException).code !== "EBUSY") {
          throw error;
        }
      }
    },
  };
}
