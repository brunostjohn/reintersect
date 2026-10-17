import type { NewConversation, StructuringPlacement } from "#mutations/circleChat/schemas";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { postCounts, postCountsSelect } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Schema } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator, runTransaction } from "#__test__/index";
import { ApplyStructuringArgsSchema } from "#mutations/circleChat/schemas";
import {
  circleChatClientMutators,
  circleChatSystemMutators,
  commentClientMutators,
} from "#mutations/index";

const sendMessage = Effect.fn("test.sendMessage")(function* () {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument("@Reintersect can you check the deploy?"),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

interface ApplyOptions {
  readonly placements: ReadonlyArray<StructuringPlacement>;
  readonly newConversations?: ReadonlyArray<NewConversation>;
  readonly requestKey?: string;
}

const apply = ({ placements, newConversations = [], requestKey = createId() }: ApplyOptions) =>
  runTransaction(
    circleChatSystemMutators.applyStructuring.effect({
      args: {
        teamId: ALL_HANDS_TEAM_ID,
        requestKey,
        placements,
        newConversations,
        cardUpdates: [],
        phaseChanges: [],
      },
      ctx: BRUNO_CTX,
    }),
  );

const fileMessage = Effect.fn("test.fileMessage")(function* (messageId: string) {
  const db = yield* PrismaService;

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });

  const postId = createId();

  yield* apply({
    placements: [{ messageId, conversation: "new:source" }],
    newConversations: [{ key: "source", postId, titleText: "Deploy" }],
  });

  return postId;
});

describe("[zero.client] circleChat structuring preconditions", () => {
  it.effect("decodes placements with and without an expected snapshot", () =>
    Effect.gen(function* () {
      const placements = [
        {
          messageId: createId(),
          conversation: "smalltalk",
          expected: { postId: null, filing: "pending" },
        },
        { messageId: createId(), conversation: "smalltalk" },
      ];
      const decoded = yield* Schema.decodeUnknown(ApplyStructuringArgsSchema)({
        teamId: ALL_HANDS_TEAM_ID,
        requestKey: createId(),
        placements,
        newConversations: [],
        cardUpdates: [],
        phaseChanges: [],
      });

      expect(decoded.placements).toEqual(placements);
    }),
  );

  it.effect.each(["new:stale", "smalltalk"])(
    "rejects a pending snapshot after mention filing instead of applying %s",
    (conversation) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const messageId = yield* sendMessage();
        const postId = yield* fileMessage(messageId);
        const stalePostId = createId();
        const requestKey = createId();
        const result = yield* apply({
          requestKey,
          placements: [{ messageId, conversation, expected: { postId: null, filing: "pending" } }],
          newConversations: [{ key: "stale", postId: stalePostId, titleText: "Stale deploy" }],
        });

        expect(result).toMatchObject({ movedIds: [], staleIds: [messageId], createdPostIds: [] });
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: messageId } }),
        ).toMatchObject({ postId, filing: "machine" });
        expect(
          yield* db.teamMessageBoardPost.findUnique({ where: { id: stalePostId } }),
        ).toBeNull();
        expect(yield* db.conversationCard.findUnique({ where: { id: stalePostId } })).toBeNull();
        expect(
          yield* db.messagePlacementLog.findMany({
            where: { requestKey },
            select: { messageId: true, chosen: true, outcome: true },
          }),
        ).toEqual([{ messageId, chosen: conversation, outcome: "stale" }]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("rejects a changed post even when the filing remains machine", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const messageId = yield* sendMessage();
      const originalPostId = yield* fileMessage(messageId);
      const currentPostId = yield* fileMessage(messageId);
      const result = yield* apply({
        placements: [
          {
            messageId,
            conversation: "smalltalk",
            expected: { postId: originalPostId, filing: "machine" },
          },
        ],
      });

      expect(result).toMatchObject({ movedIds: [], staleIds: [messageId] });
      expect(
        yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: messageId } }),
      ).toMatchObject({ postId: currentPostId, filing: "machine" });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("rejects a changed filing even when the post remains null", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const messageId = yield* sendMessage();

      yield* apply({ placements: [{ messageId, conversation: "smalltalk" }] });

      const result = yield* apply({
        placements: [
          {
            messageId,
            conversation: "smalltalk",
            expected: { postId: null, filing: "pending" },
          },
        ],
      });

      expect(result).toMatchObject({ movedIds: [], staleIds: [messageId] });
      expect(
        yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: messageId } }),
      ).toMatchObject({ postId: null, filing: "machine" });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect.each([
    { filing: "pending", conversation: "new:target" },
    { filing: "pending", conversation: "smalltalk" },
    { filing: "machine", conversation: "new:target" },
    { filing: "machine", conversation: "smalltalk" },
  ] as const)(
    "allows an unchanged $filing snapshot to move to $conversation",
    ({ filing, conversation }) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const messageId = yield* sendMessage();
        const sourcePostId = filing === "machine" ? yield* fileMessage(messageId) : null;

        yield* db.actor.upsert({
          where: { id: CIRCLE_AGENT_ACTOR_ID },
          create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
          update: {},
        });

        const postId = createId();
        const toPostId = conversation === "smalltalk" ? null : postId;
        const result = yield* apply({
          placements: [{ messageId, conversation, expected: { postId: sourcePostId, filing } }],
          newConversations: [{ key: "target", postId, titleText: "Deploy target" }],
        });

        expect(result).toMatchObject({
          movedIds: [messageId],
          staleIds: [],
          createdPostIds: toPostId === null ? [] : [postId],
        });
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: messageId } }),
        ).toMatchObject({ postId: toPostId, filing: "machine" });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect.each(["root", "child"] as const)(
    "rejects the whole requested thread across targets when its %s snapshot is stale",
    (staleMember) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const rootId = yield* sendMessage();
        const sourcePostId = yield* fileMessage(rootId);
        const childId = createId();
        const createdAt = Date.now();

        yield* runMutator(commentClientMutators.create, {
          args: {
            id: childId,
            postId: sourcePostId,
            repliesToId: rootId,
            content: textDocument("Friday works for me"),
            createdAt,
            eventId: createUlid(createdAt),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
          },
          ctx: BRUNO_CTX,
        });
        yield* db.teamMessageBoardPostComment.update({
          where: { id: childId },
          data: { filing: "machine" },
        });

        const postId = createId();
        const requestKey = createId();
        const result = yield* apply({
          requestKey,
          placements: [
            {
              messageId: childId,
              conversation: "smalltalk",
              expected: {
                postId: staleMember === "child" ? null : sourcePostId,
                filing: "machine",
              },
            },
            {
              messageId: rootId,
              conversation: "new:target",
              expected: { postId: staleMember === "root" ? null : sourcePostId, filing: "machine" },
            },
          ],
          newConversations: [{ key: "target", postId, titleText: "Stale thread" }],
        });

        expect(result).toMatchObject({
          movedIds: [],
          staleIds: [childId, rootId],
          createdPostIds: [],
        });
        expect(yield* db.teamMessageBoardPost.findUnique({ where: { id: postId } })).toBeNull();
        expect(
          yield* db.teamMessageBoardPostComment.findMany({
            where: { id: { in: [rootId, childId] } },
            select: { postId: true, filing: true },
          }),
        ).toEqual([
          { postId: sourcePostId, filing: "machine" },
          { postId: sourcePostId, filing: "machine" },
        ]);
        expect(
          yield* db.messagePlacementLog.findMany({
            where: { requestKey },
            select: { messageId: true, outcome: true },
          }),
        ).toEqual(
          expect.arrayContaining([
            { messageId: childId, outcome: "stale" },
            { messageId: rootId, outcome: "stale" },
          ]),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("still places an unrelated current group sharing a stale group's new target", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const staleId = yield* sendMessage();
      const sourcePostId = yield* fileMessage(staleId);
      const currentId = yield* sendMessage();
      const postId = createId();
      const result = yield* apply({
        placements: [
          {
            messageId: staleId,
            conversation: "new:target",
            expected: { postId: null, filing: "pending" },
          },
          {
            messageId: currentId,
            conversation: "new:target",
            expected: { postId: null, filing: "pending" },
          },
        ],
        newConversations: [{ key: "target", postId, titleText: "Current group" }],
      });

      expect(result).toMatchObject({
        movedIds: [currentId],
        staleIds: [staleId],
        createdPostIds: [postId],
      });
      expect(
        yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: staleId } }),
      ).toMatchObject({ postId: sourcePostId, filing: "machine" });
      expect(
        yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: currentId } }),
      ).toMatchObject({ postId, filing: "machine" });
      expect(
        postCounts(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: postId },
            select: postCountsSelect,
          }),
        ).commentCount,
      ).toBe(1);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "returns a missing snapshot message as stale without creating a conversation or invalid log",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const messageId = createId();
        const postId = createId();
        const requestKey = createId();
        const result = yield* apply({
          requestKey,
          placements: [
            {
              messageId,
              conversation: "new:target",
              expected: { postId: null, filing: "pending" },
            },
          ],
          newConversations: [{ key: "target", postId, titleText: "Missing message" }],
        });

        expect(result).toMatchObject({ movedIds: [], staleIds: [messageId], createdPostIds: [] });
        expect(yield* db.teamMessageBoardPost.findUnique({ where: { id: postId } })).toBeNull();
        expect(yield* db.messagePlacementLog.count({ where: { requestKey } })).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect.each(["explicit", "corrected"] as const)(
    "preserves the %s guard even when the snapshot matches",
    (filing) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const messageId = yield* sendMessage();
        const postId = yield* fileMessage(messageId);

        yield* db.teamMessageBoardPostComment.update({
          where: { id: messageId },
          data: { filing },
        });

        const result = yield* apply({
          placements: [{ messageId, conversation: "smalltalk", expected: { postId, filing } }],
        });

        expect(result).toMatchObject({
          movedIds: [],
          staleIds: [],
          skipped: [{ messageId, reason: filing }],
        });
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: messageId } }),
        ).toMatchObject({ postId, filing });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
