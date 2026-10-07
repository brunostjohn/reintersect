import type { LaneLeaseOptions, LaneRunner } from "#connect/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { withLinkedRootSpan } from "@reintersect/effect/utils";
import { Clock, Effect, FiberMap, Layer, Metric, Option, Schedule, Schema, Stream } from "effect";
import { drainLane } from "#connect/lane";
import { acquireLaneLease, mintLaneOwner, releaseLaneLease, renewLaneLease } from "#connect/lease";
import {
  CONNECT_DRAIN_FAILURE_BACKOFF,
  CONNECT_DRAIN_POLL_INTERVAL,
  CONNECT_LANE_BATCH,
  CONNECT_LANE_CONCURRENCY,
  CONNECT_LANE_SELECTION_LIMIT,
  ConnectWake,
} from "#connect/types";

const ReadyLanes = Schema.Array(Schema.Struct({ targetPeerId: Schema.String }));

const PausedLaneCount = Schema.Tuple(Schema.Struct({ paused: Schema.Number }));

const lanesPaused = Metric.gauge("connect_lane_paused");

export const ConnectWakePollOnly = Layer.succeed(ConnectWake, { signals: Stream.never });

const drainLeasedLane = (lease: LaneLeaseOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const acquired = yield* acquireLaneLease(lease);

    if (!acquired) {
      return;
    }

    yield* Effect.gen(function* () {
      const targetPeer = yield* db.teamConnectionPeer.findUnique({ where: { id: lease.peerId } });
      const outcome = yield* Effect.transposeMapOption(Option.fromNullable(targetPeer), (peer) =>
        drainLane({ targetPeer: peer, owner: lease.owner }),
      );
      const fullBatch = Option.exists(
        outcome,
        ({ _tag, processed }) => _tag === "drained" && processed === CONNECT_LANE_BATCH,
      );

      return yield* Effect.if(fullBatch, {
        onTrue: () => renewLaneLease(lease),
        onFalse: () => Effect.succeed(false),
      });
    }).pipe(
      Effect.repeat({ while: (continues) => continues }),
      Effect.ensuring(
        releaseLaneLease(lease).pipe(
          Effect.catchAll((cause) =>
            Effect.logWarning("connect lane lease release failed", { peerId: lease.peerId, cause }),
          ),
        ),
      ),
    );
  }).pipe(Effect.withSpan("connect.lane", { root: true, attributes: { peerId: lease.peerId } }));

export const makeLaneRunner = (owner: string) =>
  Effect.gen(function* () {
    const lanes = yield* FiberMap.make<string, void, never>();
    const permits = yield* Effect.makeSemaphore(CONNECT_LANE_CONCURRENCY);

    return { owner, lanes, permits };
  });

export const startReadyLanes = ({ owner, lanes, permits }: LaneRunner) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const now = new Date(yield* Clock.currentTimeMillis);
    const ready = yield* db
      .$queryRaw(Prisma.sql`
        SELECT d."targetPeerId"
        FROM "ConnectDelivery" d
        JOIN "TeamConnectionPeer" p ON p."id" = d."targetPeerId"
        WHERE d."state" = 'pending'
          AND p."status" = 'active'
          AND (p."pausedUntil" IS NULL OR p."pausedUntil" <= ${now})
        GROUP BY d."targetPeerId"
        ORDER BY min(d."id")
        LIMIT ${CONNECT_LANE_SELECTION_LIMIT}
      `)
      .pipe(Effect.flatMap(Schema.decodeUnknown(ReadyLanes)));
    const [{ paused }] = yield* db
      .$queryRaw(Prisma.sql`
        SELECT count(DISTINCT d."targetPeerId")::int AS "paused"
        FROM "ConnectDelivery" d
        JOIN "TeamConnectionPeer" p ON p."id" = d."targetPeerId"
        WHERE d."state" = 'pending'
          AND (p."status" = 'paused' OR (p."status" = 'active' AND p."pausedUntil" > ${now}))
      `)
      .pipe(Effect.flatMap(Schema.decodeUnknown(PausedLaneCount)));

    yield* Metric.set(lanesPaused, paused);

    return yield* Effect.forEach(ready, ({ targetPeerId }) =>
      FiberMap.run(
        lanes,
        targetPeerId,
        drainLeasedLane({ peerId: targetPeerId, owner }).pipe(
          permits.withPermits(1),
          Effect.catchAllCause((cause) =>
            Effect.logError("connect lane drain failed", { peerId: targetPeerId, cause }),
          ),
        ),
        { onlyIfMissing: true },
      ),
    );
  });

export const ConnectDrainLive = Layer.scopedDiscard(
  Effect.gen(function* () {
    const wake = yield* ConnectWake;
    const owner = yield* mintLaneOwner;
    const runner = yield* makeLaneRunner(owner);

    const ticks = Stream.fromSchedule(
      Schedule.jittered(Schedule.spaced(CONNECT_DRAIN_POLL_INTERVAL)),
    );
    const pass = startReadyLanes(runner).pipe(
      withLinkedRootSpan("connect.drain.poll"),
      Effect.catchAllCause((cause) =>
        Effect.logError("connect drain pass failed", { cause }).pipe(
          Effect.zipRight(Effect.sleep(CONNECT_DRAIN_FAILURE_BACKOFF)),
        ),
      ),
    );

    yield* Stream.concat(
      Stream.make(undefined),
      Stream.merge(wake.signals, Stream.as(ticks, undefined)),
    ).pipe(
      Stream.buffer({ capacity: 1, strategy: "dropping" }),
      Stream.runForEach(() => pass),
      Effect.forkScoped,
    );
  }),
);
