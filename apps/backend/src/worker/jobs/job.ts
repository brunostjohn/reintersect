import { Job } from "bullmq";
import { ZodObject, z } from "zod";
import { continueTrace, startSpan } from "@sentry/node";

export interface CreateJobOptions<
  Id extends string,
  Validator extends ZodObject<T>,
  T extends z.ZodRawShape,
  Shape extends z.infer<Validator>,
> {
  id: Id;
  payload: Validator;
  run: (payload: Shape) => void | Promise<void>;
}

export interface CreateJobReturn<
  Id extends string,
  Validator extends ZodObject<T>,
  T extends z.ZodRawShape,
  Shape extends z.infer<Validator>,
> {
  id: Id;
  payload: Validator;
  run: (payload: Shape) => void | Promise<void>;
  isJob: (jobId: string) => boolean;
  parsePayload: (payloadUnknown: unknown) => Shape;
  runWrapped: (job: Job) => void | Promise<void>;
}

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
              const returned = this.run(payload);
              if (returned instanceof Promise) {
                await returned;
              }
              parent.setStatus({ code: 1, message: "ok" });
            }
          );
        });
      });
    },
  }) as const;
