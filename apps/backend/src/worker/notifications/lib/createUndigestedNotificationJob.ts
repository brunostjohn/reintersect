import { z, ZodObject } from "zod";
import type {
  CreateUndigestedNotificationJobOptions,
  CreateUndigestedNotificationJobReturn,
} from "./createNotificationJobTypes";
import { Job } from "bullmq";
import { continueTrace, startSpan } from "@sentry/node";
import { createNotifications, extract } from "./utils";
import { captureException } from "@sentry/node";

export const createUndigestedNotificationJob = <
  Id extends string,
  Validator extends ZodObject<T>,
  T extends z.ZodRawShape,
  Shape extends z.infer<Validator>,
>({
  id,
  payload,
  membersToNotify,
  create,
}: CreateUndigestedNotificationJobOptions<
  Id,
  Validator,
  T,
  Shape
>): CreateUndigestedNotificationJobReturn<Id, Validator, T, Shape> => ({
  id,
  payload,
  isDigested: false,
  run: async (payload, actorId) => {
    const members = await extract(membersToNotify)(payload, actorId);
    const notification = await create(payload);
    await createNotifications(members, { ...notification, notificationType: id });
  },
  isJob: (jobId) => jobId.startsWith(id),
  parsePayload: (payloadUnknown) => payload.parse(payloadUnknown) as Shape,
  async runWrapped({
    data: { payload: payloadMaybe, id, timestamp, sentryTrace, sentryBaggage, jobId, actorId },
    attemptsMade,
  }: Job) {
    const payload = this.parsePayload(payloadMaybe);

    await continueTrace({ sentryTrace, baggage: sentryBaggage }, async () => {
      await startSpan({ name: "background-jobs-consumer" }, async (parent) => {
        await startSpan(
          {
            name: "background-jobs-consumer-run",
            op: "queue.process",
            attributes: {
              "messaging.message.id": id,
              "messaging.destination.name": jobId,
              "messaging.message.body.size": JSON.stringify(payload).length,
              "messaging.message.receive.latency": Date.now() - timestamp,
              "messaging.message.retry.count": attemptsMade,
            },
          },
          async () => {
            try {
              const returned = this.run(payload, actorId);
              if (returned instanceof Promise) {
                await returned;
              }
              parent.setStatus({ code: 1, message: "ok" });
            } catch (error) {
              captureException(
                error instanceof Error
                  ? error
                  : new Error(`Failed to run job ${id}`, { cause: error }),
                {
                  extra: {
                    payload,
                    actorId,
                    jobId,
                    id,
                    timestamp,
                    sentryTrace,
                    sentryBaggage,
                  },
                  tags: {
                    "background-jobs.job.id": jobId,
                    "background-jobs.job.name": id,
                    "background-jobs.job.type": "undigested",
                    "background-jobs.job.status": "failed",
                    "background-jobs.job.attempts": attemptsMade,
                  },
                }
              );
              parent.setStatus({ code: 0, message: "failed" });
              throw error;
            }
          }
        );
      });
    });
  },
});
