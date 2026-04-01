import { db, redis } from "@/seed/db";
import "@/seed/init";
import { seed } from "@/seed/seed";

export async function main() {
  await redis.flushall();

  await seed(db);
}
