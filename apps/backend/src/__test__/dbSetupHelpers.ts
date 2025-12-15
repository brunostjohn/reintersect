import { readFileSync } from "node:fs";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { resolve } from "node:path";
import { cwd } from "node:process";
import { tmpdir } from "node:os";

const execAsync = promisify(exec);

const migrationOutputPath = resolve(tmpdir(), "reintersect-backend-test-migration.sql");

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
    `prisma migrate diff --from-empty --to-schema-datamodel ${prismaSchemaPath} --script > ${migrationOutputPath}`,
    {
      cwd: resolve(cwd(), "../../packages/database"),
    }
  );
}

export function getSchemaSql() {
  return readFileSync(migrationOutputPath, "utf-8");
}
