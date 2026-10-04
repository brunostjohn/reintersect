import type { JSONContent } from "@tiptap/core";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import { SET_CONNECT_CAPTURE_OFF_SQL } from "@reintersect/effect/utils";

const MARKS_TO_STRIP = ["bold", "italic", "underline", "strike", "code", "link"] as const;

function hasMarks(
  content: JSONContent | null | undefined,
  marksToCheck: readonly string[],
): boolean {
  if (!content?.content) return false;

  for (const node of content.content) {
    if (node.content && hasMarks(node, marksToCheck)) return true;
    if (node.marks?.some((m) => marksToCheck.includes(m.type))) return true;
  }
  return false;
}

function stripMarks(content: JSONContent, marksToStrip: readonly string[]): JSONContent {
  const node: JSONContent = { ...content };

  if (node.content?.length) {
    node.content = node.content.map((child) => stripMarks(child, marksToStrip));
  }

  if (node.marks?.length) {
    const filtered = node.marks.filter((m) => !marksToStrip.includes(m.type));
    if (filtered.length) {
      node.marks = filtered;
    } else {
      delete node.marks;
    }
  }

  return node;
}

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const BATCH_SIZE = 50;
let count = 0;
let offset = 0;

console.log(`Checking posts for marks (batch size: ${BATCH_SIZE})`);

while (true) {
  const posts = (await prisma.teamMessageBoardPost.findMany({
    skip: offset,
    take: BATCH_SIZE,
    select: {
      id: true,
      title: true,
    },
  })) as { id: string; title: JSONContent }[];

  if (posts.length === 0) break;

  const marked = posts.filter((post) => hasMarks(post.title, MARKS_TO_STRIP));

  if (marked.length > 0) {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(SET_CONNECT_CAPTURE_OFF_SQL);

      for (const { id, title } of marked) {
        console.log(`${id} has marks`);

        await tx.teamMessageBoardPost.update({
          where: { id },
          data: { title: stripMarks(title, MARKS_TO_STRIP) },
        });
      }
    });

    count += marked.length;
  }

  offset += BATCH_SIZE;
  if (posts.length < BATCH_SIZE) break;
}

console.log(`${count} posts updated`);
