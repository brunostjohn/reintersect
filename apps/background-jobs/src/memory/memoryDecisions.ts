import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, pipe } from "effect";

export interface MemoryDecision {
  readonly crossable: boolean;
  readonly decisionId: string;
  readonly outcome: string;
  readonly postId: string;
  readonly settledAt: Date;
  readonly teamSlug: string;
  readonly title: string;
}

export interface MemoryDecisionsInCircleOptions {
  readonly memoryIds: ReadonlyArray<string>;
  readonly teamId: string;
}

export const memoryDecisionsInCircle = Effect.fn("memory.decisions.inCircle")(function* ({
  memoryIds,
  teamId,
}: MemoryDecisionsInCircleOptions) {
  const db = yield* PrismaService;

  if (memoryIds.length === 0) return HashMap.empty<string, MemoryDecision>();

  const rows = yield* db.agentMemoryProvenance.findMany({
    where: { memoryId: { in: [...memoryIds] }, decisionId: { not: null }, post: { teamId } },
    select: {
      memoryId: true,
      decisionId: true,
      postId: true,
      decision: {
        select: { titleText: true, summaryText: true, createdAt: true, crossable: true },
      },
      post: { select: { team: { select: { slug: true } } } },
    },
  });

  return HashMap.fromIterable(
    Array.filterMap(rows, (row) =>
      pipe(
        Option.all({
          decision: Option.fromNullable(row.decision),
          decisionId: Option.fromNullable(row.decisionId),
          post: Option.fromNullable(row.post),
          postId: Option.fromNullable(row.postId),
        }),
        Option.map(
          ({ decision, decisionId, post, postId }) =>
            [
              row.memoryId,
              {
                crossable: decision.crossable,
                decisionId,
                outcome: decision.summaryText,
                postId,
                settledAt: decision.createdAt,
                teamSlug: post.team.slug,
                title: decision.titleText,
              } satisfies MemoryDecision,
            ] as const,
        ),
      ),
    ),
  );
});
