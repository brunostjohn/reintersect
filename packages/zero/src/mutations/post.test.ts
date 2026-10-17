import type { SessionCtx } from "#helpers/index";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_FORMATTED_POST_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_TYPOGRAPHY_POST_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { createUlid, deterministicUlid } from "@reintersect/database/ulid";
import { NotificationKeys } from "@reintersect/effect/schema";
import { createTextAnchor, projectAnchorText } from "@reintersect/tiptap/isomorphic";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { postClientMutators, postDraftClientMutators } from "#mutations/index";

const anchorTestDoc = (...paragraphs: ReadonlyArray<string>) => ({
  type: "doc",
  content: paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
});

describe("[zero.client] post.clearUnreadActivity", () => {
  it.effect(
    "does nothing when the post is unavailable to the optimistic replica",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const subscriberId = createId();

        const result = yield* runMutator(postClientMutators.clearUnreadActivity, {
          args: {
            id: subscriberId,
            postId: createId(),
            throughActivityId: deterministicUlid(Date.UTC(2026, 7, 24), "missing-post"),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.teamMessageBoardPostSubscriber.count({ where: { id: subscriberId } }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "does nothing while the post activity event is unavailable to the optimistic replica",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = createId();
        const subscriberId = createId();

        yield* db.teamMessageBoardPost.create({
          data: {
            id: postId,
            title: {},
            content: {},
            teamId: ALL_HANDS_TEAM_ID,
            authorId: FABIA_MEMBER_ID,
          },
        });

        const result = yield* runMutator(postClientMutators.clearUnreadActivity, {
          args: {
            id: subscriberId,
            postId,
            throughActivityId: deterministicUlid(Date.UTC(2026, 7, 24), "missing-event"),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.teamMessageBoardPostSubscriber.count({ where: { id: subscriberId } }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "clears only through the activity observed by the open post",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = createId();
        const subscriberId = createId();
        const currentActivityId = deterministicUlid(Date.UTC(2026, 7, 24), "current");
        const newerActivityId = deterministicUlid(Date.UTC(2026, 7, 25), "newer");
        const notificationId = "post-read-notification";

        yield* db.teamMessageBoardPost.create({
          data: {
            id: postId,
            title: {},
            content: {},
            teamId: ALL_HANDS_TEAM_ID,
            authorId: FABIA_MEMBER_ID,
          },
        });
        yield* db.teamMessageBoardEvent.create({
          data: {
            id: currentActivityId,
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            sortPath: currentActivityId,
            activitySortPath: currentActivityId,
          },
        });
        const ctx = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };
        yield* db.notification.create({
          data: {
            activeEpisodeGroupId: postId,
            body: "Unread post activity",
            data: {},
            id: notificationId,
            memberId: BRUNO_MEMBER_ID,
            notificationType: "new-post-activity",
            readKeys: [NotificationKeys.post(postId)],
          },
        });

        yield* runMutator(postClientMutators.clearUnreadActivity, {
          args: { id: subscriberId, postId, throughActivityId: currentActivityId },
          ctx,
        });

        expect(
          yield* db.notification.findUniqueOrThrow({
            where: { id: notificationId },
            select: { activeEpisodeGroupId: true, isRead: true, readAt: true },
          }),
        ).toEqual({ activeEpisodeGroupId: null, isRead: true, readAt: expect.any(Date) });

        expect(
          yield* db.teamMessageBoardPostSubscriber.findUniqueOrThrow({
            where: { id: subscriberId },
            select: { hasUnreadActivity: true, lastSeenActivityId: true },
          }),
        ).toEqual({ hasUnreadActivity: false, lastSeenActivityId: currentActivityId });

        yield* db.teamMessageBoardPostSubscriber.update({
          where: { id: subscriberId },
          data: { hasUnreadActivity: true },
        });
        yield* db.notification.update({
          where: { id: notificationId },
          data: { activeEpisodeGroupId: postId, isRead: false, readAt: null },
        });
        yield* db.teamMessageBoardEvent.update({
          where: { id: currentActivityId },
          data: { activitySortPath: newerActivityId },
        });
        yield* runMutator(postClientMutators.clearUnreadActivity, {
          args: { id: subscriberId, postId, throughActivityId: currentActivityId },
          ctx,
        });

        expect(
          yield* db.teamMessageBoardPostSubscriber.findUniqueOrThrow({
            where: { id: subscriberId },
            select: { hasUnreadActivity: true, lastSeenActivityId: true },
          }),
        ).toEqual({ hasUnreadActivity: true, lastSeenActivityId: currentActivityId });
        expect(
          yield* db.notification.findUniqueOrThrow({
            where: { id: notificationId },
            select: { activeEpisodeGroupId: true, isRead: true, readAt: true },
          }),
        ).toEqual({ activeEpisodeGroupId: postId, isRead: false, readAt: null });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] post.markUnreadActivity", () => {
  it.effect(
    "marks an existing subscriber unread without changing its notification preference",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = createId();
        const teamMember = yield* db.teamMember.findFirstOrThrow({
          where: { memberId: BRUNO_MEMBER_ID, teamId: ALL_HANDS_TEAM_ID },
          select: { id: true },
        });
        const subscriberId = createId();

        yield* db.teamMessageBoardPost.create({
          data: {
            id: postId,
            title: {},
            content: {},
            teamId: ALL_HANDS_TEAM_ID,
            authorId: FABIA_MEMBER_ID,
          },
        });
        yield* db.teamMessageBoardPostSubscriber.create({
          data: {
            id: subscriberId,
            postId,
            teamMemberId: teamMember.id,
            notificationPreference: "following",
          },
        });

        yield* runMutator(postClientMutators.markUnreadActivity, {
          args: { id: createId(), postId },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(
          yield* db.teamMessageBoardPostSubscriber.findUniqueOrThrow({
            where: { id: subscriberId },
            select: {
              hasUnreadActivity: true,
              notificationPreference: true,
            },
          }),
        ).toEqual({
          hasUnreadActivity: true,
          notificationPreference: "following",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "creates a default subscriber when the post has no member row",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = createId();
        const subscriberId = createId();

        yield* db.teamMessageBoardPost.create({
          data: {
            id: postId,
            title: {},
            content: {},
            teamId: ALL_HANDS_TEAM_ID,
            authorId: FABIA_MEMBER_ID,
          },
        });

        yield* runMutator(postClientMutators.markUnreadActivity, {
          args: { id: subscriberId, postId },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(
          yield* db.teamMessageBoardPostSubscriber.findUniqueOrThrow({
            where: { id: subscriberId },
            select: {
              hasUnreadActivity: true,
              notificationPreference: true,
            },
          }),
        ).toEqual({
          hasUnreadActivity: true,
          notificationPreference: "default",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] post.setNotificationPreference", () => {
  it.effect(
    "should create a subscriber for a post",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const subscriberId = createId();

        const mutatorResult = yield* runMutator(postClientMutators.setNotificationPreference, {
          args: {
            id: subscriberId,
            postId: testPostId(0),
            notificationPreference: "following",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const subscriber = yield* db.teamMessageBoardPostSubscriber
          .findFirst({
            where: { id: subscriberId },
          })
          .pipe(Effect.andThen(Option.fromNullable));
        const teamMember = yield* db.teamMember.findUniqueOrThrow({
          where: { id: subscriber.teamMemberId },
        });

        expect(subscriber.postId).toBe(testPostId(0));
        expect(subscriber.notificationPreference).toBe("following");
        expect(teamMember.teamId).toBe(FRENS_TEAM_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject a subscriber outside the post circle",
    Effect.fn(
      function* () {
        const subscriberId = createId();

        const result = yield* runMutator(postClientMutators.setNotificationPreference, {
          args: {
            id: subscriberId,
            postId: testPostId(2),
            notificationPreference: "following",
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject a subscriber with a disabled circle membership",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.update({
          where: {
            teamId_memberId: { teamId: FRENS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          },
          data: { disabled: true },
        });

        const result = yield* runMutator(postClientMutators.setNotificationPreference, {
          args: {
            id: createId(),
            postId: testPostId(3),
            notificationPreference: "following",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should update existing subscriber's notification preference",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // First get the team member ID for Bruno in the frens team (where test posts are)
        const teamMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              teamId: "cmdofvr28000rslkayemretc8", // FRENS_TEAM_ID - where test posts are
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        // Create an existing subscriber
        const existingSubscriber = yield* db.teamMessageBoardPostSubscriber.create({
          data: {
            postId: testPostId(1),
            teamMemberId: teamMember.id,
            notificationPreference: "following",
          },
        });

        const mutatorResult = yield* runMutator(postClientMutators.setNotificationPreference, {
          args: {
            id: createId(), // This ID won't be used since we're updating
            postId: testPostId(1),
            notificationPreference: "muted",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const updatedSubscriber = yield* db.teamMessageBoardPostSubscriber
          .findFirst({
            where: { id: existingSubscriber.id },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(updatedSubscriber.notificationPreference).toBe("muted");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should let an explicit follow clear a post mute",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              teamId: FRENS_TEAM_ID,
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));
        const existingSubscriber = yield* db.teamMessageBoardPostSubscriber.create({
          data: {
            postId: testPostId(4),
            teamMemberId: teamMember.id,
            notificationPreference: "muted",
          },
        });

        const result = yield* runMutator(postClientMutators.setNotificationPreference, {
          args: {
            id: createId(),
            postId: testPostId(4),
            notificationPreference: "following",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);
        const updatedSubscriber = yield* db.teamMessageBoardPostSubscriber.findUniqueOrThrow({
          where: { id: existingSubscriber.id },
        });

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(updatedSubscriber.notificationPreference).toBe("following");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] post.create", () => {
  it.effect(
    "should create a post on a team the user belongs to",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = createId();
        const createdAt = Date.now();
        const eventId = createUlid(createdAt);

        const title = {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Test Post Title" }],
            },
          ],
        };

        const content = {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Test Post Content" }],
            },
          ],
        };

        const mutatorResult = yield* runMutator(postClientMutators.create, {
          args: {
            createdAt,
            eventId,
            id: postId,
            title,
            content,
            teamSlug: "all-hands", // Bruno is owner of this team
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const createdPost = yield* db.teamMessageBoardPost
          .findFirst({
            where: { id: postId },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(createdPost.title).toEqual(title);
        expect(createdPost.content).toEqual(content);
        expect(createdPost.authorId).toBe(BRUNO_MEMBER_ID);
        expect(createdPost.teamId).toBe(ALL_HANDS_TEAM_ID);
        expect(createdPost).toMatchObject({ legacyCommentCount: 0, legacyEventCount: 0 });

        const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
          where: { id: postId },
        });
        const feedEvent = yield* db.teamMessageBoardEvent.findUniqueOrThrow({
          where: { postId },
        });
        const team = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );
        const activity = yield* db.teamMessageBoardActivity.findUniqueOrThrow({
          where: { id: eventId },
        });
        expect(counts).toStrictEqual({
          id: postId,
          commentCount: 0,
          eventCount: 0,
          appEventCount: 0,
          lastAppEventAt: null,
          updatedAt: new Date(createdAt),
        });
        expect(feedEvent.sortPath).toBe(eventId);
        expect(feedEvent.activitySortPath).toBe(eventId);
        expect(team.latestActivityId).toBe(eventId);
        expect(activity).toMatchObject({
          actorId: BRUNO_MEMBER_ID,
          postId,
          teamId: ALL_HANDS_TEAM_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should optimistically consume an owned draft and ignore foreign draft ids",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const textDoc = (text: string) => ({
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text }] }],
        });
        const brunoDraftId = createId();
        const austinDraftId = createId();

        yield* runMutator(postDraftClientMutators.promote, {
          args: {
            id: brunoDraftId,
            title: textDoc("brunos draft"),
            content: textDoc("body"),
            teamId: null,
            updatedAt: 1,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });
        yield* runMutator(postDraftClientMutators.promote, {
          args: {
            id: austinDraftId,
            title: textDoc("austins draft"),
            content: textDoc("body"),
            teamId: null,
            updatedAt: 1,
          },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        });

        const createWithDraft = (draftId: string) => {
          const createdAt = Date.now();

          return runMutator(postClientMutators.create, {
            args: {
              id: createId(),
              title: textDoc("published title"),
              content: textDoc("published body"),
              teamSlug: "all-hands",
              draftId,
              createdAt,
              eventId: createUlid(createdAt),
            },
            ctx: {
              memberId: BRUNO_MEMBER_ID,
              orgId: REINTERSECT_ORG_ID,
              userId: BRUNO_USER_ID,
            },
          }).pipe(Effect.exit);
        };

        expect(yield* createWithDraft(brunoDraftId)).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.postDraft.findFirst({ where: { id: brunoDraftId } })).toBeNull();

        expect(yield* createWithDraft(austinDraftId)).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.postDraft.findFirst({ where: { id: austinDraftId } })).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to create a post on a team the user does not belong to",
    Effect.fn(
      function* () {
        const postId = createId();

        const mutatorResult = yield* runMutator(postClientMutators.create, {
          args: {
            createdAt: Date.now(),
            eventId: createUlid(Date.now()),
            id: postId,
            title: { type: "doc", content: [] },
            content: { type: "doc", content: [] },
            teamSlug: "austin-only", // Fabia is not a member
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] post.delete", () => {
  it.effect(
    "should delete own post",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // testPostId(0) is created by Bruno in the frens team
        const mutatorResult = yield* runMutator(postClientMutators.delete, {
          args: {
            postId: testPostId(0),
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const deletedPost = yield* db.teamMessageBoardPost
          .findFirst({
            where: { id: testPostId(0) },
          })
          .pipe(Effect.map(Option.fromNullable));

        expect(deletedPost.pipe(Option.isNone)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject a repeated delete without decrementing counters again",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runMutator(postClientMutators.delete, {
          args: { postId: testPostId(0), teamSlug: "frens" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const afterFirst = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: FRENS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );
        const repeated = yield* runMutator(postClientMutators.delete, {
          args: { postId: testPostId(0), teamSlug: "frens" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);
        const afterRepeated = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: FRENS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );

        expect(repeated).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(afterRepeated.postCount).toBe(afterFirst.postCount);
        expect(afterRepeated.eventCount).toBe(afterFirst.eventCount);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to delete another member's post when not in team",
    Effect.fn(
      function* () {
        // testPostId(0) is created by Bruno, Fabia should not be able to delete
        // Fabia is not in the frens team, so this should fail
        const mutatorResult = yield* runMutator(postClientMutators.delete, {
          args: {
            postId: testPostId(0),
            teamSlug: "frens",
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] post.edit", () => {
  const ctx = {
    memberId: BRUNO_MEMBER_ID,
    orgId: REINTERSECT_ORG_ID,
    userId: BRUNO_USER_ID,
  };
  const edit = (id: string) =>
    runMutator(postClientMutators.edit, {
      args: {
        id,
        title: anchorTestDoc("An edited title"),
        content: anchorTestDoc("An edited body"),
      },
      ctx,
    });

  it.effect(
    "should edit a live post in an active circle membership",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(20);

        const result = yield* edit(postId).pipe(Effect.exit);
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(post.editedAt).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject edits after circle membership is disabled",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(23);

        yield* db.teamMember.updateMany({
          where: { teamId: FRENS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          data: { disabled: true },
        });

        expect(yield* edit(postId).pipe(Effect.exit)).toStrictEqual(
          Exit.fail(new NoSuchElementException()),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should remap anchored reactions when text is prepended",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(20);
        const oldContent = anchorTestDoc("The important claim! Yes.");
        const oldText = projectAnchorText(oldContent);
        const exact = "important claim";
        const start = oldText.indexOf(exact);

        const post = yield* db.teamMessageBoardPost.update({
          where: { id: postId },
          data: { content: oldContent },
        });
        const teamMember = yield* db.teamMember
          .findFirst({ where: { teamId: post.teamId, memberId: BRUNO_MEMBER_ID } })
          .pipe(Effect.andThen(Option.fromNullable));
        const reaction = yield* db.teamMessageBoardPostReaction.create({
          data: {
            postId,
            emoji: "👍",
            createdByTeamMemberId: teamMember.id,
            anchor: createTextAnchor({ text: oldText, start, end: start + exact.length }),
          },
        });

        const result = yield* runMutator(postClientMutators.edit, {
          args: {
            id: postId,
            title: post.title,
            content: anchorTestDoc("A new opening line.", "The important claim! Yes."),
          },
          ctx,
        }).pipe(Effect.exit);
        const remapped = yield* db.teamMessageBoardPostReaction.findUniqueOrThrow({
          where: { id: reaction.id },
        });

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(remapped.anchor?.exact).toBe(exact);
        expect(remapped.anchor?.start).toBe(start + "A new opening line.\n".length);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const LINKED_REF = "linear:issue:PLT-418";
const LINKED_URL = "https://linear.app/reintersect/issue/PLT-418";
const RELATED_REF = "github:pr:reintersect/dashboard#1612";
const RELATED_URL = "https://github.com/reintersect/dashboard/pull/1612";
const WEB_REF = "web:https://example.com/launch-notes";
const WEB_URL = "https://example.com/launch-notes";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const austinCtx = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const FORBIDDEN = new NotAllowedException({
  message: "You can only change the resources of conversations you manage",
});

interface SeedResourceOptions {
  boundBy: "post" | "tool" | "write_back" | "dismissed";
  postId: string;
}

const seedConnectorResource = Effect.fn("test.seedConnectorResource")(function* (
  externalRef: string,
  provider: "Github" | "Linear" | "Web",
  url: string,
) {
  const db = yield* PrismaService;

  yield* db.connectorResource.upsert({
    where: { organizationId_externalRef: { organizationId: REINTERSECT_ORG_ID, externalRef } },
    create: {
      organizationId: REINTERSECT_ORG_ID,
      provider,
      externalRef,
      url,
      title: "Ledger the resources block",
      description: "",
      state: "started",
      details: { _tag: provider.toLowerCase() },
    },
    update: {},
  });
});

const seedLinkedResource = Effect.fn("test.seedLinkedResource")(function* ({
  boundBy,
  postId,
}: SeedResourceOptions) {
  const db = yield* PrismaService;

  yield* seedConnectorResource(LINKED_REF, "Linear", LINKED_URL);

  return yield* db.postResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      postId,
      provider: "Linear",
      externalRef: LINKED_REF,
      boundBy,
    },
  });
});

const setCircleRole = Effect.fn("test.setCircleRole")(function* (
  memberId: string,
  role: "member" | "admin",
) {
  const db = yield* PrismaService;

  yield* db.teamMember.update({
    where: { teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId } },
    data: { role },
  });
});

interface DismissOverrides {
  externalRef?: string;
  provider?: "Github" | "Linear" | "Web";
  url?: string;
}

const dismiss = (ctx: SessionCtx, postId: string, overrides?: DismissOverrides) =>
  runMutator(postClientMutators.dismissResource, {
    args: {
      id: createId(),
      postId,
      provider: overrides?.provider ?? "Linear",
      externalRef: overrides?.externalRef ?? LINKED_REF,
      url: overrides?.url ?? LINKED_URL,
      title: "Ledger the resources block",
    },
    ctx,
  });

const restore = (ctx: SessionCtx, postId: string, externalRef = LINKED_REF) =>
  runMutator(postClientMutators.restoreResource, {
    args: { postId, provider: "Linear", externalRef },
    ctx,
  });

describe("[zero.client] post.dismissResource", () => {
  it.effect(
    "marks an existing linked resource as dismissed without changing how it was bound",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedLinkedResource({ boundBy: "post", postId: testPostId(0) });

        yield* dismiss(brunoCtx, testPostId(0));

        const resource = yield* db.postResource.findFirstOrThrow({
          where: { postId: testPostId(0), externalRef: LINKED_REF },
        });

        expect(resource.boundBy).toBe("post");
        expect(resource.dismissedAt).not.toBeNull();
        expect(resource.dismissedById).toBe(BRUNO_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes a tombstone for a related resource that has no row yet",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedConnectorResource(RELATED_REF, "Github", RELATED_URL);

        yield* dismiss(brunoCtx, testPostId(0), {
          externalRef: RELATED_REF,
          provider: "Github",
          url: RELATED_URL,
        });

        const resource = yield* db.postResource.findFirstOrThrow({
          where: { postId: testPostId(0), externalRef: RELATED_REF },
        });

        expect(resource.boundBy).toBe("dismissed");
        expect(resource.provider).toBe("Github");
        expect(resource.dismissedAt).not.toBeNull();
        expect(resource.dismissedById).toBe(BRUNO_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes a tombstone for a related web page",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedConnectorResource(WEB_REF, "Web", WEB_URL);

        yield* dismiss(brunoCtx, testPostId(0), {
          externalRef: WEB_REF,
          provider: "Web",
          url: WEB_URL,
        });

        const resource = yield* db.postResource.findFirstOrThrow({
          where: { postId: testPostId(0), externalRef: WEB_REF },
        });

        expect(resource.boundBy).toBe("dismissed");
        expect(resource.provider).toBe("Web");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps a repeated dismissal of the same reference to one tombstone",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedConnectorResource(RELATED_REF, "Github", RELATED_URL);

        yield* dismiss(brunoCtx, testPostId(0), { externalRef: RELATED_REF, provider: "Github" });

        yield* dismiss(brunoCtx, testPostId(0), { externalRef: RELATED_REF, provider: "Github" });

        expect(
          yield* db.postResource.count({
            where: { postId: testPostId(0), externalRef: RELATED_REF },
          }),
        ).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets the author of the conversation dismiss a resource",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedLinkedResource({ boundBy: "post", postId: ALL_HANDS_LAUNCH_RETRO_POST_ID });

        yield* dismiss(fabiaCtx, ALL_HANDS_LAUNCH_RETRO_POST_ID);

        const resource = yield* db.postResource.findFirstOrThrow({
          where: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID, externalRef: LINKED_REF },
        });

        expect(resource.dismissedById).toBe(FABIA_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets an admin of the circle dismiss a resource on someone else's conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedLinkedResource({ boundBy: "post", postId: AUSTIN_FORMATTED_POST_ID });
        yield* setCircleRole(FABIA_MEMBER_ID, "admin");

        yield* dismiss(fabiaCtx, AUSTIN_FORMATTED_POST_ID);

        const resource = yield* db.postResource.findFirstOrThrow({
          where: { postId: AUSTIN_FORMATTED_POST_ID, externalRef: LINKED_REF },
        });

        expect(resource.dismissedById).toBe(FABIA_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a workspace admin dismiss a resource without a circle role",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedLinkedResource({ boundBy: "post", postId: ALL_HANDS_LAUNCH_RETRO_POST_ID });
        yield* setCircleRole(AUSTIN_MEMBER_ID, "member");

        yield* dismiss(austinCtx, ALL_HANDS_LAUNCH_RETRO_POST_ID);

        const resource = yield* db.postResource.findFirstOrThrow({
          where: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID, externalRef: LINKED_REF },
        });

        expect(resource.dismissedById).toBe(AUSTIN_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a plain circle member who did not write the conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedLinkedResource({ boundBy: "post", postId: AUSTIN_FORMATTED_POST_ID });

        const result = yield* dismiss(fabiaCtx, AUSTIN_FORMATTED_POST_ID).pipe(Effect.exit);
        const resource = yield* db.postResource.findFirstOrThrow({
          where: { postId: AUSTIN_FORMATTED_POST_ID, externalRef: LINKED_REF },
        });

        expect(result).toStrictEqual(Exit.fail(FORBIDDEN));
        expect(resource.dismissedAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] post.restoreResource", () => {
  it.effect(
    "deletes the tombstone of a related resource",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedConnectorResource(RELATED_REF, "Github", RELATED_URL);
        yield* dismiss(brunoCtx, testPostId(0), { externalRef: RELATED_REF, provider: "Github" });

        yield* restore(brunoCtx, testPostId(0), RELATED_REF);

        expect(
          yield* db.postResource.count({
            where: { postId: testPostId(0), externalRef: RELATED_REF },
          }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "clears the dismissal of a linked resource",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedLinkedResource({ boundBy: "tool", postId: testPostId(0) });
        yield* dismiss(brunoCtx, testPostId(0));

        yield* restore(brunoCtx, testPostId(0));

        const resource = yield* db.postResource.findFirstOrThrow({
          where: { postId: testPostId(0), externalRef: LINKED_REF },
        });

        expect(resource.boundBy).toBe("tool");
        expect(resource.dismissedAt).toBeNull();
        expect(resource.dismissedById).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a plain circle member who did not write the conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedLinkedResource({ boundBy: "dismissed", postId: AUSTIN_FORMATTED_POST_ID });

        const result = yield* restore(fabiaCtx, AUSTIN_FORMATTED_POST_ID).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(FORBIDDEN));
        expect(
          yield* db.postResource.count({
            where: { postId: AUSTIN_FORMATTED_POST_ID, externalRef: LINKED_REF },
          }),
        ).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const seedPostLink = (fromPostId: string, toPostId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.postLink.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        fromPostId,
        toPostId,
        kind: "similar",
        score: 0.8,
        reason: "Replica alarm runbook",
      },
    });
  });

const dismissLink = (ctx: SessionCtx, fromPostId: string, toPostId: string) =>
  runMutator(postClientMutators.dismissLink, {
    args: { fromPostId, toPostId, kind: "similar" },
    ctx,
  });

describe("[zero.client] post.dismissLink", () => {
  it.effect(
    "marks the link dismissed from either end for someone who manages one of the posts",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const link = yield* seedPostLink(AUSTIN_FORMATTED_POST_ID, testPostId(0));

        yield* dismissLink(brunoCtx, AUSTIN_FORMATTED_POST_ID, testPostId(0));

        const dismissed = yield* db.postLink.findUniqueOrThrow({ where: { id: link.id } });

        expect(dismissed.dismissedAt).not.toBeNull();
        expect(dismissed.dismissedById).toBe(BRUNO_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a plain circle member who manages neither conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const link = yield* seedPostLink(AUSTIN_FORMATTED_POST_ID, AUSTIN_TYPOGRAPHY_POST_ID);

        const result = yield* dismissLink(
          fabiaCtx,
          AUSTIN_FORMATTED_POST_ID,
          AUSTIN_TYPOGRAPHY_POST_ID,
        ).pipe(Effect.exit);
        const kept = yield* db.postLink.findUniqueOrThrow({ where: { id: link.id } });

        expect(result).toStrictEqual(Exit.fail(FORBIDDEN));
        expect(kept.dismissedAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
