import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { PrismaClient, seed as seedPrisma } from "@reintersect/database";
import { DB_OBJECT_GROUPS, renderAll } from "@reintersect/database/dbObjects";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { generateDbInitSql, getSchemaSql } from "./dbSetupHelpers";

interface SetupProps {
  provide: (key: string, value: unknown) => void;
}

export async function setup({ provide }: SetupProps) {
  console.log("🔧 Setting up test environment...");

  try {
    // Generate the schema SQL
    await generateDbInitSql();
    console.log("✅ Database schema generated and cached");

    // Create a seeded PGlite and snapshot it for fast per-test restore
    const pglite = new PGlite({ extensions: { vector } });
    await pglite.waitReady;
    await pglite.exec(getSchemaSql());
    await pglite.exec(renderAll(DB_OBJECT_GROUPS));

    // @ts-expect-error - this works but its weird so needs to be fixed eventually
    const prisma = new PrismaClient({ adapter: new PrismaPGlite(pglite) });
    await seedPrisma(prisma);

    const blob = await pglite.dumpDataDir("gzip");
    const snapshot = new Uint8Array(await blob.arrayBuffer());

    provide("pgliteSnapshot", snapshot);
    console.log(`✅ PGlite snapshot created (${(snapshot.byteLength / 1024).toFixed(0)} KB)`);

    await pglite.close();
  } catch (error) {
    console.error("❌ Failed to set up test environment:", error);
    throw error;
  }
}

export async function teardown() {
  //   console.log("🧹 Global teardown complete");
}
