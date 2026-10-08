import { db, redis } from "@/seed/db";
import "@/seed/init";
import { seedLocalModelAuth } from "@/seed/modelAuth";
import { seed } from "@/seed/seed";
import { seedWorkspaceAccess } from "@/seed/workspaceAccess";

export async function main() {
  await redis.flushall();

  await seed(db);
  await seedWorkspaceAccess(db);
  await seedLocalModelAuth(db);
}
