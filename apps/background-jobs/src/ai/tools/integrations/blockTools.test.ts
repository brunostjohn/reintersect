import type { AppInstallKind } from "@reintersect/database/zero";
import type { ToolSet } from "ai";
import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  AnalyticsService,
  AppInteractiveDeliveries,
  AppTokenIssuer,
  IntegrationBlockAssetStore,
  IntegrationBlockNotifier,
  IntegrationBlockUi,
  LinkFetcher,
} from "@reintersect/effect/services";
import { createAllDbsLayer, seedApp, seedAppInstall, seedPost } from "@reintersect/zero/test";
import { Effect, Layer, Record } from "effect";
import { describeActionApproval } from "./actionTools";
import { loadIntegrationBlockTools } from "./blockTools";
import { invokeIntegrationAction } from "./invokeAction";
import { actionToolKey, insertToolKey } from "./toolKeys";

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const TOOL_APPROVAL = Symbol.for("@reintersect/background-jobs/ai/toolApproval");

const readOnly = { readOnly: true, destructive: false, idempotent: false };

const MANIFEST = {
  schemaVersion: 1,
  name: "Deploy board",
  slug: "deploy-board",
  hosting: "self",
  scopes: [],
  egressHosts: [],
  domains: [],
  env: [],
  blocks: [
    {
      type: "deploy",
      title: "Deploy",
      insertable: true,
      reopenable: false,
      props: { type: "object", properties: { service: { type: "string" } } },
      state: { type: "object" },
      inputs: {},
      sections: [],
      actions: [
        { name: "refresh", hints: readOnly, scopes: [], agent: true },
        {
          name: "lookup",
          input: { type: "object", properties: { query: { type: "string" } } },
          hints: readOnly,
          scopes: [],
          agent: true,
        },
      ],
    },
  ],
  references: [],
  messageActions: [],
  events: [],
};

const UnusedServices = Layer.mergeAll(
  Layer.succeed(AppInteractiveDeliveries, {} as never),
  Layer.succeed(AppTokenIssuer, {} as never),
  Layer.succeed(AnalyticsService, {} as never),
  Layer.succeed(IntegrationBlockAssetStore, {} as never),
  Layer.succeed(IntegrationBlockNotifier, {} as never),
  Layer.succeed(LinkFetcher, {} as never),
  Layer.succeed(RateLimiter.RateLimiter, {} as never),
  Layer.succeed(IntegrationBlockUi, {} as never),
);

const TestLayer = Layer.merge(createAllDbsLayer({ seed: true }), UnusedServices);

const seedInstalledApp = Effect.fn("test.seedInstalledApp")(function* (
  kind: AppInstallKind,
  memberId?: string,
) {
  const db = yield* PrismaService;

  const { appId, versionId } = yield* seedApp();

  yield* db.appVersion.update({ where: { id: versionId }, data: { manifest: MANIFEST } });
  yield* seedAppInstall({ appId, versionId, kind, ...(memberId ? { memberId } : {}) });

  const { slug } = yield* db.app.findUniqueOrThrow({
    where: { id: appId },
    select: { slug: true },
  });

  return slug;
});

const gated = (tool: ToolSet[string] | undefined) => tool !== undefined && TOOL_APPROVAL in tool;

const CALL_OPTIONS = { toolCallId: "call", messages: [], context: {} };

const runTool = (tool: ToolSet[string] | undefined, input: unknown) =>
  Effect.promise(() => Promise.resolve(tool?.execute?.(input, CALL_OPTIONS)));

interface SeedInstallBlockOptions {
  readonly appId: string;
  readonly installId: string;
  readonly creatorMemberId: string;
}

const seedInstallBlock = Effect.fn("test.seedInstallBlock")(function* ({
  appId,
  installId,
  creatorMemberId,
}: SeedInstallBlockOptions) {
  const db = yield* PrismaService;

  const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });
  const id = createId();

  yield* db.integrationBlock.create({
    data: {
      id,
      appId,
      installId,
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId,
      blockType: "deploy",
      tree: { type: "uiBlock", attrs: { catalog: 1, summary: "Deploy" }, content: [] },
      treeText: "Deploy",
      summary: "Deploy",
      createdByMemberId: creatorMemberId,
      insertSource: "Slash",
    },
  });

  return id;
});

const seedBothInstallKinds = Effect.gen(function* () {
  const db = yield* PrismaService;

  const { appId, versionId } = yield* seedApp();

  yield* db.appVersion.update({ where: { id: versionId }, data: { manifest: MANIFEST } });

  const workspace = yield* seedAppInstall({ appId, versionId });
  const brunoDev = yield* seedAppInstall({
    appId,
    versionId,
    kind: "DevMember",
    memberId: BRUNO_MEMBER_ID,
  });
  const fabiaDev = yield* seedAppInstall({
    appId,
    versionId,
    kind: "DevMember",
    memberId: FABIA_MEMBER_ID,
  });
  const { slug } = yield* db.app.findUniqueOrThrow({
    where: { id: appId },
    select: { slug: true },
  });

  return {
    slug,
    installs: { workspace, brunoDev },
    blocks: {
      workspace: yield* seedInstallBlock({
        appId,
        installId: workspace,
        creatorMemberId: BRUNO_MEMBER_ID,
      }),
      brunoDev: yield* seedInstallBlock({
        appId,
        installId: brunoDev,
        creatorMemberId: BRUNO_MEMBER_ID,
      }),
      fabiaDev: yield* seedInstallBlock({
        appId,
        installId: fabiaDev,
        creatorMemberId: FABIA_MEMBER_ID,
      }),
    },
  };
});

describe("loadIntegrationBlockTools", () => {
  it.effect(
    "asks before a member's dev install receives agent-chosen props and drops it when unattended",
    () =>
      Effect.gen(function* () {
        const slug = yield* seedInstalledApp("DevMember", BRUNO_MEMBER_ID);
        const key = insertToolKey({ slug, blockType: "deploy", dev: true });

        const attended = yield* loadIntegrationBlockTools({
          user: BRUNO,
          mode: "attended",
          insertHost: { kind: "chat" },
        });
        const unattended = yield* loadIntegrationBlockTools({
          user: BRUNO,
          mode: "unattended",
          insertHost: { kind: "reply", circleId: "circle-1", conversationId: "post-1" },
        });

        expect(gated(attended[key])).toBe(true);
        expect(Record.has(unattended, key)).toBe(false);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "gates a read-only action whose input the agent fills, but not one bound to the block",
    () =>
      Effect.gen(function* () {
        const slug = yield* seedInstalledApp("Workspace");
        const refresh = actionToolKey({ slug, blockType: "deploy", action: "refresh" });
        const lookup = actionToolKey({ slug, blockType: "deploy", action: "lookup" });

        const attended = yield* loadIntegrationBlockTools({
          user: BRUNO,
          mode: "attended",
          insertHost: { kind: "chat" },
        });
        const unattended = yield* loadIntegrationBlockTools({
          user: BRUNO,
          mode: "unattended",
          insertHost: { kind: "reply", circleId: "circle-1", conversationId: "post-1" },
        });

        expect(gated(attended[refresh])).toBe(false);
        expect(gated(attended[lookup])).toBe(true);
        expect(gated(attended[insertToolKey({ slug, blockType: "deploy" })])).toBe(false);
        expect(Record.has(unattended, refresh)).toBe(true);
        expect(Record.has(unattended, lookup)).toBe(false);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps a member's dev install apart from the workspace install of the same app",
    () =>
      Effect.gen(function* () {
        const { slug, installs, blocks } = yield* seedBothInstallKinds;

        const tools = yield* loadIntegrationBlockTools({
          user: BRUNO,
          mode: "attended",
          insertHost: { kind: "chat" },
        });
        const refresh = tools[actionToolKey({ slug, blockType: "deploy", action: "refresh" })];
        const devRefresh =
          tools[actionToolKey({ slug, blockType: "deploy", action: "refresh", dev: true })];

        expect(gated(refresh)).toBe(false);
        expect(gated(devRefresh)).toBe(true);
        expect(gated(tools[insertToolKey({ slug, blockType: "deploy" })])).toBe(false);
        expect(gated(tools[insertToolKey({ slug, blockType: "deploy", dev: true })])).toBe(true);
        expect(devRefresh?.description).toContain('install="dev"');
        expect(yield* runTool(refresh, { blockId: blocks.workspace })).toMatchObject({
          status: "failed",
          reason: "not-offered",
        });
        expect(yield* runTool(refresh, { blockId: blocks.brunoDev })).toMatchObject({
          status: "failed",
          reason: "not-found",
        });
        expect(yield* runTool(refresh, { blockId: blocks.fabiaDev })).toMatchObject({
          status: "failed",
          reason: "not-found",
        });
        expect(
          yield* invokeIntegrationAction({
            user: BRUNO,
            installId: installs.brunoDev,
            blockType: "deploy",
            action: "refresh",
            request: { blockId: blocks.fabiaDev },
          }),
        ).toMatchObject({ status: "failed", reason: "not-found" });
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "previews a block for approval only through the install that placed it",
    () =>
      Effect.gen(function* () {
        const { installs, blocks } = yield* seedBothInstallKinds;

        const previewFor = (installId: string, blockId: string) =>
          describeActionApproval({
            app: {
              installId,
              appId: "unused",
              slug: "deploys",
              name: "Deploys",
              trusted: installId === installs.workspace,
              blocks: [],
            },
            block: { type: "deploy", title: "Deploy", insertable: true, actions: [] },
            action: { name: "refresh", hints: readOnly, agent: true },
            user: BRUNO,
          })({ blockId });

        expect(yield* previewFor(installs.brunoDev, blocks.brunoDev)).toHaveProperty("preview");
        expect(yield* previewFor(installs.workspace, blocks.brunoDev)).not.toHaveProperty(
          "preview",
        );
        expect(yield* previewFor(installs.brunoDev, blocks.fabiaDev)).not.toHaveProperty("preview");
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );
});
