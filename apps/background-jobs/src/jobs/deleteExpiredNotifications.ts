import { PrismaService } from "@reintersect/database";
import { DateTime, Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";

const NOTIFICATION_RETENTION_MONTHS = 3;

export const DeleteExpiredNotifications = createJob({
  id: "delete-expired-notifications",
  payload: Schema.Struct({}),
  run: Effect.fn("DeleteExpiredNotificationsJob.run")(function* (_payload, _mutationId) {
    const db = yield* PrismaService;

    const cutoff = yield* DateTime.now.pipe(
      Effect.map(DateTime.subtract({ months: NOTIFICATION_RETENTION_MONTHS })),
      Effect.map(DateTime.toDateUtc),
    );
    const { count } = yield* db.notification.deleteMany({
      where: { createdAt: { lte: cutoff } },
    });

    yield* Effect.annotateCurrentSpan({ count, cutoff: cutoff.toISOString() });
    yield* Effect.logInfo("Deleted expired notifications", { count, cutoff });
  }),
});
