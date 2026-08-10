import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import { materializePostEvents } from "@reintersect/database/events";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const posts = await db.teamMessageBoardPost.findMany({
    where: { comments: { some: {} } },
    select: { id: true },
    orderBy: { id: "asc" },
  });

  const BATCH_SIZE = 50;
  let backfilled = 0;

  for (let i = 0; i < posts.length; i += BATCH_SIZE) {
    const batch = posts.slice(i, i + BATCH_SIZE);

    for (const { id } of batch) {
      await materializePostEvents(db, id);
    }

    backfilled += batch.length;
    console.log(`Backfilled events for ${backfilled}/${posts.length} posts`);
  }

  console.log(`Done. Backfilled events for ${backfilled} posts.`);
}

main()
  .catch(console.error)
  .finally(() => db.$disconnect());
