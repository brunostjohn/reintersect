import type { IntegrationProvider } from "@reintersect/database";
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
import { Composio } from "#services/composio/index";
import { resolveAdapter } from "#services/integrations/adapters/index";
import { startFlow } from "#services/integrations/beginFlow";
import { completeFlow } from "#services/integrations/completeFlow";
import { unlinkComposioAccount } from "#services/integrations/composioSync";
import { Integrations } from "#services/integrations/context";
import { readConnection } from "#services/integrations/readConnection";
import { reconcileGithubInstallation } from "#services/integrations/reconcileGithubInstallation";
import { resolveCredentials } from "#services/integrations/resolveCredentials";
import { dbFailure, INTEGRATION_PROVIDERS, tokenExpiryOf } from "#services/integrations/utils";
import { RedisClientService } from "#services/redis";
import { backendUrl } from "#utils/appUrl";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

const ENSURE_FRESH_CONCURRENCY = 2;

export const redirectUriFor = (provider: IntegrationProvider) =>
  new URL(`/integrations/${provider.toLowerCase()}/callback`, backendUrl).toString();

export const IntegrationsLive = Layer.effect(
  Integrations,
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const redis = yield* RedisClientService;
    const composio = yield* Composio;
    const client = yield* HttpClient.HttpClient;

    const services = Layer.mergeAll(
      Layer.succeed(HttpClient.HttpClient, client),
      Layer.succeed(PrismaService, db),
      Layer.succeed(RedisClientService, redis),
      Layer.succeed(Composio, composio),
    );

    const ensureFresh = Effect.fn("Integrations.Live.ensureFresh")(function* <
      P extends IntegrationProvider,
    >({ memberId, provider, horizon }: EnsureFreshCredentialsOptions<P>) {
      const adapter = yield* resolveAdapter<P>(provider);

      const resolved = yield* resolveCredentials({ memberId, provider, adapter, horizon }).pipe(
        Effect.provide(services),
      );

      return Option.map(resolved, ({ connectionId, refreshed, specifics }) => ({
        connectionId,
        provider,
        refreshed,
        tokenExpiresAt: tokenExpiryOf<P>(specifics),
      }));
    });

    return {
      begin: Effect.fn("Integrations.Live.begin")(function* <P extends IntegrationProvider>({
        memberId,
        provider,
        returnTo,
      }: BeginIntegrationOptions<P> & { readonly returnTo: string | null }) {
        const adapter = yield* resolveAdapter<P>(provider);
        const redirectUri = redirectUriFor(provider);

        return yield* startFlow({ provider, memberId, adapter, redirectUri, returnTo }).pipe(
          Effect.provide(services),
        );
      }),

      complete: Effect.fn("Integrations.Live.complete")(function* <P extends IntegrationProvider>({
        memberId,
        provider,
        grant,
      }: CompleteIntegrationOptions<P>) {
        const adapter = yield* resolveAdapter<P>(provider);
        const redirectUri = redirectUriFor(provider);

        return yield* completeFlow({
          provider,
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

      getCredentials: Effect.fn("Integrations.Live.getCredentials")(function* <
        P extends IntegrationProvider,
      >({ memberId, provider }: GetIntegrationCredentialsOptions<P>) {
        const adapter = yield* resolveAdapter<P>(provider);

        const resolved = yield* resolveCredentials({ memberId, provider, adapter }).pipe(
          Effect.provide(services),
        );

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
        return yield* Effect.forEach(
          providers ?? INTEGRATION_PROVIDERS,
          (provider) =>
            ensureFresh({ memberId, provider, horizon }).pipe(
              Effect.either,
              Effect.map((outcome) => ({ provider, outcome })),
            ),
          { concurrency: ENSURE_FRESH_CONCURRENCY },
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

        return rows satisfies ReadonlyArray<IntegrationConnectionSummary<IntegrationProvider>>;
      }),

      reconcileGithubInstallation: Effect.fn("Integrations.Live.reconcileGithubInstallation")(
        function* (options: ReconcileGithubInstallationOptions) {
          return yield* reconcileGithubInstallation(options).pipe(Effect.provide(services));
        },
      ),

      disconnect: Effect.fn("Integrations.Live.disconnect")(function* <
        P extends IntegrationProvider,
      >({ memberId, provider }: DisconnectIntegrationOptions<P>) {
        const connection = yield* readConnection({ memberId, provider }).pipe(
          Effect.provide(services),
        );

        if (Option.isNone(connection)) return { removed: false };

        yield* Option.match(Option.fromNullable(connection.value.composioConnectedAccountId), {
          onNone: () => Effect.void,
          onSome: (id) =>
            unlinkComposioAccount(id).pipe(
              Effect.provide(services),
              logAndIgnoreFailure({ label: "Integrations.Live.disconnect.unlinkComposioAccount" }),
            ),
        });

        yield* db.integrationConnection
          .delete({ where: { id: connection.value.id } })
          .pipe(Effect.mapError(dbFailure));

        return { removed: true };
      }),
    };
  }),
);
