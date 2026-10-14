import type {
  LaneHaltReason,
  LaneLeaseOptions,
  LaneOrigin,
  LaneOutcome,
  LaneRunner,
} from "#connect/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { withLinkedRootSpan } from "@reintersect/effect/utils";
import {
  Array,
  Clock,
  Duration,
  Effect,
  FiberMap,
  HashMap,
  Layer,
  Metric,
  Option,
  Queue,
  Ref,
  Schedule,
  Schema,
  Stream,
} from "effect";
import { drainLane } from "#connect/lane";
import { acquireLaneLease, mintLaneOwner, releaseLaneLease, renewLaneLease } from "#connect/lease";
import {
  CONNECT_DRAIN_FAILURE_BACKOFF,
  CONNECT_DRAIN_POLL_INTERVAL,
  CONNECT_LANE_CONCURRENCY,
  CONNECT_LANE_SELECTION_LIMIT,
  CONNECT_RESUME_SLACK,
  ConnectWake,
} from "#connect/types";

const ReadyLanes = Schema.Array(Schema.Struct({ targetPeerId: Schema.String }));

const PausedLaneCount = Schema.Tuple(Schema.Struct({ paused: Schema.Number }));

const lanesPaused = Metric.gauge("connect_lane_paused");

const RESUMABLE_HALTS: ReadonlyArray<LaneHaltReason> = ["rateLimited", "retryable"];

const TIMED_ORIGINS: ReadonlyArray<LaneOrigin> = ["boot", "poll"];

export const ConnectWakePollOnly = Layer.succeed(ConnectWake, { signals: Stream.never });

const drainLeasedLane = (lease: LaneLeaseOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const acquired = yield* acquireLaneLease(lease);

    if (!acquired) return Option.none<LaneOutcome>();

    return yield* Effect.gen(function* () {
      const targetPeer = yield* db.teamConnectionPeer.findUnique({ where: { id: lease.peerId } });
      const outcome = yield* Effect.transposeMapOption(Option.fromNullable(targetPeer), (peer) =>
        drainLane({ targetPeer: peer, owner: lease.owner }),
      );
      const moreMayWait = Option.exists(
        outcome,
        ({ _tag, processed }) => _tag === "drained" && processed > 0,
      );
      const continues = yield* Effect.if(moreMayWait, {
        onTrue: () => renewLaneLease(lease),
        onFalse: () => Effect.succeed(false),
      });

      return { outcome, continues };
    }).pipe(
      Effect.repeat({ while: ({ continues }) => continues }),
      Effect.map(({ outcome }) => outcome),
      Effect.ensuring(
        releaseLaneLease(lease).pipe(
          Effect.catchAll((cause) =>
            Effect.logWarning("connect lane lease release failed", { peerId: lease.peerId, cause }),
          ),
        ),
      ),
    );
  });

interface LaneOptions {
  readonly runner: LaneRunner;
  readonly peerId: string;
}

const resumeWhenPauseEnds = Effect.fn("connect.lane.resume")(function* ({
  runner: { resumes, resumed },
  peerId,
}: LaneOptions) {
  const db = yield* PrismaService;

  const peer = yield* db.teamConnectionPeer.findUnique({
    where: { id: peerId },
    select: { pausedUntil: true },
  });
  const now = yield* Clock.currentTimeMillis;
  const pause = Option.map(Option.fromNullable(peer?.pausedUntil), (until) =>
    Duration.sum(Duration.millis(Math.max(until.getTime() - now, 0)), CONNECT_RESUME_SLACK),
  );

  yield* Effect.annotateCurrentSpan({
    peerId,
    pauseMs: Option.getOrElse(Option.map(pause, Duration.toMillis), () => 0),
  });
  yield* Effect.transposeMapOption(pause, (duration) =>
    FiberMap.run(
      resumes,
      peerId,
      Effect.sleep(duration).pipe(Effect.zipRight(Queue.offer(resumed, undefined)), Effect.asVoid),
    ),
  );
});

const takeRearm = ({ runner: { running }, peerId }: LaneOptions) =>
  Ref.modify(running, (lanes) => {
    const rearmed = Option.flatten(HashMap.get(lanes, peerId));

    return [
      rearmed,
      Option.match(rearmed, {
        onNone: () => HashMap.remove(lanes, peerId),
        onSome: () => HashMap.set(lanes, peerId, Option.none<LaneOrigin>()),
      }),
    ] as const;
  });

interface ClaimLaneOptions extends LaneOptions {
  readonly origin: LaneOrigin;
}

const claimLane = ({ runner: { running }, peerId, origin }: ClaimLaneOptions) =>
  Ref.modify(running, (lanes) =>
    HashMap.has(lanes, peerId)
      ? ([false, HashMap.set(lanes, peerId, Option.some(origin))] as const)
      : ([true, HashMap.set(lanes, peerId, Option.none<LaneOrigin>())] as const),
  );

const runLane = ({ runner, peerId, origin }: ClaimLaneOptions) =>
  Effect.iterate(
    { origin, rearmed: true },
    {
      while: ({ rearmed }) => rearmed,
      body: (run) =>
        drainLeasedLane({ peerId, owner: runner.owner }).pipe(
          Effect.tap((outcome) =>
            Effect.when(resumeWhenPauseEnds({ runner, peerId }), () =>
              Option.exists(
                outcome,
                (ended) => ended._tag === "halted" && Array.contains(RESUMABLE_HALTS, ended.reason),
              ),
            ),
          ),
          Effect.withSpan("connect.lane", { root: true, attributes: { peerId } }),
          runner.permits.withPermits(1),
          Effect.annotateLogs({ connectLaneOrigin: run.origin }),
          Effect.annotateSpans({ "connect.lane.origin": run.origin }),
          Effect.catchAllCause((cause) =>
            Effect.logError("connect lane drain failed", { peerId, cause }),
          ),
          Effect.zipRight(takeRearm({ runner, peerId })),
          Effect.map(
            Option.match({
              onNone: () => ({ origin: run.origin, rearmed: false }),
              onSome: (next) => ({ origin: next, rearmed: true }),
            }),
          ),
        ),
    },
  ).pipe(Effect.asVoid);

export const makeLaneRunner = (owner: string) =>
  Effect.gen(function* () {
    const lanes = yield* FiberMap.make<string, void, never>();
    const resumes = yield* FiberMap.make<string, void, never>();
    const permits = yield* Effect.makeSemaphore(CONNECT_LANE_CONCURRENCY);
    const running = yield* Ref.make(HashMap.empty<string, Option.Option<LaneOrigin>>());
    const resumed = yield* Queue.sliding<void>(1);

    return { owner, lanes, resumes, permits, running, resumed } satisfies LaneRunner;
  });

const recordPausedLanes = Effect.gen(function* () {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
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
});

export const startReadyLanes = (runner: LaneRunner, origin: LaneOrigin = "poll") =>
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

    yield* Effect.annotateCurrentSpan({ origin, readyLanes: ready.length });

    const started = yield* Effect.forEach(ready, ({ targetPeerId }) =>
      claimLane({ runner, peerId: targetPeerId, origin }).pipe(
        Effect.flatMap((claimed) =>
          Effect.if(claimed, {
            onTrue: () =>
              Effect.asSome(
                FiberMap.run(
                  runner.lanes,
                  targetPeerId,
                  runLane({ runner, peerId: targetPeerId, origin }),
                ),
              ),
            onFalse: () => Effect.succeedNone,
          }),
        ),
      ),
    );

    return Array.getSomes(started);
  });

export const ConnectDrainLive = Layer.scopedDiscard(
  Effect.gen(function* () {
    const wake = yield* ConnectWake;
    const owner = yield* mintLaneOwner;
    const runner = yield* makeLaneRunner(owner);

    const ticks = Stream.fromSchedule(
      Schedule.jittered(Schedule.spaced(CONNECT_DRAIN_POLL_INTERVAL)),
    );
    const from =
      (origin: LaneOrigin) =>
      <A>(signals: Stream.Stream<A>) =>
        Stream.as(signals, origin);
    const pass = (origin: LaneOrigin) =>
      startReadyLanes(runner, origin).pipe(
        Effect.zipRight(
          Effect.when(recordPausedLanes, () => Array.contains(TIMED_ORIGINS, origin)),
        ),
        withLinkedRootSpan("connect.drain.poll"),
        Effect.catchAllCause((cause) =>
          Effect.logError("connect drain pass failed", { cause }).pipe(
            Effect.zipRight(Effect.sleep(CONNECT_DRAIN_FAILURE_BACKOFF)),
          ),
        ),
      );

    yield* Stream.make<[LaneOrigin]>("boot").pipe(
      Stream.concat(
        Stream.mergeAll(
          [
            from("wake")(wake.signals),
            from("poll")(ticks),
            from("resume")(Stream.fromQueue(runner.resumed)),
          ],
          { concurrency: "unbounded" },
        ),
      ),
      Stream.buffer({ capacity: 1, strategy: "dropping" }),
      Stream.runForEach(pass),
      Effect.forkScoped,
    );
  }),
);
