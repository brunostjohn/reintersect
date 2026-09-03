import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Clock, Effect, Layer } from "effect";
import { beforeEach, vi } from "vitest";
import { filterCircleNotificationAlertRecipients } from "#notifications/notificationRecipientEligibility";
import {
  filterPostDigestAlertRecipients,
  resolveNewPostRecipients,
  resolvePostActivityEpisodeCreators,
  resolvePostActivityEpisodeCreatorsAtInsert,
  resolvePostActivityRecipients,
  resolvePostReplyRecipients,
  resolvePostSubReplyRecipients,
} from "#notifications/postNotificationRecipients";

const ACTOR_ID = "actor";
const MENTIONED_MEMBER_ID = "mentioned";
const OTHER_MEMBER_ID = "other";
const ACTIVE_UNMUTED_NOTIFICATION_MEMBER_WHERE = {
  disabled: false,
  member: {
    deactivated: false,
    user: {
      firstName: { not: null },
      lastName: { not: null },
    },
  },
  NOT: {
    notificationsMutedAt: { not: null },
    OR: [{ notificationsMutedUntil: null }, { notificationsMutedUntil: { gt: expect.any(Date) } }],
  },
};

const findMany = vi.fn(() =>
  Effect.succeed([
    { memberId: ACTOR_ID },
    { memberId: MENTIONED_MEMBER_ID },
    { memberId: OTHER_MEMBER_ID },
  ]),
);
const findFirstComment = vi.fn(() => Effect.succeed({ post: { teamId: "team-1" } }));
const findNotifications = vi.fn(() => Effect.succeed([{ memberId: OTHER_MEMBER_ID }]));
const findReadPostSubscriptions = vi.fn(() =>
  Effect.succeed<Array<{ teamMember: { memberId: string } }>>([]),
);
const lockPostWatermarks = vi.fn(() => Effect.succeed([]));

const PrismaLayer = Layer.succeed(PrismaService, {
  $queryRaw: lockPostWatermarks,
  teamMember: {
    findMany,
  },
  teamMessageBoardPostComment: {
    findFirst: findFirstComment,
  },
  notification: {
    findMany: findNotifications,
  },
  teamMessageBoardPostSubscriber: {
    findMany: findReadPostSubscriptions,
  },
} as never);

describe("generic post notification recipients", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.effect("lets a mention supersede each generic notification path", () =>
    Effect.gen(function* () {
      const options = {
        actorId: ACTOR_ID,
        excludedMemberIds: [MENTIONED_MEMBER_ID],
        repliesToId: null,
        replyId: "reply-1",
      };

      expect(
        yield* resolveNewPostRecipients({
          actorId: ACTOR_ID,
          excludedMemberIds: [MENTIONED_MEMBER_ID],
          postId: "post-1",
        }),
      ).toEqual([OTHER_MEMBER_ID]);
      expect(yield* resolvePostActivityRecipients(options)).toEqual([OTHER_MEMBER_ID]);
      expect(yield* resolvePostReplyRecipients(options)).toEqual([OTHER_MEMBER_ID]);
      expect(
        yield* resolvePostSubReplyRecipients({ ...options, repliesToId: "parent-reply-1" }),
      ).toEqual([OTHER_MEMBER_ID]);
    }).pipe(Effect.provide(PrismaLayer)),
  );

  it.effect("applies a subreply thread mute from the activity payload", () =>
    Effect.gen(function* () {
      expect(
        yield* resolvePostActivityRecipients({
          actorId: ACTOR_ID,
          excludedMemberIds: [MENTIONED_MEMBER_ID],
          repliesToId: "parent-reply-1",
          replyId: "reply-1",
        }),
      ).toEqual([OTHER_MEMBER_ID]);
      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            team: { posts: { some: { comments: { some: { id: "reply-1" } } } } },
            AND: expect.arrayContaining([
              expect.objectContaining({
                NOT: {
                  teamMessageBoardPostCommentThreadSubscribers: {
                    some: expect.objectContaining({ commentId: "parent-reply-1" }),
                  },
                },
              }),
            ]),
          }),
        }),
      );
    }).pipe(Effect.provide(PrismaLayer)),
  );

  it.effect("uses canonical preferences with legacy thread fallbacks", () =>
    Effect.gen(function* () {
      yield* resolveNewPostRecipients({
        actorId: ACTOR_ID,
        excludedMemberIds: [],
        postId: "post-1",
      });
      yield* resolvePostReplyRecipients({
        actorId: ACTOR_ID,
        excludedMemberIds: [],
        replyId: "reply-1",
      });
      yield* resolvePostSubReplyRecipients({
        actorId: ACTOR_ID,
        excludedMemberIds: [],
        repliesToId: "parent-reply-1",
      });

      expect(findMany).toHaveBeenNthCalledWith(1, {
        where: {
          ...ACTIVE_UNMUTED_NOTIFICATION_MEMBER_WHERE,
          notificationMode: "all",
          team: { posts: { some: { id: "post-1" } } },
        },
        select: { memberId: true },
      });
      expect(findMany).toHaveBeenNthCalledWith(2, {
        where: {
          ...ACTIVE_UNMUTED_NOTIFICATION_MEMBER_WHERE,
          team: { posts: { some: { comments: { some: { id: "reply-1" } } } } },
          OR: [
            { notificationMode: "all" },
            {
              postSubscriptions: {
                some: {
                  post: { comments: { some: { id: "reply-1" } } },
                  OR: [
                    { notificationPreference: "following" },
                    { notificationPreference: null, receiveNotifications: true },
                  ],
                },
              },
            },
          ],
          AND: [
            {
              NOT: {
                postSubscriptions: {
                  some: {
                    post: { comments: { some: { id: "reply-1" } } },
                    OR: [
                      { notificationPreference: "muted" },
                      { notificationPreference: null, receiveNotifications: false },
                    ],
                  },
                },
              },
            },
          ],
        },
        select: { memberId: true },
      });
      expect(findMany).toHaveBeenNthCalledWith(3, {
        where: {
          ...ACTIVE_UNMUTED_NOTIFICATION_MEMBER_WHERE,
          team: { posts: { some: { comments: { some: { id: "parent-reply-1" } } } } },
          OR: [
            { notificationMode: "all" },
            {
              postSubscriptions: {
                some: {
                  post: { comments: { some: { id: "parent-reply-1" } } },
                  OR: [
                    { notificationPreference: "following" },
                    { notificationPreference: null, receiveNotifications: true },
                  ],
                },
              },
            },
            {
              teamMessageBoardPostCommentThreadSubscribers: {
                some: {
                  commentId: "parent-reply-1",
                  notificationsMuted: null,
                  receiveNotifications: true,
                },
              },
            },
          ],
          AND: [
            {
              NOT: {
                postSubscriptions: {
                  some: {
                    post: { comments: { some: { id: "parent-reply-1" } } },
                    OR: [
                      { notificationPreference: "muted" },
                      { notificationPreference: null, receiveNotifications: false },
                    ],
                  },
                },
              },
            },
            {
              NOT: {
                teamMessageBoardPostCommentThreadSubscribers: {
                  some: {
                    commentId: "parent-reply-1",
                    OR: [
                      { notificationsMuted: true },
                      { notificationsMuted: null, receiveNotifications: false },
                    ],
                  },
                },
              },
            },
          ],
        },
        select: { memberId: true },
      });
    }).pipe(Effect.provide(PrismaLayer)),
  );

  it.effect("uses the immutable creation-time mention set", () =>
    Effect.gen(function* () {
      expect(
        yield* resolveNewPostRecipients({
          actorId: ACTOR_ID,
          excludedMemberIds: [],
          postId: "post-1",
        }),
      ).toEqual([MENTIONED_MEMBER_ID, OTHER_MEMBER_ID]);
    }).pipe(Effect.provide(PrismaLayer)),
  );

  it.effect("does not recreate an episode for an excluded member or replayed first activity", () =>
    Effect.gen(function* () {
      expect(
        yield* resolvePostActivityEpisodeCreators({
          eventId: "activity-1",
          excludedMemberIds: [MENTIONED_MEMBER_ID],
          memberIds: [MENTIONED_MEMBER_ID, OTHER_MEMBER_ID],
          postId: "post-1",
        }),
      ).toEqual([]);
      expect(findNotifications).toHaveBeenCalledWith({
        where: {
          memberId: { in: [OTHER_MEMBER_ID] },
          notificationType: "new-post-activity",
          AND: [
            { data: { path: ["postId"], equals: "post-1" } },
            { data: { path: ["firstActivityId"], equals: "activity-1" } },
          ],
        },
        select: { memberId: true },
      });
    }).pipe(Effect.provide(PrismaLayer)),
  );

  it.effect("does not create an episode for activity already covered by the post watermark", () => {
    findNotifications.mockReturnValueOnce(Effect.succeed([]));
    findReadPostSubscriptions.mockReturnValueOnce(
      Effect.succeed([{ teamMember: { memberId: OTHER_MEMBER_ID } }]),
    );

    return Effect.gen(function* () {
      expect(
        yield* resolvePostActivityEpisodeCreators({
          eventId: "activity-1",
          excludedMemberIds: [],
          memberIds: [OTHER_MEMBER_ID],
          postId: "post-1",
        }),
      ).toEqual([]);
      expect(findReadPostSubscriptions).toHaveBeenCalledWith({
        where: {
          lastSeenActivityId: { gte: "activity-1" },
          postId: "post-1",
          teamMember: { memberId: { in: [OTHER_MEMBER_ID] } },
        },
        select: { teamMember: { select: { memberId: true } } },
      });
    }).pipe(Effect.provide(PrismaLayer));
  });

  it.effect("locks post watermark rows for insertion-time revalidation", () => {
    findNotifications.mockReturnValueOnce(Effect.succeed([]));

    return Effect.gen(function* () {
      expect(
        yield* resolvePostActivityEpisodeCreatorsAtInsert({
          eventId: "activity-1",
          excludedMemberIds: [],
          memberIds: [OTHER_MEMBER_ID],
          postId: "post-1",
        }),
      ).toEqual([OTHER_MEMBER_ID]);
      expect(lockPostWatermarks).toHaveBeenCalledOnce();
    }).pipe(Effect.provide(PrismaLayer));
  });

  it.effect("keeps only active unmuted alert recipients in the circle", () => {
    findMany.mockReturnValueOnce(Effect.succeed([{ memberId: OTHER_MEMBER_ID }]));

    return Effect.gen(function* () {
      expect(
        yield* filterCircleNotificationAlertRecipients({
          memberIds: [MENTIONED_MEMBER_ID, OTHER_MEMBER_ID],
          teamId: "team-1",
        }),
      ).toEqual([OTHER_MEMBER_ID]);
      expect(findMany).toHaveBeenCalledWith({
        where: {
          ...ACTIVE_UNMUTED_NOTIFICATION_MEMBER_WHERE,
          memberId: { in: [MENTIONED_MEMBER_ID, OTHER_MEMBER_ID] },
          teamId: "team-1",
        },
        select: { memberId: true },
      });
    }).pipe(Effect.provide(PrismaLayer));
  });

  it.effect("rechecks circle mute state before delivering a post digest alert", () => {
    findMany.mockReturnValueOnce(Effect.succeed([{ memberId: OTHER_MEMBER_ID }]));

    return Effect.gen(function* () {
      expect(
        yield* filterPostDigestAlertRecipients({
          eventIds: ["reply-1", "reply-2"],
          memberIds: [MENTIONED_MEMBER_ID, OTHER_MEMBER_ID],
        }),
      ).toEqual([OTHER_MEMBER_ID]);
      expect(findFirstComment).toHaveBeenCalledWith({
        where: { id: { in: ["reply-1", "reply-2"] } },
        select: { post: { select: { teamId: true } } },
      });
      expect(findMany).toHaveBeenCalledWith({
        where: {
          ...ACTIVE_UNMUTED_NOTIFICATION_MEMBER_WHERE,
          memberId: { in: [MENTIONED_MEMBER_ID, OTHER_MEMBER_ID] },
          teamId: "team-1",
        },
        select: { memberId: true },
      });
    }).pipe(Effect.provide(PrismaLayer));
  });
});

describe("post activity episode creation", () => {
  it.effect("rejects a replay of the activity that created a closed episode", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      yield* db.notification.create({
        data: {
          body: "First activity",
          data: {
            firstActivityId: "activity-1",
            postId: "post-1",
            throughActivityId: "activity-1",
          },
          isRead: true,
          memberId: BRUNO_MEMBER_ID,
          notificationType: "new-post-activity",
          tags: ["posts"],
        },
      });

      expect(
        yield* resolvePostActivityEpisodeCreators({
          eventId: "activity-1",
          excludedMemberIds: [],
          memberIds: [BRUNO_MEMBER_ID],
          postId: "post-1",
        }),
      ).toEqual([]);
      expect(
        yield* resolvePostActivityEpisodeCreators({
          eventId: "activity-2",
          excludedMemberIds: [],
          memberIds: [BRUNO_MEMBER_ID],
          postId: "post-1",
        }),
      ).toEqual([BRUNO_MEMBER_ID]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("revalidates against a locked post watermark row", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const teamMember = yield* db.teamMember.findUniqueOrThrow({
        where: {
          teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
        },
        select: { id: true },
      });
      yield* db.teamMessageBoardPostSubscriber.upsert({
        where: {
          postId_teamMemberId: {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            teamMemberId: teamMember.id,
          },
        },
        create: {
          id: "notification-watermark-lock-test",
          hasUnreadActivity: true,
          lastSeenActivityId: null,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamMemberId: teamMember.id,
        },
        update: { hasUnreadActivity: true, lastSeenActivityId: null },
      });

      expect(
        yield* db.$transaction(
          resolvePostActivityEpisodeCreatorsAtInsert({
            eventId: "activity-lock-test",
            excludedMemberIds: [],
            memberIds: [BRUNO_MEMBER_ID],
            postId: ALL_HANDS_DISCUSSION_POST_ID,
          }),
        ),
      ).toEqual([BRUNO_MEMBER_ID]);

      yield* db.teamMessageBoardPostSubscriber.update({
        where: {
          postId_teamMemberId: {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            teamMemberId: teamMember.id,
          },
        },
        data: { lastSeenActivityId: "activity-lock-test" },
      });

      expect(
        yield* db.$transaction(
          resolvePostActivityEpisodeCreatorsAtInsert({
            eventId: "activity-lock-test",
            excludedMemberIds: [],
            memberIds: [BRUNO_MEMBER_ID],
            postId: ALL_HANDS_DISCUSSION_POST_ID,
          }),
        ),
      ).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("circle notification mute expiry", () => {
  it.effect(
    "admits expired mutes while excluding active timed and indefinite mutes",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const now = yield* Clock.currentTimeMillis;

        yield* db.teamMember.update({
          where: {
            teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          },
          data: {
            notificationsMutedAt: new Date(now - 2000),
            notificationsMutedUntil: new Date(now - 1000),
          },
        });
        yield* db.teamMember.update({
          where: {
            teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: AUSTIN_MEMBER_ID },
          },
          data: {
            notificationsMutedAt: new Date(now - 1000),
            notificationsMutedUntil: new Date(now + 1000),
          },
        });
        yield* db.teamMember.update({
          where: {
            teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
          },
          data: {
            notificationsMutedAt: new Date(now - 1000),
            notificationsMutedUntil: null,
          },
        });

        expect(
          yield* filterCircleNotificationAlertRecipients({
            memberIds: [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID, FABIA_MEMBER_ID],
            teamId: ALL_HANDS_TEAM_ID,
          }),
        ).toEqual([BRUNO_MEMBER_ID]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
