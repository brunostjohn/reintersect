import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class PublicLinkUnavailableError extends Schema.TaggedError<PublicLinkUnavailableError>()(
  "PublicLinkUnavailableError",
  {},
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class PublicLinksDisabledError extends Schema.TaggedError<PublicLinksDisabledError>()(
  "PublicLinksDisabledError",
  {},
) {}

export const PublicLinkNotShareableReason = Schema.Literal(
  "external_circle",
  "unsupported_post",
  "no_decision",
  "not_owner",
  "no_passport",
  "not_chat",
  "unsupported_message",
  "no_conversation",
  "chat_circle",
  "no_story",
  "story_closed",
  "pair_story",
);

export type PublicLinkNotShareableReason = typeof PublicLinkNotShareableReason.Type;

export class PublicLinkNotShareableError extends Schema.TaggedError<PublicLinkNotShareableError>()(
  "PublicLinkNotShareableError",
  { reason: PublicLinkNotShareableReason },
) {}

export class PublicLinkTooLargeError extends Schema.TaggedError<PublicLinkTooLargeError>()(
  "PublicLinkTooLargeError",
  {},
) {}
