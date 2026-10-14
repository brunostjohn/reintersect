import type { ReadonlyJSONValue } from "@reintersect/database/zero";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { mustGetMutator } from "@reintersect/database/zero";
import { deferredJobStore } from "@reintersect/effect/utils";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Runtime } from "effect";
import { vi } from "vitest";
import {
  BRUNO_CTX,
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  ZeroPgLiteTestService,
} from "#__test__/index";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import { serverMutators } from "#mutations/server/index";
import { postServerMutators } from "#mutations/server/post";

const pushRuntime = vi.hoisted(() => ({
  runPromiseExit: (_effect: unknown): Promise<unknown> =>
    Promise.reject(new Error("The push runtime isn't set")),
}));

vi.mock("#effects", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#effects")>()),
  ReintersectRuntime: pushRuntime,
}));

const usePushRuntime = Effect.gen(function* () {
  const runtime = yield* Effect.runtime<never>();

  pushRuntime.runPromiseExit = (effect) =>
    Runtime.runPromiseExit(runtime)(effect as Effect.Effect<unknown>);
});

const push = Effect.fn("test.push")(function* (name: string, args: ReadonlyJSONValue) {
  const { db } = yield* ZeroPgLiteTestService;

  yield* usePushRuntime;
  yield* Effect.promise(() =>
    deferredJobStore.run([], () =>
      db.transaction((tx) => mustGetMutator(serverMutators, name).fn({ args, tx, ctx: BRUNO_CTX })),
    ),
  );
});

const createConversation = Effect.fn("test.createConversation")(function* () {
  const id = `launch-plan-${createId().slice(0, 8)}`;
  const createdAt = Date.now();

  yield* runMutator(postServerMutators.create, {
    args: {
      id,
      teamSlug: "all-hands",
      title: textDocument("Launch plan"),
      content: textDocument("Kick-off notes"),
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const sendUnfiled = Effect.fn("test.sendUnfiled")(function* () {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatServerMutators.send, {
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

const tombstones = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.structuringTombstone.findMany({
    select: { organizationId: true, teamId: true, kind: true, entityId: true },
  });
});

describe("[zero.server] the push endpoint's server log", () => {
  it.effect(
    "tombstones a chat message deleted through comment.delete",
    Effect.fn(
      function* () {
        const messageId = yield* sendUnfiled();

        yield* push("comment.delete", { id: messageId });

        expect(yield* tombstones).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            kind: "message",
            entityId: messageId,
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "tombstones a conversation deleted through post.delete",
    Effect.fn(
      function* () {
        const postId = yield* createConversation();

        yield* push("post.delete", { postId, teamSlug: "all-hands" });

        expect(yield* tombstones).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            kind: "conversation",
            entityId: postId,
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "logs reactions removed through commentReaction.delete and commentReaction.deleteById",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = yield* sendUnfiled();
        const thumbsId = createId();
        const tadaId = createId();

        yield* push("commentReaction.create", {
          id: thumbsId,
          emoji: "👍",
          commentId: messageId,
          createdAt: Date.now(),
        });
        yield* push("commentReaction.create", {
          id: tadaId,
          emoji: "🎉",
          commentId: messageId,
          createdAt: Date.now(),
        });
        yield* push("commentReaction.delete", { emoji: "👍", commentId: messageId });
        yield* push("commentReaction.deleteById", { id: tadaId, commentId: messageId });

        expect(
          yield* db.commentReactionRemoval.findMany({
            where: { commentId: messageId },
            select: { reactionId: true, emoji: true },
            orderBy: { emoji: "asc" },
          }),
        ).toEqual([
          { reactionId: tadaId, emoji: "🎉" },
          { reactionId: thumbsId, emoji: "👍" },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "records a move's correction and placement through circleChat.moveMessages",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();
        const messageId = yield* sendUnfiled();
        const correctionId = createId();

        yield* push("circleChat.moveMessages", {
          teamId: ALL_HANDS_TEAM_ID,
          messageIds: [messageId],
          toPostId: postId,
          correctionId,
        });

        expect(
          yield* db.conversationCorrection.findUniqueOrThrow({ where: { id: correctionId } }),
        ).toMatchObject({ kind: "move", messageIds: [messageId], toPostId: postId });
        expect(
          yield* db.messagePlacementLog.findMany({
            where: { requestKey: correctionId },
            select: { messageId: true, chosen: true, outcome: true, filing: true },
          }),
        ).toEqual([{ messageId, chosen: postId, outcome: "applied", filing: "corrected" }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
