import type { IntegrationAdapterError } from "@reintersect/effect/errors";
import { HttpApiBuilder } from "@effect/platform";
import {
  Composio,
  GithubWebhooks,
  LinearWebhooks,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { Api } from "#api";

const accepted = { status: "ok" } as const;

const logUnreconciled = (message: string) => (error: IntegrationAdapterError) =>
  Effect.logWarning(message, { cause: error.cause._tag }).pipe(Effect.as({ reconciled: 0 }));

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
          const workspaceIntegrations = yield* WorkspaceIntegrations;

          const { event, deliveryId, payload } = yield* github.parse;

          yield* Effect.annotateCurrentSpan({
            "github.webhook.event": event,
            "github.webhook.delivery_id": deliveryId,
          });

          const { reconciled } = yield* workspaceIntegrations
            .reconcileWebhook({ provider: "Github", event, payload })
            .pipe(
              Effect.catchTag(
                "IntegrationAdapterError",
                logUnreconciled("Could not reconcile a GitHub webhook"),
              ),
              Effect.orDie,
            );

          yield* Effect.annotateCurrentSpan("github.webhook.reconciled", reconciled);

          return accepted;
        }),
      )
      .handle(
        "linearWebhook",
        Effect.fn("integrations.webhook.linear")(function* () {
          const linear = yield* LinearWebhooks;
          const workspaceIntegrations = yield* WorkspaceIntegrations;

          const payload = yield* linear.parse;

          yield* Effect.annotateCurrentSpan({
            "linear.webhook.type": payload.type,
            "linear.webhook.action": payload.action,
          });

          const { reconciled } = yield* workspaceIntegrations
            .reconcileWebhook({ provider: "Linear", event: null, payload })
            .pipe(
              Effect.catchTag(
                "IntegrationAdapterError",
                logUnreconciled("Could not reconcile a Linear webhook"),
              ),
              Effect.orDie,
            );

          yield* Effect.annotateCurrentSpan("linear.webhook.reconciled", reconciled);

          return accepted;
        }),
      ),
).pipe(Layer.provide([Composio.Default, GithubWebhooks.Default, LinearWebhooks.Default]));
