import { PrismaPg } from "@prisma/adapter-pg";
import {
  BRUNO_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaClient,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { materializeTeamFeedEvents } from "@reintersect/database/events";
import {
  codeBlock,
  fileNode,
  imageNode,
  mentionParagraph,
  textDocument,
} from "@reintersect/database/loadtestContent";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const ID_PREFIX = "loadtest-heavy-";
const POST_COUNT = Number(process.env.LOADTEST_POSTS ?? 150);
const MENTIONS_PER_POST = Number(process.env.LOADTEST_MENTIONS ?? 8);

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const heavyContent = (index: number) => ({
  type: "doc",
  content: [
    ...(index % 10 === 0 ? [codeBlock({ index, lines: 40, prefix: "leadingLine" })] : []),
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: `Load test ${index}` }],
    },
    mentionParagraph(index, MENTIONS_PER_POST),
    imageNode(index),
    codeBlock({ index, lines: 24, prefix: "loadTestLine" }),
    fileNode(index),
    mentionParagraph(index + 1, MENTIONS_PER_POST),
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "Trailing prose so the preview has something to clip. ".repeat(6),
        },
      ],
    },
  ],
});

const main = async () => {
  const author = await db.member.findFirst({
    where: { id: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID },
    select: { id: true },
  });

  if (!author) {
    throw new Error("Seed member not found — run the normal seed first.");
  }

  const removed = await db.teamMessageBoardPost.deleteMany({
    where: { id: { startsWith: ID_PREFIX } },
  });

  if (process.env.LOADTEST_CLEAN === "1") {
    await materializeTeamFeedEvents(db, FRENS_TEAM_ID);
    console.log(`Removed ${removed.count} load-test posts and recounted the feed.`);
    return;
  }

  const base = Date.now() - POST_COUNT * 1000;

  await db.teamMessageBoardPost.createMany({
    data: Array.from({ length: POST_COUNT }, (_unused, index) => ({
      id: `${ID_PREFIX}${index}`,
      teamId: FRENS_TEAM_ID,
      authorId: author.id,
      title: textDocument(`Load test heavy post ${index}`),
      content: heavyContent(index),
      createdAt: new Date(base + index * 1000),
      updatedAt: new Date(base + index * 1000),
    })),
  });

  await materializeTeamFeedEvents(db, FRENS_TEAM_ID);

  console.log(
    `Replaced ${removed.count} and inserted ${POST_COUNT} heavy posts into Frens ` +
      `(${MENTIONS_PER_POST * 2} mentions, 1 image, 1 code block, 1 file each).`,
  );
};

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
