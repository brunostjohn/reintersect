import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { customReactionKey } from "@reintersect/effect/schema";
import { Effect } from "effect";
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
