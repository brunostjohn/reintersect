import { db, redis } from "@/seed/db";
import { main } from "@/seed/index";

async function init() {
  await db.$connect();
  try {
    await main();
  } catch (e) {
    console.error("failed to seed db. error below:");
    console.error(e);
    process.exit(1);
  } finally {
    await redis.quit();
    await db.$disconnect();
  }
}

void init()
  .catch((e) => {
    console.error("failed to seed db. error below:");
    console.error(e);
    process.exit(1);
  })
  .then(() => {
    console.log("done seeding database");
    process.exit(0);
  });
