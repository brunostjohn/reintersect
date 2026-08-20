import { HttpServerRequest } from "@effect/platform";
import {
  LINEAR_WEBHOOK_SIGNATURE_HEADER,
  LINEAR_WEBHOOK_TS_FIELD,
  LinearWebhookClient,
} from "@linear/sdk/webhooks";
import { Config, Effect, Redacted, Schema } from "effect";
import { WebhookPayloadError, WebhookSignatureError } from "#errors/index";
import { Linear } from "#schema/index";

const signatureError = (reason: string) =>
  new WebhookSignatureError({ provider: "linear", reason });

const payloadError = (reason: string) => new WebhookPayloadError({ provider: "linear", reason });

const readTimestamp = (parsed: unknown) =>
  typeof parsed === "object" && parsed !== null && LINEAR_WEBHOOK_TS_FIELD in parsed
    ? (parsed as Record<string, unknown>)[LINEAR_WEBHOOK_TS_FIELD]
    : undefined;

const decodePayload = Schema.decodeUnknown(Linear.WebhookPayload);

export class LinearWebhooks extends Effect.Service<LinearWebhooks>()(
  "@reintersect/effect/webhooks/LinearWebhooks",
  {
    effect: Effect.gen(function* () {
      const secret = yield* Config.redacted("LINEAR_WEBHOOK_SIGNING_SECRET");

      const client = new LinearWebhookClient(Redacted.value(secret));

      const parse = Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;

        const signature = request.headers[LINEAR_WEBHOOK_SIGNATURE_HEADER];
        if (signature === undefined) return yield* signatureError("MissingSignatureHeader");

        const raw = yield* request.arrayBuffer.pipe(
          Effect.mapError(() => payloadError("UnreadableBody")),
        );

        const parsed = yield* Effect.try({
          try: () => JSON.parse(Buffer.from(raw).toString("utf8")) as unknown,
          catch: () => payloadError("InvalidJson"),
        });

        const timestamp = readTimestamp(parsed);

        yield* Effect.try({
          try: () =>
            client.verify(
              Buffer.from(raw),
              signature,
              typeof timestamp === "number" || typeof timestamp === "string"
                ? timestamp
                : undefined,
            ),
          catch: () => signatureError("SignatureVerificationFailed"),
        });

        return yield* decodePayload(parsed).pipe(
          Effect.mapError(() => payloadError("PayloadDidNotMatchSchema")),
        );
      }).pipe(Effect.withSpan("webhooks.linear.parse"));

      return { parse };
    }),
    accessors: true,
  },
) {}
