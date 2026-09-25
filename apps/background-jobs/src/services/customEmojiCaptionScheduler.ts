import type { ScheduleCustomEmojiCaptionOptions } from "./customEmojiCaptionScheduling";
import { Effect, Layer } from "effect";
import {
  CUSTOM_EMOJI_CAPTION_JOB_OPTIONS,
  captionCustomEmojiDeduplicationId,
  customEmojiCaptionDeduplication,
} from "#exports/customEmojiCaption";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { CustomEmojiCaptionScheduler } from "./customEmojiCaptionScheduling";

export const CustomEmojiCaptionSchedulerLive = Layer.effect(
  CustomEmojiCaptionScheduler,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleCaption: Effect.fn("customEmoji.scheduleCaption")(function* ({
        id,
        image,
      }: ScheduleCustomEmojiCaptionOptions) {
        yield* schedule("caption-custom-emoji", {
          payload: { id },
          ...CUSTOM_EMOJI_CAPTION_JOB_OPTIONS,
          deduplication: customEmojiCaptionDeduplication(
            captionCustomEmojiDeduplicationId(id, image),
          ),
        });
      }),
    };
  }),
);
