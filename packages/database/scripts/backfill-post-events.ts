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

  for (const [index, { id }] of posts.entries()) {
    await materializePostEvents(db, id);
    const backfilled = index + 1;

    if (backfilled % 50 === 0) {
      console.log(`Backfilled events for ${backfilled}/${posts.length} posts`);
    }
  }

  console.log(`Done. Backfilled events for ${posts.length} posts.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
