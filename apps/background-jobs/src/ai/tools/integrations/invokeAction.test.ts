import type { AgentApp, AgentManifestAction, AgentManifestBlock } from "./types";
import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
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
import { collectActionRefs } from "@reintersect/tiptap/isomorphic/blockUi";
import { createAllDbsLayer, seedIntegrationBlock, seedPost } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { describeActionApproval } from "./actionTools";
import { invokeIntegrationAction } from "./invokeAction";

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const FABIA = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const button = (ref: string) => ({
  type: "uiButton",
  attrs: { buttonType: "action", label: ref, action: { ref } },
});

const TREE = {
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Deploy" },
  content: [
    {
      type: "uiActions",
      content: [button("a0"), { type: "uiAudienceSlot", attrs: { slot: "austin" } }],
    },
  ],
};

const ACTION: AgentManifestAction = {
  name: "promote",
  hints: { readOnly: false, destructive: false },
  agent: true,
};

const BLOCK: AgentManifestBlock = {
  type: "deploy",
  title: "Deploy",
  insertable: false,
  actions: [ACTION],
};

const UnusedServices = Layer.mergeAll(
  Layer.succeed(AppInteractiveDeliveries, {} as never),
  Layer.succeed(AppTokenIssuer, {} as never),
  Layer.succeed(AnalyticsService, {} as never),
  Layer.succeed(IntegrationBlockAssetStore, {} as never),
  Layer.succeed(IntegrationBlockNotifier, {} as never),
  Layer.succeed(LinkFetcher, {} as never),
  Layer.succeed(RateLimiter.RateLimiter, {} as never),
  Layer.succeed(IntegrationBlockUi, { actionRefs: collectActionRefs } as never),
);

const seedPrivateBlock = Effect.gen(function* () {
  const db = yield* PrismaService;

  const postId = yield* seedPost({ teamId: BRUNO_TEAM_ID });
  const blockId = yield* seedIntegrationBlock({ postId, teamId: BRUNO_TEAM_ID });
  const { appId, installId } = yield* db.integrationBlock.update({
    where: { id: blockId },
    data: { tree: TREE },
    select: { appId: true, installId: true },
  });

  yield* db.integrationBlockAudienceSlot.create({
    data: {
      blockId,
      slot: "austin",
      kind: "Members",
      tree: { type: "uiBlock", attrs: { catalog: 1, summary: "Austin" }, content: [button("a1")] },
      treeText: "Austin",
      revision: 0,
      members: { create: [{ memberId: AUSTIN_MEMBER_ID }] },
    },
  });
  yield* db.integrationBlockActionRef.createMany({
    data: [
      { blockId, revision: 0, ref: "a0", name: "promote", args: { env: "staging" } },
      { blockId, revision: 0, ref: "a1", name: "promote", args: { env: "production" } },
    ],
  });

  return { blockId, appId, installId };
});

const invoke = (user: typeof BRUNO, installId: string, blockId: string) =>
  invokeIntegrationAction({
    user,
    installId,
    blockType: "deploy",
    action: "promote",
    request: { blockId, args: { env: "canary" } },
  });

const agentApp = (installId: string, appId: string): AgentApp => ({
  installId,
  appId,
  slug: "deploys",
  name: "Deploys",
  trusted: true,
  blocks: [BLOCK],
});

describe("invokeIntegrationAction", () => {
  it.effect(
    "refuses a member outside the block's circle without revealing the offered args",
    () =>
      Effect.gen(function* () {
        const { blockId, installId } = yield* seedPrivateBlock;

        expect(yield* invoke(FABIA, installId, blockId)).toStrictEqual({
          status: "failed",
          blockId,
          reason: "forbidden",
        });
      }).pipe(Effect.provide(Layer.mergeAll(UnusedServices, createAllDbsLayer({ seed: true })))),
    { timeout: 30_000 },
  );

  it.effect(
    "offers only the args of actions the member can see",
    () =>
      Effect.gen(function* () {
        const { blockId, installId } = yield* seedPrivateBlock;

        expect(yield* invoke(BRUNO, installId, blockId)).toStrictEqual({
          status: "failed",
          blockId,
          reason: "not-offered",
          offered: [{ env: "staging" }],
        });
      }).pipe(Effect.provide(Layer.mergeAll(UnusedServices, createAllDbsLayer({ seed: true })))),
    { timeout: 30_000 },
  );
});

describe("describeActionApproval", () => {
  it.effect(
    "stores only the public tree, with slot placeholders, for members who can access the block",
    () =>
      Effect.gen(function* () {
        const { blockId, appId, installId } = yield* seedPrivateBlock;

        const describeFor = (user: typeof BRUNO) =>
          describeActionApproval({
            app: agentApp(installId, appId),
            block: BLOCK,
            action: ACTION,
            user,
          })({ blockId });

        const forBruno = yield* describeFor(BRUNO);

        expect(forBruno.preview).toStrictEqual(TREE);
        expect(JSON.stringify(forBruno)).not.toContain("Austin");
        expect(forBruno.previewBlock).toStrictEqual({
          blockId,
          appId,
          blockType: "deploy",
          title: "Deploy",
          summary: "Deploy",
        });
        expect(yield* describeFor(FABIA)).not.toHaveProperty("preview");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves the live block out for a block nobody has placed yet",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { blockId, appId, installId } = yield* seedPrivateBlock;

        yield* db.integrationBlock.update({ where: { id: blockId }, data: { postId: null } });

        const summary = yield* describeActionApproval({
          app: agentApp(installId, appId),
          block: BLOCK,
          action: ACTION,
          user: BRUNO,
        })({ blockId });

        expect(summary.preview).toStrictEqual(TREE);
        expect(summary).not.toHaveProperty("previewBlock");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
