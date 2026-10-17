import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { adjustPostCounts } from "@reintersect/database/turnState";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Effect, Option } from "effect";

const POST_BATCH_SIZE = 100;

const executeRunWhere = {
  purpose: "execute",
  parentId: null,
  copiedFromId: null,
} satisfies Prisma.MemberAgentConversationWhereInput;

interface BackfillPostExecutionEventsOptions {
  apply: boolean;
}

export const backfillPostExecutionEvents = Effect.fn("postExecutionEventsBackfill.run")(function* ({
  apply,
}: BackfillPostExecutionEventsOptions) {
  const db = yield* PrismaService;

  const result = yield* Effect.iterate(
    {
      cursor: Option.none<string>(),
      done: false,
      scannedPosts: 0,
      missingEvents: 0,
      createdEvents: 0,
    },
    {
      while: ({ done }) => !done,
      body: (state) =>
        Effect.gen(function* () {
          const posts = yield* db.teamMessageBoardPost.findMany({
            where: {
              id: Option.match(state.cursor, {
                onNone: () => undefined,
                onSome: (gt) => ({ gt }),
              }),
              memberAgentConversations: { some: executeRunWhere },
            },
            select: { id: true },
            orderBy: { id: "asc" },
            take: POST_BATCH_SIZE,
          });
          const counts = yield* Effect.forEach(posts, (post) =>
            db.$transaction(
              Effect.gen(function* () {
                yield* db.$queryRaw(
                  Prisma.sql`SELECT "id" FROM "TeamMessageBoardPost" WHERE "id" = ${post.id} FOR UPDATE`,
                );

                const runs = yield* db.memberAgentConversation.findMany({
                  where: {
                    ...executeRunWhere,
                    initiatedFromPostId: post.id,
                    postExecutionEvent: null,
                  },
                  select: { id: true, memberId: true, createdAt: true },
                });

                if (!apply || runs.length === 0) {
                  return { missingEvents: runs.length, createdEvents: 0 };
                }

                const inserted = yield* db.teamMessageBoardPostEvent.createMany({
                  data: Array.map(runs, (run) => {
                    const id = deterministicUlid(
                      run.createdAt.getTime(),
                      `agent-execution:${run.id}`,
                    );

                    return {
                      id,
                      kind: "agentExecutionStarted" as const,
                      rootPostId: post.id,
                      sortPath: id,
                      actorMemberId: run.memberId,
                      agentConversationId: run.id,
                    };
                  }),
                  skipDuplicates: true,
                });
                yield* adjustPostCounts({
                  postId: post.id,
                  commentDelta: 0,
                  eventDelta: inserted.count,
                }).pipe(Effect.when(() => inserted.count > 0));

                return { missingEvents: runs.length, createdEvents: inserted.count };
              }),
            ),
          );

          return Array.reduce(
            counts,
            {
              ...state,
              cursor: Option.map(Array.last(posts), (post) => post.id),
              done: posts.length < POST_BATCH_SIZE,
              scannedPosts: state.scannedPosts + posts.length,
            },
            (total, count) => ({
              ...total,
              missingEvents: total.missingEvents + count.missingEvents,
              createdEvents: total.createdEvents + count.createdEvents,
            }),
          );
        }),
    },
  );

  return {
    apply,
    scannedPosts: result.scannedPosts,
    missingEvents: result.missingEvents,
    createdEvents: result.createdEvents,
  };
});
