import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { postCounts, postCountsSelect } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { Duration, Effect, TestClock } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { commentServerMutators } from "#mutations/server/comment";
import { postServerMutators } from "#mutations/server/post";

const EVENT_TEST_TIME = Date.now();

const validTitleContent = {
  type: "doc" as const,
  content: [{ type: "paragraph", content: [{ type: "text", text: "Test Post" }] }],
};

const TEST_POST_ID = "test-post-a1b2c3d4";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const contentWithPostMentions = (...postIds: string[]) => ({
  type: "doc" as const,
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Related: " },
        ...postIds.map((id) => ({
          type: "mention",
          attrs: { id, itemType: "post", text: "a conversation" },
        })),
      ],
    },
  ],
});

const editSourcePost = (content: ReturnType<typeof contentWithPostMentions>) =>
  runMutator(postServerMutators.edit, {
    args: { id: testPostId(0), title: validTitleContent, content },
    ctx,
  });

const findMentionEvents = (rootPostId: string) =>
  PrismaService.pipe(
    Effect.andThen((db) =>
      db.teamMessageBoardPostEvent.findMany({
        where: { rootPostId, kind: "postMentioned" },
      }),
    ),
  );

const targetCounts = (postId: string) =>
  PrismaService.pipe(
    Effect.andThen((db) =>
      db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: postId },
        select: postCountsSelect,
      }),
    ),
    Effect.map(postCounts),
  );

const targetEventCount = (postId: string) =>
  targetCounts(postId).pipe(Effect.map(({ eventCount }) => eventCount));

const feedActivitySortPath = (postId: string) =>
  PrismaService.pipe(
    Effect.andThen((db) => db.teamMessageBoardEvent.findUniqueOrThrow({ where: { postId } })),
    Effect.map((event) => event.activitySortPath),
  );

describe("[zero.server] post mention events", () => {
  it.effect(
    "post edit records one event per unique accessible target and increments eventCount once",
    Effect.fn(
      function* () {
        const countBefore = yield* targetEventCount(ALL_HANDS_DISCUSSION_POST_ID);
        const activityBefore = yield* feedActivitySortPath(ALL_HANDS_DISCUSSION_POST_ID);

        yield* editSourcePost(
          contentWithPostMentions(ALL_HANDS_DISCUSSION_POST_ID, ALL_HANDS_DISCUSSION_POST_ID),
        );

        const events = yield* findMentionEvents(ALL_HANDS_DISCUSSION_POST_ID);
        const countAfter = yield* targetEventCount(ALL_HANDS_DISCUSSION_POST_ID);
        const activityAfter = yield* feedActivitySortPath(ALL_HANDS_DISCUSSION_POST_ID);

        expect(events).toHaveLength(1);
        expect(events[0]?.sourcePostId).toBe(testPostId(0));
        expect(events[0]?.sourceCommentId).toBeNull();
        expect(events[0]?.actorMemberId).toBe(BRUNO_MEMBER_ID);
        expect(events[0]?.parentId).toBeNull();
        expect(events[0]?.replyId).toBeNull();
        expect(events[0]?.sortPath).toBe(events[0]?.id);
        expect(countAfter).toBe(countBefore + 1);
        expect(activityAfter).toBe(activityBefore);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "repeated saves, mention removal, and re-adding never duplicate the event",
    Effect.fn(
      function* () {
        const countBefore = yield* targetEventCount(ALL_HANDS_DISCUSSION_POST_ID);

        yield* editSourcePost(contentWithPostMentions(ALL_HANDS_DISCUSSION_POST_ID));
        yield* editSourcePost(contentWithPostMentions(ALL_HANDS_DISCUSSION_POST_ID));

        yield* runMutator(postServerMutators.edit, {
          args: { id: testPostId(0), title: validTitleContent, content: validParagraphContent },
          ctx,
        });

        const afterRemoval = yield* findMentionEvents(ALL_HANDS_DISCUSSION_POST_ID);

        yield* editSourcePost(contentWithPostMentions(ALL_HANDS_DISCUSSION_POST_ID));

        const events = yield* findMentionEvents(ALL_HANDS_DISCUSSION_POST_ID);
        const countAfter = yield* targetEventCount(ALL_HANDS_DISCUSSION_POST_ID);

        expect(afterRemoval).toHaveLength(1);
        expect(events).toHaveLength(1);
        expect(countAfter).toBe(countBefore + 1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "deleting a source post removes its backlink events and restores target counts",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const source = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: testPostId(0) },
          include: { team: true },
        });
        const countBefore = yield* targetEventCount(ALL_HANDS_DISCUSSION_POST_ID);

        yield* TestClock.setTime(EVENT_TEST_TIME + Duration.toMillis(Duration.days(1)));
        yield* editSourcePost(contentWithPostMentions(ALL_HANDS_DISCUSSION_POST_ID));
        const mentioned = yield* targetCounts(ALL_HANDS_DISCUSSION_POST_ID);
        expect(mentioned.eventCount).toBe(countBefore + 1);

        yield* TestClock.adjust(Duration.minutes(1));
        yield* runMutator(postServerMutators.delete, {
          args: { postId: source.id, teamSlug: source.team.slug },
          ctx,
        });

        const restored = yield* targetCounts(ALL_HANDS_DISCUSSION_POST_ID);

        expect(yield* findMentionEvents(ALL_HANDS_DISCUSSION_POST_ID)).toEqual([]);
        expect(restored.eventCount).toBe(countBefore);
        expect(restored.updatedAt).toEqual(mentioned.updatedAt);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "self-references, inaccessible targets, and unknown targets record nothing",
    Effect.fn(
      function* () {
        const fabiaCountBefore = yield* targetEventCount(FABIA_ONLY_MENTION_VISUAL_POST_ID);

        yield* editSourcePost(
          contentWithPostMentions(testPostId(0), FABIA_ONLY_MENTION_VISUAL_POST_ID, "no-such-post"),
        );

        const selfEvents = yield* findMentionEvents(testPostId(0));
        const fabiaEvents = yield* findMentionEvents(FABIA_ONLY_MENTION_VISUAL_POST_ID);
        const fabiaCountAfter = yield* targetEventCount(FABIA_ONLY_MENTION_VISUAL_POST_ID);

        expect(selfEvents).toHaveLength(0);
        expect(fabiaEvents).toHaveLength(0);
        expect(fabiaCountAfter).toBe(fabiaCountBefore);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "does not record a target from another workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });
        const sandboxTeamId = createId();
        const sandboxPostId = "sandbox-mention-target-a1b2c3d4";

        yield* db.team.create({
          data: {
            id: sandboxTeamId,
            name: "Sandbox mention target",
            slug: `sandbox-mention-target-${sandboxTeamId}`,
            emoji: "#",
            orgId: SANDBOX_ORG_ID,
            teamMembers: {
              create: { memberId: sandboxMember.id, role: "owner" },
            },
            posts: {
              create: {
                id: sandboxPostId,
                title: validTitleContent,
                content: validParagraphContent,
                authorId: sandboxMember.id,
              },
            },
          },
        });

        yield* editSourcePost(contentWithPostMentions(sandboxPostId));

        expect(yield* findMentionEvents(sandboxPostId)).toEqual([]);
        expect(yield* targetEventCount(sandboxPostId)).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "post create records mention events for the new conversation",
    Effect.fn(
      function* () {
        yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            id: TEST_POST_ID,
            title: validTitleContent,
            content: contentWithPostMentions(ALL_HANDS_DISCUSSION_POST_ID),
            teamSlug: "frens",
          },
          ctx,
        });

        const events = yield* findMentionEvents(ALL_HANDS_DISCUSSION_POST_ID);

        expect(events).toHaveLength(1);
        expect(events[0]?.sourcePostId).toBe(TEST_POST_ID);
        expect(events[0]?.actorMemberId).toBe(BRUNO_MEMBER_ID);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "comment create and edit attribute the event to the containing conversation",
    Effect.fn(
      function* () {
        const commentId = createId();

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: commentId,
            postId: testPostId(0),
            content: validParagraphContent,
          },
          ctx,
        });

        const beforeEdit = yield* findMentionEvents(ALL_HANDS_DISCUSSION_POST_ID);

        yield* runMutator(commentServerMutators.edit, {
          args: { id: commentId, content: contentWithPostMentions(ALL_HANDS_DISCUSSION_POST_ID) },
          ctx,
        });

        const events = yield* findMentionEvents(ALL_HANDS_DISCUSSION_POST_ID);

        const secondCommentId = createId();

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: secondCommentId,
            postId: testPostId(0),
            content: contentWithPostMentions(ALL_HANDS_LAUNCH_RETRO_POST_ID),
          },
          ctx,
        });

        const createEvents = yield* findMentionEvents(ALL_HANDS_LAUNCH_RETRO_POST_ID);

        expect(beforeEdit).toHaveLength(0);
        expect(events).toHaveLength(1);
        expect(events[0]?.sourcePostId).toBe(testPostId(0));
        expect(events[0]?.sourceCommentId).toBe(commentId);
        expect(events[0]?.actorMemberId).toBe(BRUNO_MEMBER_ID);
        expect(createEvents).toHaveLength(1);
        expect(createEvents[0]?.sourceCommentId).toBe(secondCommentId);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
