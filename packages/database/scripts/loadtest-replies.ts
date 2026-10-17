import { PrismaPg } from "@prisma/adapter-pg";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaClient,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { materializePostEvents, materializeTeamFeedEvents } from "@reintersect/database/events";
import {
  codeBlock,
  fileNode,
  imageNode,
  LOADTEST_THREAD_POST_ID,
  loadtestReplyId,
  mentionParagraph,
  seededRandom,
  textDocument,
} from "@reintersect/database/loadtestContent";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const ID_PREFIX = "loadtest-thread-";
const REPLY_COUNT = Number(process.env.LOADTEST_REPLIES ?? 300);

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const replyContent = (index: number) => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: `Load test reply ${index} with enough prose to wrap across a couple of lines in the thread. `.repeat(
            1 + (index % 3),
          ),
        },
      ],
    },
    mentionParagraph(index, 3),
    ...(index % 4 === 0 ? [imageNode(index)] : []),
    ...(index % 6 === 0 ? [codeBlock({ index, lines: 12, prefix: "replyLine" })] : []),
    ...(index % 8 === 0 ? [fileNode(index)] : []),
  ],
});

const main = async () => {
  const authors = await db.member.findMany({
    where: { id: { in: [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID] }, organizationId: REINTERSECT_ORG_ID },
    select: { id: true },
  });

  if (authors.length !== 2) {
    throw new Error("Seed members not found — run the normal seed first.");
  }

  await db.teamMessageBoardPostComment.deleteMany({
    where: { id: { startsWith: ID_PREFIX } },
  });
  const removed = await db.teamMessageBoardPost.deleteMany({
    where: { id: LOADTEST_THREAD_POST_ID },
  });

  if (process.env.LOADTEST_CLEAN === "1") {
    await materializeTeamFeedEvents(db, FRENS_TEAM_ID);
    console.log(`Removed ${removed.count} load-test thread post(s) and recounted the feed.`);
    return;
  }

  const base = Date.now() - (REPLY_COUNT + 1) * 45_000;

  await db.teamMessageBoardPost.create({
    data: {
      id: LOADTEST_THREAD_POST_ID,
      teamId: FRENS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument("Load test mega thread"),
      content: textDocument(
        "A reply thread stuffed with mentions, images, code blocks, and files for virtual list testing.",
      ),
      createdAt: new Date(base),
      updatedAt: new Date(base),
      counts: { create: { commentCount: REPLY_COUNT, updatedAt: new Date(base) } },
    },
  });

  const authorIds = [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID];
  const topLevelIds: string[] = [];
  const replyRows = Array.from({ length: REPLY_COUNT }, (_unused, index) => {
    const id = loadtestReplyId(index);
    const createdAt = new Date(base + (index + 1) * 45_000);
    const isSubreply = index >= 5 && seededRandom(index * 7 + 2) < 0.3 && topLevelIds.length > 0;
    const parentIndex = Math.floor(seededRandom(index * 11 + 3) ** 2 * topLevelIds.length);
    const repliesToId = isSubreply
      ? topLevelIds[Math.min(parentIndex, topLevelIds.length - 1)]
      : null;

    if (!isSubreply) topLevelIds.push(id);

    return {
      id,
      postId: LOADTEST_THREAD_POST_ID,
      authorId: authorIds[index % authorIds.length],
      content: replyContent(index),
      repliesToId,
      createdAt,
      updatedAt: createdAt,
    };
  });

  await db.teamMessageBoardPostComment.createMany({ data: replyRows });

  await materializePostEvents(db, LOADTEST_THREAD_POST_ID);
  await materializeTeamFeedEvents(db, FRENS_TEAM_ID);

  const subreplyCount = replyRows.filter((row) => row.repliesToId !== null).length;
  console.log(
    `Replaced ${removed.count} thread(s) and inserted ${REPLY_COUNT} heavy replies ` +
      `(${subreplyCount} subreplies) on ${LOADTEST_THREAD_POST_ID}.`,
  );
};

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
