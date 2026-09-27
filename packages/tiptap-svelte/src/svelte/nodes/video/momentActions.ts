import type { VideoMomentAttrs } from "@reintersect/tiptap/isomorphic";
import type { VideoReactionPickerArgs, VideoReactionSource } from "@reintersect/ui/video-player";
import type { Snippet } from "svelte";
import type { VideoMomentQuote } from "./types.ts";
import { getContext, setContext } from "svelte";

export interface VideoMomentReactOptions {
  fileUploadId: string;
  emoji: string;
  timeMs: number;
  source: VideoReactionSource;
}

export interface VideoMomentUnreactOptions {
  id: string;
  fileUploadId: string;
  emoji: string;
  source: VideoReactionSource;
}

export type VideoMomentReplySource = "overlay" | "transcript_reply";

export interface VideoMomentActions {
  readonly surface: "post" | "reply";
  readonly reactionPicker?: Snippet<[VideoReactionPickerArgs]>;
  replyAt: (moment: VideoMomentAttrs, source?: VideoMomentReplySource) => void;
  quoteAt: (quote: VideoMomentQuote) => void;
  react: (options: VideoMomentReactOptions) => void;
  unreact: (options: VideoMomentUnreactOptions) => void;
}

const VIDEO_MOMENT_ACTIONS_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/video-moment-actions",
);

export const setVideoMomentActions = (actions: VideoMomentActions) =>
  setContext(VIDEO_MOMENT_ACTIONS_KEY, actions);

export const useVideoMomentActions = () =>
  getContext<VideoMomentActions | undefined>(VIDEO_MOMENT_ACTIONS_KEY);
