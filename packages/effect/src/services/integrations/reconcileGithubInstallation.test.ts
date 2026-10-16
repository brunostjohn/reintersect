import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { ConfigProvider, Effect, Layer, Ref } from "effect";
import { afterEach, vi } from "vitest";
import { AnalyticsService } from "#services/analytics/index";
import { Composio } from "#services/composio/index";
import { reconcileGithubInstallation } from "#services/integrations/reconcileGithubInstallation";
import { RedisClientService } from "#services/redis";
import { AppSecretsEncryptionTestLayer } from "#testFixtures/appSecretsEncryption";

const CONFIG = ConfigProvider.fromMap(new Map([["GITHUB_APP_SLUG", "reintersect-dev"]]));

const MEMBER_ID = "mbr_install";
const CONNECTION_ID = "conn_github";

const SPECIFICS = {
  accessToken: "ghu_live",
  refreshToken: "",
  expiresAt: null,
  refreshTokenExpiresAt: null,
  accountId: null,
  login: null,
  tokenType: "bearer",
  revokedAt: null,
};

interface Recorder {
  readonly metadata: Ref.Ref<unknown>;
  readonly writes: Ref.Ref<number>;
}

const makeRecorder = (metadata: unknown) =>
  Effect.all({ metadata: Ref.make(metadata), writes: Ref.make(0) });

const prismaLayer = ({ metadata, writes }: Recorder) =>
  Layer.succeed(PrismaService, {
    integrationConnection: {
      findFirst: () =>
        Ref.get(metadata).pipe(
          Effect.map((current) => ({
            id: CONNECTION_ID,
            composioConnectedAccountId: null,
            refreshFailedAt: null,
            metadata: current,
            githubProviderSpecifics: SPECIFICS,
            linearProviderSpecifics: null,
          })),
        ),
      update: ({ data }: { data: { metadata: unknown } }) =>
        Ref.update(writes, (count) => count + 1).pipe(
          Effect.andThen(Ref.set(metadata, data.metadata)),
          Effect.as({ id: CONNECTION_ID }),
        ),
    },
  } as unknown as PrismaService);

const unusedRefreshServices = Layer.mergeAll(
  AppSecretsEncryptionTestLayer,
  Layer.succeed(RedisClientService, {} as unknown as RedisClientService),
  Layer.succeed(Composio, {} as unknown as Composio),
  Layer.succeed(AnalyticsService, {} as unknown as AnalyticsService),
);

const run = (recorder: Recorder, requested: boolean) =>
  reconcileGithubInstallation({ memberId: MEMBER_ID, requested }).pipe(
    Effect.provide(
      Layer.mergeAll(prismaLayer(recorder), unusedRefreshServices, FetchHttpClient.layer),
    ),
    Effect.withConfigProvider(CONFIG),
  );

const installationsOnce = (body: unknown, status = 200) =>
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );

describe("reconcileGithubInstallation", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("records the installation ids GitHub reports, never a query-string value", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder(null);
      installationsOnce({ total_count: 1, installations: [{ id: 4210 }] });

      const state = yield* run(recorder, false);

      expect(state.status).toBe("installed");
      expect(state.installUrl).toBe("https://github.com/apps/reintersect-dev/installations/new");
      expect(yield* Ref.get(recorder.metadata)).toEqual({
        github: { installationIds: ["4210"], requestedAt: null },
      });
    }),
  );

  it.effect("merges installation state into existing metadata instead of replacing it", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder({ linear: { workspaceId: "ws_1" } });
      installationsOnce({ total_count: 1, installations: [{ id: 4210 }] });

      const state = yield* run(recorder, false);

      expect(state.status).toBe("installed");
      expect(yield* Ref.get(recorder.metadata)).toEqual({
        linear: { workspaceId: "ws_1" },
        github: { installationIds: ["4210"], requestedAt: null },
      });
    }),
  );

  it.effect("reports a verified empty result as missing", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder(null);
      installationsOnce({ total_count: 0, installations: [] });

      const state = yield* run(recorder, false);

      expect(state.status).toBe("missing");
    }),
  );

  it.effect("marks an approval-gated install as requested rather than missing", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder(null);
      installationsOnce({ total_count: 0, installations: [] });

      const state = yield* run(recorder, true);

      expect(state.status).toBe("requested");
    }),
  );

  it.effect("never downgrades a known install when GitHub cannot be reached", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder({
        github: { installationIds: ["4210"], requestedAt: null },
      });
      installationsOnce({ message: "Bad credentials" }, 401);

      const state = yield* run(recorder, false);

      expect(state.status).toBe("installed");
      expect(yield* Ref.get(recorder.writes)).toBe(0);
    }),
  );

  it.effect("reports unknown, not missing, when the probe fails with nothing recorded", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder(null);
      installationsOnce({ message: "Bad credentials" }, 401);

      const state = yield* run(recorder, false);

      expect(state.status).toBe("unknown");
      expect(yield* Ref.get(recorder.writes)).toBe(0);
    }),
  );
});
