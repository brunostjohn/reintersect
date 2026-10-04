import { PrismaService } from "@reintersect/database";
import { Effect, Match, Option, Schema } from "effect";
import { Notifications } from "#exports/services/notifications";
import { createJob } from "#lib/jobs/index";

export const ConnectCallMirrorNotify = createJob({
  id: "connect-call-mirror-notify",
  payload: Schema.Struct({
    mirrorId: Schema.String,
    notification: Schema.Literal("started", "summaryReady"),
  }),
  run: Effect.fn("ConnectCallMirrorNotifyJob.run")(function* ({ mirrorId, notification }) {
    const db = yield* PrismaService;
    const notify = yield* Notifications;

    const mirror = yield* db.connectCallMirror.findUnique({
      where: { id: mirrorId },
      select: { startedAt: true, summaryAt: true },
    });

    yield* Effect.annotateCurrentSpan({ mirrorId, notification, found: mirror !== null });

    yield* Match.value(notification).pipe(
      Match.when("started", () =>
        Effect.transposeMapOption(Option.fromNullable(mirror?.startedAt), (startedAt) =>
          notify("connect-call-started", {
            payload: { mirrorId },
            idempotencyKey: `${mirrorId}:${startedAt.getTime()}`,
          }),
        ),
      ),
      Match.when("summaryReady", () =>
        Effect.transposeMapOption(Option.fromNullable(mirror?.summaryAt), (summaryAt) =>
          notify("connect-call-summary-ready", {
            payload: { mirrorId },
            idempotencyKey: `${mirrorId}:${summaryAt.getTime()}`,
          }),
        ),
      ),
      Match.exhaustive,
    );
  }),
});
