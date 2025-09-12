import { Job } from "bullmq";
import { ZodObject, z } from "zod";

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
    runWrapped(data: Job["data"]) {
      const payload = this.parsePayload(data);
      return this.run(payload);
    },
  }) as const;
