import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import { materializeConversationCounts } from "@reintersect/database/events";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const conversations = await db.memberChatConversation.findMany({
    select: { id: true },
    orderBy: { id: "asc" },
  });

  let backfilled = 0;
  for (const { id } of conversations) {
    await materializeConversationCounts(db, id);
    backfilled += 1;

    if (backfilled % 100 === 0) {
      console.log(`Backfilled counts for ${backfilled}/${conversations.length} conversations`);
    }
  }

  console.log(`Done. Backfilled counts for ${backfilled} conversations.`);
}

main()
  .catch(console.error)
  .finally(() => db.$disconnect());
