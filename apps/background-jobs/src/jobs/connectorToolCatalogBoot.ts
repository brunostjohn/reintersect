import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Duration, Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { IS_TEST_ENVIRONMENT } from "#instrumentEnvironment";

const BOOT_SYNC_WINDOW = Duration.hours(1);

const BOOT_SYNC_ATTEMPTS = 3;

const BOOT_SYNC_BACKOFF = { type: "exponential", delay: 30_000, jitter: 0.2 } as const;

const scheduleBootSync = Effect.gen(function* () {
  const schedule = yield* BackgroundJobs;

  const now = yield* Clock.currentTimeMillis;

  yield* schedule("sync-connector-tool-catalog", {
    payload: { onlyWhenEmpty: true },
    idempotencyKey: `boot-${Math.floor(now / Duration.toMillis(BOOT_SYNC_WINDOW))}`,
    attempts: BOOT_SYNC_ATTEMPTS,
    backoff: BOOT_SYNC_BACKOFF,
  });
}).pipe(logAndIgnoreFailure({ label: "Could not schedule the boot connector tool catalog sync" }));

export const ConnectorToolCatalogBootLive = Layer.effectDiscard(
  Effect.when(scheduleBootSync, () => !IS_TEST_ENVIRONMENT),
);
