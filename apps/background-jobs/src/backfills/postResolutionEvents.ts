import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import {
  loadPostResolutionHistory,
  lockResolutionPostInTransaction,
  recordPostResolutionActivityInTransaction,
} from "#decisions/resolutionActivity";

const POST_BATCH_SIZE = 100;

interface BackfillPostResolutionEventsOptions {
  apply: boolean;
}

export const backfillPostResolutionEvents = Effect.fn("postResolutionEventsBackfill.run")(
  function* ({ apply }: BackfillPostResolutionEventsOptions) {
    const db = yield* PrismaService;

    const initialState = {
      cursor: Option.none<string>(),
      done: false,
      scannedDecisions: 0,
      missingEvents: 0,
      createdEvents: 0,
      misclassifiedEvents: 0,
      reclassifiedEvents: 0,
      skippedDecisions: 0,
    };
    const result = yield* Effect.iterate(initialState, {
      while: ({ done }) => !done,
      body: (state) =>
        Effect.gen(function* () {
          const posts = yield* db.teamMessageBoardPost.findMany({
            where: {
              id: Option.match(state.cursor, { onNone: () => undefined, onSome: (gt) => ({ gt }) }),
              OR: [
                { decisions: { some: {} } },
                { events: { some: { kind: { in: ["postResolved", "postDecisionUpdated"] } } } },
              ],
            },
            select: { id: true, teamId: true },
            orderBy: { id: "asc" },
            take: POST_BATCH_SIZE,
          });
          const counts = yield* Effect.forEach(posts, (post) =>
            db.$transaction(
              Effect.gen(function* () {
                yield* lockResolutionPostInTransaction(post.teamId, post.id);

                const history = yield* loadPostResolutionHistory(post.id);
                const missing = Array.filter(
                  history.decisions,
                  (decision) => decision.event === null,
                );
                const misclassified = Array.filterMap(history.events, (event) => {
                  const kind =
                    event.sortPath === history.firstSortPath
                      ? "postResolved"
                      : "postDecisionUpdated";
                  return event.kind === kind
                    ? Option.none()
                    : Option.some({ id: event.id, kind } as const);
                });
                const created = yield* Effect.forEach(apply ? missing : [], (decision) =>
                  recordPostResolutionActivityInTransaction({ decision, teamId: post.teamId }),
                );
                const reclassified = yield* Effect.forEach(apply ? misclassified : [], (event) =>
                  db.teamMessageBoardPostEvent.update({
                    where: { id: event.id },
                    data: { kind: event.kind },
                  }),
                );
                const createdEvents = Array.filter(created, (event) => event.created).length;

                return {
                  scannedDecisions: history.decisions.length,
                  missingEvents: missing.length,
                  createdEvents,
                  misclassifiedEvents: misclassified.length,
                  reclassifiedEvents: reclassified.length,
                  skippedDecisions: apply ? missing.length - createdEvents : 0,
                };
              }),
            ),
          );
          const progress = Array.reduce(
            counts,
            {
              ...state,
              cursor: Option.map(Array.last(posts), (post) => post.id),
              done: posts.length < POST_BATCH_SIZE,
            },
            (total, count) => ({
              ...total,
              scannedDecisions: total.scannedDecisions + count.scannedDecisions,
              missingEvents: total.missingEvents + count.missingEvents,
              createdEvents: total.createdEvents + count.createdEvents,
              misclassifiedEvents: total.misclassifiedEvents + count.misclassifiedEvents,
              reclassifiedEvents: total.reclassifiedEvents + count.reclassifiedEvents,
              skippedDecisions: total.skippedDecisions + count.skippedDecisions,
            }),
          );

          yield* Effect.logInfo("Post resolution event backfill progress", { apply, ...progress });

          return progress;
        }),
    });

    return {
      apply,
      scannedDecisions: result.scannedDecisions,
      missingEvents: result.missingEvents,
      createdEvents: result.createdEvents,
      misclassifiedEvents: result.misclassifiedEvents,
      reclassifiedEvents: result.reclassifiedEvents,
      skippedDecisions: result.skippedDecisions,
    };
  },
);
