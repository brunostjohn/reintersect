import type { AddJobError, GetQueueError } from "#exports/errors/index";
import type { TransformTarget } from "#exports/transformImage";
import { Context, type Effect } from "effect";

export interface ImageTransformSchedulerService {
  readonly scheduleTransform: (
    target: TransformTarget,
    imageKey?: string,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class ImageTransformScheduler extends Context.Tag(
  "@reintersect/background-jobs/ImageTransformScheduler",
)<ImageTransformScheduler, ImageTransformSchedulerService>() {}
