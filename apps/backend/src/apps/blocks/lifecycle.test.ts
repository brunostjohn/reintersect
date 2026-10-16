import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { AppDeliveryTimeoutError, insertIntegrationBlock } from "@reintersect/effect/services";
import { documentNode, makeIntegrationBlockNode } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option, Ref, Schema } from "effect";
import { FABIA_CTX, runMutator } from "#__test__/index";
import { commentServerMutators } from "#mutations/server/comment";
import {
  BLOCK_TYPE,
  BlocksTestLayer,
  FakeApp,
  placedBlock,
  postWithBlock,
  seedBlocksApp,
} from "./testFixtures";

const LifecyclePayloadSchema = Schema.Struct({ origin: Schema.String });

const createdOrigins = (appId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.appDelivery.findMany({
      where: { appId, type: "block.created" },
      orderBy: { createdAt: "asc" },
      select: { payload: true },
    }),
  ).pipe(
    Effect.map(
      Array.map(({ payload }) => Schema.decodeUnknownSync(LifecyclePayloadSchema)(payload).origin),
    ),
  );

const replyWithCopy = (postId: string, blockId: string, appId: string) => {
  const id = createId();
  const now = Date.now();

  return runMutator(commentServerMutators.create, {
    args: {
      id,
      postId,
      content: documentNode([
        makeIntegrationBlockNode({
          blockId,
          appId,
          blockType: BLOCK_TYPE,
          title: "Go or no go",
          summary: "Ship it? open",
        }),
      ]),
      createdAt: now,
      eventId: createUlid(now),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
    },
    ctx: FABIA_CTX,
  }).pipe(Effect.as(id));
};

describe("integration block lifecycle", () => {
  it.effect(
    "locks a copy the app could not create and never copies the source state",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeApp;

        const { appId, postId, blockId } = yield* placedBlock;

        yield* db.integrationBlockData.update({
          where: { blockId },
          data: { state: { status: "for the creator only" } },
        });
        yield* Ref.set(fake.insert, () =>
          Effect.fail(new AppDeliveryTimeoutError({ deliveryClass: "interactive" })),
        );

        const replyId = yield* replyWithCopy(postId, blockId, appId);
        const copies = yield* db.integrationBlock.findMany({
          where: { commentId: replyId },
          include: { data: true },
        });

        expect(copies).toEqual([
          expect.objectContaining({
            createdByMemberId: FABIA_MEMBER_ID,
            insertSource: "Clone",
            final: true,
            reopenable: false,
            staleAfter: null,
            data: null,
          }),
        ]);
        expect(yield* createdOrigins(appId)).toEqual(["insert"]);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "announces a placed agent block with the agent origin",
    () =>
      Effect.gen(function* () {
        const { appId, installId } = yield* seedBlocksApp();
        const prepared = yield* insertIntegrationBlock({
          organizationId: REINTERSECT_ORG_ID,
          installId,
          blockType: BLOCK_TYPE,
          props: { question: "Ship it?" },
          teamId: ALL_HANDS_TEAM_ID,
          target: { circleId: ALL_HANDS_TEAM_ID },
          creatorMemberId: Option.some(FABIA_MEMBER_ID),
          insertSource: "Agent",
          requireInsertable: true,
        });

        yield* postWithBlock({
          blockId: prepared.id,
          appId,
          blockType: BLOCK_TYPE,
          title: prepared.title,
          summary: prepared.summary,
        });

        expect(yield* createdOrigins(appId)).toEqual(["agent"]);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );
});
