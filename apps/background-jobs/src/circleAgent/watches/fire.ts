import type { CircleAgentWatchFirePayload } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, HashSet, Option, Order } from "effect";
import {
  CircleAgentUnpromptedScheduling,
  UnpromptedAnchor,
  type UnpromptedOrigin,
  unpromptedJobKey,
} from "#circleAgent/unpromptedTypes";
import { WATCH_DAILY_FIRE_CAP, WATCH_DAILY_FIRE_WINDOW } from "./config.ts";
import { pauseSharedWatches } from "./sharedHome.ts";

interface ActiveWatch {
  readonly id: string;
  readonly organizationId: string;
  readonly teamId: string;
}

interface MarkWatchFiredOptions {
  readonly watchId: string;
  readonly hitIds: ReadonlyArray<string>;
  readonly sourceKey: string;
  readonly now: number;
}

const markWatchFired = Effect.fn("circleAgent.watches.markFired")(function* ({
  watchId,
  hitIds,
  sourceKey,
  now,
}: MarkWatchFiredOptions) {
  const db = yield* PrismaService;

  const marked = yield* db.circleAgentWatchHit.updateMany({
    where: { id: { in: [...hitIds] }, watchId, firedAt: null },
    data: { firedAt: new Date(now), turnSourceKey: sourceKey },
  });

  yield* db.circleAgentWatch
    .update({
      where: { id: watchId },
      data: { lastHitAt: new Date(now), hitCount: { increment: marked.count } },
    })
    .pipe(Effect.when(() => marked.count > 0));
});

interface FireWatchOptions {
  readonly watch: ActiveWatch;
  readonly hitIds: ReadonlyArray<string>;
  readonly now: number;
}

const fireWatch = Effect.fn("circleAgent.watches.fireWatch")(function* ({
  watch,
  hitIds,
  now,
}: FireWatchOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;
  const scheduling = yield* CircleAgentUnpromptedScheduling;

  const hits = yield* db.circleAgentWatchHit.findMany({
    where: { id: { in: [...hitIds] }, watchId: watch.id, verdict: "match", firedAt: null },
    select: { id: true },
  });
  const firing = Array.sort(
    Array.map(hits, ({ id }) => id),
    Order.string,
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.watch_id": watch.id,
    "circle_agent.watch_hits": firing.length,
  });

  if (!Array.isNonEmptyReadonlyArray(firing)) return;

  const firedTurns = yield* db.circleAgentWatchHit.findMany({
    where: {
      watchId: watch.id,
      firedAt: { gte: new Date(now - Duration.toMillis(WATCH_DAILY_FIRE_WINDOW)) },
      turnSourceKey: { not: null },
    },
    distinct: ["turnSourceKey"],
    select: { turnSourceKey: true },
  });
  const runKey = `${watch.id}-${Array.join(firing, ".")}`;
  const origin: UnpromptedOrigin = { _tag: "Watch", watchId: watch.id, hitIds: firing };
  const sourceKey = unpromptedJobKey({ origin, sourceKey: runKey });
  const outcome = yield* Effect.if(firedTurns.length >= WATCH_DAILY_FIRE_CAP, {
    onTrue: () => Effect.succeed("capped" as const),
    onFalse: () =>
      scheduling.schedule({
        organizationId: watch.organizationId,
        circleId: watch.teamId,
        sourceKey: runKey,
        anchor: UnpromptedAnchor.NewMessage({ teamId: watch.teamId }),
        origin,
        connectionMemberId: Option.none(),
      }),
  });
  const posted = outcome === "scheduled" || outcome === "duplicate";

  yield* Effect.annotateCurrentSpan({
    "circle_agent.watch_fired_today": firedTurns.length,
    "circle_agent.watch_fire_outcome": outcome,
  });

  yield* markWatchFired({ watchId: watch.id, hitIds: firing, sourceKey, now }).pipe(
    Effect.when(() => posted),
  );
  yield* analytics
    .forAgent({ orgId: watch.organizationId, circleId: watch.teamId })
    .capture("circle_agent_watch_matched", {
      conversation_count: firing.length,
      posted,
      $insert_id: sourceKey,
    });
});

export const fireCircleAgentWatch = Effect.fn("circleAgent.watches.fire")(function* ({
  watchId,
  hitIds,
}: CircleAgentWatchFirePayload) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const active = yield* db.circleAgentWatch
    .findUnique({
      where: { id: watchId },
      select: {
        id: true,
        organizationId: true,
        teamId: true,
        status: true,
        team: { select: { external: true } },
      },
    })
    .pipe(
      Effect.map((row) =>
        Option.filter(Option.fromNullable(row), ({ status }) => status === "active"),
      ),
    );
  const paused = yield* pauseSharedWatches(Option.toArray(active));
  const watch = Option.filter(active, ({ id }) => !HashSet.has(paused, id));

  yield* Effect.annotateCurrentSpan({
    "circle_agent.watch_id": watchId,
    "circle_agent.watch_active": Option.isSome(active),
    "circle_agent.watch_paused": HashSet.size(paused) > 0,
  });

  yield* Option.match(watch, {
    onNone: () => Effect.void,
    onSome: (open) => fireWatch({ watch: open, hitIds, now }),
  });
});
