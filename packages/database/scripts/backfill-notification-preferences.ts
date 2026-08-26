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
  const legacyThreadFollows = await db.teamMessageBoardPostCommentThreadSubscriber.findMany({
    where: { notificationsMuted: null, receiveNotifications: true },
    select: {
      id: true,
      teamMemberId: true,
      comment: { select: { postId: true } },
    },
  });
  const postFollowPairs = Array.from(
    new Map(
      legacyThreadFollows.map(({ comment: { postId }, teamMemberId }) => [
        `${postId}:${teamMemberId}`,
        { postId, teamMemberId },
      ]),
    ).values(),
  );

  const createdPostFollows = await db.teamMessageBoardPostSubscriber.createMany({
    data: postFollowPairs.map(({ postId, teamMemberId }) => ({
      id: createId(),
      notificationPreference: "following" as const,
      postId,
      receiveNotifications: true,
      teamMemberId,
    })),
    skipDuplicates: true,
  });
  const updatedPostFollows = await db.$transaction(
    postFollowPairs.map(({ postId, teamMemberId }) =>
      db.teamMessageBoardPostSubscriber.updateMany({
        where: {
          postId,
          teamMemberId,
          OR: [
            { notificationPreference: "default" },
            { notificationPreference: null, receiveNotifications: true },
          ],
        },
        data: { notificationPreference: "following", receiveNotifications: true },
      }),
    ),
  );

  const [postRows, positiveThreadRows, negativeThreadRows] = await db.$transaction([
    db.$executeRaw`
      UPDATE "TeamMessageBoardPostSubscriber"
      SET "notificationPreference" = CASE
        WHEN "receiveNotifications" THEN 'following'::"PostNotificationPreference"
        ELSE 'muted'::"PostNotificationPreference"
      END
      WHERE "notificationPreference" IS NULL`,
    db.teamMessageBoardPostCommentThreadSubscriber.updateMany({
      where: {
        id: { in: legacyThreadFollows.map(({ id }) => id) },
        notificationsMuted: null,
        receiveNotifications: true,
      },
      data: { notificationsMuted: false },
    }),
    db.teamMessageBoardPostCommentThreadSubscriber.updateMany({
      where: { notificationsMuted: null, receiveNotifications: false },
      data: { notificationsMuted: true },
    }),
  ]);
  const postFollowRows =
    createdPostFollows.count +
    updatedPostFollows.reduce((count, result) => count + result.count, 0);
  const threadRows = positiveThreadRows.count + negativeThreadRows.count;

  console.log(
    `Backfilled ${postRows} post notification preferences, ${postFollowRows} legacy thread follows, and ${threadRows} thread notification mutes.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
