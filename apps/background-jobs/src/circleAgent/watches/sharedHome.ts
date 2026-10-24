import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option } from "effect";
import { connectedCircleIds } from "#services/connectedCircles";

interface WatchHome {
  readonly id: string;
  readonly teamId: string;
  readonly team: { readonly external: boolean };
}

export const pauseSharedWatches = Effect.fn("circleAgent.watches.pauseShared")(function* (
  watches: ReadonlyArray<WatchHome>,
) {
  const db = yield* PrismaService;

  const connected = yield* connectedCircleIds(Array.map(watches, ({ teamId }) => teamId));
  const shared = Array.filterMap(watches, ({ id, teamId, team }) =>
    Option.liftPredicate(id, () => team.external || HashSet.has(connected, teamId)),
  );

  yield* db.circleAgentWatch
    .updateMany({
      where: { id: { in: shared }, status: "active" },
      data: { status: "paused", pausedReason: "circleShared" },
    })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(shared)));

  yield* Effect.annotateCurrentSpan({ "circle_agent.watches_paused_shared": shared.length });

  return HashSet.fromIterable(shared);
});
