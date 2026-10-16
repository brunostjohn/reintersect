import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { documentNode, textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Equal, Exit } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator, seedIntegrationBlock } from "#__test__/index";
import { InvalidArgumentException } from "#effect/errors";
import { circleChatClientMutators, postClientMutators } from "#mutations/index";

const sendUnfiled = Effect.fn("test.sendUnfiled")(function* () {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument("Shall we ship on Friday?"),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const startConversation = Effect.fn("test.startConversation")(function* (messageId: string) {
  const postId = createId();

  yield* runMutator(circleChatClientMutators.startConversation, {
    args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId: createId() },
    ctx: BRUNO_CTX,
  });

  return postId;
});

const moveTo = (messageId: string, toPostId: string | null) =>
  runMutator(circleChatClientMutators.moveMessages, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      messageIds: [messageId],
      toPostId,
      correctionId: createId(),
    },
    ctx: BRUNO_CTX,
  });

const blockPostId = (blockId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.integrationBlock.findUnique({ where: { id: blockId }, select: { postId: true } }),
  );

const seedMirror = Effect.fn("test.seedMirror")(function* (commentId: string) {
  const db = yield* PrismaService;

  const { id } = yield* db.integrationBlockMirror.create({
    data: {
      id: createId(),
      originBlockId: createId(),
      peerId: createId(),
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      commentId,
      appId: createId(),
      appName: "Deploy board",
      originWorkspaceName: "Rocicorp",
      blockType: "deploy",
      title: "Deploy web",
      summary: "web v2.4.0 is on canary.",
      tree: { type: "uiBlock", attrs: { catalog: 1, summary: "web v2.4.0" }, content: [] },
      revision: 1,
    },
    select: { id: true },
  });

  return id;
});

interface HostedCopies {
  readonly blockId: string;
  readonly mirrorId: string;
}

const hostPostIds = Effect.fn("test.hostPostIds")(function* ({ blockId, mirrorId }: HostedCopies) {
  const db = yield* PrismaService;

  const block = yield* db.integrationBlock.findUniqueOrThrow({ where: { id: blockId } });
  const mirror = yield* db.integrationBlockMirror.findUniqueOrThrow({ where: { id: mirrorId } });

  return [block.postId, mirror.postId];
});

describe("[zero.server] integration blocks in chat messages", () => {
  it.effect(
    "moves a chat message's block and its peer mirrors with the message as it is filed, moved and unfiled",
    Effect.fn(
      function* () {
        const messageId = yield* sendUnfiled();
        const copies = {
          blockId: yield* seedIntegrationBlock({ teamId: ALL_HANDS_TEAM_ID, commentId: messageId }),
          mirrorId: yield* seedMirror(messageId),
        };

        const firstPostId = yield* startConversation(messageId);

        expect(yield* hostPostIds(copies)).toEqual([firstPostId, firstPostId]);

        const secondPostId = yield* startConversation(yield* sendUnfiled());

        yield* moveTo(messageId, secondPostId);

        expect(yield* hostPostIds(copies)).toEqual([secondPostId, secondPostId]);

        yield* moveTo(messageId, null);

        expect(yield* hostPostIds(copies)).toEqual([null, null]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps a chat message's block when its conversation is deleted",
    Effect.fn(
      function* () {
        const messageId = yield* sendUnfiled();
        const postId = yield* startConversation(messageId);
        const chatBlock = yield* seedIntegrationBlock({
          teamId: ALL_HANDS_TEAM_ID,
          postId,
          commentId: messageId,
        });
        const postBlock = yield* seedIntegrationBlock({ teamId: ALL_HANDS_TEAM_ID, postId });

        yield* runMutator(postClientMutators.delete, {
          args: { postId, teamSlug: "all-hands" },
          ctx: BRUNO_CTX,
        });

        expect(yield* blockPostId(chatBlock)).toEqual({ postId: null });
        expect(yield* blockPostId(postBlock)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses a chat message with a malformed integration block",
    Effect.fn(
      function* () {
        const createdAt = Date.now();

        const sent = yield* runMutator(circleChatClientMutators.send, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            id: createId(),
            eventId: createUlid(createdAt),
            createdAt,
            content: documentNode([
              { type: "integrationBlock", attrs: { blockId: "forged block", appId: "app" } },
            ]),
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            sent,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "content",
                message: "Remove unsupported content and try again",
              }),
            ),
          ),
        ).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
