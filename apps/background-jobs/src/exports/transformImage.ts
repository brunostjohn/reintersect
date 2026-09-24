export {
  type TransformTarget,
  TransformTargetSchema,
  transformDeduplicationId,
  transformTargetId,
} from "#jobs/transformImage/types";

export const IMAGE_TRANSFORM_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
} as const;

export const imageTransformDeduplication = (id: string) => ({ id });
