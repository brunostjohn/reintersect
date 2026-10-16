import type { AppLaneRunner } from "#apps/delivery/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Clock, Effect, FiberMap, Layer, Schedule, Schema, Stream } from "effect";
import { drainAppInstallLane } from "#apps/delivery/lane";
import {
  APP_DELIVERY_FAILURE_BACKOFF,
  APP_DELIVERY_LANE_BATCH,
  APP_DELIVERY_LANE_CONCURRENCY,
  APP_DELIVERY_LANE_SELECTION_LIMIT,
  APP_DELIVERY_POLL_INTERVAL,
} from "#apps/delivery/types";

const ReadyLanes = Schema.Array(Schema.Struct({ installId: Schema.String }));

const drainReadyLane = (installId: string) =>
  drainAppInstallLane(installId).pipe(
    Effect.repeat({
      while: (outcome) =>
        outcome._tag === "drained" && outcome.processed === APP_DELIVERY_LANE_BATCH,
    }),
    Effect.asVoid,
    Effect.withSpan("apps.delivery.lane", { root: true, attributes: { installId } }),
  );

export const startReadyAppLanes = ({ lanes, permits }: AppLaneRunner) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const now = new Date(yield* Clock.currentTimeMillis);
    const ready = yield* db
      .$queryRaw(Prisma.sql`
        SELECT d."installId"
        FROM "AppDelivery" d
        JOIN "AppInstall" i ON i."id" = d."installId"
        WHERE d."status" = 'Pending'
          AND d."class" = 'Lifecycle'
          AND d."nextAttemptAt" <= ${now}
          AND i."deliveryDisabledAt" IS NULL
          AND i."status" <> 'Suspended'
        GROUP BY d."installId"
        ORDER BY min(d."nextAttemptAt")
        LIMIT ${APP_DELIVERY_LANE_SELECTION_LIMIT}
      `)
      .pipe(Effect.flatMap(Schema.decodeUnknown(ReadyLanes)));

    return yield* Effect.forEach(ready, ({ installId }) =>
      FiberMap.run(
        lanes,
        installId,
        drainReadyLane(installId).pipe(
          permits.withPermits(1),
          Effect.catchAllCause((cause) =>
            Effect.logError("app delivery lane failed", { installId, cause }),
          ),
        ),
        { onlyIfMissing: true },
      ),
    );
  });

export const AppDeliveryDrainLive = Layer.scopedDiscard(
  Effect.gen(function* () {
    const lanes = yield* FiberMap.make<string, void, never>();
    const permits = yield* Effect.makeSemaphore(APP_DELIVERY_LANE_CONCURRENCY);

    const ticks = Stream.fromSchedule(
      Schedule.jittered(Schedule.spaced(APP_DELIVERY_POLL_INTERVAL)),
    );
    const pass = startReadyAppLanes({ lanes, permits }).pipe(
      Effect.catchAllCause((cause) =>
        Effect.logError("app delivery drain pass failed", { cause }).pipe(
          Effect.zipRight(Effect.sleep(APP_DELIVERY_FAILURE_BACKOFF)),
        ),
      ),
    );

    yield* Stream.concat(Stream.make(undefined), Stream.as(ticks, undefined)).pipe(
      Stream.buffer({ capacity: 1, strategy: "dropping" }),
      Stream.runForEach(() => pass),
      Effect.forkScoped,
    );
  }),
);
