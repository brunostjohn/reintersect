import type { SweptWatch, WatchSearchPlan } from "./types.ts";
import { circleAgentReaderCircleWhere, PrismaService } from "@reintersect/database";
import { circleAgentReader } from "@reintersect/database/circleAgent";
import { Array, Duration, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { loadCircleAudience } from "#circleAgent/circleAudience";
import { WATCH_SWEEP_LAG, WATCHED_CIRCLE_LIMIT } from "./config.ts";
import { pauseSharedWatches } from "./sharedHome.ts";

export interface WatchPlanOptions {
  readonly watch: SweptWatch;
  readonly watchedIds: ReadonlyArray<string>;
  readonly checkedThroughAt: Option.Option<Date>;
  readonly windowEnd: number;
}

export const watchSearchPlan = ({
  watch,
  watchedIds,
  checkedThroughAt,
  windowEnd,
}: WatchPlanOptions) => {
  const from = Math.max(
    watch.createdAt.getTime(),
    Option.match(checkedThroughAt, { onNone: () => 0, onSome: (at) => at.getTime() }),
  );
  const circleIds = pipe(
    watchedIds,
    Array.filter((id) => id !== watch.teamId),
    Array.take(WATCHED_CIRCLE_LIMIT),
  );

  return Option.liftPredicate(
    { watch, circleIds, window: { from, to: windowEnd } } satisfies WatchSearchPlan,
    () => from < windowEnd && Array.isNonEmptyReadonlyArray(circleIds),
  );
};

export interface LoadWatchScopeOptions {
  readonly organizationId: string;
  readonly now: number;
}

export const loadWatchScope = Effect.fn("circleAgent.watches.scope")(function* ({
  organizationId,
  now,
}: LoadWatchScopeOptions) {
  const db = yield* PrismaService;

  const windowEnd = now - Duration.toMillis(WATCH_SWEEP_LAG);
  const active = yield* db.circleAgentWatch.findMany({
    where: { organizationId, status: "active" },
    select: {
      id: true,
      teamId: true,
      topic: true,
      description: true,
      terms: true,
      createdAt: true,
      team: { select: { external: true } },
    },
    orderBy: { id: "asc" },
  });
  const paused = yield* pauseSharedWatches(active);
  const watches = Array.filter(active, ({ id }) => !HashSet.has(paused, id));
  const cursor = yield* db.circleAgentWatchSweep.findUnique({
    where: { organizationId },
    select: { checkedThroughAt: true },
  });
  const watched = yield* db.team.findMany({
    where: circleAgentReaderCircleWhere(circleAgentReader({ orgId: organizationId })),
    select: { id: true },
    orderBy: { id: "asc" },
    take: WATCHED_CIRCLE_LIMIT + 1,
  });
  const watchedIds = Array.map(watched, ({ id }) => id);
  const checkedThroughAt = Option.map(Option.fromNullable(cursor), (row) => row.checkedThroughAt);
  const plans = Array.filterMap(watches, (watch) =>
    watchSearchPlan({ watch, watchedIds, checkedThroughAt, windowEnd }),
  );
  const homes = Array.dedupe(Array.map(watches, ({ teamId }) => teamId));
  const audiences = yield* Effect.forEach(homes, (circleId) =>
    loadCircleAudience({ circleId, orgId: organizationId }).pipe(
      Effect.map((audience) => [circleId, HashSet.fromIterable(audience)] as const),
    ),
  );
  const audienceByHome = HashMap.fromIterable(audiences);
  const watchedSet = HashSet.fromIterable(watchedIds);
  const audienceOf = (homeId: string) =>
    pipe(
      HashMap.get(audienceByHome, homeId),
      Option.getOrElse(() => HashSet.empty<string>()),
      HashSet.intersection(watchedSet),
    );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.watches_active": watches.length,
    "circle_agent.watches_planned": plans.length,
    "circle_agent.watched_circles": watchedIds.length,
  });

  return { watches, plans, watchedIds, windowEnd, audienceOf };
});
