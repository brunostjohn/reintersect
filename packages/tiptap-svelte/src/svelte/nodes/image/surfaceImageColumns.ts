import type { ImageColumn } from "./pictureSources.ts";

export const FEED_CARD_IMAGE_COLUMN: ImageColumn = [
  { maxViewport: 639, inset: 66 },
  { maxViewport: 1023, inset: 98 },
];

export const POST_IMAGE_COLUMN: ImageColumn = [
  { maxViewport: 639, inset: 32 },
  { maxViewport: 1023, inset: 48 },
];

export const REPLY_IMAGE_COLUMN: ImageColumn = [
  { maxViewport: 639, inset: 42 },
  { maxViewport: 1023, inset: 82 },
];

export const SUBREPLY_IMAGE_COLUMN: ImageColumn = [
  { maxViewport: 639, inset: 74 },
  { maxViewport: 1023, inset: 114 },
];
