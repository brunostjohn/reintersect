import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import {
  circleChatClientMutators,
  commentClientMutators,
  postClientMutators,
  teamClientMutators,
} from "#mutations/index";

const createConversation = Effect.fn("test.createConversation")(function* (postId: string) {
  const createdAt = Date.now();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: "all-hands",
      title: textDocument("Launch plan"),
      content: textDocument("Kick-off notes"),
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

interface SendMessageOptions {
  readonly postId?: string;
  readonly teamId?: string;
}

const sendMessage = Effect.fn("test.sendMessage")(function* ({
  postId,
  teamId = ALL_HANDS_TEAM_ID,
}: SendMessageOptions) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument("Shall we ship on Friday?"),
      postId,
      postSubscriberId: postId === undefined ? undefined : createId(),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

interface LegacyReplyOptions {
  readonly postId: string;
  readonly repliesToId?: string;
}

const writeLegacyReply = Effect.fn("test.writeLegacyReply")(function* ({
  postId,
  repliesToId,
}: LegacyReplyOptions) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(commentClientMutators.create, {
    args: {
      id,
      postId,
      repliesToId,
      content: textDocument("Friday works"),
      createdAt,
      eventId: createUlid(createdAt),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const insertChatReply = Effect.fn("test.insertChatReply")(function* (repliesToId: string) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      teamId: ALL_HANDS_TEAM_ID,
      filing: "pending",
      authorId: BRUNO_MEMBER_ID,
      repliesToId,
      content: textDocument("Thursday is better"),
    },
  });
  yield* db.circleStreamEntry.create({
    data: { id: createUlid(Date.now()), teamId: ALL_HANDS_TEAM_ID, kind: "message", messageId: id },
  });

  return id;
});

interface TrainingInputsOptions {
  readonly readMessageId: string;
  readonly hostMessageId: string;
}

const writeTrainingInputs = Effect.fn("test.writeTrainingInputs")(function* ({
  readMessageId,
  hostMessageId,
}: TrainingInputsOptions) {
  const db = yield* PrismaService;

  const externalRef = `https://example.com/${createId()}`;

  yield* db.placementInputSnapshot.create({
    data: {
      teamId: ALL_HANDS_TEAM_ID,
      requestKey: `structure-chat-place-${createId()}`,
      pass: "place",
      contractVersion: "test",
      at: new Date(),
      messageIds: [readMessageId],
      input: {},
    },
  });
  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Web",
      externalRef,
      url: externalRef,
      title: "Launch notes",
      description: "",
      details: {},
    },
  });

  const context = yield* db.referenceContext.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      commentId: hostMessageId,
      hostKey: hostMessageId,
      provider: "Web",
      externalRef,
    },
  });

  yield* db.referenceContextRun.create({
    data: {
      referenceContextId: context.id,
      organizationId: REINTERSECT_ORG_ID,
      status: "ready",
      promptVersion: "test",
      recordRevision: "test",
      input: {},
      inputMessageIds: [readMessageId, hostMessageId],
    },
  });

  return context.id;
});

const deleteComment = (id: string) =>
  runMutator(commentClientMutators.delete, { args: { id }, ctx: BRUNO_CTX });

const deleteConversation = (postId: string) =>
  runMutator(postClientMutators.delete, {
    args: { postId, teamSlug: "all-hands" },
    ctx: BRUNO_CTX,
  });

const tombstones = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.structuringTombstone.findMany({
    orderBy: { kind: "asc" },
    select: {
      organizationId: true,
      teamId: true,
      kind: true,
      entityId: true,
      deletedAt: true,
      exportedAt: true,
    },
  });
});

describe("[zero.server] structuring tombstones through ServerZero", () => {
  it.effect(
    "writes one message tombstone in the transaction that deletes a chat message",
    Effect.fn(
      function* () {
        const messageId = yield* sendMessage({});

        yield* deleteComment(messageId);

        expect(yield* tombstones).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            kind: "message",
            entityId: messageId,
            deletedAt: expect.any(Date),
            exportedAt: null,
          },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "tombstones a filed chat message but not the legacy reply deleted with it",
    Effect.fn(
      function* () {
        const postId = yield* createConversation(createId());
        const chatRoot = yield* sendMessage({ postId });

        yield* writeLegacyReply({ postId, repliesToId: chatRoot });
        yield* deleteComment(chatRoot);

        expect(yield* tombstones).toEqual([
          expect.objectContaining({ kind: "message", entityId: chatRoot }),
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "tombstones every chat message under a deleted message, however deep the replies go",
    Effect.fn(
      function* () {
        const root = yield* sendMessage({});
        const child = yield* insertChatReply(root);
        const grandchild = yield* insertChatReply(child);

        yield* deleteComment(root);

        const written = Array.map(yield* tombstones, ({ entityId }) => entityId);

        expect(written).toHaveLength(3);
        expect(written).toEqual(expect.arrayContaining([root, child, grandchild]));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "purges the placement inputs and why-line runs that read a deleted message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const deleted = yield* sendMessage({});
        const kept = yield* sendMessage({});
        const contextId = yield* writeTrainingInputs({
          readMessageId: deleted,
          hostMessageId: kept,
        });

        yield* deleteComment(deleted);

        expect(
          yield* db.placementInputSnapshot.count({ where: { messageIds: { has: deleted } } }),
        ).toBe(0);
        expect(
          yield* db.referenceContextRun.count({ where: { referenceContextId: contextId } }),
        ).toBe(0);
        expect(yield* db.referenceContext.count({ where: { id: contextId } })).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "purges the placement inputs that offered a deleted conversation as a candidate",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation(createId());

        yield* db.placementInputSnapshot.create({
          data: {
            teamId: ALL_HANDS_TEAM_ID,
            requestKey: `structure-chat-place-${createId()}`,
            pass: "place",
            contractVersion: "test",
            at: new Date(),
            postIds: [postId],
            input: {},
          },
        });
        yield* deleteConversation(postId);

        expect(
          yield* db.placementInputSnapshot.count({ where: { postIds: { has: postId } } }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes nothing for a legacy reply that never reached the stream",
    Effect.fn(
      function* () {
        const postId = yield* createConversation(createId());
        const replyId = yield* writeLegacyReply({ postId });

        yield* deleteComment(replyId);

        expect(yield* tombstones).toEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "tombstones only the conversation when it is deleted, since its chat messages stay in the stream",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation(createId());
        const filed = yield* sendMessage({ postId });

        yield* writeLegacyReply({ postId, repliesToId: filed });
        yield* deleteConversation(postId);

        expect(yield* tombstones).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            kind: "conversation",
            entityId: postId,
            deletedAt: expect.any(Date),
            exportedAt: null,
          },
        ]);
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: filed } }),
        ).toMatchObject({ postId: null });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps one tombstone and its first deletion time when the same conversation is deleted again",
    Effect.fn(
      function* () {
        const postId = yield* createConversation(createId());

        yield* deleteConversation(postId);

        const [first] = yield* tombstones;

        yield* createConversation(postId);
        yield* deleteConversation(postId);

        expect(yield* tombstones).toEqual([first]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "tombstones every chat message and conversation of a circle before deleting the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const circle = yield* db.team.findFirstOrThrow({ where: { slug: "frens" } });
        const messageId = yield* sendMessage({ teamId: circle.id });
        const entries = yield* db.circleStreamEntry.findMany({
          where: { teamId: circle.id, messageId: { not: null } },
          select: { messageId: true },
        });
        const posts = yield* db.teamMessageBoardPost.findMany({
          where: { teamId: circle.id },
          select: { id: true },
        });

        yield* runMutator(teamClientMutators.delete, { args: { slug: "frens" }, ctx: BRUNO_CTX });

        const written = yield* tombstones;

        expect(written).toHaveLength(entries.length + posts.length);
        expect(written).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ kind: "message", entityId: messageId }),
            ...posts.map(({ id }) =>
              expect.objectContaining({ kind: "conversation", entityId: id }),
            ),
          ]),
        );
        expect(
          written.every(
            (row) => row.teamId === circle.id && row.organizationId === REINTERSECT_ORG_ID,
          ),
        ).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
