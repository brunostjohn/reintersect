import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import { materializeTeamFeedEvents } from "@reintersect/database/events";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const teams = await db.team.findMany({ select: { id: true }, orderBy: { id: "asc" } });

  for (const [index, { id }] of teams.entries()) {
    await materializeTeamFeedEvents(db, id);
    const backfilled = index + 1;

    if (backfilled % 50 === 0) {
      console.log(`Backfilled feed events for ${backfilled}/${teams.length} teams`);
    }
  }

  console.log(`Done. Backfilled feed events for ${teams.length} teams.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
