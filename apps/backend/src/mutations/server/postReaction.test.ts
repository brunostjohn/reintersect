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
import { PosthogTest, RecentActivityTest } from "@reintersect/effect/test";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Equal, Exit } from "effect";
import {
  createAllDbsLayer,
  createServerTestLayer,
  expectParseError,
  MockConfigProvider,
  runMutator,
  seedAppConversation,
  seedAppStream,
} from "#__test__/index";
import { postReactionServerMutators } from "#mutations/server/postReaction";

describe("[zero.server] postReaction.create", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(postReactionServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: "not-a-valid-cuid",
            postId: testPostId(0),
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

describe("[zero.server] postReaction.create — recent activity", () => {
  it.effect(
    "records the reaction in the reacting member's recent activity",
    Effect.fn(
      function* () {
        const recentActivity = yield* RecentActivityTest;

        yield* runMutator(postReactionServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            postId: testPostId(0),
            emoji: "👍",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(yield* recentActivity.getRecorded).toMatchObject([
          {
            memberId: BRUNO_MEMBER_ID,
            entry: {
              kind: "reactionGiven",
              target: { type: "post", id: testPostId(0) },
              emoji: "👍",
            },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] postReaction.create — activation milestone", () => {
  it.effect(
    "should schedule the postReaction activation job",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        yield* runMutator(postReactionServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            postId: testPostId(0),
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
          milestone: "postReaction",
        });
        expect(activationJobs[0]?.idempotencyKey).toBe(`activation-postReaction-${BRUNO_USER_ID}`);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] postReaction.create — custom emoji", () => {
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

        yield* runMutator(postReactionServerMutators.create, {
          args: { createdAt: Date.now(), id, postId: testPostId(0), emoji },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const reaction = yield* db.teamMessageBoardPostReaction.findUnique({ where: { id } });
        const captures = yield* posthog.getCapturedEvents;

        expect(reaction?.emoji).toBe(emoji);
        expect(
          captures.find(({ event }) => event === "post_reaction_added")?.properties,
        ).toMatchObject({ emoji, emoji_kind: "custom" });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] postReaction.create on an unpromoted app conversation", () => {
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

        yield* runMutator(postReactionServerMutators.create, {
          args: { createdAt: Date.now(), id: createId(), postId, emoji: "👍" },
          ctx,
        });
        yield* runMutator(postReactionServerMutators.create, {
          args: { createdAt: Date.now(), id: createId(), postId, emoji: "👀" },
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
        expect(events).toContain("post_reaction_added");
        expect(events).not.toContain("app_conversation_promoted");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const ANCHOR_BODY = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "The quick brown fox jumps" }] }],
};

const BROWN_FOX_ANCHOR = {
  exact: "brown fox",
  prefix: "The quick ",
  suffix: " jumps\n",
  start: 10,
};

const BRUNO_CTX = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const seedAnchorBody = Effect.fn("seedAnchorBody")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.update({
    where: { id: testPostId(0) },
    data: { content: ANCHOR_BODY },
  });
});

describe("[zero.server] postReaction.create — anchors", () => {
  it.effect(
    "stores an anchored reaction and captures anchored: true",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const id = createId();

        yield* seedAnchorBody();

        yield* runMutator(postReactionServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id,
            postId: testPostId(0),
            emoji: "👍",
            anchor: BROWN_FOX_ANCHOR,
          },
          ctx: BRUNO_CTX,
        });

        const reaction = yield* db.teamMessageBoardPostReaction.findUnique({ where: { id } });
        const events = yield* posthog.getCapturedEvents;

        expect(reaction?.anchor).toEqual(BROWN_FOX_ANCHOR);
        expect(events.find((event) => event.event === "post_reaction_added")).toMatchObject({
          properties: { anchored: true, emoji: "👍", post_id: testPostId(0) },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures anchored: false for a whole-post reaction",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        yield* runMutator(postReactionServerMutators.create, {
          args: { createdAt: Date.now(), id: createId(), postId: testPostId(0), emoji: "👍" },
          ctx: BRUNO_CTX,
        });

        const events = yield* posthog.getCapturedEvents;

        expect(events.find((event) => event.event === "post_reaction_added")).toMatchObject({
          properties: { anchored: false },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects an anchor that does not resolve and inserts nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        yield* seedAnchorBody();

        const result = yield* runMutator(postReactionServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id,
            postId: testPostId(0),
            emoji: "👍",
            anchor: { exact: "purple cat", prefix: "", suffix: "", start: 0 },
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        const reaction = yield* db.teamMessageBoardPostReaction.findUnique({ where: { id } });

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "anchor",
                message: "The selected text no longer exists in this content",
              }),
            ),
          ),
        ).toBe(true);
        expect(reaction).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
