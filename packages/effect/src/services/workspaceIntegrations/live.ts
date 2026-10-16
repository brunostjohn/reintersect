import type {
  BeginWorkspaceIntegrationOptions,
  CompleteWorkspaceIntegrationOptions,
  EnsureFreshForOrgOptions,
  ReconcileWorkspaceWebhookOptions,
} from "#types/workspaceIntegrations";
import { HttpClient } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option } from "effect";
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import { AnalyticsService } from "#services/analytics/index";
import { Composio } from "#services/composio/index";
import { rejectedGrant } from "#services/integrations/adapters/utils";
import { generateOAuthState } from "#services/integrations/failures";
import { redirectUriFor } from "#services/integrations/utils";
import { RedisClientService } from "#services/redis";
import { getWorkspaceAdapter } from "#services/workspaceIntegrations/adapters/index";
import { syncWorkspaceComposio } from "#services/workspaceIntegrations/composioLink";
import { WorkspaceIntegrations } from "#services/workspaceIntegrations/context";
import { ensureFreshForOrgFlow } from "#services/workspaceIntegrations/refresh";
import {
  clearWorkspaceSetupSession,
  findWorkspaceSetupSession,
  putWorkspaceSetupSession,
  readWorkspaceSetupSession,
} from "#services/workspaceIntegrations/setupSession";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

export const WorkspaceIntegrationsLive = Layer.effect(
  WorkspaceIntegrations,
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const redis = yield* RedisClientService;
    const composio = yield* Composio;
    const client = yield* HttpClient.HttpClient;
    const analytics = yield* AnalyticsService;
    const secrets = yield* AppSecretsEncryption;

    const services = Layer.mergeAll(
      Layer.succeed(HttpClient.HttpClient, client),
      Layer.succeed(PrismaService, db),
      Layer.succeed(RedisClientService, redis),
      Layer.succeed(Composio, composio),
      Layer.succeed(AnalyticsService, analytics),
      Layer.succeed(AppSecretsEncryption, secrets),
    );

    return {
      begin: Effect.fn("WorkspaceIntegrations.Live.begin")(function* ({
        orgId,
        memberId,
        provider,
        returnTo,
      }: BeginWorkspaceIntegrationOptions) {
        const state = yield* generateOAuthState;

        const authorizeUrl = yield* getWorkspaceAdapter(provider).buildAuthorizeUrl({
          state,
          redirectUri: redirectUriFor(provider),
        });

        yield* putWorkspaceSetupSession({ state, orgId, memberId, provider, returnTo }).pipe(
          Effect.provide(services),
        );

        return { authorizeUrl: authorizeUrl.toString() };
      }),

      findSetup: Effect.fn("WorkspaceIntegrations.Live.findSetup")(function* (state: string) {
        const session = yield* findWorkspaceSetupSession(state).pipe(Effect.provide(services));

        return Option.map(session, ({ orgId, provider }) => ({ orgId, provider }));
      }),

      complete: Effect.fn("WorkspaceIntegrations.Live.complete")(function* ({
        provider,
        state,
        grant,
      }: CompleteWorkspaceIntegrationOptions) {
        const session = yield* readWorkspaceSetupSession(state).pipe(Effect.provide(services));

        if (session.provider !== provider) {
          return yield* rejectedGrant("The setup session belongs to a different provider");
        }

        const completed = yield* getWorkspaceAdapter(provider)
          .complete({ session, grant, redirectUri: redirectUriFor(provider) })
          .pipe(Effect.provide(services));

        yield* clearWorkspaceSetupSession(state).pipe(
          Effect.provide(services),
          logAndIgnoreFailure({ label: "WorkspaceIntegrations.Live.complete.clearSetupSession" }),
        );

        yield* syncWorkspaceComposio({
          orgId: session.orgId,
          provider,
          integrationId: completed.integration.id,
          composioConnectedAccountId: completed.integration.composioConnectedAccountId,
          accessToken: completed.accessToken,
        }).pipe(Effect.provide(services));

        return {
          integrationId: completed.integration.id,
          orgId: session.orgId,
          provider,
          accountLabel: completed.integration.accountLabel,
          returnTo: session.returnTo,
        };
      }),

      ensureFreshForOrg: Effect.fn("WorkspaceIntegrations.Live.ensureFreshForOrg")(function* (
        options: EnsureFreshForOrgOptions,
      ) {
        return yield* ensureFreshForOrgFlow(options).pipe(Effect.provide(services));
      }),

      reconcileWebhook: Effect.fn("WorkspaceIntegrations.Live.reconcileWebhook")(function* (
        options: ReconcileWorkspaceWebhookOptions,
      ) {
        return yield* getWorkspaceAdapter(options.provider)
          .reconcileWebhook(options)
          .pipe(Effect.provide(services));
      }),
    };
  }),
);
