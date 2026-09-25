import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, type Effect } from "effect";

export interface ScheduleCustomEmojiCaptionOptions {
  readonly id: string;
  readonly image: string;
}

export interface CustomEmojiCaptionSchedulerService {
  readonly scheduleCaption: (
    options: ScheduleCustomEmojiCaptionOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class CustomEmojiCaptionScheduler extends Context.Tag(
  "@reintersect/background-jobs/CustomEmojiCaptionScheduler",
)<CustomEmojiCaptionScheduler, CustomEmojiCaptionSchedulerService>() {}
