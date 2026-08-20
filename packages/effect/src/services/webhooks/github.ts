import { HttpServerRequest } from "@effect/platform";
import { verify } from "@octokit/webhooks-methods";
import { Config, Effect, Redacted } from "effect";
import { WebhookPayloadError, WebhookSignatureError } from "#errors/index";

const SIGNATURE_HEADER = "x-hub-signature-256";
const EVENT_HEADER = "x-github-event";
const DELIVERY_HEADER = "x-github-delivery";

const signatureError = (reason: string) =>
  new WebhookSignatureError({ provider: "github", reason });

const payloadError = (reason: string) => new WebhookPayloadError({ provider: "github", reason });

export class GithubWebhooks extends Effect.Service<GithubWebhooks>()(
  "@reintersect/effect/webhooks/GithubWebhooks",
  {
    effect: Effect.gen(function* () {
      const secret = yield* Config.redacted("GITHUB_WEBHOOK_SIGNING_SECRET");

      const parse = Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;

        const signature = request.headers[SIGNATURE_HEADER];
        if (signature === undefined) return yield* signatureError("MissingSignatureHeader");

        const event = request.headers[EVENT_HEADER];
        if (event === undefined) return yield* payloadError("MissingEventHeader");

        const body = yield* request.text.pipe(
          Effect.mapError(() => payloadError("UnreadableBody")),
        );

        const verified = yield* Effect.tryPromise({
          try: () => verify(Redacted.value(secret), body, signature),
          catch: () => signatureError("SignatureVerificationFailed"),
        });

        if (!verified) return yield* signatureError("SignatureMismatch");

        const payload = yield* Effect.try({
          try: () => JSON.parse(body) as unknown,
          catch: () => payloadError("InvalidJson"),
        });

        return {
          event,
          deliveryId: request.headers[DELIVERY_HEADER] ?? null,
          payload,
        };
      }).pipe(Effect.withSpan("webhooks.github.parse"));

      return { parse };
    }),
    accessors: true,
  },
) {}
