import { Job } from "bullmq";
import { ZodObject, z } from "zod";

export interface CreateJobOptions<
  Validator extends ZodObject<T>,
  T extends z.ZodRawShape,
  Shape extends z.infer<Validator>,
> {
  id: string;
  payload: Validator;
  run: (payload: Shape) => void | Promise<void>;
}

export const createJob = <
  Validator extends ZodObject<T>,
  T extends z.ZodRawShape,
  Shape extends z.infer<Validator>,
>({
  id,
  payload,
  run,
}: CreateJobOptions<Validator, T, Shape>) => ({
  id,
  payload,
  run,
  isJob: (jobId: string) => jobId.startsWith(id),
  parsePayload: (payloadUnknown: unknown) => payload.parse(payloadUnknown) as Shape,
  runWrapped(job: Job) {
    const payload = this.parsePayload(job.data);
    return this.run(payload);
  },
});
