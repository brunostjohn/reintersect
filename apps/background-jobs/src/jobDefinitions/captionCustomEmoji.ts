import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const CAPTION_CUSTOM_EMOJI_CONCURRENCY = 4;

export const CaptionCustomEmojiDefinition = defineJob({
  id: "caption-custom-emoji",
  concurrency: CAPTION_CUSTOM_EMOJI_CONCURRENCY,
  payload: Schema.Struct({ id: Schema.String }),
});
