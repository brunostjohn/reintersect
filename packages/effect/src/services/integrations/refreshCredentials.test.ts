import type { IntegrationAdapter, RefreshOutcome } from "#services/integrations/adapters/index";
import type { IntegrationSpecificsWithoutDBKeys } from "#types/integrations";
import { HttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Cause, Duration, Effect, Exit, Layer, Option, Ref } from "effect";
import {
  IntegrationAdapterError,
  IntegrationFailedToExecuteRequestCause,
  IntegrationProviderRejectedGrantCause,
} from "#errors/index";
import { isSealedSecret } from "#services/agentEnvironmentEncryption/envelope";
import { Composio } from "#services/composio/index";
import { refreshCredentials } from "#services/integrations/refreshCredentials";
import { openIntegrationSecrets } from "#services/integrations/secrets";
import { AnalyticsTestLayer } from "#testFixtures/analytics";
import { AppSecretsEncryptionTestLayer } from "#testFixtures/appSecretsEncryption";
import { RedisTestLayer } from "#testFixtures/redis";

type GithubSpecifics = IntegrationSpecificsWithoutDBKeys<"Github">;

type Exchange = (
  specifics: GithubSpecifics,
) => Effect.Effect<RefreshOutcome, IntegrationAdapterError>;

const CONNECTION_ID = "conn_refresh";

const ORG_ID = "org_refresh";

const USER_ID = "usr_refresh";

const STALE = new Date("2020-01-01T00:00:00.000Z");

const FRESH = new Date("2099-01-01T00:00:00.000Z");

const REJECTION = new Error("bad_refresh_token");

const INITIAL: GithubSpecifics = {
  accessToken: "ghu_old",
  refreshToken: "ghr_old",
  expiresAt: STALE,
  refreshTokenExpiresAt: null,
  accountId: null,
  login: null,
  tokenType: "bearer",
  revokedAt: null,
};

interface SpecificsUpdateData {
  readonly refreshFailedAt: Date | null;
  readonly tokenExpiresAt: Date | null;
  readonly githubProviderSpecifics: { readonly upsert: { readonly update: GithubSpecifics } };
}

interface Recorder {
  readonly row: Ref.Ref<GithubSpecifics>;
  readonly stamps: Ref.Ref<number>;
  readonly updates: Ref.Ref<ReadonlyArray<SpecificsUpdateData>>;
  readonly pushes: Ref.Ref<ReadonlyArray<string>>;
  readonly horizons: Ref.Ref<ReadonlyArray<Duration.Duration | undefined>>;
}

const makeRecorder = Effect.all({
  row: Ref.make(INITIAL),
  stamps: Ref.make(0),
  updates: Ref.make<ReadonlyArray<SpecificsUpdateData>>([]),
  pushes: Ref.make<ReadonlyArray<string>>([]),
  horizons: Ref.make<ReadonlyArray<Duration.Duration | undefined>>([]),
});

const rotate: Exchange = (specifics) =>
  Effect.succeed({
    refreshed: true,
    specifics: {
      ...specifics,
      accessToken: "ghu_new",
      refreshToken: "ghr_new",
      expiresAt: FRESH,
    },
  });

const rejectGrant: Exchange = () =>
  Effect.fail(
    new IntegrationAdapterError({
      cause: new IntegrationProviderRejectedGrantCause({ originalError: Option.some(REJECTION) }),
    }),
  );

const failUpstream: Exchange = () =>
  Effect.fail(
    new IntegrationAdapterError({
      cause: new IntegrationFailedToExecuteRequestCause({ originalError: Option.none() }),
    }),
  );

const prismaLayer = (
  { row, stamps, updates }: Recorder,
  composioConnectedAccountId: string | null,
) =>
  Layer.succeed(PrismaService, {
    integrationConnection: {
      findFirst: () =>
        Ref.get(row).pipe(
          Effect.map((specifics) => ({
            id: CONNECTION_ID,
            composioConnectedAccountId,
            refreshFailedAt: null,
            metadata: null,
            githubProviderSpecifics: specifics,
            linearProviderSpecifics: null,
          })),
        ),
      update: ({ data }: { data: SpecificsUpdateData }) =>
        Ref.update(updates, (written) => [...written, data]).pipe(
          Effect.andThen(Ref.set(row, data.githubProviderSpecifics.upsert.update)),
          Effect.as({ id: CONNECTION_ID }),
        ),
      updateMany: () => Ref.update(stamps, (count) => count + 1).pipe(Effect.as({})),
    },
  } as unknown as PrismaService);

const composioLayer = ({ pushes }: Recorder) =>
  Layer.succeed(Composio, {
    connectedAccounts: {
      patchBearerToken: (composioConnectedAccountId: string) =>
        Ref.update(pushes, (pushed) => [...pushed, composioConnectedAccountId]).pipe(Effect.as({})),
    },
  } as unknown as Composio);

const HttpClientStub = Layer.succeed(HttpClient.HttpClient, {} as HttpClient.HttpClient);

interface StubAdapterOptions {
  readonly recorder: Recorder;
  readonly exchange: Exchange;
}

const stubAdapter = ({ recorder, exchange }: StubAdapterOptions) =>
  ({
    needsRefresh: (_specifics: GithubSpecifics, horizon?: Duration.Duration) =>
      Ref.update(recorder.horizons, (seen) => [...seen, horizon]).pipe(Effect.as(true)),
    refreshTokenIfExpired: (specifics: GithubSpecifics, horizon?: Duration.Duration) =>
      Ref.update(recorder.horizons, (seen) => [...seen, horizon]).pipe(
        Effect.andThen(exchange(specifics)),
      ),
  }) as unknown as IntegrationAdapter;

interface RunOptions {
  readonly recorder: Recorder;
  readonly exchange: Exchange;
  readonly memberId?: string;
  readonly composioConnectedAccountId?: string | null;
  readonly horizon?: Duration.Duration;
}

const run = ({
  recorder,
  exchange,
  memberId = "mbr_refresh",
  composioConnectedAccountId = null,
  horizon,
}: RunOptions) =>
  refreshCredentials({
    memberId,
    provider: "Github",
    adapter: stubAdapter({ recorder, exchange }),
    connectionId: CONNECTION_ID,
    specifics: INITIAL,
    horizon,
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        AppSecretsEncryptionTestLayer,
        prismaLayer(recorder, composioConnectedAccountId),
        composioLayer(recorder),
        Layer.orDie(RedisTestLayer),
        HttpClientStub,
        AnalyticsTestLayer,
      ),
    ),
  );

const failureCauseTag = <A, E extends { readonly cause: { readonly _tag: string } }>(
  exit: Exit.Exit<A, E>,
) =>
  Exit.isFailure(exit)
    ? Option.map(Cause.failureOption(exit.cause), (error) => error.cause._tag)
    : Option.none<string>();

describe("integrations refreshCredentials", () => {
  it.live("marks a connection for reauthentication when the provider refuses the refresh", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder;

      const exit = yield* run({ recorder, exchange: rejectGrant }).pipe(Effect.exit);

      expect(Option.getOrNull(failureCauseTag(exit))).toBe("IntegrationRefreshRejectedCause");
      expect(yield* Ref.get(recorder.stamps)).toBe(1);
      expect(yield* Ref.get(recorder.updates)).toStrictEqual([]);
    }),
  );

  it.live("leaves a transient upstream failure unstamped so the next sweep retries it", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder;

      const exit = yield* run({ recorder, exchange: failUpstream }).pipe(Effect.exit);

      expect(Option.getOrNull(failureCauseTag(exit))).toBe(
        "IntegrationFailedToExecuteRequestCause",
      );
      expect(yield* Ref.get(recorder.stamps)).toBe(0);
    }),
  );

  it.live("carries the caller's horizon into every staleness decision it makes", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder;

      yield* run({ recorder, exchange: rotate, horizon: Duration.hours(2) });

      expect(yield* Ref.get(recorder.horizons)).toStrictEqual([
        Duration.hours(2),
        Duration.hours(2),
      ]);
    }),
  );

  it.live("pushes a rotated token to Composio only for a connection that is linked", () =>
    Effect.gen(function* () {
      const linked = yield* makeRecorder;
      const unlinked = yield* makeRecorder;

      yield* run({
        recorder: linked,
        exchange: rotate,
        memberId: "mbr_linked",
        composioConnectedAccountId: "ca_linked",
      });
      yield* run({ recorder: unlinked, exchange: rotate, memberId: "mbr_unlinked" });

      expect(yield* Ref.get(linked.pushes)).toStrictEqual(["ca_linked"]);
      expect(yield* Ref.get(unlinked.pushes)).toStrictEqual([]);
    }),
  );

  it.live("clears the failure stamp on the write that persists a rotated token", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder;

      yield* run({ recorder, exchange: rotate });

      const [written] = yield* Ref.get(recorder.updates);

      expect(written?.refreshFailedAt).toBeNull();
      expect(written?.tokenExpiresAt).toStrictEqual(FRESH);
      expect(yield* Ref.get(recorder.stamps)).toBe(0);
    }),
  );

  it.live("stores the rotated tokens sealed to the member and opens them on the next read", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder;

      const outcome = yield* run({ recorder, exchange: rotate });

      const stored = yield* Ref.get(recorder.row);
      const opened = yield* openIntegrationSecrets(
        { tier: "member", ownerId: "mbr_refresh", provider: "Github" },
        stored,
      ).pipe(Effect.provide(AppSecretsEncryptionTestLayer));

      expect(outcome.specifics.accessToken).toBe("ghu_new");
      expect(isSealedSecret(stored.accessToken)).toBe(true);
      expect(isSealedSecret(stored.refreshToken)).toBe(true);
      expect(opened).toMatchObject({ accessToken: "ghu_new", refreshToken: "ghr_new" });
    }),
  );
});
