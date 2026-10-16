import type { ReconcileGithubInstallationOptions } from "#services/integrations/context";
import type {
  BeginIntegrationOptions,
  CompleteIntegrationOptions,
  DisconnectIntegrationOptions,
  EnsureFreshCredentialsOptions,
  EnsureFreshForMemberOptions,
  GetIntegrationCredentialsOptions,
  IntegrationConnectionSummary,
} from "#types/integrations";
import { HttpClient } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option } from "effect";
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import { AnalyticsService } from "#services/analytics/index";
import { Composio } from "#services/composio/index";
import { getAdapter } from "#services/integrations/adapters/index";
import { startFlow } from "#services/integrations/beginFlow";
import { completeFlow } from "#services/integrations/completeFlow";
import { unlinkComposioAccount } from "#services/integrations/composioSync";
import { Integrations } from "#services/integrations/context";
import { dbFailure, requireMemberProvider } from "#services/integrations/failures";
import { readConnection } from "#services/integrations/readConnection";
import { reconcileGithubInstallation } from "#services/integrations/reconcileGithubInstallation";
import { resolveCredentials } from "#services/integrations/resolveCredentials";
import {
  collectFreshnessOutcomes,
  memberIntegrationProvider,
  redirectUriFor,
  tokenExpiryOf,
} from "#services/integrations/utils";
import { RedisClientService } from "#services/redis";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

export const IntegrationsLive = Layer.effect(
  Integrations,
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

    const ensureFresh = Effect.fn("Integrations.Live.ensureFresh")(function* ({
      memberId,
      provider,
      horizon,
    }: EnsureFreshCredentialsOptions) {
      const member = memberIntegrationProvider(provider);

      if (Option.isNone(member)) return Option.none();

      const resolved = yield* resolveCredentials({
        memberId,
        provider: member.value,
        adapter: getAdapter(member.value),
        horizon,
      }).pipe(Effect.provide(services));

      return Option.map(resolved, ({ connectionId, refreshed, specifics }) => ({
        connectionId,
        provider,
        refreshed,
        tokenExpiresAt: tokenExpiryOf(specifics),
      }));
    });

    return {
      begin: Effect.fn("Integrations.Live.begin")(function* ({
        memberId,
        provider,
        returnTo,
      }: BeginIntegrationOptions & { readonly returnTo: string | null }) {
        const member = yield* requireMemberProvider(provider);

        const adapter = getAdapter(member);
        const redirectUri = redirectUriFor(member);

        return yield* startFlow({
          provider: member,
          memberId,
          adapter,
          redirectUri,
          returnTo,
        }).pipe(Effect.provide(services));
      }),

      complete: Effect.fn("Integrations.Live.complete")(function* ({
        memberId,
        provider,
        grant,
      }: CompleteIntegrationOptions) {
        const member = yield* requireMemberProvider(provider);

        const adapter = getAdapter(member);
        const redirectUri = redirectUriFor(member);

        return yield* completeFlow({
          provider: member,
          memberId,
          adapter,
          grant: {
            code: Option.fromNullable(grant.code),
            state: Option.fromNullable(grant.state),
            error: Option.fromNullable(grant.error),
          },
          redirectUri,
        }).pipe(Effect.provide(services));
      }),

      getCredentials: Effect.fn("Integrations.Live.getCredentials")(function* ({
        memberId,
        provider,
      }: GetIntegrationCredentialsOptions) {
        const member = yield* requireMemberProvider(provider);

        const resolved = yield* resolveCredentials({
          memberId,
          provider: member,
          adapter: getAdapter(member),
        }).pipe(Effect.provide(services));

        return Option.map(resolved, ({ connectionId, specifics }) => ({
          ...specifics,
          connectionId,
          provider,
        }));
      }),

      ensureFresh,

      ensureFreshForMember: Effect.fn("Integrations.Live.ensureFreshForMember")(function* ({
        memberId,
        providers,
        horizon,
      }: EnsureFreshForMemberOptions) {
        return yield* collectFreshnessOutcomes(providers, (provider) =>
          ensureFresh({ memberId, provider, horizon }),
        );
      }),

      listForMember: Effect.fn("Integrations.Live.listForMember")(function* (memberId: string) {
        const rows = yield* db.integrationConnection
          .findMany({
            where: { memberId },
            select: {
              id: true,
              provider: true,
              accountLabel: true,
              accountExternalId: true,
              tokenExpiresAt: true,
              refreshFailedAt: true,
              composioConnectedAccountId: true,
              createdAt: true,
            },
            orderBy: { createdAt: "desc" },
          })
          .pipe(Effect.mapError(dbFailure));

        return rows satisfies ReadonlyArray<IntegrationConnectionSummary>;
      }),

      reconcileGithubInstallation: Effect.fn("Integrations.Live.reconcileGithubInstallation")(
        function* (options: ReconcileGithubInstallationOptions) {
          return yield* reconcileGithubInstallation(options).pipe(Effect.provide(services));
        },
      ),

      disconnect: Effect.fn("Integrations.Live.disconnect")(function* ({
        memberId,
        provider,
      }: DisconnectIntegrationOptions) {
        const member = memberIntegrationProvider(provider);

        if (Option.isNone(member)) return { removed: false };

        const connection = yield* readConnection({ memberId, provider: member.value }).pipe(
          Effect.provide(services),
        );

        if (Option.isNone(connection)) return { removed: false };

        yield* Effect.transposeMapOption(
          Option.fromNullable(connection.value.composioConnectedAccountId),
          (id) =>
            unlinkComposioAccount(id).pipe(
              Effect.provide(services),
              logAndIgnoreFailure({ label: "Integrations.Live.disconnect.unlinkComposioAccount" }),
            ),
        );

        yield* db.integrationConnection
          .delete({ where: { id: connection.value.id } })
          .pipe(Effect.mapError(dbFailure));

        return { removed: true };
      }),
    };
  }),
);
