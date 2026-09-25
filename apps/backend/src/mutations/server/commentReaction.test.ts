import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { customReactionKey } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect } from "effect";
import {
  appStreamActorId,
  createAllDbsLayer,
  createServerTestLayer,
  expectParseError,
  MockConfigProvider,
  runMutator,
  seedAppConversation,
  seedAppStream,
  validParagraphContent,
} from "#__test__/index";
import { commentReactionServerMutators } from "#mutations/server/commentReaction";

describe("[zero.server] commentReaction.create", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Create a comment to react to
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            id: createId(),
            postId: testPostId(0),
            content: { type: "doc", content: [] },
            authorId: BRUNO_MEMBER_ID,
          },
        });

        const mutatorResult = yield* runMutator(commentReactionServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: "not-a-valid-cuid",
            commentId: comment.id,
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
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.server] commentReaction.create — activation milestone", () => {
  it.effect(
    "should schedule the commentReaction activation job",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            id: createId(),
            postId: testPostId(0),
            content: { type: "doc", content: [] },
            authorId: BRUNO_MEMBER_ID,
          },
        });

        yield* runMutator(commentReactionServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            commentId: comment.id,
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
          milestone: "commentReaction",
        });
        expect(activationJobs[0]?.idempotencyKey).toBe(
          `activation-commentReaction-${BRUNO_USER_ID}`,
        );
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});

describe("[zero.server] commentReaction.create — custom emoji", () => {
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
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            id: createId(),
            postId: testPostId(0),
            content: { type: "doc", content: [] },
            authorId: BRUNO_MEMBER_ID,
          },
        });
        const id = createId();
        const emoji = customReactionKey(customEmoji.id);

        yield* runMutator(commentReactionServerMutators.create, {
          args: { createdAt: Date.now(), id, commentId: comment.id, emoji },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const reaction = yield* db.teamMessageBoardPostCommentReaction.findUnique({
          where: { id },
        });
        const captures = yield* posthog.getCapturedEvents;

        expect(reaction?.emoji).toBe(emoji);
        expect(
          captures.find(({ event }) => event === "comment_reaction_added")?.properties,
        ).toMatchObject({ emoji, emoji_kind: "custom" });
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});

describe("[zero.server] commentReaction.create on an unpromoted app conversation", () => {
  it.effect(
    "engages the conversation once without promoting it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        const ctx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: new Date(Date.now() - 60_000),
        });
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: { postId, authorId: appStreamActorId(streamId), content: validParagraphContent },
        });

        yield* runMutator(commentReactionServerMutators.create, {
          args: { createdAt: Date.now(), id: createId(), commentId: comment.id, emoji: "👀" },
          ctx,
        });
        yield* runMutator(commentReactionServerMutators.create, {
          args: { createdAt: Date.now(), id: createId(), commentId: comment.id, emoji: "👍" },
          ctx,
        });

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const jobs = yield* bgJobs.getScheduledJobs;
        const captures = yield* posthog.getCapturedEvents;
        const events = captures.map(({ event }) => event);

        expect(post.promotedAt).toBeNull();
        expect(post.engagedAt).toBeInstanceOf(Date);
        expect(jobs.filter(({ jobId }) => jobId === "extract-post-memories")).toMatchObject([
          { payload: { postId } },
        ]);
        expect(captures.filter(({ event }) => event === "app_conversation_engaged")).toMatchObject([
          {
            properties: { stream_id: streamId, conversation_id: postId, signal: "reaction" },
          },
        ]);
        expect(events).toContain("comment_reaction_added");
        expect(events).not.toContain("app_conversation_promoted");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
