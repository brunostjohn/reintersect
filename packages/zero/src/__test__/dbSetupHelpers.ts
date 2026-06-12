import { exec } from "node:child_process";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, resolve } from "node:path";
import { cwd } from "node:process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

// Keyed by the consuming package's directory name so concurrent test runs
// (e.g. backend and zero via turbo) don't race on the same temp file.
const migrationOutputPath = resolve(tmpdir(), `reintersect-${basename(cwd())}-test-migration.sql`);

/**
 * The Prisma CLI does not (yet) support initializing a PGLite database. Instead, we get Prisma to
 * dump a single migration file which can then be loaded by a PGLite instance to setup the
 * database.
 *
 * @see https://github.com/lucasthevenet/pglite-utils/issues/8#issuecomment-2147944548
 */
export async function generateDbInitSql() {
  const prismaSchemaPath = resolve(cwd(), "../../packages/database/prisma");
  await execAsync(
    `prisma migrate diff --from-empty --to-schema ${prismaSchemaPath} --script > ${migrationOutputPath}`,
    {
      cwd: resolve(cwd(), "../../packages/database"),
      env: {
        ...process.env,
        // `migrate diff --from-empty` never connects to a database, but the Prisma
        // config refuses to load without DATABASE_URL. Tests run on PGlite, so a
        // placeholder keeps this runnable without secrets (e.g. Infisical).
        DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://placeholder:5432/placeholder",
      },
    },
  );
}

export function getSchemaSql() {
  return readFileSync(migrationOutputPath, "utf-8");
}
