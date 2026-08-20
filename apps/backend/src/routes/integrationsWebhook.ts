import { HttpApiBuilder } from "@effect/platform";
import { Composio, GithubWebhooks, LinearWebhooks } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { Api } from "#api";

const accepted = { status: "ok" } as const;

export const IntegrationWebhookApiLive = HttpApiBuilder.group(
  Api,
  "IntegrationWebhooks",
  (handlers) =>
    handlers
      .handle(
        "composioWebhook",
        Effect.fn("integrations.webhook.composio")(function* () {
          const composio = yield* Composio;

          const { version } = yield* composio.triggers.parse.pipe(
            Effect.catchTag("ComposioError", (error) => Effect.die(error)),
          );

          yield* Effect.annotateCurrentSpan("composio.webhook.version", version);

          return accepted;
        }),
      )
      .handle(
        "githubWebhook",
        Effect.fn("integrations.webhook.github")(function* () {
          const github = yield* GithubWebhooks;

          const { event, deliveryId } = yield* github.parse;

          yield* Effect.annotateCurrentSpan({
            "github.webhook.event": event,
            "github.webhook.delivery_id": deliveryId,
          });

          return accepted;
        }),
      )
      .handle(
        "linearWebhook",
        Effect.fn("integrations.webhook.linear")(function* () {
          const linear = yield* LinearWebhooks;

          const payload = yield* linear.parse;

          yield* Effect.annotateCurrentSpan({
            "linear.webhook.type": payload.type,
            "linear.webhook.action": payload.action,
          });

          return accepted;
        }),
      ),
).pipe(Layer.provide([Composio.Default, GithubWebhooks.Default, LinearWebhooks.Default]));
