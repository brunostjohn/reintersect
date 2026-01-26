import { db, redis } from "./db";
import "./init";
import { seed } from "./seed";

export async function main() {
  await redis.flushall();

  await seed(db);
}
