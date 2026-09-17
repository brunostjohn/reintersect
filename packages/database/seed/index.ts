import { db, redis } from "@/seed/db";
import "@/seed/init";
import { seedLocalModelAuth } from "@/seed/modelAuth";
import { seed } from "@/seed/seed";

export async function main() {
  await redis.flushall();

  await seed(db);
  await seedLocalModelAuth(db);
}
