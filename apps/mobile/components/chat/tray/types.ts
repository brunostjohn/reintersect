import type { VideoMomentAttrs } from "@reintersect/tiptap/isomorphic";

export type VideoQuoteAttrs = VideoMomentAttrs & { readonly text: string };

export type ReplyAtMoment = (moment: VideoMomentAttrs) => void;

export type QuoteMoment = (quote: VideoQuoteAttrs) => void;

export type TranscriptPanelState = "loading" | "error" | "ready";
