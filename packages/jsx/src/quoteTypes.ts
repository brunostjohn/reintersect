import type { ReintersectRequiredChildrenProps } from "./types";

/** Quotes a conversation post or reply. */
export interface ReintersectQuotePostSource {
  readonly id: string;
  readonly kind: "post" | "reply";
}

/** Quotes a moment of an uploaded video. */
export interface ReintersectQuoteVideoSource {
  readonly id: string;
  readonly kind: "video";
  readonly label: string;
  readonly timeMs: number;
}

/** Quotes up to 60 consecutive transcript segments of a call. */
export interface ReintersectQuoteCallSource {
  readonly fromSeq: number;
  readonly id: string;
  readonly kind: "call";
  readonly postId: string;
  readonly spokenAt: number | null;
  readonly startMs: number;
  readonly toSeq: number;
}

/** Quotes a message from a call's chat. */
export interface ReintersectQuoteCallMessageSource {
  readonly authorName: string;
  readonly callId: string;
  readonly id: string;
  readonly kind: "callMessage";
  readonly postId: string;
  readonly sentAt: number;
  readonly teamSlug: string;
}

/** The section of a call summary that a quote points at. */
export type ReintersectCallSummaryTarget =
  | { readonly _tag: "debriefLede" }
  | { readonly _tag: "overview" }
  | { readonly _tag: "debriefAnnotation"; readonly index: number }
  | { readonly _tag: "nextStep"; readonly index: number }
  | { readonly _tag: "debriefCarried"; readonly memoryId: string }
  | { readonly _tag: "item"; readonly item: number; readonly topic: number };

/** Quotes a section of a call summary. */
export interface ReintersectQuoteCallSummarySource {
  readonly id: string;
  readonly kind: "callSummary";
  readonly postId: string;
  readonly target: ReintersectCallSummaryTarget;
  readonly teamSlug: string;
}

/** Where a {@link Quote} comes from. */
export type ReintersectQuoteSource =
  | ReintersectQuoteCallMessageSource
  | ReintersectQuoteCallSource
  | ReintersectQuoteCallSummarySource
  | ReintersectQuotePostSource
  | ReintersectQuoteVideoSource;

/** The quoted text within its source. */
export interface ReintersectQuoteAnchor {
  /** The quoted text, from 1 to 2,000 characters. */
  readonly exact: string;
  /** Up to 32 characters immediately before the quoted text. */
  readonly prefix: string;
  /** The quoted text's character offset within the source. */
  readonly start: number;
  /** Up to 32 characters immediately after the quoted text. */
  readonly suffix: string;
}

/** Props accepted by {@link Quote}. */
export interface QuoteProps extends ReintersectRequiredChildrenProps {
  /** The quoted text within its source. */
  readonly anchor: ReintersectQuoteAnchor;
  /** Where the quote comes from. */
  readonly source: ReintersectQuoteSource;
}
