import { RateLimiter } from "@effect/experimental";
import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  AppDeliveryTimeoutError,
  dispatchIntegrationBlockAction,
  INTEGRATION_BLOCK_NOTIFY_PER_WINDOW,
  INTEGRATION_BLOCK_NOTIFY_WINDOW,
  integrationNotifyBudgetKey,
} from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect, Exit, Option, Ref } from "effect";
import { ADMIN, actingAs, MEMBER } from "#apps/registry/testFixtures";
import { IntegrationBlocksRPCLive } from "./handlers";
import { IntegrationBlocksRPC } from "./rpc";
import {
  BLOCK_TYPE,
  BlocksTestLayer,
  blocksManifest,
  FakeApp,
  goNoGoRender,
  insertAs,
  insertHandler,
  type Member,
  placedBlock,
  postWithBlock,
  seedBlocksApp,
} from "./testFixtures";

const dispatchHandler = IntegrationBlocksRPC.accessHandler("DispatchIntegrationBlockAction").pipe(
  Effect.provide(IntegrationBlocksRPCLive),
);

interface DispatchArgs {
  readonly blockId: string;
  readonly revision: number;
  readonly ref: string;
  readonly input?: { readonly [input: string]: string };
}

const dispatchAs = (member: Member, args: DispatchArgs) =>
  Effect.flatMap(dispatchHandler.pipe(Effect.provide(actingAs(member))), (dispatch) =>
    dispatch(args, Headers.empty),
  );

describe("InsertIntegrationBlock", () => {
  it.effect(
    "stores a pending block with its audience split out and claims it when the post is saved",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeApp;
        const posthog = yield* PosthogTest;

        const { appId, installId } = yield* seedBlocksApp();
        const inserted = yield* insertAs(MEMBER, installId);
        const stored = yield* db.integrationBlock.findUniqueOrThrow({
          where: { id: inserted.attrs.blockId },
          include: {
            data: true,
            actionRefs: { orderBy: { ref: "asc" } },
            audienceSlots: true,
          },
        });

        expect(inserted.attrs).toMatchObject({
          appId,
          blockType: BLOCK_TYPE,
          summary: "Ship it? open",
        });
        expect(stored).toMatchObject({
          postId: null,
          teamId: ALL_HANDS_TEAM_ID,
          createdByMemberId: FABIA_MEMBER_ID,
          revision: 0,
          reopenable: true,
        });
        expect(stored.treeText).toContain("Status open");
        expect(stored.treeText).not.toContain("Only the creator");
        expect(JSON.stringify(stored.tree)).toContain('"uiAudienceSlot"');
        expect(stored.audienceSlots).toMatchObject([
          { slot: "slot_0", kind: "Creator", creatorMemberId: FABIA_MEMBER_ID },
        ]);
        expect(stored.actionRefs.map(({ ref, name }) => [ref, name])).toEqual([
          ["a0", "decide"],
          ["a1", "secret"],
        ]);
        expect(stored.data).toMatchObject({
          props: { question: "Ship it?" },
          state: { status: "open" },
        });
        expect(yield* Ref.get(fake.calls)).toMatchObject([
          {
            type: "block.insert",
            installId,
            actorMemberId: FABIA_MEMBER_ID,
            data: { type: BLOCK_TYPE, target: { circleId: ALL_HANDS_TEAM_ID } },
          },
        ]);

        const postId = yield* postWithBlock(inserted.attrs);
        const claimed = yield* db.integrationBlock.findUniqueOrThrow({
          where: { id: inserted.attrs.blockId },
        });
        const lifecycle = yield* db.appDelivery.findMany({ where: { appId, class: "Lifecycle" } });
        const events = yield* posthog.getCapturedEvents;

        expect(claimed).toMatchObject({ postId, commentId: null, teamId: ALL_HANDS_TEAM_ID });
        expect(lifecycle.map(({ type }) => type)).toEqual(["block.created"]);
        expect(events).toContainEqual(
          expect.objectContaining({
            event: "integration_block_inserted",
            distinctId: MEMBER.userId,
            properties: expect.objectContaining({
              app_id: appId,
              block_id: inserted.attrs.blockId,
              block_type: BLOCK_TYPE,
              install_kind: "workspace",
              source: "slash",
              host: "conversation",
            }),
          }),
        );
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "rejects circles the member cannot post in and props that break the block schema",
    () =>
      Effect.gen(function* () {
        const { installId } = yield* seedBlocksApp();

        const foreignCircle = yield* insertAs(MEMBER, installId, BRUNO_TEAM_ID).pipe(Effect.exit);
        const badProps = yield* Effect.flatMap(
          insertHandler.pipe(Effect.provide(actingAs(MEMBER))),
          (insert) =>
            insert(
              {
                installId,
                blockType: BLOCK_TYPE,
                props: { question: "" },
                target: { kind: "circle", circleId: ALL_HANDS_TEAM_ID },
              },
              Headers.empty,
            ),
        ).pipe(Effect.flip);

        expect(Exit.isFailure(foreignCircle)).toBe(true);
        expect(badProps).toMatchObject({
          _tag: "IntegrationBlockPropsInvalidError",
          reason: "invalid",
          issues: [{ path: ["question"], problem: "invalid" }],
        });
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );
});

describe("DispatchIntegrationBlockAction", () => {
  it.effect(
    "applies the app's result in one commit and reports stale revisions",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeApp;
        const posthog = yield* PosthogTest;

        const { blockId } = yield* placedBlock;

        yield* Ref.set(fake.action, () =>
          Effect.succeed({
            state: { status: "decided" },
            ...goNoGoRender("decided"),
            notice: { tone: "success", text: "Shipped" },
            notify: [
              { memberId: AUSTIN_MEMBER_ID, text: "Fabia decided" },
              { memberId: "outsider", text: "Nobody" },
            ],
          }),
        );

        const outcome = yield* dispatchAs(MEMBER, {
          blockId,
          revision: 0,
          ref: "a0",
          input: { "i:note": "ok" },
        });
        const block = yield* db.integrationBlock.findUniqueOrThrow({
          where: { id: blockId },
          include: { data: true },
        });
        const call = (yield* Ref.get(fake.calls)).find(({ type }) => type === "block.action");

        expect(outcome).toEqual({
          status: "completed",
          notice: { tone: "success", text: "Shipped" },
        });
        expect(block).toMatchObject({ revision: 1, summary: "Ship it? decided" });
        expect(block.data?.state).toEqual({ status: "decided" });
        expect(call?.data).toMatchObject({
          action: { name: "decide", args: { verdict: "go" } },
          input: { "i:note": "ok" },
          interactionToken: "reiint_test",
          block: { id: blockId, revision: 0, state: { status: "open" } },
        });
        expect((yield* Ref.get(fake.notifications)).map(({ memberId }) => memberId)).toEqual([
          AUSTIN_MEMBER_ID,
        ]);
        expect(yield* dispatchAs(MEMBER, { blockId, revision: 0, ref: "a0" })).toEqual({
          status: "failed",
          reason: "stale",
        });
        const actionEvents = (yield* posthog.getCapturedEvents).filter(({ event }) =>
          event.startsWith("integration_block_action_"),
        );

        expect(actionEvents).toEqual([
          expect.objectContaining({
            event: "integration_block_action_committed",
            distinctId: MEMBER.userId,
            properties: expect.objectContaining({
              block_id: blockId,
              install_kind: "workspace",
              action_name: "decide",
              actor: "member",
              deferred: false,
              rendered: true,
            }),
          }),
        ]);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "marks an action the agent invoked as an agent action",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        const { blockId } = yield* placedBlock;

        yield* dispatchIntegrationBlockAction({
          blockId,
          revision: 0,
          ref: "a0",
          input: Option.none(),
          actor: { memberId: MEMBER.memberId, userId: MEMBER.userId, orgId: REINTERSECT_ORG_ID },
          actorKind: "agent",
        });

        const committed = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "integration_block_action_committed",
        );

        expect(committed).toEqual([
          expect.objectContaining({
            distinctId: MEMBER.userId,
            properties: expect.objectContaining({ block_id: blockId, actor: "agent" }),
          }),
        ]);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "tells the member the app was uninstalled without calling it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeApp;

        const { blockId, installId } = yield* placedBlock;

        yield* db.appInstall.update({ where: { id: installId }, data: { status: "Revoked" } });

        expect(yield* dispatchAs(MEMBER, { blockId, revision: 0, ref: "a0" })).toEqual({
          status: "failed",
          reason: "uninstalled",
        });
        expect((yield* Ref.get(fake.calls)).map(({ type }) => type)).not.toContain("block.action");
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "captures a terminal delivery failure once with its reason",
    () =>
      Effect.gen(function* () {
        const fake = yield* FakeApp;
        const posthog = yield* PosthogTest;

        const { appId, blockId } = yield* placedBlock;

        yield* Ref.set(fake.action, () =>
          Effect.fail(new AppDeliveryTimeoutError({ deliveryClass: "interactive" })),
        );

        const outcome = yield* dispatchAs(MEMBER, { blockId, revision: 0, ref: "a0" });
        const actionEvents = (yield* posthog.getCapturedEvents).filter(({ event }) =>
          event.startsWith("integration_block_action_"),
        );

        expect(outcome).toMatchObject({ status: "failed" });
        expect(actionEvents).toEqual([
          expect.objectContaining({
            event: "integration_block_action_failed",
            distinctId: MEMBER.userId,
            properties: expect.objectContaining({
              app_id: appId,
              block_id: blockId,
              block_type: BLOCK_TYPE,
              install_kind: "workspace",
              action_name: "decide",
              actor: "member",
              reason: "timeout",
            }),
          }),
        ]);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses a state-only result when another write changed the state first",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeApp;

        const { blockId } = yield* placedBlock;

        yield* Ref.set(fake.action, () =>
          db.integrationBlockData
            .update({
              where: { blockId },
              data: { state: { status: "counted" }, stateVersion: { increment: 1 } },
            })
            .pipe(Effect.as({ state: { status: "decided" } })),
        );

        const raced = yield* dispatchAs(MEMBER, { blockId, revision: 0, ref: "a0" });
        const kept = yield* db.integrationBlockData.findUniqueOrThrow({ where: { blockId } });

        expect(raced).toEqual({ status: "failed", reason: "stale" });
        expect(kept).toMatchObject({ state: { status: "counted" }, stateVersion: 1 });

        yield* Ref.set(fake.action, () => Effect.succeed({ state: { status: "decided" } }));

        const applied = yield* dispatchAs(MEMBER, { blockId, revision: 0, ref: "a0" });
        const block = yield* db.integrationBlock.findUniqueOrThrow({
          where: { id: blockId },
          include: { data: true },
        });

        expect(applied).toEqual({ status: "completed" });
        expect(block).toMatchObject({ revision: 1, summary: "Ship it? rendered" });
        expect(block.data).toMatchObject({ state: { status: "decided" }, stateVersion: 2 });
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the notification budget per install",
    () =>
      Effect.gen(function* () {
        const fake = yield* FakeApp;
        const limiter = yield* RateLimiter.RateLimiter;

        const { appId, installId, blockId } = yield* placedBlock;
        const spend = (key: string, tokens: number) =>
          limiter.consume({
            key,
            limit: INTEGRATION_BLOCK_NOTIFY_PER_WINDOW,
            window: INTEGRATION_BLOCK_NOTIFY_WINDOW,
            tokens,
            onExceeded: "fail",
            algorithm: "fixed-window",
          });
        const notified = Effect.map(Ref.get(fake.notifications), (sent) =>
          sent.map(({ memberId, installId: sentBy }) => [memberId, sentBy]),
        );

        yield* Ref.set(fake.action, () =>
          Effect.succeed({
            ...goNoGoRender("decided"),
            notify: [{ memberId: AUSTIN_MEMBER_ID, text: "Fabia decided" }],
          }),
        );
        yield* spend(integrationNotifyBudgetKey(appId), INTEGRATION_BLOCK_NOTIFY_PER_WINDOW);
        yield* dispatchAs(MEMBER, { blockId, revision: 0, ref: "a0" });

        expect(yield* notified).toEqual([[AUSTIN_MEMBER_ID, installId]]);

        yield* spend(
          integrationNotifyBudgetKey(installId),
          INTEGRATION_BLOCK_NOTIFY_PER_WINDOW - 1,
        );
        yield* dispatchAs(MEMBER, { blockId, revision: 1, ref: "a0" });

        expect(yield* notified).toEqual([[AUSTIN_MEMBER_ID, installId]]);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "ignores state, tree, final and notifications from a read-only action",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeApp;

        const manifest = blocksManifest();
        const { installId } = yield* seedBlocksApp({
          ...manifest,
          blocks: manifest.blocks.map((definition) => ({
            ...definition,
            actions: definition.actions.map((action) => ({
              ...action,
              hints: { ...action.hints, readOnly: true },
            })),
          })),
        });
        const inserted = yield* insertAs(MEMBER, installId);

        yield* postWithBlock(inserted.attrs);
        yield* Ref.set(fake.action, () =>
          Effect.succeed({
            state: { status: "decided" },
            ...goNoGoRender("decided"),
            final: { summary: "Shipped" },
            notice: { tone: "info", text: "Looked it up" },
            notify: [{ memberId: AUSTIN_MEMBER_ID, text: "Fabia decided" }],
            revalidate: true,
          }),
        );

        const outcome = yield* dispatchAs(MEMBER, {
          blockId: inserted.attrs.blockId,
          revision: 0,
          ref: "a0",
        });
        const block = yield* db.integrationBlock.findUniqueOrThrow({
          where: { id: inserted.attrs.blockId },
          include: { data: true },
        });

        expect(outcome).toEqual({
          status: "completed",
          notice: { tone: "info", text: "Looked it up" },
        });
        expect(block).toMatchObject({ revision: 0, final: false, summary: "Ship it? open" });
        expect(block.data?.state).toEqual({ status: "open" });
        expect(yield* Ref.get(fake.notifications)).toEqual([]);
        expect((yield* Ref.get(fake.calls)).map(({ type }) => type)).not.toContain("block.render");
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "authorizes the audience of the slot holding the ref, inputs and the final lock",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeApp;

        const { blockId } = yield* placedBlock;

        expect(yield* dispatchAs(ADMIN, { blockId, revision: 0, ref: "a1" })).toEqual({
          status: "failed",
          reason: "forbidden",
        });
        expect(
          yield* dispatchAs(MEMBER, {
            blockId,
            revision: 0,
            ref: "a0",
            input: { "i:note": "a note that is much too long" },
          }),
        ).toEqual({ status: "failed", reason: "failed" });

        yield* Ref.set(fake.action, () => Effect.succeed({ final: { summary: "Shipped" } }));

        expect(yield* dispatchAs(MEMBER, { blockId, revision: 0, ref: "a1" })).toEqual({
          status: "completed",
        });

        const locked = yield* db.integrationBlock.findUniqueOrThrow({ where: { id: blockId } });

        expect(locked).toMatchObject({ final: true, summary: "Shipped", revision: 0 });
        expect(yield* dispatchAs(MEMBER, { blockId, revision: 0, ref: "a0" })).toEqual({
          status: "failed",
          reason: "closed",
        });
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );
});
