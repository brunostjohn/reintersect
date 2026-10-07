import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export const WebhookProvider = Schema.Literal(
  "composio",
  "github",
  "linear",
  "granola",
  "livekit",
  "mux",
  "slack",
  "discord",
);
export type WebhookProvider = Schema.Schema.Type<typeof WebhookProvider>;

export class WebhookSignatureError extends Schema.TaggedError<WebhookSignatureError>()(
  "WebhookSignatureError",
  {
    provider: WebhookProvider,
    reason: Schema.String,
  },
  HttpApiSchema.annotations({ status: 401 }),
) {}

export class WebhookPayloadError extends Schema.TaggedError<WebhookPayloadError>()(
  "WebhookPayloadError",
  {
    provider: WebhookProvider,
    reason: Schema.String,
  },
  HttpApiSchema.annotations({ status: 400 }),
) {}
