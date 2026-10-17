import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { customReactionKey } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Equal, Exit, Option } from "effect";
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

describe("[zero.server] ai.addMessageReaction — custom emoji", () => {
  it.effect(
    "stores a workspace custom emoji key and reports it as custom",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const customEmoji = yield* db.customEmoji.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            name: "partyparrot",
            activeName: "partyparrot",
            image: `customEmoji/${createId()}/source.png`,
          },
        });
        const id = createId();
        const emoji = customReactionKey(customEmoji.id);

        yield* runMutator(aiReactionServerMutators.addMessageReaction, {
          args: {
            conversationId: "ltcvsharedactive",
            messageId: "ltshactiveu2",
            emoji,
            id,
            createdAt: Date.now(),
          },
          ctx: brunoContext,
        });

        const reaction = yield* db.memberAgentConversationMessageReaction.findUnique({
          where: { id },
        });
        const captures = yield* posthog.getCapturedEvents;

        expect(reaction?.emoji).toBe(emoji);
        expect(
          captures.find(({ event }) => event === "agent_message_reaction_added")?.properties,
        ).toMatchObject({ emoji, emoji_kind: "custom" });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a custom emoji outside the workspace",
    Effect.fn(
      function* () {
        const result = yield* runMutator(aiReactionServerMutators.addMessageReaction, {
          args: {
            conversationId: "ltcvsharedactive",
            messageId: "ltshactiveu2",
            emoji: customReactionKey(createId()),
            id: createId(),
            createdAt: Date.now(),
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new InvalidArgumentException({
                message: "Unknown custom emoji",
                argumentName: "emoji",
              }),
            ),
          ),
        ).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
