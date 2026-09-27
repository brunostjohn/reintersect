import { PrismaService } from "@reintersect/database";
import { Array, Effect, Function, Layer, Order, pipe, Record, Schema } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { makeRpc } from "#retoolRpc/make";
import { VideoScheduling } from "#videos/scheduling";
import { VideoSchedulerLive } from "#videos/videoScheduler";

const TOP_ORGANIZATIONS = 50;

export const RetryFailedVideoIngestsPayload = Schema.Struct({
  dryRun: Schema.optionalWith(
    Schema.Boolean.annotations({
      title: "dryRun",
      description: "Whether to count the failed ingests without scheduling anything",
    }),
    { default: () => true },
  ),
});

const byCountDescending = Order.mapInput(
  Order.reverse(Order.number),
  ({ count }: { readonly count: number }) => count,
);

const logScheduleFailure = (fileUploadId: string) => (cause: unknown) =>
  Effect.logWarning("Failed to reschedule a failed video ingest", { cause, fileUploadId }).pipe(
    Effect.as(false),
  );

export const RetryFailedVideoIngestsRpc = makeRpc({
  name: "RetryFailedVideoIngests",
  payload: RetryFailedVideoIngestsPayload.pipe(Schema.asSchema),
  run: Effect.fn("retryFailedVideoIngests")(
    function* ({ dryRun }) {
      const db = yield* PrismaService;
      const videos = yield* VideoScheduling;

      yield* Effect.annotateCurrentSpan({ dryRun });

      const failed = yield* db.videoAsset.findMany({
        where: { status: "Errored", muxAssetId: null },
        select: { fileUploadId: true, orgId: true },
        orderBy: { fileUploadId: "asc" },
      });
      const byOrganization = pipe(
        Array.groupBy(failed, ({ orgId }) => orgId),
        Record.toEntries,
        Array.map(([organizationId, rows]) => ({ organizationId, count: rows.length })),
        Array.sort(byCountDescending),
        Array.take(TOP_ORGANIZATIONS),
      );
      const outcomes = yield* Effect.forEach(
        dryRun ? [] : failed,
        ({ fileUploadId }) =>
          videos.scheduleIngest(fileUploadId).pipe(
            Effect.as(true),
            Effect.catchTags({
              AddJobError: logScheduleFailure(fileUploadId),
              GetQueueError: logScheduleFailure(fileUploadId),
            }),
          ),
        { discard: false },
      );
      const scheduled = Array.filter(outcomes, Function.identity).length;

      yield* Effect.annotateCurrentSpan({ total: failed.length, scheduled });

      return { dryRun, total: failed.length, scheduled, byOrganization };
    },
    Effect.provide(
      VideoSchedulerLive.pipe(Layer.provide(BackgroundJobs.DefaultWithoutDependencies)),
    ),
  ),
});
