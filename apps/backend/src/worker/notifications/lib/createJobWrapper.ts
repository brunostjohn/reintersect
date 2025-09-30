import { z, ZodObject } from "zod";
import type {
  CreateNotificationJobOptions,
  CreateNotificationJobReturn,
  DigestOptions,
} from "./createNotificationJobTypes";
import { createDigestedNotificationJob } from "./createDigestedNotificationJob";
import { createUndigestedNotificationJob } from "./createUndigestedNotificationJob";

export const createNotificationJob = <
  Id extends string,
  Validator extends ZodObject<T>,
  T extends z.ZodRawShape,
  Shape extends z.infer<Validator>,
  Digest extends DigestOptions | undefined,
>(
  opts: CreateNotificationJobOptions<Id, Validator, T, Shape, Digest>
): CreateNotificationJobReturn<Id, Validator, T, Shape, Digest> => {
  if (opts.digest) {
    return createDigestedNotificationJob<Id, Validator, T, Shape>(
      opts
    ) as CreateNotificationJobReturn<Id, Validator, T, Shape, Digest>;
  }

  return createUndigestedNotificationJob<Id, Validator, T, Shape>(
    opts
  ) as CreateNotificationJobReturn<Id, Validator, T, Shape, Digest>;
};
