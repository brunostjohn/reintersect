import { db, redis } from "./db";
import { seedLocalModelAuth } from "./modelAuth";

async function attachLocalModelAuth() {
  await db.$connect();
  try {
    await seedLocalModelAuth(db);
  } finally {
    await redis.quit();
    await db.$disconnect();
  }
}

void attachLocalModelAuth()
  .catch((e) => {
    console.error("failed to attach local model credentials. error below:");
    console.error(e);
    process.exit(1);
  })
  .then(() => {
    process.exit(0);
  });
