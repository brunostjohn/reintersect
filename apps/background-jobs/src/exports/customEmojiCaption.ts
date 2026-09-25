import { createHash } from "node:crypto";

const DEDUPLICATION_KEY_HASH_LENGTH = 16;

export const CUSTOM_EMOJI_CAPTION_JOB_OPTIONS = {
  attempts: 2,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export const captionCustomEmojiDeduplicationId = (id: string, image: string) =>
  `caption-custom-emoji:${id}:${createHash("sha256").update(image).digest("hex").slice(0, DEDUPLICATION_KEY_HASH_LENGTH)}`;

export const customEmojiCaptionDeduplication = (id: string) => ({ id });
