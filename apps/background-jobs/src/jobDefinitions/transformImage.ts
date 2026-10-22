import { Schema } from "effect";
import { TransformTargetSchema } from "#jobs/transformImage/types";
import { defineJob } from "#lib/jobs/defineJob";

export const TRANSFORM_IMAGE_CONCURRENCY = 2;

export const TransformImageDefinition = defineJob({
  id: "transform-image",
  concurrency: TRANSFORM_IMAGE_CONCURRENCY,
  payload: Schema.Struct({ target: TransformTargetSchema }),
});
