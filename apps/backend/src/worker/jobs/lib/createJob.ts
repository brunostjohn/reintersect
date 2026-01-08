import { ZodObject, z } from "zod";
import type { CreateJobOptions } from "./jobTypes";
import { Job } from "bullmq";
import { captureException, continueTrace, startSpan } from "@sentry/node";

export const createJob = <
  Id extends string,
  Validator extends ZodObject<T>,
  T extends z.ZodRawShape,
  Shape extends z.infer<Validator>,
>({
  id,
  payload,
  run,
}: CreateJobOptions<Id, Validator, T, Shape>) =>
  ({
    id,
    payload,
    run,
    isJob: (jobId: string) => jobId.startsWith(id),
    parsePayload: (payloadUnknown: unknown) => payload.parse(payloadUnknown) as Shape,
    async runWrapped({
      data: { payload: payloadMaybe, id, timestamp, sentryTrace, sentryBaggage, jobId },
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
                const returned = this.run(payload);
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
                      id,
                      timestamp,
                      sentryTrace,
                      sentryBaggage,
                    },
                    tags: {
                      "background-jobs.job.id": jobId,
                      "background-jobs.job.name": id,
                      "background-jobs.job.type": id,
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
  }) as const;
