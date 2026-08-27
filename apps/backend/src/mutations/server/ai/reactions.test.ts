import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit, Option } from "effect";
import {
  createAllDbsLayer,
  createServerTestLayer,
  expectParseError,
  MockConfigProvider,
  runMutator,
} from "#__test__/index";
import { aiReactionServerMutators } from "#mutations/server/ai/reactions";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

describe("[zero.server] ai.addMessageReaction", () => {
  it.effect(
    "clamps the caller timestamp and inserts through the client effect",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const reactionId = createId();
        const farFuture = Date.now() + 10 * 60_000;

        const result = yield* runMutator(aiReactionServerMutators.addMessageReaction, {
          args: {
            conversationId: "ltcvsharedactive",
            messageId: "ltshactiveu2",
            emoji: "🙌",
            id: reactionId,
            createdAt: farFuture,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const reaction = yield* db.memberAgentConversationMessageReaction
          .findFirst({ where: { id: reactionId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(reaction.userMessageId).toBe("ltshactiveu2");
        expect(reaction.memberId).toBe(BRUNO_MEMBER_ID);
        expect(reaction.createdAt.getTime()).toBeLessThan(farFuture);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects an invalid reaction id",
    Effect.fn(
      function* () {
        const result = yield* runMutator(aiReactionServerMutators.addMessageReaction, {
          args: {
            conversationId: "ltcvsharedactive",
            messageId: "ltshactiveu2",
            emoji: "🙌",
            id: "not-a-valid-cuid",
            createdAt: Date.now(),
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expectParseError(result, "Invalid cuid2 ID");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
