import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID, customReactionKey } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect, Exit } from "effect";
import {
  createAllDbsLayer,
  createServerTestLayer,
  expectParseError,
  MockConfigProvider,
  runMutator,
} from "#__test__/index";
import { messageReactionServerMutators } from "#mutations/server/messageReaction";

describe("[zero.server] messageReaction.create", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Create a message to react to
        const message = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        const mutatorResult = yield* runMutator(messageReactionServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: "not-a-valid-cuid",
            messageId: message.id,
            emoji: "👍",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expectParseError(mutatorResult, "Invalid cuid2 ID");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] messageReaction.create — activation milestone", () => {
  it.effect(
    "should schedule the dmReaction activation job",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const message = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        yield* runMutator(messageReactionServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            messageId: message.id,
            emoji: "👍",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const activationJobs = jobs.filter(
          (job) => job.jobId === "record-user-activation-in-marketing",
        );

        expect(activationJobs).toHaveLength(1);
        expect(activationJobs[0]?.payload).toEqual({
          userId: BRUNO_USER_ID,
          milestone: "dmReaction",
        });
        expect(activationJobs[0]?.idempotencyKey).toBe(`activation-dmReaction-${BRUNO_USER_ID}`);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] messageReaction.create — custom emoji", () => {
  it.effect(
    "stores a workspace custom emoji key",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const customEmoji = yield* db.customEmoji.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            name: "partyparrot",
            activeName: "partyparrot",
            image: `customEmoji/${createId()}/source.png`,
          },
        });
        const message = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });
        const id = createId();
        const emoji = customReactionKey(customEmoji.id);

        yield* runMutator(messageReactionServerMutators.create, {
          args: { createdAt: Date.now(), id, messageId: message.id, emoji },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const reaction = yield* db.memberChatMessageReaction.findUnique({ where: { id } });

        expect(reaction?.emoji).toBe(emoji);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] messageReaction.deleteAgent", () => {
  const seedAgentReactions = Effect.fn("test.seedAgentReactions")(function* (
    emojis: ReadonlyArray<string>,
  ) {
    const db = yield* PrismaService;

    yield* db.actor.upsert({
      where: { id: CIRCLE_AGENT_ACTOR_ID },
      create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent", displayName: "Reintersect" },
      update: {},
    });

    const message = yield* db.memberChatMessage.create({
      data: {
        fromMemberId: BRUNO_MEMBER_ID,
        toMemberId: FABIA_MEMBER_ID,
        content: { type: "doc", content: [] },
      },
    });

    yield* db.dmAgentReaction.createMany({
      data: emojis.map((emoji) => ({
        messageId: message.id,
        actorId: CIRCLE_AGENT_ACTOR_ID,
        emoji,
      })),
    });

    return message.id;
  });

  const removals = Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
    Effect.map((events) =>
      events
        .filter(({ event }) => event === "dm_agent_reaction_removed")
        .map(({ properties }) => properties),
    ),
  );

  it.effect(
    "removes Reintersect's reaction for either person and records who removed it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const shipit = customReactionKey("emoji-gone");
        const messageId = yield* seedAgentReactions(["👍", shipit]);

        const byAuthor = yield* runMutator(messageReactionServerMutators.deleteAgent, {
          args: { messageId, emoji: "👍" },
          ctx: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
        }).pipe(Effect.exit);
        const byRecipient = yield* runMutator(messageReactionServerMutators.deleteAgent, {
          args: { messageId, emoji: shipit },
          ctx: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
        }).pipe(Effect.exit);

        expect(byAuthor).toStrictEqual(Exit.succeed(undefined));
        expect(byRecipient).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.dmAgentReaction.count({ where: { messageId } })).toBe(0);
        expect(yield* removals).toEqual([
          expect.objectContaining({
            message_id: messageId,
            emoji: "👍",
            emoji_kind: "standard",
            by_message_author: true,
          }),
          expect.objectContaining({
            message_id: messageId,
            emoji: shipit,
            emoji_kind: "custom",
            by_message_author: false,
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses someone outside the conversation and records nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const messageId = yield* seedAgentReactions(["👍"]);

        const result = yield* runMutator(messageReactionServerMutators.deleteAgent, {
          args: { messageId, emoji: "👍" },
          ctx: { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID },
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
        expect(yield* db.dmAgentReaction.count({ where: { messageId } })).toBe(1);
        expect(yield* removals).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
