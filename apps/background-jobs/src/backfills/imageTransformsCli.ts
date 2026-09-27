import { BunRuntime } from "@effect/platform-bun";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { BackfillSchedulingLive } from "#backfills/central/scheduling";
import { startBackfill } from "#backfills/central/start";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

const BackfillLive = Layer.mergeAll(
  PrismaService.Default.pipe(Layer.provide(LivePrismaLayer)),
  BackfillSchedulingLive.pipe(Layer.provide(BackgroundJobs.Default)),
);

startBackfill({
  actor: "cli",
  request: {
    backfillId: "image-transforms",
    mode: "execute",
    scope: { kind: "all" },
    parameters: {},
    requestId: createId(),
  },
}).pipe(
  Effect.tap(({ id }) => Effect.logInfo("Image transform backfill enqueued", { runId: id })),
  Effect.provide(BackfillLive),
  Effect.scoped,
  BunRuntime.runMain,
);
