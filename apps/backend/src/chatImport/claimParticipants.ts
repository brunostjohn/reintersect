import { PrismaService } from "@reintersect/database";
import { conversationMemberId } from "@reintersect/database/circleChat";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect } from "effect";

interface RecordClaimedParticipantsOptions {
  readonly memberId: string;
  readonly postIds: ReadonlyArray<string>;
}

export const recordClaimedParticipants = Effect.fn("chatImport.recordClaimedParticipants")(
  function* ({ memberId, postIds }: RecordClaimedParticipantsOptions) {
    const db = yield* PrismaService;

    const conversationIds = Array.dedupe(postIds);

    if (!Array.isNonEmptyReadonlyArray(conversationIds)) return;

    const rowIds = Array.map(conversationIds, (postId) => conversationMemberId(postId, memberId));

    const participants = yield* db.$executeRaw(Prisma.sql`
      INSERT INTO "ConversationMember" (
        "id", "teamId", "postId", "memberId", "participant", "messageCount", "lastMessageAt",
        "createdAt", "updatedAt"
      )
      SELECT claimed."id", card."teamId", card."id", ${memberId}, true, count(*)::int,
        max(authored."createdAt"), (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
      FROM unnest(${conversationIds}::text[], ${rowIds}::text[]) AS claimed("postId", "id")
      JOIN "ConversationCard" AS card ON card."id" = claimed."postId"
      JOIN (
        SELECT post."id" AS "postId", post."createdAt"
        FROM "TeamMessageBoardPost" AS post
        WHERE post."id" = ANY(${conversationIds}::text[]) AND post."authorId" = ${memberId}
        UNION ALL
        SELECT message."postId", message."createdAt"
        FROM "TeamMessageBoardPostComment" AS message
        WHERE message."postId" = ANY(${conversationIds}::text[])
          AND message."authorId" = ${memberId}
          AND message."internal" = false
          AND message."uploadStaged" = false
      ) AS authored ON authored."postId" = claimed."postId"
      GROUP BY claimed."id", card."teamId", card."id"
      ON CONFLICT ("postId", "memberId") DO UPDATE SET
        "participant" = true,
        "messageCount" = EXCLUDED."messageCount",
        "lastMessageAt" = EXCLUDED."lastMessageAt",
        "updatedAt" = EXCLUDED."updatedAt"
    `);
    const cards = yield* db.$executeRaw(Prisma.sql`
      UPDATE "ConversationCard"
      SET "updatedAt" = (now() AT TIME ZONE 'UTC')
      WHERE "id" = ANY(${conversationIds}::text[])
    `);

    yield* Effect.annotateCurrentSpan({
      "chat_import.claimed_participants": participants,
      "chat_import.claimed_cards": cards,
    });
  },
);
