import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaConnectionError,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  AnalyticsService,
  IntegrationBlockAssetStore,
  insertAgentBlock,
} from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { documentNode, makeIntegrationBlockNode } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer, validParagraphContent } from "@reintersect/zero/test";
import { Duration, Effect, Exit, Fiber, Layer, Option, Ref, TestClock } from "effect";
import { IntegrationBlockUiLive } from "#apps/integrationBlockUi";
import { connectBlockNode, seedConnectBlockApp } from "#connect/blocks/testFixtures";
import { agentReplyDocument } from "./document";
import {
  attachReplyIntegrationBlocks,
  insertLedgerOutcome,
  isIntegrationInsertTool,
} from "./integrationBlocks";
import { ReplyFooterEntry } from "./replyTypes";

const FABIA = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const seedPendingAgentBlock = Effect.fn("test.seedPendingAgentBlock")(function* () {
  const db = yield* PrismaService;

  const app = yield* seedConnectBlockApp(REINTERSECT_ORG_ID);
  const id = createId();

  yield* db.integrationBlock.create({
    data: {
      id,
      appId: app.appId,
      installId: app.installId,
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      blockType: "go-no-go",
      tree: { type: "uiBlock", attrs: { catalog: 1, summary: "Ship web?" }, content: [] },
      treeText: "Ship web?",
      summary: "Ship web?",
      createdByMemberId: FABIA_MEMBER_ID,
      insertSource: "Agent",
    },
  });

  const reply = yield* db.teamMessageBoardPostComment.create({
    data: {
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      authorId: FABIA_MEMBER_ID,
      content: validParagraphContent,
    },
    select: { id: true },
  });

  return { app, blockId: id, replyId: reply.id };
});

const ATTRS = {
  blockId: "block-1",
  appId: "app-1",
  blockType: "poll",
  title: "Poll",
  summary: "Where should we hold the Q4 offsite?",
};

describe("circle agent integration blocks", () => {
  it("recognises insert tools by their key prefix", () => {
    expect(isIntegrationInsertTool("integration_insert_quick-polls_poll")).toBe(true);
    expect(isIntegrationInsertTool("integration_action_quick-polls_poll_close")).toBe(false);
    expect(isIntegrationInsertTool("SearchReintersect")).toBe(false);
  });

  it("records the inserted block as the ledger target and refusals as failures", () => {
    expect(
      insertLedgerOutcome({ status: "inserted", block: { blockId: "block-1" } }),
    ).toMatchObject({ status: "succeeded", targetRef: Option.some("block-1") });
    expect(insertLedgerOutcome({ status: "failed", reason: "invalid-props" })).toMatchObject({
      status: "failed",
      failureCategory: Option.some("rejected"),
    });
  });

  it.effect("places the inserted block under the reply text", () =>
    Effect.gen(function* () {
      const document = yield* agentReplyDocument({
        markdown: Option.some("Here is a poll for the offsite city."),
        block: Option.none(),
        footer: [ReplyFooterEntry.integrationBlock({ attrs: ATTRS })],
      }).pipe(Effect.provide(Layer.succeed(PrismaService, {} as never)));

      expect(document.content?.at(-1)).toMatchObject({ type: "integrationBlock", attrs: ATTRS });
    }),
  );
});

describe("attachReplyIntegrationBlocks", () => {
  it.effect(
    "attaches a pending agent block once and captures one agent insert across retries",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const { app, blockId, replyId } = yield* seedPendingAgentBlock();
        const attach = attachReplyIntegrationBlocks({
          content: documentNode([connectBlockNode(app, blockId)]),
          turn: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID, agentReplyId: replyId },
          member: FABIA,
        });

        yield* attach;
        yield* attach;

        const attached = yield* db.integrationBlock.findUniqueOrThrow({ where: { id: blockId } });
        const events = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "integration_block_inserted",
        );

        expect(attached).toMatchObject({
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          commentId: replyId,
        });
        expect(events).toEqual([
          expect.objectContaining({
            distinctId: FABIA_USER_ID,
            properties: expect.objectContaining({
              app_id: app.appId,
              block_id: blockId,
              block_type: "go-no-go",
              install_kind: "workspace",
              source: "agent",
              host: "reply",
            }),
          }),
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "attaches a system app block like an app block, without announcing or capturing it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const reply = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            authorId: FABIA_MEMBER_ID,
            content: validParagraphContent,
          },
          select: { id: true },
        });
        const inserted = yield* insertAgentBlock({
          organizationId: REINTERSECT_ORG_ID,
          blockId: createId(),
          blockType: "facts",
          tree: {
            type: "uiBlock",
            attrs: { catalog: 1, summary: "Incident facts" },
            content: [
              {
                type: "uiFacts",
                content: [
                  {
                    type: "uiFact",
                    attrs: { label: "Service" },
                    content: [{ type: "text", text: "billing-api" }],
                  },
                ],
              },
            ],
          },
          summary: "Incident facts",
          title: "Details",
          host: { kind: "reply", circleId: ALL_HANDS_TEAM_ID },
          creatorMemberId: Option.some(FABIA_MEMBER_ID),
        }).pipe(
          Effect.provide(
            Layer.merge(
              IntegrationBlockUiLive,
              Layer.succeed(IntegrationBlockAssetStore, { store: () => Effect.succeedNone }),
            ),
          ),
        );

        yield* attachReplyIntegrationBlocks({
          content: documentNode([
            makeIntegrationBlockNode({
              blockId: inserted.id,
              appId: inserted.appId,
              blockType: inserted.blockType,
              title: inserted.title,
              summary: inserted.summary,
            }),
          ]),
          turn: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID, agentReplyId: reply.id },
          member: FABIA,
        });

        const attached = yield* db.integrationBlock.findUniqueOrThrow({
          where: { id: inserted.id },
        });
        const events = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "integration_block_inserted",
        );

        expect(attached).toMatchObject({
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          commentId: reply.id,
          treeText: "Service: billing-api",
        });
        expect(events).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect("retries a dropped connection a few times, then fails the reply step", () =>
    Effect.gen(function* () {
      const attempts = yield* Ref.make(0);
      const failing = Layer.mergeAll(
        Layer.succeed(PrismaService, {
          teamMessageBoardPost: {
            findUnique: () =>
              Ref.update(attempts, (count) => count + 1).pipe(
                Effect.zipRight(
                  Effect.fail(
                    new PrismaConnectionError({
                      cause: new Prisma.PrismaClientKnownRequestError("Connection dropped", {
                        code: "P1017",
                        clientVersion: "7",
                      }),
                      operation: "findUnique",
                      model: "TeamMessageBoardPost",
                    }),
                  ),
                ),
              ),
          },
        } as never),
        Layer.succeed(AnalyticsService, {} as never),
      );

      const attach = yield* attachReplyIntegrationBlocks({
        content: documentNode([makeIntegrationBlockNode(ATTRS)]),
        turn: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID, agentReplyId: "reply-1" },
        member: FABIA,
      }).pipe(Effect.provide(failing), Effect.fork);

      yield* TestClock.adjust(Duration.minutes(1));

      const exit = yield* Fiber.await(attach);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(yield* Ref.get(attempts)).toBe(4);
    }),
  );
});
