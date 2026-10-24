import type { IntegrationAdapterError, WebhookPayloadError } from "@reintersect/effect/errors";
import { HttpApiBuilder } from "@effect/platform";
import { WebhookSignatureError } from "@reintersect/effect/errors";
import {
  Composio,
  GithubWebhooks,
  LinearWebhooks,
  parseGranolaWebhook,
  readWorkspaceIntegrationById,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { Effect, Layer, Option, Redacted } from "effect";
import { Api } from "#api";
import {
  scheduleGithubConnectorMemory,
  scheduleGithubConnectorSignals,
  scheduleGranolaConnectorMemory,
  scheduleLinearConnectorMemory,
  scheduleLinearConnectorSignals,
} from "#connectorMemorySync";
import { GithubInstallationOrganizations } from "#githubInstallationOrganizations";

const accepted = { status: "ok" } as const;

const acceptUnmodelledPayload = <A, R>(
  effect: Effect.Effect<A, WebhookPayloadError | WebhookSignatureError, R>,
) =>
  effect.pipe(
    Effect.catchIf(
      (error) =>
        error._tag === "WebhookPayloadError" && error.reason === "PayloadDidNotMatchSchema",
      () => Effect.succeed(accepted),
    ),
  );

const logUnreconciled = (message: string) => (error: IntegrationAdapterError) =>
  Effect.logWarning(message, { cause: error.cause._tag }).pipe(Effect.as({ reconciled: 0 }));

export const githubWebhookHandler = HttpApiBuilder.handler(
  Api,
  "IntegrationWebhooks",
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
    yield* scheduleGithubConnectorMemory({ event, payload });
    yield* scheduleGithubConnectorSignals({ deliveryId, event, payload });

    return accepted;
  }, acceptUnmodelledPayload),
);

export const linearWebhookHandler = HttpApiBuilder.handler(
  Api,
  "IntegrationWebhooks",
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
    yield* scheduleLinearConnectorMemory(payload);
    yield* scheduleLinearConnectorSignals(payload);

    return accepted;
  }, acceptUnmodelledPayload),
);

export const granolaWebhookHandler = HttpApiBuilder.handler(
  Api,
  "IntegrationWebhooks",
  "granolaWebhook",
  Effect.fn("integrations.webhook.granola")(function* ({ path }) {
    const integration = yield* readWorkspaceIntegrationById(path.integrationId).pipe(Effect.orDie);

    const active = Option.filter(
      integration,
      (row) => row.provider === "Granola" && row.status === "Active",
    );
    const delivery = Option.all({
      organizationId: Option.map(active, (row) => row.organizationId),
      secret: Option.flatMapNullable(active, (row) => row.granolaProviderSpecifics?.webhookSecret),
    });

    if (Option.isNone(delivery))
      return yield* new WebhookSignatureError({
        provider: "granola",
        reason: "UnknownIntegration",
      });

    const { organizationId, secret } = delivery.value;

    const event = yield* parseGranolaWebhook(Redacted.make(secret));

    yield* Effect.annotateCurrentSpan({
      "granola.webhook.event_type": event.event_type,
      "granola.webhook.event_id": event.event_id,
    });
    yield* scheduleGranolaConnectorMemory({
      event,
      integrationId: path.integrationId,
      organizationId,
    });

    return accepted;
  }),
);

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
      .handle("githubWebhook", githubWebhookHandler)
      .handle("linearWebhook", linearWebhookHandler)
      .handle("granolaWebhook", granolaWebhookHandler),
).pipe(
  Layer.provide([
    Composio.Default,
    GithubInstallationOrganizations.Default,
    GithubWebhooks.Default,
    LinearWebhooks.Default,
  ]),
);
