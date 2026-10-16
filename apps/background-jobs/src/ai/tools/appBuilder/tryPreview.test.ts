import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  AppInteractiveDeliveries,
  claimAppInvocation,
  createAppInvocation,
  deferAppInvocation,
  IntegrationBlockAssetStore,
  IntegrationBlockUi,
  RedisClientService,
  rememberAgentPreview,
} from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Duration, Effect, Fiber, Layer, TestClock } from "effect";
import { followTry } from "./tryFollow";
import { tryAppPreview } from "./tryPreview";
import { TrySettlements } from "./trySettle";

const CONVERSATION_ID = "builder-chat";

const TURN = {
  user: { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID },
  conversationId: CONVERSATION_ID,
  agentKind: "reintersect" as const,
  codingSandbox: true,
  mode: "attended" as const,
};

const MANIFEST = {
  schemaVersion: 1,
  name: "Standup",
  slug: "standup",
  hosting: "reintersect",
  scopes: [],
  commands: [{ name: "standup", description: "Post a standup", options: [] }],
  blocks: [],
  references: [],
  messageActions: [],
  events: [],
};

const ANSWER_CONTENT = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "3 updates posted" }] }],
};

const RUN = { kind: "command" as const, command: "standup" };

type Reply = Record<string, unknown>;

const memoryRedis = () => {
  const store = new Map<string, string>();

  return Layer.succeed(RedisClientService, {
    has: (key: string) => Effect.sync(() => store.has(key)),
    set: (key: string, value: string) =>
      Effect.sync(() => {
        store.set(key, value);

        return true as const;
      }),
  } as never);
};

const testLayer = (reply: Reply, sent: Array<unknown>) =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    memoryRedis(),
    Layer.succeed(AppInteractiveDeliveries, {
      commandRun: (options: unknown) =>
        Effect.sync(() => {
          sent.push(options);

          return reply;
        }),
    } as never),
    Layer.succeed(IntegrationBlockUi, {} as never),
    Layer.succeed(IntegrationBlockAssetStore, {} as never),
  );

const seedPreview = (slug: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const app = yield* db.app.create({
      data: {
        slug,
        name: "Standup",
        organizationId: REINTERSECT_ORG_ID,
        ownerMemberId: BRUNO_MEMBER_ID,
        hosting: "Hosted",
        clientId: `rac_${slug}`,
        secret: { create: { clientSecretHash: "0".repeat(64), signingKeyEnvelope: "{}" } },
      },
      select: { id: true },
    });
    const version = yield* db.appVersion.create({
      data: {
        appId: app.id,
        number: 4,
        status: "Preview",
        manifest: MANIFEST,
        manifestHash: "hash-4",
        accessDigest: "digest",
        bundleSha: "sha-4",
        compatDate: "2026-10-01",
        createdVia: "Member",
        createdByMemberId: BRUNO_MEMBER_ID,
      },
      select: { id: true },
    });

    yield* db.appInstall.create({
      data: {
        appId: app.id,
        versionId: version.id,
        organizationId: REINTERSECT_ORG_ID,
        kind: "DevMember",
        memberId: BRUNO_MEMBER_ID,
      },
    });
    yield* rememberAgentPreview({ conversationId: CONVERSATION_ID, versionId: version.id });

    return { appId: app.id, versionId: version.id };
  });

const tickUntil = <A, E>(running: Fiber.Fiber<A, E>) =>
  Effect.race(
    Fiber.join(running),
    TestClock.adjust(Duration.seconds(1)).pipe(
      Effect.zipRight(Effect.promise(() => new Promise<void>((done) => setTimeout(done, 5)))),
      Effect.forever,
    ),
  );

const capturedTries = Effect.flatMap(
  PosthogTest,
  ({ getCapturedEvents }) => getCapturedEvents,
).pipe(Effect.map((events) => events.filter(({ event }) => event === "app_preview_tried")));

describe("TryAppPreview", () => {
  it.effect("runs the command on the dev install, keeps the answer private and reports it", () => {
    const sent: Array<unknown> = [];

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { appId, versionId } = yield* seedPreview("standup-try-run");

      const output = yield* tryAppPreview({
        turn: TURN,
        appId,
        versionId,
        run: RUN,
        changesConnectedTools: false,
      });
      const invocation = yield* db.appInvocation.findFirstOrThrow({
        where: { appId },
        select: { status: true, visibility: true, teamId: true, partnerMemberId: true, kind: true },
      });
      const tries = yield* capturedTries;

      expect(output).toMatchObject({
        status: "answered",
        appId,
        appName: "Standup",
        versionNumber: 4,
        run: { kind: "command", name: "standup" },
        updates: [],
        findings: [],
      });
      expect(output.status === "answered" && output.text).toContain("3 updates posted");
      expect(invocation).toEqual({
        status: "Answered",
        visibility: "Private",
        teamId: null,
        partnerMemberId: null,
        kind: "Command",
      });
      expect(sent).toMatchObject([
        {
          actorMemberId: BRUNO_MEMBER_ID,
          data: {
            command: "standup",
            surface: { kind: "dm", partnerMemberId: BRUNO_MEMBER_ID },
          },
        },
      ]);
      expect(tries.map(({ properties }) => properties)).toEqual([
        expect.objectContaining({
          app_id: appId,
          version_id: versionId,
          agent_kind: "reintersect",
          run_kind: "command",
          status: "answered",
          approval_required: false,
        }),
      ]);
      expect(JSON.stringify(tries)).not.toContain("3 updates posted");
    }).pipe(
      Effect.provide(
        testLayer(
          {
            _tag: "Completed",
            deliveryId: "delivery-1",
            result: { visibility: "public", content: ANSWER_CONTENT },
          },
          sent,
        ),
      ),
    );
  });

  it.effect("returns a deferred run's current state once the wait runs out", () => {
    const sent: Array<unknown> = [];

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { appId, versionId } = yield* seedPreview("standup-try-defer");

      const running = yield* Effect.fork(
        tryAppPreview({ turn: TURN, appId, versionId, run: RUN, changesConnectedTools: true }),
      );

      const output = yield* tickUntil(running);
      const invocation = yield* db.appInvocation.findFirstOrThrow({
        where: { appId },
        select: { status: true, visibility: true },
      });
      const tries = yield* capturedTries;

      expect(output).toMatchObject({ status: "deferred", visibility: "public", text: "" });
      expect(invocation).toEqual({ status: "Deferred", visibility: "Private" });
      expect(tries.map(({ properties }) => properties)).toEqual([
        expect.objectContaining({ status: "deferred", approval_required: true }),
      ]);
    }).pipe(
      Effect.provide(
        testLayer(
          { _tag: "Deferred", deliveryId: "delivery-1", visibility: "public", streaming: false },
          sent,
        ),
      ),
    );
  });

  it.effect("picks up a deferred answer the app sent while the agent waited", () => {
    const sent: Array<unknown> = [];

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { appId, versionId } = yield* seedPreview("standup-try-later");
      const install = yield* db.appInstall.findFirstOrThrow({
        where: { appId },
        select: { id: true },
      });
      const { id: invocationId } = yield* createAppInvocation({
        data: {
          kind: "Command",
          name: "standup",
          appId,
          installId: install.id,
          organizationId: REINTERSECT_ORG_ID,
          invokerMemberId: BRUNO_MEMBER_ID,
          teamId: null,
          partnerMemberId: null,
        },
        tokenHash: "hash-later",
      });

      yield* deferAppInvocation({ invocationId, visibility: "Private" });
      yield* claimAppInvocation(invocationId);
      yield* db.appInvocation.update({
        where: { id: invocationId },
        data: { visibility: "Private", privateContent: ANSWER_CONTENT },
      });

      const followed = yield* followTry({
        invocationId,
        target: {
          appId,
          appName: "Standup",
          versionId,
          versionNumber: 4,
          installId: install.id,
          manifest: MANIFEST,
        },
        settlement: TrySettlements.Deferred({ visibility: "public", streaming: false }),
      });

      expect(followed).toMatchObject({
        _tag: "Answered",
        visibility: "public",
        text: "3 updates posted",
        open: false,
      });
    }).pipe(Effect.provide(testLayer({}, sent)));
  });

  it.effect("fails an unknown command without calling the app", () => {
    const sent: Array<unknown> = [];

    return Effect.gen(function* () {
      const { appId, versionId } = yield* seedPreview("standup-try-unknown");

      const output = yield* tryAppPreview({
        turn: TURN,
        appId,
        versionId,
        run: { kind: "command", command: "retro" },
        changesConnectedTools: false,
      });

      expect(output).toMatchObject({ status: "failed", reason: "unknown-command" });
      expect(sent).toEqual([]);
    }).pipe(Effect.provide(testLayer({}, sent)));
  });
});
