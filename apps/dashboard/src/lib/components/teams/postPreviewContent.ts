import type { JSONContent } from "@tiptap/core";
import { DESKTOP_REGIME, PHONE_REGIME, takeBlocksWithinHeight } from "@reintersect/tiptap-svelte";

export const PREVIEW_VIDEO_MAX_HEIGHT_PX = 140;

export const postPreviewContent = (content: JSONContent, isPhone: boolean) =>
  takeBlocksWithinHeight(content, 150, {
    ...(isPhone ? PHONE_REGIME : DESKTOP_REGIME),
    videoMaxHeightPx: PREVIEW_VIDEO_MAX_HEIGHT_PX,
  });
