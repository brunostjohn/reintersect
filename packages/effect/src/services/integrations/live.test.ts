import type { IntegrationProvider } from "@reintersect/database";
import type { IntegrationFreshnessOutcome } from "#types/integrations";
import { HttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Either, Layer, Option, Ref, Schema } from "effect";
import { AnalyticsService } from "#services/analytics/index";
import { Composio } from "#services/composio/index";
import { Integrations } from "#services/integrations/context";
import { IntegrationsLive } from "#services/integrations/live";
import { RedisClientService } from "#services/redis";
import { AppSecretsEncryptionTestLayer } from "#testFixtures/appSecretsEncryption";

const MEMBER_ID = "mbr_fanout";
const CONNECTION_ID = "conn_github";

const FRESH = new Date("2099-01-01T00:00:00.000Z");

const GITHUB_SPECIFICS = {
  accessToken: "ghu_live",
  refreshToken: "ghr_live",
  expiresAt: FRESH,
  refreshTokenExpiresAt: null,
  accountId: null,
  login: null,
  tokenType: "bearer",
  revokedAt: null,
};

class ConnectionLookupFailed extends Schema.TaggedError<ConnectionLookupFailed>()(
  "ConnectionLookupFailed",
  {},
) {}

interface FindFirstArgs {
  readonly where: { readonly provider: IntegrationProvider };
}

type Reads = Ref.Ref<ReadonlyArray<IntegrationProvider>>;

const prismaLayer = (reads: Reads) =>
  Layer.succeed(PrismaService, {
    integrationConnection: {
      findFirst: ({ where }: FindFirstArgs) =>
        Ref.update(reads, (seen) => [...seen, where.provider]).pipe(
          Effect.andThen(
            where.provider === "Github"
              ? Effect.succeed({
                  id: CONNECTION_ID,
                  composioConnectedAccountId: null,
                  refreshFailedAt: null,
                  metadata: null,
                  githubProviderSpecifics: GITHUB_SPECIFICS,
                  linearProviderSpecifics: null,
                })
              : Effect.fail(new ConnectionLookupFailed()),
          ),
        ),
    },
  } as unknown as PrismaService);

const unusedRefreshServices = Layer.mergeAll(
  AppSecretsEncryptionTestLayer,
  Layer.succeed(RedisClientService, {} as unknown as RedisClientService),
  Layer.succeed(Composio, {} as unknown as Composio),
  Layer.succeed(HttpClient.HttpClient, {} as HttpClient.HttpClient),
  Layer.succeed(AnalyticsService, {} as unknown as AnalyticsService),
);

const makeHarness = Effect.gen(function* () {
  const reads: Reads = yield* Ref.make<ReadonlyArray<IntegrationProvider>>([]);

  return {
    reads,
    layer: IntegrationsLive.pipe(
      Layer.provide(Layer.mergeAll(prismaLayer(reads), unusedRefreshServices)),
    ),
  };
});

const summarise = ({ provider, outcome }: IntegrationFreshnessOutcome) =>
  Either.match(outcome, {
    onLeft: (error) => ({ provider, causeTag: error.cause._tag }),
    onRight: (freshness) => ({
      provider,
      refreshed: Option.getOrNull(Option.map(freshness, (report) => report.refreshed)),
    }),
  });

describe("Integrations ensureFresh", () => {
  it.effect("reports every provider even when one of them cannot be read", () =>
    Effect.gen(function* () {
      const { reads, layer } = yield* makeHarness;

      const outcomes = yield* Integrations.pipe(
        Effect.andThen((integrations) =>
          integrations.ensureFreshForMember({ memberId: MEMBER_ID }),
        ),
        Effect.provide(layer),
      );

      expect(outcomes.map(summarise)).toStrictEqual([
        { provider: "Github", refreshed: false },
        { provider: "Linear", causeTag: "IntegrationDBConnectionCause" },
      ]);
      expect(yield* Ref.get(reads)).toStrictEqual(["Github", "Linear"]);
    }),
  );

  it.effect("touches only the providers the caller named", () =>
    Effect.gen(function* () {
      const { reads, layer } = yield* makeHarness;

      const outcomes = yield* Integrations.pipe(
        Effect.andThen((integrations) =>
          integrations.ensureFreshForMember({ memberId: MEMBER_ID, providers: ["Github"] }),
        ),
        Effect.provide(layer),
      );

      expect(outcomes.map(summarise)).toStrictEqual([{ provider: "Github", refreshed: false }]);
      expect(yield* Ref.get(reads)).toStrictEqual(["Github"]);
    }),
  );

  it.effect("answers with the stored expiry and never with the token itself", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeHarness;

      const report = yield* Integrations.pipe(
        Effect.andThen((integrations) =>
          integrations.ensureFresh({ memberId: MEMBER_ID, provider: "Github" }),
        ),
        Effect.provide(layer),
      );

      expect(Option.getOrNull(report)).toStrictEqual({
        connectionId: CONNECTION_ID,
        provider: "Github",
        refreshed: false,
        tokenExpiresAt: FRESH,
      });
    }),
  );

  it.effect("answers none for a workspace-only provider without reading a connection", () =>
    Effect.gen(function* () {
      const { reads, layer } = yield* makeHarness;

      const report = yield* Integrations.pipe(
        Effect.andThen((integrations) =>
          integrations.ensureFresh({ memberId: MEMBER_ID, provider: "Granola" }),
        ),
        Effect.provide(layer),
      );

      expect(Option.isNone(report)).toBe(true);
      expect(yield* Ref.get(reads)).toStrictEqual([]);
    }),
  );
});

describe("Integrations begin", () => {
  it.effect("refuses to start an OAuth flow for a workspace-only provider", () =>
    Effect.gen(function* () {
      const { reads, layer } = yield* makeHarness;

      const error = yield* Integrations.pipe(
        Effect.andThen((integrations) =>
          integrations.begin({ memberId: MEMBER_ID, provider: "Granola", returnTo: null }),
        ),
        Effect.flip,
        Effect.provide(layer),
      );

      expect(error.cause._tag).toBe("IntegrationAdapterMisconfiguredCause");
      expect(yield* Ref.get(reads)).toStrictEqual([]);
    }),
  );
});
