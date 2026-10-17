import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import { decodeUlidTime } from "@reintersect/database/ulid";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const failures: string[] = [];

  const commentCount = await db.teamMessageBoardPostComment.count();
  const replyEventCount = await db.teamMessageBoardPostEvent.count({
    where: { replyId: { not: null } },
  });
  if (commentCount !== replyEventCount) {
    failures.push(`comments (${commentCount}) != reply events (${replyEventCount})`);
  }

  const postCount = await db.teamMessageBoardPost.count({
    where: { OR: [{ appStreamId: null }, { promotedAt: { not: null } }] },
  });
  const feedEventCount = await db.teamMessageBoardEvent.count({ where: { postId: { not: null } } });
  if (postCount !== feedEventCount) {
    failures.push(`posts (${postCount}) != feed events (${feedEventCount})`);
  }

  const brokenPaths = await db.$queryRaw<Array<{ id: string }>>`
    SELECT c."id"
    FROM "TeamMessageBoardPostEvent" c
    JOIN "TeamMessageBoardPostEvent" p ON c."parentId" = p."id"
    WHERE c."sortPath" <> p."sortPath" || c."id" OR c."rootPostId" <> p."rootPostId"
    LIMIT 20`;
  if (brokenPaths.length > 0) {
    failures.push(
      `child events with broken sortPath/root: ${brokenPaths.map((r) => r.id).join(", ")}`,
    );
  }

  const brokenRoots = await db.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "TeamMessageBoardPostEvent"
    WHERE "parentId" IS NULL AND "sortPath" <> "id"
    LIMIT 20`;
  if (brokenRoots.length > 0) {
    failures.push(`root events with non-id sortPath: ${brokenRoots.map((r) => r.id).join(", ")}`);
  }

  const badPostCounters = await db.$queryRaw<Array<{ id: string }>>`
    SELECT p."id"
    FROM "TeamMessageBoardPost" p
    LEFT JOIN "TeamMessageBoardPostCounts" counts ON counts."id" = p."id"
    WHERE COALESCE(counts."eventCount", p."eventCount") <> (
      SELECT count(*) FROM "TeamMessageBoardPostEvent" e WHERE e."rootPostId" = p."id"
    )
    LIMIT 20`;
  if (badPostCounters.length > 0) {
    failures.push(`posts with stale eventCount: ${badPostCounters.map((r) => r.id).join(", ")}`);
  }

  const badTeamCounters = await db.$queryRaw<Array<{ id: string }>>`
    SELECT t."id"
    FROM "Team" t
    LEFT JOIN "TeamHead" head ON head."id" = t."id"
    WHERE COALESCE(head."eventCount", t."eventCount") <> (
      SELECT count(*) FROM "TeamMessageBoardEvent" e WHERE e."teamId" = t."id"
    ) OR COALESCE(head."postCount", t."postCount") <> (
      SELECT count(*)
      FROM "TeamMessageBoardPost" p
      WHERE p."teamId" = t."id" AND (p."appStreamId" IS NULL OR p."promotedAt" IS NOT NULL)
    )
    LIMIT 20`;
  if (badTeamCounters.length > 0) {
    failures.push(`teams with stale counters: ${badTeamCounters.map((r) => r.id).join(", ")}`);
  }

  const badConversationCounters = await db.$queryRaw<Array<{ id: string }>>`
    SELECT c."id"
    FROM "MemberChatConversation" c
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS truth
      FROM "MemberChatMessage" m
      WHERE (m."fromMemberId" = c."fromMemberId" AND m."toMemberId" = c."toMemberId")
         OR (m."fromMemberId" = c."toMemberId" AND m."toMemberId" = c."fromMemberId")
    ) counts
    WHERE c."messageCount" <> counts.truth OR c."eventCount" <> counts.truth
    LIMIT 20`;
  if (badConversationCounters.length > 0) {
    failures.push(
      `conversations with stale counters: ${badConversationCounters.map((r) => r.id).join(", ")}`,
    );
  }

  const sample = await db.teamMessageBoardPostEvent.findMany({
    where: { replyId: { not: null } },
    select: { id: true, reply: { select: { createdAt: true } } },
    take: 200,
  });
  const DAY_MS = 86_400_000;
  for (const event of sample) {
    const replyTime = event.reply?.createdAt.getTime();
    if (replyTime !== undefined && Math.abs(decodeUlidTime(event.id) - replyTime) > DAY_MS) {
      failures.push(`event ${event.id} timestamp far from its reply createdAt`);
    }
  }

  if (failures.length > 0) {
    console.error("Event backfill verification FAILED:");
    for (const failure of failures) {
      console.error(`  - ${failure}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log("Event backfill verification passed.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
