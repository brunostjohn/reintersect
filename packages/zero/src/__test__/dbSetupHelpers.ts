import { exec } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, resolve } from "node:path";
import { cwd } from "node:process";
import { promisify } from "node:util";
import { VECTOR_EXTENSION_SQL } from "@reintersect/database/dbObjects";

const execAsync = promisify(exec);

// Keyed by the consuming package's directory name and a hash of its absolute path so
// concurrent test runs (backend and zero via turbo, or the same package in another
// worktree with a different schema) don't race on the same temp file.
const checkoutKey = createHash("sha1").update(cwd()).digest("hex").slice(0, 8);
const migrationOutputPath = resolve(
  tmpdir(),
  `reintersect-${basename(cwd())}-${checkoutKey}-test-migration.sql`,
);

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
  return `${VECTOR_EXTENSION_SQL}\n${readFileSync(migrationOutputPath, "utf-8")}`;
}
