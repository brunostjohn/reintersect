import { PrismaPg } from "@prisma/adapter-pg";
import { AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, PrismaClient } from "@reintersect/database";
import { materializeConversationCounts } from "@reintersect/database/events";
import {
  codeBlock,
  fileNode,
  imageNode,
  mentionParagraph,
  seededRandom,
} from "@reintersect/database/loadtestContent";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const ID_PREFIX = "loadtest-dm-";
const MESSAGE_COUNT = Number(process.env.LOADTEST_DMS ?? 400);

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const PAIR_FILTER = {
  OR: [
    { fromMemberId: BRUNO_MEMBER_ID, toMemberId: AUSTIN_MEMBER_ID },
    { fromMemberId: AUSTIN_MEMBER_ID, toMemberId: BRUNO_MEMBER_ID },
  ],
};

const messageContent = (index: number) => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: `Heavy DM ${index} with prose long enough to wrap in the message column. `.repeat(
            1 + (index % 3),
          ),
        },
      ],
    },
    ...(index % 3 === 0 ? [mentionParagraph(index, 2)] : []),
    ...(index % 5 === 0 ? [imageNode(index)] : []),
    ...(index % 7 === 0 ? [codeBlock({ index, lines: 10, prefix: "dmLine" })] : []),
    ...(index % 11 === 0 ? [fileNode(index)] : []),
  ],
});

const recountConversations = async () => {
  const conversations = await db.memberChatConversation.findMany({
    where: PAIR_FILTER,
    select: { id: true },
  });

  if (conversations.length !== 2) {
    throw new Error("Seeded Bruno/Austin conversations not found — run the normal seed first.");
  }

  for (const { id } of conversations) {
    await materializeConversationCounts(db, id);
  }
};

const main = async () => {
  const removed = await db.memberChatMessage.deleteMany({
    where: { id: { startsWith: ID_PREFIX } },
  });

  if (process.env.LOADTEST_CLEAN === "1") {
    await recountConversations();
    console.log(`Removed ${removed.count} load-test messages and recounted the pair.`);
    return;
  }

  const latest = await db.memberChatMessage.aggregate({
    where: PAIR_FILTER,
    _max: { createdAt: true },
  });
  const base = (latest._max.createdAt?.getTime() ?? Date.now() - MESSAGE_COUNT * 60_000) + 60_000;

  await db.memberChatMessage.createMany({
    data: Array.from({ length: MESSAGE_COUNT }, (_unused, index) => {
      const createdAt = new Date(base + index * 45_000);
      const brunoIsSending = seededRandom(index * 13 + 6000) > 0.45;

      return {
        id: `${ID_PREFIX}${index}`,
        content: messageContent(index),
        fromMemberId: brunoIsSending ? BRUNO_MEMBER_ID : AUSTIN_MEMBER_ID,
        toMemberId: brunoIsSending ? AUSTIN_MEMBER_ID : BRUNO_MEMBER_ID,
        createdAt,
        updatedAt: createdAt,
      };
    }),
  });

  await recountConversations();

  console.log(
    `Replaced ${removed.count} and appended ${MESSAGE_COUNT} heavy DMs to the Bruno/Austin thread.`,
  );
};

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
