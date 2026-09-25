import { createId } from "@paralleldrive/cuid2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  // Get all post IDs that have comments
  const postIds = await db.teamMessageBoardPost.findMany({
    where: { commentCount: { gt: 0 } },
    select: { id: true },
  });

  const BATCH_SIZE = 50;
  let backfilled = 0;

  for (let i = 0; i < postIds.length; i += BATCH_SIZE) {
    const batch = postIds.slice(i, i + BATCH_SIZE);
    const data: Array<{ id: string; postId: string; memberId: string; rank: number }> = [];

    for (const { id: postId } of batch) {
      const grouped = await db.teamMessageBoardPostComment.groupBy({
        by: ["authorId"],
        where: {
          postId,
          author: {
            member: {
              deactivated: false,
              user: {
                firstName: { not: "null" },
                lastName: { not: "null" },
              },
            },
          },
        },
        _count: { authorId: true },
        orderBy: [{ _count: { authorId: "desc" } }, { authorId: "asc" }],
        take: 3,
      });

      for (let rank = 0; rank < grouped.length; rank++) {
        data.push({
          id: createId(),
          postId,
          memberId: grouped[rank].authorId,
          rank: rank + 1,
        });
      }
    }

    const postIdsInBatch = batch.map(({ id }) => id);
    await db.$transaction(async (tx) => {
      await tx.teamMessageBoardPostTopCommenter.deleteMany({
        where: { postId: { in: postIdsInBatch } },
      });

      if (data.length > 0) {
        await tx.teamMessageBoardPostTopCommenter.createMany({ data });
      }
    });

    backfilled += batch.length;
    console.log(`Backfilled ${backfilled}/${postIds.length} posts`);
  }

  console.log(`Done. Backfilled ${backfilled} posts.`);
}

main()
  .catch(console.error)
  .finally(() => db.$disconnect());
