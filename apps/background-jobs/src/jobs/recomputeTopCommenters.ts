import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { RecomputeTopCommentersDefinition } from "#jobDefinitions/recomputeTopCommenters";
import { implementJob } from "#lib/jobs/index";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

export const RecomputeTopCommenters = implementJob(RecomputeTopCommentersDefinition, {
  run: Effect.fn("RecomputeTopCommentersJob.run")(function* ({ postId }, _mutationId) {
    yield* Effect.annotateCurrentSpan({ postId });
    yield* Effect.log(`Recomputing top commenters for post ${postId}`);

    const db = yield* PrismaService;
    yield* db.$transaction(
      Effect.gen(function* () {
        const grouped = yield* db.teamMessageBoardPostComment.groupBy({
          by: ["authorId"],
          where: {
            ...PUBLISHED_COMMENT,
            postId,
            author: { kind: "member" },
          },
          _count: { authorId: true },
          orderBy: [{ _count: { authorId: "desc" } }, { authorId: "asc" }],
          take: 3,
        });
        yield* db.teamMessageBoardPostTopCommenter.deleteMany({ where: { postId } });
        if (grouped.length > 0) {
          yield* db.teamMessageBoardPostTopCommenter.createMany({
            data: grouped.map((row, i) => ({
              id: createId(),
              postId,
              memberId: row.authorId,
              rank: i + 1,
            })),
          });
        }
      }),
    );
  }),
});
