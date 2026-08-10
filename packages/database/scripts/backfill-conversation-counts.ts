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

  for (const [index, { id }] of conversations.entries()) {
    await materializeConversationCounts(db, id);
    const backfilled = index + 1;

    if (backfilled % 100 === 0) {
      console.log(`Backfilled counts for ${backfilled}/${conversations.length} conversations`);
    }
  }

  console.log(`Done. Backfilled counts for ${conversations.length} conversations.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
