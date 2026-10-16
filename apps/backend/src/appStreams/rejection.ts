import type { ReintersectStreamErrorCode } from "@reintersect/api";
import type { AppStreamFailureReason } from "@reintersect/database/generatedClient";
import type { AppStreamEventRejectedReason } from "@reintersect/effect/services";
import type {
  AppStreamError,
  AppStreamInvalidPayloadError,
  AppStreamNotFoundError,
} from "./errors";
import { Match, Option } from "effect";

export type AppStreamHookRejection = Exclude<AppStreamError, AppStreamNotFoundError>;

interface RejectionDetails {
  readonly code: ReintersectStreamErrorCode;
  readonly reason: Option.Option<AppStreamEventRejectedReason>;
  readonly failureReason: Option.Option<AppStreamFailureReason>;
  readonly message: string;
  readonly retryAfterSeconds: Option.Option<number>;
}

export const INVALID_PAYLOAD_MESSAGES = {
  "invalid-json": "The body isn't valid JSON.",
  "unsupported-content-type": "Send application/json or a form-encoded payload field.",
  "unrecognized-payload":
    "The body isn't a recognized event. GitHub webhooks need the X-GitHub-Event header.",
  "invalid-document": "The document isn't valid.",
  "unsupported-node": "Streams can't upload files or mention people. Link to them instead.",
  empty: "The event has no content.",
} satisfies Record<AppStreamInvalidPayloadError["reason"], string>;

export const INVALID_PAYLOAD_REASONS = {
  "invalid-json": "invalid_json",
  "unsupported-content-type": "unsupported_content_type",
  "unrecognized-payload": "unrecognized_payload",
  "invalid-document": "invalid_document",
  "unsupported-node": "unsupported_node",
  empty: "empty",
} satisfies Record<
  AppStreamInvalidPayloadError["reason"],
  AppStreamEventRejectedReason & AppStreamFailureReason
>;

export const rejectionDetails = (error: AppStreamHookRejection) =>
  Match.value(error).pipe(
    Match.withReturnType<RejectionDetails>(),
    Match.tagsExhaustive({
      AppStreamInvalidTokenError: () => ({
        code: "invalid_token",
        reason: Option.none(),
        failureReason: Option.none(),
        message: "This stream URL isn't valid.",
        retryAfterSeconds: Option.none(),
      }),
      AppStreamInvalidSignatureError: () => ({
        code: "invalid_token",
        reason: Option.none(),
        failureReason: Option.some("invalid_signature"),
        message:
          "The X-Hub-Signature-256 header doesn't match this URL's token. Leave the GitHub webhook secret empty.",
        retryAfterSeconds: Option.none(),
      }),
      AppStreamRevokedError: () => ({
        code: "stream_revoked",
        reason: Option.none(),
        failureReason: Option.none(),
        message: "This stream was revoked.",
        retryAfterSeconds: Option.none(),
      }),
      AppStreamRateLimitedError: ({ retryAfterSeconds }) => ({
        code: "rate_limited",
        reason: Option.none(),
        failureReason: Option.some("rate_limited"),
        message: `Too many events. Retry after ${retryAfterSeconds} seconds.`,
        retryAfterSeconds: Option.some(retryAfterSeconds),
      }),
      AppStreamPayloadTooLargeError: () => ({
        code: "payload_too_large",
        reason: Option.some("payload_too_large"),
        failureReason: Option.some("payload_too_large"),
        message: "The payload is larger than 256 KB.",
        retryAfterSeconds: Option.none(),
      }),
      AppStreamInvalidPayloadError: ({ reason }) => ({
        code: "invalid_payload",
        reason: Option.some(INVALID_PAYLOAD_REASONS[reason]),
        failureReason: Option.some(INVALID_PAYLOAD_REASONS[reason]),
        message: INVALID_PAYLOAD_MESSAGES[reason],
        retryAfterSeconds: Option.none(),
      }),
    }),
  );
