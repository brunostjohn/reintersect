import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const backfilledEvents = await db.$executeRaw`
    UPDATE "TeamMessageBoardEvent"
    SET "activitySortPath" = "sortPath"
    WHERE "activitySortPath" IS NULL`;
  const advancedTeams = await db.$executeRaw`
    WITH latest_activity AS (
      SELECT "teamId", max("activitySortPath") AS "latestActivityId"
      FROM "TeamMessageBoardEvent"
      WHERE "activitySortPath" IS NOT NULL
      GROUP BY "teamId"
    )
    UPDATE "Team" AS team
    SET "latestActivityId" = latest_activity."latestActivityId"
    FROM latest_activity
    WHERE team."id" = latest_activity."teamId"
      AND (
        team."latestActivityId" IS NULL
        OR team."latestActivityId" < latest_activity."latestActivityId"
      )`;
  const initializedMemberCursors = await db.$executeRaw`
    UPDATE "TeamMember" AS team_member
    SET "lastSeenActivityId" = team."latestActivityId"
    FROM "Team" AS team
    WHERE team_member."teamId" = team."id"
      AND team_member."lastSeenActivityId" IS NULL
      AND team."latestActivityId" IS NOT NULL`;

  console.log(
    `Backfilled ${backfilledEvents} feed-event activity paths, advanced ${advancedTeams} team activity cursors, and initialized ${initializedMemberCursors} member activity cursors.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
