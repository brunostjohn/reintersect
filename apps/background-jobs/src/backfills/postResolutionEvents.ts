import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import {
  lockResolutionPostInTransaction,
  recordPostResolutionActivityInTransaction,
} from "#decisions/resolutionActivity";

const DECISION_BATCH_SIZE = 100;

interface PostResolutionBackfillState {
  cursor: string | null;
  done: boolean;
  scannedDecisions: number;
  missingEvents: number;
  createdEvents: number;
  skippedDecisions: number;
}

interface BackfillPostResolutionEventsOptions {
  apply: boolean;
}

export const backfillPostResolutionEvents = Effect.fn("postResolutionEventsBackfill.run")(
  function* ({ apply }: BackfillPostResolutionEventsOptions) {
    const db = yield* PrismaService;

    const initialState: PostResolutionBackfillState = {
      cursor: null,
      done: false,
      scannedDecisions: 0,
      missingEvents: 0,
      createdEvents: 0,
      skippedDecisions: 0,
    };
    const result = yield* Effect.iterate(initialState, {
      while: ({ done }) => !done,
      body: (state) =>
        Effect.gen(function* () {
          const decisions = yield* db.teamMessageBoardPostDecision.findMany({
            where: state.cursor === null ? undefined : { id: { gt: state.cursor } },
            select: {
              id: true,
              postId: true,
              post: { select: { teamId: true } },
              event: { select: { id: true } },
            },
            orderBy: { id: "asc" },
            take: DECISION_BATCH_SIZE,
          });
          const missing = decisions.filter((decision) => decision.event === null);
          const created = yield* Effect.forEach(
            missing,
            (candidate) =>
              Effect.gen(function* () {
                if (!apply) return 0;

                return yield* db.$transaction(
                  Effect.gen(function* () {
                    yield* lockResolutionPostInTransaction(candidate.post.teamId, candidate.postId);

                    const decision = yield* db.teamMessageBoardPostDecision.findFirst({
                      where: { id: candidate.id, post: { teamId: candidate.post.teamId } },
                      select: { id: true, postId: true, createdAt: true, resolvedById: true },
                    });

                    if (decision === null) return 0;

                    const inserted = yield* recordPostResolutionActivityInTransaction({
                      decision,
                      teamId: candidate.post.teamId,
                    });

                    return inserted.created ? 1 : 0;
                  }),
                );
              }),
            { concurrency: 1 },
          ).pipe(Effect.map(Array.reduce(0, (total, count) => total + count)));
          const progress = {
            cursor: Option.getOrNull(Option.map(Array.last(decisions), (decision) => decision.id)),
            done: decisions.length < DECISION_BATCH_SIZE,
            scannedDecisions: state.scannedDecisions + decisions.length,
            missingEvents: state.missingEvents + missing.length,
            createdEvents: state.createdEvents + created,
            skippedDecisions: state.skippedDecisions + (apply ? missing.length - created : 0),
          };

          yield* Effect.logInfo("Post resolution event backfill progress", { apply, ...progress });

          return progress;
        }),
    });

    return {
      apply,
      scannedDecisions: result.scannedDecisions,
      missingEvents: result.missingEvents,
      createdEvents: result.createdEvents,
      skippedDecisions: result.skippedDecisions,
    };
  },
);
