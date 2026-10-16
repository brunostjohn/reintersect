import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { isIntegrationBlockVisibleTo } from "@reintersect/effect/services";
import {
  documentNode,
  getIntegrationBlocks,
  makeIntegrationBlockNode,
} from "@reintersect/tiptap/isomorphic";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { movedCommentId } from "@reintersect/zero/mutations";
import { Effect, Equal, Exit } from "effect";
import { BRUNO_CTX, FABIA_CTX, MockConfigProvider, runMutator } from "#__test__/index";
import { ADMIN, actingAs, MEMBER } from "#apps/registry/testFixtures";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import { commentServerMutators } from "#mutations/server/comment";
import { dmServerMutators } from "#mutations/server/dmExtras";
import { messageServerMutators } from "#mutations/server/message";
import { postServerMutators } from "#mutations/server/post";
import { IntegrationBlocksRPCLive } from "./handlers";
import { IntegrationBlocksRPC } from "./rpc";
import {
  BlocksTestLayer,
  insertAs,
  insertHandler,
  type Member,
  seedBlocksApp,
} from "./testFixtures";

type Attrs = Parameters<typeof makeIntegrationBlockNode>[0];

const dispatchHandler = IntegrationBlocksRPC.accessHandler("DispatchIntegrationBlockAction").pipe(
  Effect.provide(IntegrationBlocksRPCLive),
);

const dispatchAs = (member: Member, blockId: string) =>
  Effect.flatMap(dispatchHandler.pipe(Effect.provide(actingAs(member))), (dispatch) =>
    dispatch({ blockId, revision: 0, ref: "a0" }, Headers.empty),
  );

const sendChat = Effect.fn("test.sendChat")(function* (attrs: Attrs) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatServerMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: documentNode([makeIntegrationBlockNode(attrs)]),
    },
    ctx: FABIA_CTX,
  });

  return id;
});

const startConversation = Effect.fn("test.startConversation")(function* (messageId: string) {
  const postId = createId();

  yield* runMutator(circleChatServerMutators.startConversation, {
    args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId: createId() },
    ctx: FABIA_CTX,
  });

  return postId;
});

const editChat = (id: string, attrs: Attrs) =>
  runMutator(commentServerMutators.edit, {
    args: { id, content: documentNode([makeIntegrationBlockNode(attrs)]) },
    ctx: FABIA_CTX,
  });

const blocksOn = (commentId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.integrationBlock.findMany({
      where: { commentId },
      select: { id: true, teamId: true, postId: true, removedAt: true, insertSource: true },
    }),
  );

const removalsOf = (appId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.appDelivery.findMany({ where: { appId, type: "block.removed" }, select: { payload: true } }),
  );

const insertedInChat = Effect.gen(function* () {
  const { appId, installId } = yield* seedBlocksApp();
  const inserted = yield* insertAs(MEMBER, installId);
  const messageId = yield* sendChat(inserted.attrs);

  return { appId, installId, attrs: inserted.attrs, messageId };
});

describe("integration blocks in chat messages", () => {
  it.effect(
    "binds a block to the chat message it was sent in and follows the message's filing",
    Effect.fn(
      function* () {
        const { appId, attrs, messageId } = yield* insertedInChat;
        const { blockId } = attrs;
        const unfiled = expect.objectContaining({
          id: blockId,
          teamId: ALL_HANDS_TEAM_ID,
          postId: null,
          removedAt: null,
        });

        expect(yield* blocksOn(messageId)).toEqual([unfiled]);
        expect(yield* isIntegrationBlockVisibleTo(blockId, AUSTIN_MEMBER_ID)).toBe(true);
        expect(yield* dispatchAs(MEMBER, blockId)).toMatchObject({ status: "completed" });

        const postId = yield* startConversation(messageId);

        expect(yield* blocksOn(messageId)).toEqual([
          expect.objectContaining({ id: blockId, postId }),
        ]);

        yield* editChat(messageId, attrs);

        expect(yield* blocksOn(messageId)).toEqual([
          expect.objectContaining({ id: blockId, postId, removedAt: null }),
        ]);

        yield* runMutator(circleChatServerMutators.moveMessages, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            messageIds: [messageId],
            toPostId: null,
            correctionId: createId(),
          },
          ctx: FABIA_CTX,
        });
        yield* editChat(messageId, attrs);

        expect(yield* blocksOn(messageId)).toEqual([unfiled]);

        yield* runMutator(commentServerMutators.delete, {
          args: { id: messageId },
          ctx: FABIA_CTX,
        });

        expect(yield* removalsOf(appId)).toEqual([
          { payload: expect.objectContaining({ block: expect.objectContaining({ id: blockId }) }) },
        ]);
      },
      Effect.provide(BlocksTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a chat message's block alive when its conversation is deleted",
    Effect.fn(
      function* () {
        const { appId, attrs, messageId } = yield* insertedInChat;
        const postId = yield* startConversation(messageId);

        yield* runMutator(postServerMutators.delete, {
          args: { postId, teamSlug: "all-hands" },
          ctx: FABIA_CTX,
        });

        expect(yield* blocksOn(messageId)).toEqual([
          expect.objectContaining({ id: attrs.blockId, postId: null, removedAt: null }),
        ]);
        expect(yield* removalsOf(appId)).toEqual([]);
      },
      Effect.provide(BlocksTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses a chat message that names a block the sender can't reach",
    Effect.fn(
      function* () {
        const { appId } = yield* seedBlocksApp();

        const sent = yield* sendChat({
          blockId: createId(),
          appId,
          blockType: "go-no-go",
          title: "Go or no go",
          summary: "Ship it? open",
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            sent,
            Exit.fail(new NotAllowedException({ message: "This block can't be copied here" })),
          ),
        ).toBe(true);
      },
      Effect.provide(BlocksTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 60_000 },
  );

  it.effect(
    "copies a direct message's blocks into the circle when the conversation moves there",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { installId } = yield* seedBlocksApp();
        const insert = yield* insertHandler.pipe(Effect.provide(actingAs(MEMBER)));
        const inserted = yield* insert(
          {
            installId,
            blockType: "go-no-go",
            props: { question: "Ship it?" },
            target: { kind: "message", memberId: BRUNO_MEMBER_ID },
          },
          Headers.empty,
        );
        const dmId = createId();
        const moveId = createId();
        const postId = createId();

        yield* runMutator(messageServerMutators.create, {
          args: {
            id: dmId,
            content: documentNode([makeIntegrationBlockNode(inserted.attrs)]),
            toMemberId: BRUNO_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: FABIA_CTX,
        });
        yield* runMutator(dmServerMutators.requestMove, {
          args: {
            id: moveId,
            partnerMemberId: BRUNO_MEMBER_ID,
            teamId: ALL_HANDS_TEAM_ID,
            messageIds: [dmId],
            title: "Ship it",
            systemMessageId: createId(),
            conversationId: createId(),
            reverseConversationId: createId(),
            createdAt: Date.now(),
          },
          ctx: FABIA_CTX,
        });
        yield* runMutator(dmServerMutators.resolveMove, {
          args: {
            id: moveId,
            approve: true,
            postId,
            linkMessageId: createId(),
            conversationId: createId(),
            reverseConversationId: createId(),
            decidedAt: Date.now(),
          },
          ctx: BRUNO_CTX,
        });

        const commentId = movedCommentId(postId, 0);
        const moved = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: commentId },
        });
        const copies = yield* blocksOn(commentId);

        expect(copies).toEqual([
          expect.objectContaining({ teamId: ALL_HANDS_TEAM_ID, postId, insertSource: "Clone" }),
        ]);
        expect(getIntegrationBlocks(moved.content as never).map(({ blockId }) => blockId)).toEqual(
          copies.map(({ id }) => id),
        );
        expect(
          yield* db.integrationBlock.findUniqueOrThrow({ where: { id: inserted.attrs.blockId } }),
        ).toMatchObject({ messageId: dmId, commentId: null });
        expect(yield* isIntegrationBlockVisibleTo(copies[0]?.id ?? "", AUSTIN_MEMBER_ID)).toBe(
          true,
        );
      },
      Effect.provide(BlocksTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 60_000 },
  );

  it.effect(
    "lets only the member who ran a command see and use the block in its private answer",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { appId, installId } = yield* seedBlocksApp();
        const inserted = yield* insertAs(MEMBER, installId);
        const invocation = yield* db.appInvocation.create({
          data: {
            kind: "Command",
            name: "deploy",
            appId,
            installId,
            organizationId: REINTERSECT_ORG_ID,
            invokerMemberId: FABIA_MEMBER_ID,
            teamId: ALL_HANDS_TEAM_ID,
          },
        });

        yield* db.integrationBlock.update({
          where: { id: inserted.attrs.blockId },
          data: { invocationId: invocation.id, createdByMemberId: null },
        });

        expect(yield* isIntegrationBlockVisibleTo(inserted.attrs.blockId, FABIA_MEMBER_ID)).toBe(
          true,
        );
        expect(yield* isIntegrationBlockVisibleTo(inserted.attrs.blockId, AUSTIN_MEMBER_ID)).toBe(
          false,
        );
        expect(yield* dispatchAs(ADMIN, inserted.attrs.blockId)).toEqual({
          status: "failed",
          reason: "forbidden",
        });
        expect(yield* dispatchAs(MEMBER, inserted.attrs.blockId)).toMatchObject({
          status: "completed",
        });
      },
      Effect.provide(BlocksTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 60_000 },
  );
});
