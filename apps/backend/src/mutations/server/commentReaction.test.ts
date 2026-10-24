import type { CircleChatStructuringRequest } from "#circleChat/types";
import { beforeEach, describe, expect, it } from "@effect/vitest";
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
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { AlreadyExistsException, InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Array, Effect, Equal, Exit, Ref } from "effect";
import { vi } from "vitest";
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
import { CircleChatStructuringScheduler } from "#circleChat/scheduling";
import { commentReactionServerMutators } from "#mutations/server/commentReaction";

const flag = vi.hoisted(() => ({ enabled: true }));

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(flag.enabled) };
});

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

const createAnchorComment = Effect.fn("createAnchorComment")(function* () {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostComment.create({
    data: {
      id: createId(),
      postId: testPostId(0),
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "The quick brown fox jumps" }] },
        ],
      },
      authorId: BRUNO_MEMBER_ID,
    },
  });
});

describe("[zero.server] commentReaction.create — anchors", () => {
  it.effect(
    "stores an anchored reaction and captures anchored: true",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const id = createId();

        const comment = yield* createAnchorComment();

        yield* runMutator(commentReactionServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id,
            commentId: comment.id,
            emoji: "👍",
            anchor: BROWN_FOX_ANCHOR,
          },
          ctx: BRUNO_CTX,
        });

        const reaction = yield* db.teamMessageBoardPostCommentReaction.findUnique({
          where: { id },
        });
        const events = yield* posthog.getCapturedEvents;

        expect(reaction?.anchor).toEqual(BROWN_FOX_ANCHOR);
        expect(events.find((event) => event.event === "comment_reaction_added")).toMatchObject({
          properties: { anchored: true, comment_id: comment.id, emoji: "👍" },
        });
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "stores the canonical anchor when the client start drifted",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const id = createId();

        const comment = yield* createAnchorComment();

        yield* runMutator(commentReactionServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id,
            commentId: comment.id,
            emoji: "👍",
            anchor: {
              exact: "brown fox",
              prefix: "Retry uploads build The quick ",
              suffix: " jumps",
              start: 38,
            },
          },
          ctx: BRUNO_CTX,
        });

        const reaction = yield* db.teamMessageBoardPostCommentReaction.findUnique({
          where: { id },
        });

        expect(reaction?.anchor).toEqual(BROWN_FOX_ANCHOR);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a second reaction on the same words even when the stored context is not canonical",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const id = createId();

        const comment = yield* createAnchorComment();

        yield* runMutator(commentReactionServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id,
            commentId: comment.id,
            emoji: "👍",
            anchor: BROWN_FOX_ANCHOR,
          },
          ctx: BRUNO_CTX,
        });
        yield* db.teamMessageBoardPostCommentReaction.update({
          where: { id },
          data: { anchor: { ...BROWN_FOX_ANCHOR, suffix: " jumps" } },
        });

        const result = yield* runMutator(commentReactionServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            commentId: comment.id,
            emoji: "👍",
            anchor: BROWN_FOX_ANCHOR,
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new AlreadyExistsException({
                message: "Reaction already exists",
                entityName: "commentReaction",
              }),
            ),
          ),
        ).toBe(true);
        expect(
          yield* db.teamMessageBoardPostCommentReaction.count({
            where: { commentId: comment.id, emoji: "👍" },
          }),
        ).toBe(1);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "captures anchored: false for a whole-reply reaction",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        const comment = yield* createAnchorComment();

        yield* runMutator(commentReactionServerMutators.create, {
          args: { createdAt: Date.now(), id: createId(), commentId: comment.id, emoji: "👍" },
          ctx: BRUNO_CTX,
        });

        const events = yield* posthog.getCapturedEvents;

        expect(events.find((event) => event.event === "comment_reaction_added")).toMatchObject({
          properties: { anchored: false },
        });
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects an anchor that does not resolve and inserts nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        const comment = yield* createAnchorComment();

        const result = yield* runMutator(commentReactionServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id,
            commentId: comment.id,
            emoji: "👍",
            anchor: { exact: "purple cat", prefix: "", suffix: "", start: 0 },
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        const reaction = yield* db.teamMessageBoardPostCommentReaction.findUnique({
          where: { id },
        });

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
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});

const structuringAfterReaction = Effect.fn("test.structuringAfterReaction")(function* (
  commentId: string,
) {
  const requests = yield* Ref.make<ReadonlyArray<CircleChatStructuringRequest>>([]);

  yield* runMutator(commentReactionServerMutators.create, {
    args: { createdAt: Date.now(), id: createId(), commentId, emoji: "👍" },
    ctx: BRUNO_CTX,
  }).pipe(
    Effect.provideService(CircleChatStructuringScheduler, {
      schedule: (request) => Ref.update(requests, Array.append(request)),
      steerRun: () => Effect.void,
    }),
  );

  return yield* Ref.get(requests);
});

const carded = Effect.gen(function* () {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
    where: { id: testPostId(0) },
    select: { id: true, teamId: true },
  });
  yield* db.conversationCard.createMany({
    data: [{ id: post.id, teamId: post.teamId, titleText: "Export formats" }],
    skipDuplicates: true,
  });

  return post;
});

describe("[zero.server] commentReaction.create — conversation card refresh", () => {
  beforeEach(() => {
    flag.enabled = true;
  });

  it.effect(
    "advances the card window of the conversation the reacted message is filed in",
    Effect.fn(
      function* () {
        const post = yield* carded;
        const comment = yield* createAnchorComment();

        expect(yield* structuringAfterReaction(comment.id)).toEqual([
          { teamId: post.teamId, unfiledMessageIds: [], conversationIds: [post.id] },
        ]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves card windows alone in a posts-only circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const post = yield* carded;
        yield* db.team.update({ where: { id: post.teamId }, data: { kind: "posts" } });
        const comment = yield* createAnchorComment();

        expect(yield* structuringAfterReaction(comment.id)).toEqual([]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves card windows alone while circle chat is off for the workspace",
    Effect.fn(
      function* () {
        yield* carded;
        const comment = yield* createAnchorComment();

        flag.enabled = false;

        expect(yield* structuringAfterReaction(comment.id)).toEqual([]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves card windows alone when the reacted message isn't in a conversation card",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.conversationCard.deleteMany({ where: { id: testPostId(0) } });
        const comment = yield* createAnchorComment();

        expect(yield* structuringAfterReaction(comment.id)).toEqual([]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});
