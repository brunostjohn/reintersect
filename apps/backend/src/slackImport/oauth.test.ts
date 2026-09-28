import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import {
  SlackImportStateError,
  SlackImportWorkspaceMismatchError,
  SlackOAuthHandoffInvalidError,
} from "@reintersect/effect/errors";
import {
  AgentEnvironmentEncryption,
  RedisClientService,
  Slack,
} from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Effect, Exit, Layer, Option, Redacted } from "effect";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "#__test__/index";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { beginSlackImport, completeSlackOAuth } from "./oauth";
import { putSlackOAuthHandoff, takeSlackOAuthState } from "./oauthSession";

const paid = new Paid({
  paid: true,
  org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
  member: {
    id: AUSTIN_MEMBER_ID,
    role: "admin",
    userId: AUSTIN_USER_ID,
    organizationId: REINTERSECT_ORG_ID,
    createdAt: new Date(0),
  },
  session: { userId: AUSTIN_USER_ID, activeOrganizationId: REINTERSECT_ORG_ID },
  user: { id: AUSTIN_USER_ID, email: "austin@example.com" },
});

const makeMemoryRedis = () => {
  const values = new Map<string, string>();

  return Layer.succeed(RedisClientService, {
    get: (key: string) => Effect.sync(() => values.get(key) ?? null),
    set: (key: string, value: string | object) =>
      Effect.sync(() => {
        values.set(key, typeof value === "string" ? value : JSON.stringify(value));
        return true as const;
      }),
    delete: (key: string) => Effect.sync(() => (values.delete(key) ? 1 : 0)),
  } as unknown as RedisClientService);
};

const makeSlackFake = () => {
  const revoked: string[] = [];

  const layer = Layer.mergeAll(
    Layer.succeed(Slack, {
      authorizeUrl: ({ state, redirectUri }: { state: string; redirectUri: string }) =>
        `https://slack.test/oauth/v2/authorize?state=${state}&redirect_uri=${encodeURIComponent(redirectUri)}`,
      revokeToken: (token: Redacted.Redacted<string>) =>
        Effect.sync(() => {
          revoked.push(Redacted.value(token));
        }),
    } as unknown as Slack),
    Layer.succeed(AgentEnvironmentEncryption, {
      decryptSlackImportToken: ({ envelope }: { envelope: string }) =>
        Effect.succeed(Redacted.make(`token-for-${envelope}`)),
    } as unknown as AgentEnvironmentEncryption),
  );

  return { revoked, layer };
};

const testLayer = (slack = makeSlackFake().layer) =>
  Layer.mergeAll(
    PrismaService.Default.pipe(
      Layer.provide(
        createTestPrismaLayerUsingPglite().pipe(Layer.provideMerge(createTestPgliteLayer(true))),
      ),
    ),
    AnalyticsTestLayer,
    BackgroundJobsTestLayer,
    makeMemoryRedis(),
    slack,
  );

const capturedEvents = Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents);

const HANDOFF = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  tokenEnvelope: "v1.envelope",
  slackUserId: "U1",
  scopes: ["channels:read", "users:read"],
  team: { id: "T1", name: "Acme" },
};

describe("beginSlackImport", () => {
  it.effect("creates one active export import at the connect step and reuses it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const first = yield* beginSlackImport({ source: "export" });
      const second = yield* beginSlackImport({ source: "export" });

      expect(first).toStrictEqual({ importId: first.importId, authorizeUrl: null });
      expect(second.importId).toBe(first.importId);

      const row = yield* db.slackImport.findUniqueOrThrow({ where: { id: first.importId } });

      expect(row).toMatchObject({
        activeOrganizationId: REINTERSECT_ORG_ID,
        createdByMemberId: AUSTIN_MEMBER_ID,
        source: "export",
        status: "active",
        wizardStep: "connect",
        snapshotStatus: "idle",
      });

      const started = (yield* capturedEvents).filter(
        ({ event }) => event === "slack_import_started",
      );

      expect(started).toHaveLength(1);
      expect(started[0]?.properties).toMatchObject({ import_id: first.importId, source: "export" });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer())),
  );

  it.effect("issues an authorize URL whose state drops a foreign return path", () =>
    Effect.gen(function* () {
      const exported = yield* beginSlackImport({ source: "export" });
      const begun = yield* beginSlackImport({
        source: "oauth",
        returnTo: "https://evil.example/steal",
      });

      expect(begun.importId).toBe(exported.importId);

      const url = new URL(begun.authorizeUrl ?? "");
      const state = url.searchParams.get("state") ?? "";

      expect(url.searchParams.get("redirect_uri")).toMatch(/\/slack-import\/oauth\/callback$/);

      const stored = yield* takeSlackOAuthState(state);

      expect(stored).toStrictEqual(
        Option.some({
          importId: begun.importId,
          memberId: AUSTIN_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: AUSTIN_USER_ID,
          returnTo: null,
        }),
      );

      const row = yield* Effect.flatMap(PrismaService, (db) =>
        db.slackImport.findUniqueOrThrow({ where: { id: begun.importId } }),
      );

      expect(row.source).toBe("oauth");
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer())),
  );

  it.effect("refuses to restart OAuth once the wizard has moved past connect", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { importId } = yield* beginSlackImport({ source: "export" });

      yield* db.slackImport.update({ where: { id: importId }, data: { wizardStep: "circles" } });

      const exit = yield* Effect.exit(beginSlackImport({ source: "oauth" }));

      expect(exit).toStrictEqual(Exit.fail(new SlackImportStateError({ expected: "connect" })));
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer())),
  );
});

describe("completeSlackOAuth", () => {
  it.effect("binds the handoff to the import, stores the token and queues the snapshot", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const { importId } = yield* beginSlackImport({ source: "oauth" });
      const nonce = yield* putSlackOAuthHandoff({ ...HANDOFF, importId });

      expect(yield* completeSlackOAuth(nonce)).toStrictEqual({ importId });

      const row = yield* db.slackImport.findUniqueOrThrow({
        where: { id: importId },
        include: { private: true },
      });

      expect(row).toMatchObject({
        source: "oauth",
        slackTeamId: "T1",
        slackTeamName: "Acme",
        snapshotStatus: "queued",
        wizardStep: "circles",
      });
      expect(row.private).toMatchObject({
        tokenEnvelope: "v1.envelope",
        slackUserId: "U1",
        tokenScopes: "channels:read,users:read",
      });

      const scheduled = yield* jobs.getScheduledJobs;

      expect(scheduled).toStrictEqual([
        {
          jobId: "slack-import-snapshot",
          payload: { importId },
          idempotencyKey: `${importId}-${row.connectedAt?.getTime()}`,
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
          },
        },
      ]);

      const replay = yield* Effect.exit(completeSlackOAuth(nonce));

      expect(replay).toStrictEqual(Exit.fail(new SlackOAuthHandoffInvalidError()));
      expect(slack.revoked).toStrictEqual([]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("rejects a handoff that another member started and revokes its token", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      const { importId } = yield* beginSlackImport({ source: "oauth" });
      const nonce = yield* putSlackOAuthHandoff({
        ...HANDOFF,
        importId,
        memberId: FABIA_MEMBER_ID,
      });

      const exit = yield* Effect.exit(completeSlackOAuth(nonce));

      expect(exit).toStrictEqual(Exit.fail(new SlackOAuthHandoffInvalidError()));
      expect(yield* jobs.getScheduledJobs).toStrictEqual([]);
      expect(slack.revoked).toStrictEqual(["token-for-v1.envelope"]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("rejects a Slack workspace that differs from the uploaded export", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { importId } = yield* beginSlackImport({ source: "oauth" });

      yield* db.slackImport.update({ where: { id: importId }, data: { slackTeamId: "T_OTHER" } });

      const nonce = yield* putSlackOAuthHandoff({ ...HANDOFF, importId });
      const exit = yield* Effect.exit(completeSlackOAuth(nonce));

      expect(exit).toStrictEqual(Exit.fail(new SlackImportWorkspaceMismatchError()));
      expect(slack.revoked).toStrictEqual(["token-for-v1.envelope"]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("revokes the token when the wizard already left the connect step", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { importId } = yield* beginSlackImport({ source: "oauth" });

      yield* db.slackImport.update({ where: { id: importId }, data: { wizardStep: "circles" } });

      const nonce = yield* putSlackOAuthHandoff({ ...HANDOFF, importId });
      const exit = yield* Effect.exit(completeSlackOAuth(nonce));

      expect(exit).toStrictEqual(Exit.fail(new SlackImportStateError({ expected: "connect" })));
      expect(slack.revoked).toStrictEqual(["token-for-v1.envelope"]);
      expect(
        (yield* db.slackImportPrivate.findUnique({ where: { importId } }))?.tokenEnvelope ?? null,
      ).toBeNull();
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });
});
