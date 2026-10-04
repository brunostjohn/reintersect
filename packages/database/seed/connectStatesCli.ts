import { describeConnectStates, seedConnectStates } from "./connectStates";
import { db, redis } from "./db";

const SHARE_ORIGIN = (process.env.STACK_SHARED_URL ?? "http://localhost:5178").replace(/\/+$/u, "");

async function seedConnectStateFixtures() {
  await db.$connect();
  try {
    const summaries = await seedConnectStates(db);

    console.log(
      "Seeded Connect states (circle and settings paths are relative to the dashboard URL; viewer and invite links open the share app):\n",
    );
    console.log(describeConnectStates(summaries, SHARE_ORIGIN).join("\n"));
  } finally {
    await redis.quit();
    await db.$disconnect();
  }
}

void seedConnectStateFixtures()
  .catch((e) => {
    console.error("failed to seed the Connect states. error below:");
    console.error(e);
    process.exit(1);
  })
  .then(() => {
    process.exit(0);
  });
