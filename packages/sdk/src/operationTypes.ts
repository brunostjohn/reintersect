import type { ReintersectDocument, ReintersectFile } from "@reintersect/api";
import type { ReintersectElement } from "@reintersect/jsx";
import type { Config, Redacted } from "effect";

/** Cursor pagination accepted by list operations. */
export interface ReintersectPageInput {
  /** The previous page's `nextCursor`. Omit for the first page. */
  readonly cursor?: string;
  /** Number of records to request. The API accepts at most 100. */
  readonly limit?: number;
}

/** Selects a circle by its public slug. */
export interface ReintersectCircleInput {
  readonly slug: string;
}

/** Selects a conversation by ID. */
export interface ReintersectConversationInput {
  readonly conversationId: string;
}

/** Lists conversations in a circle. */
export interface ReintersectCircleConversationsInput extends ReintersectPageInput {
  readonly slug: string;
}

/** Lists top-level replies in a conversation. */
export interface ReintersectConversationRepliesInput extends ReintersectPageInput {
  readonly conversationId: string;
}

/** Selects a reply by ID. */
export interface ReintersectReplyInput {
  readonly replyId: string;
}

/** Lists direct subreplies of a reply. */
export interface ReintersectSubrepliesInput extends ReintersectPageInput {
  readonly replyId: string;
}

/** Content accepted by reply create and update operations. */
export type ReintersectReplyContent = ReintersectDocument | ReintersectElement;

/** Input for creating a reply or subreply. */
export interface ReintersectCreateReplyInput {
  /** JSX-authored or already structured reply content. */
  readonly content: ReintersectReplyContent;
  readonly conversationId: string;
  /** The top-level reply to answer. Omit to create a top-level reply. */
  readonly parentReplyId?: string;
}

/** Input for replacing a reply's content. */
export interface ReintersectUpdateReplyInput {
  /** The complete replacement content. */
  readonly content: ReintersectReplyContent;
  readonly replyId: string;
}

/** Selects an uploaded file by ID. */
export interface ReintersectFileInput {
  readonly fileId: string;
}

/** File metadata paired with downloaded bytes. */
export interface ReintersectFileDownload {
  readonly bytes: Uint8Array;
  readonly file: ReintersectFile;
}

/** A Fetch-compatible implementation supplied by the host application. */
export type ReintersectFetch = typeof globalThis.fetch;

/** Configuration for {@link ReintersectClient.layer}. */
export interface ReintersectEffectClientOptions {
  /** API key. Falls back to `REINTERSECT_API_KEY`. */
  readonly apiKey?: string;
  /** API origin. Defaults to `https://api.reintersect.com`. */
  readonly baseUrl?: string | URL;
  /** Fetch implementation. Defaults to `globalThis.fetch`. */
  readonly fetch?: ReintersectFetch;
}

/** Effect Config inputs for {@link ReintersectClient.layerConfig}. */
export interface ReintersectClientConfigOptions {
  /** API-key config. Defaults to the redacted `REINTERSECT_API_KEY` config. */
  readonly apiKey?: Config.Config<Redacted.Redacted<string>>;
  /** Base-URL config. Defaults to `REINTERSECT_BASE_URL`, then the production API. */
  readonly baseUrl?: Config.Config<string>;
  /** Fetch implementation. Defaults to `globalThis.fetch`. */
  readonly fetch?: ReintersectFetch;
}

/** Configuration for {@link createReintersectClient}. */
export interface ReintersectClientOptions {
  /** API key. Falls back to `REINTERSECT_API_KEY`. */
  readonly apiKey?: string;
  /** API origin. Defaults to `https://api.reintersect.com`. */
  readonly baseUrl?: string | URL;
  /** Fetch implementation. Defaults to `globalThis.fetch`. */
  readonly fetch?: ReintersectFetch;
}

/** Per-call options shared by async client operations. */
export interface ReintersectAsyncCallOptions {
  /** Cancels the request. Cancellation rejects with an `AbortError`. */
  readonly signal?: AbortSignal;
}

/** JSX rendering options for reply mutations. */
export interface ReintersectDocumentCallOptions {
  /** Reject inferred paragraphs and require explicit block structure. */
  readonly strict?: boolean;
}

/** Async reply options combining cancellation and JSX rendering controls. */
export interface ReintersectAsyncDocumentCallOptions
  extends ReintersectAsyncCallOptions,
    ReintersectDocumentCallOptions {}

/** A discriminated success-or-error result returned by the async client. */
export type ReintersectResult<A, E> =
  | { readonly data: A; readonly error: null }
  | { readonly data: null; readonly error: E };
