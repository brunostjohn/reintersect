import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  IMAGE_TRANSFORM_JOB_OPTIONS,
  imageTransformDeduplication,
  type TransformTarget,
  transformDeduplicationId,
} from "#exports/transformImage";
import { ImageTransformScheduler } from "./imageTransformScheduling";

export const ImageTransformSchedulerLive = Layer.effect(
  ImageTransformScheduler,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleTransform: Effect.fn("images.scheduleTransform")(function* (
        target: TransformTarget,
        imageKey?: string,
      ) {
        yield* schedule("transform-image", {
          payload: { target },
          ...IMAGE_TRANSFORM_JOB_OPTIONS,
          deduplication: imageTransformDeduplication(transformDeduplicationId(target, imageKey)),
        });
      }),
    };
  }),
);
