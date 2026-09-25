import type { ReintersectStreamEventResponse } from "@reintersect/api";
import type { ReintersectDocumentRenderError } from "@reintersect/jsx";
import type { Effect } from "effect";
import type {
  ReintersectSdkInvalidConfigurationError,
  ReintersectSdkMissingFetchError,
  ReintersectSdkTransportError,
  ReintersectStreamError,
} from "./errors";
import type {
  ReintersectAsyncCallOptions,
  ReintersectFetch,
  ReintersectReplyContent,
  ReintersectResult,
} from "./operationTypes";

/** Configuration for an app stream client. The URL is the only credential. */
export interface ReintersectStreamOptions {
  /** The stream URL copied from the circle's app settings. Treat it as a secret. */
  readonly url: string;
  /** Fetch implementation. Defaults to `globalThis.fetch`. */
  readonly fetch?: ReintersectFetch;
}

/** One event posted to an app stream. Provide exactly one of `content` or `markdown`. */
export interface ReintersectStreamPostInput {
  /** Conversation title. Defaults to the first line of the content. */
  readonly title?: string;
  /** JSX-authored or structured content. Files, images, and mentions are rejected. */
  readonly content?: ReintersectReplyContent;
  /** Markdown content. */
  readonly markdown?: string;
  /** Groups events about one object into one conversation; later events become replies. */
  readonly threadKey?: string;
  /** Overrides the stream's display name for this event. */
  readonly name?: string;
  /** Overrides the stream's avatar for this event. Must be an `https://` URL. */
  readonly avatarUrl?: string;
  /** Deduplicates a resent event for 24 hours. The SDK never retries on its own. */
  readonly idempotencyKey?: string;
}

/** Errors returned while rendering or posting an app stream event. */
export type ReintersectStreamPostError =
  | ReintersectStreamError
  | ReintersectSdkTransportError
  | ReintersectDocumentRenderError;

/** Errors returned while constructing an app stream client. */
export type ReintersectStreamConfigurationError =
  | ReintersectSdkInvalidConfigurationError
  | ReintersectSdkMissingFetchError;

/** Effect-native app stream client. */
export interface ReintersectStreamService {
  /** Posts one event. Makes exactly one request attempt. */
  readonly post: (
    input: ReintersectStreamPostInput,
  ) => Effect.Effect<ReintersectStreamEventResponse, ReintersectStreamPostError>;
}

/** Promise-based app stream client. */
export interface ReintersectAsyncStream {
  /** Posts one event and returns `{ data, error }`. Makes exactly one request attempt. */
  readonly post: (
    input: ReintersectStreamPostInput,
    options?: ReintersectAsyncCallOptions,
  ) => Promise<ReintersectResult<ReintersectStreamEventResponse, ReintersectStreamPostError>>;
}
