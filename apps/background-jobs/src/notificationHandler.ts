import type { Job } from "bullmq";
import type { WorkerData } from "@/lib/jobs/types";
import { Array, Effect, Layer, Sink, Stream } from "effect";
import { FailedToFindNotificationForJobError } from "@/exports/errors";
import { NotificationStream } from "@/services";
import { type AllNotificationPayloadTypes, notifications } from "./notificationsList";

export const NotificationsLive = Layer.effectDiscard(
  Effect.gen(function* () {
    const ns = yield* NotificationStream;
    const stream = yield* ns.getStream;

    const sink = Sink.forEach(
      Effect.fn("notifications.sink.forEach")(function* (
        queuedJob: Job<
          WorkerData<AllNotificationPayloadTypes> & { actorId: string; notificationId: string }
        >,
      ) {
        const {
          name,
          data: { actorId, payload },
        } = queuedJob;

        yield* Effect.logTrace(`running notification job for ${name}`);

        const notification = yield* Array.findFirst(notifications, matchesName(name)).pipe(
          Effect.onError((cause) =>
            Effect.gen(function* () {
              yield* Effect.annotateCurrentSpan({ foundJob: false });
              yield* Effect.logError(`failed to find notification job with id ${name}`, { cause });
            }),
          ),
        );

        yield* Effect.annotateCurrentSpan({
          jobId: notification.id,
          foundJob: true,
        });
        yield* Effect.logTrace(`found notification job ${notification.id} for name ${name}`);

        yield* runResolvedJob({
          job: notification,
          actorId,
          name,
          payload,
        }).pipe(
          Effect.catchAll((cause) =>
            Effect.gen(function* () {
              yield* Effect.logError(`failed to run notification job ${notification.id}`, {
                cause,
              });
              yield* Effect.annotateCurrentSpan({ failed: true });
              return yield* Effect.succeed(void 0);
            }),
          ),
          Effect.andThen(() =>
            Effect.gen(function* () {
              yield* Effect.logDebug(`successfully ran notification job ${notification.id}`);
              yield* Effect.annotateCurrentSpan({ success: true });
              return yield* Effect.succeed(void 0);
            }),
          ),
        );
      }),
    );

    yield* Stream.run(stream, sink);
  }).pipe(Effect.withSpan("notifications.layer")),
);

const matchesName = (name: string) => (notification: (typeof notifications)[number]) =>
  notification.isDigested
    ? notification.first.isJob(name) || notification.digested.isJob(name)
    : notification.isJob(name);

interface RunResolvedJobOptions {
  job: (typeof notifications)[number];
  actorId: string | undefined;
  payload: { [key: string]: unknown };
  name: string;
}

const runResolvedJob = Effect.fn("runResolvedJob")(function* ({
  job,
  actorId,
  name,
  payload: payloadUnknown,
}: RunResolvedJobOptions) {
  if (!job.isDigested) {
    const payload = yield* job.parsePayload(payloadUnknown);
    // todo: fix type error
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return yield* job.run(payload as any, { actorId });
  }

  const { digested, first } = job;

  if (first.isJob(name)) {
    const payload = yield* first.parsePayload(payloadUnknown);
    // todo: fix type error
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return yield* first.run(payload as any, { actorId });
  }

  if (digested.isJob(name)) {
    const payload = yield* digested.parsePayload(payloadUnknown);
    // todo: fix type error
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return yield* digested.run(payload as any);
  }

  return yield* Effect.fail(new FailedToFindNotificationForJobError({ jobId: name }));
});
