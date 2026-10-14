import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { CircleChatFlag, circleAgentMutators } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { BRUNO_CTX, createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { CircleChatFlagLive } from "#circleChat/flag";
import { startChatConversation } from "#circleChat/status/testFixtures";

const DbLayer = createAllDbsLayer({ seed: true });

const withFlag = Layer.mergeAll(DbLayer, CircleChatFlagLive.pipe(Layer.provide(DbLayer)));

const postAgentReply = Effect.fn("test.postAgentReply")(function* (postId: string) {
  const zero = yield* ServerZero;

  const id = createId();
  const createdAt = Date.now();

  yield* zero.runMutator(circleAgentMutators.postReply, {
    args: {
      id,
      postId,
      repliesToId: null,
      content: textDocument("The deploy is green again."),
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

describe("worker circle chat flag", () => {
  it.effect(
    "lands a worker-written agent reply in the stream of an active chat circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const replyId = yield* postAgentReply(
          yield* startChatConversation("@Reintersect can you check the deploy?"),
        );

        expect(
          yield* db.circleStreamEntry.findMany({
            where: { messageId: replyId },
            select: { teamId: true, kind: true },
          }),
        ).toEqual([{ teamId: ALL_HANDS_TEAM_ID, kind: "message" }]);
      }).pipe(Effect.provide(withFlag)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes no stream entry when the worker has no flag",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const replyId = yield* postAgentReply(
          yield* startChatConversation("@Reintersect can you check the deploy?"),
        );

        expect(yield* db.circleStreamEntry.count({ where: { messageId: replyId } })).toBe(0);
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads the workspace flag through the cache",
    () =>
      Effect.gen(function* () {
        const flag = yield* CircleChatFlag;

        expect(yield* flag.isEnabled(REINTERSECT_ORG_ID)).toBe(true);
      }).pipe(Effect.provide(withFlag)),
    { timeout: 60_000 },
  );
});
