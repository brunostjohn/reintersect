import type { Composio } from "@composio/core";
import type { VercelProvider } from "@composio/vercel";
import {
  ComposioWebhookPayloadError,
  ComposioWebhookSignatureVerificationError,
  ValidationError,
} from "@composio/core";
import { HttpServerRequest } from "@effect/platform";
import { Effect, Option, Redacted } from "effect";
import {
  ComposioError,
  ComposioTriggersCause,
  WebhookPayloadError,
  WebhookSignatureError,
} from "#errors/index";
import { projectComposioFailure } from "./utils";

const unreadableBody = new WebhookPayloadError({
  provider: "composio",
  reason: "Request body could not be read",
});

const rejection = (error: unknown) => {
  if (
    error instanceof ComposioWebhookSignatureVerificationError ||
    error instanceof ValidationError
  ) {
    return new WebhookSignatureError({ provider: "composio", reason: error.name });
  }

  if (error instanceof ComposioWebhookPayloadError) {
    return new WebhookPayloadError({ provider: "composio", reason: error.name });
  }

  return new ComposioError({
    cause: new ComposioTriggersCause({
      message: "Failed to parse composio webhook",
      operation: "triggers.parse",
      originalError: Option.some(projectComposioFailure(error)),
    }),
  });
};

export class ComposioTriggers {
  #composio;
  #webhookSecret;

  constructor(composio: Composio<VercelProvider>, webhookSecret: Redacted.Redacted) {
    this.#composio = composio;
    this.#webhookSecret = webhookSecret;
  }

  readonly parse = Effect.gen(this, function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const body = yield* request.text.pipe(Effect.mapError(() => unreadableBody));

    return yield* Effect.tryPromise({
      try: () =>
        this.#composio.triggers.parse(
          { body, headers: request.headers },
          { verifySecret: Redacted.value(this.#webhookSecret) },
        ),
      catch: rejection,
    });
  }).pipe(Effect.withSpan("composio.triggers.parse"));
}
