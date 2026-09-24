import { describe, expect, it } from "@effect/vitest";
import { NotificationsTest, NotificationsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { schedulePostMentionNotifications } from "#jobs/mentionNotificationScheduling";
import {
  PersonMentionedInCommentNotification,
  resolveCommentMentionRecipients,
} from "#notifications/personMentionedInComment";
import {
  PersonMentionedInPostNotification,
  resolvePostMentionRecipients,
} from "#notifications/personMentionedInPost";
import {
  NotificationRelevanceScheduling,
  type ScheduleNotificationRelevanceOptions,
} from "#notifications/relevance";

const extras = vi.hoisted(() => ({ enabled: true }));

vi.mock("#lib/notifications/index", () => ({
  createNotification: (options: unknown) => options,
}));

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    logMemoryExtrasOff: () => EffectModule.void,
    memoryExtrasEnabled: () => EffectModule.succeed(extras.enabled),
    memoryExtrasOn: () => EffectModule.succeed(extras.enabled),
  };
});

interface PrismaMockOptions {
  teamMemberId?: string;
}

const makePrismaLayer = ({ teamMemberId }: PrismaMockOptions = {}) => {
  const teamMemberFindFirst = vi.fn(() =>
    Effect.succeed(teamMemberId ? { memberId: teamMemberId } : null),
  );
  const layer = Layer.succeed(PrismaService, {
    teamMember: { findFirst: teamMemberFindFirst },
  } as never);
  return { layer, teamMemberFindFirst };
};

describe("mention notification recipients", () => {
  it.effect("ignores self mentions without querying the source", () => {
    const { layer, teamMemberFindFirst } = makePrismaLayer();
    return Effect.gen(function* () {
      expect(
        yield* resolvePostMentionRecipients({
          postId: "post-1",
          actorId: "member-1",
          mentionedMemberId: "member-1",
        }),
      ).toEqual([]);
      expect(teamMemberFindFirst).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("requires active circle access and matching source author", () => {
    const { layer, teamMemberFindFirst } = makePrismaLayer({ teamMemberId: "member-2" });
    return Effect.gen(function* () {
      expect(
        yield* resolveCommentMentionRecipients({
          commentId: "comment-1",
          actorId: "member-1",
          mentionedMemberId: "member-2",
        }),
      ).toEqual(["member-2"]);
      expect(teamMemberFindFirst).toHaveBeenCalledWith({
        where: {
          disabled: false,
          member: {
            deactivated: false,
            user: {
              firstName: { not: null },
              lastName: { not: null },
            },
          },
          memberId: "member-2",
          team: {
            posts: {
              some: { comments: { some: { id: "comment-1", authorId: "member-1" } } },
            },
          },
        },
        select: { memberId: true },
      });
    }).pipe(Effect.provide(layer));
  });
});

interface MentionDefinitionForTest {
  afterCreate: (
    rows: ReadonlyArray<{ id: string; memberId: string }>,
    payload: { commentId: string; mentionedMemberId: string; postId: string },
  ) => Effect.Effect<void>;
}

const postMention = PersonMentionedInPostNotification as unknown as MentionDefinitionForTest;
const commentMention = PersonMentionedInCommentNotification as unknown as MentionDefinitionForTest;

const mentionPayload = {
  commentId: "comment-1",
  mentionedMemberId: "member-2",
  postId: "post-1",
};

const RelevancePrismaLayer = Layer.succeed(PrismaService, {
  teamMessageBoardPost: { findUnique: () => Effect.succeed({ team: { orgId: "org-1" } }) },
  teamMessageBoardPostComment: {
    findMany: ({ where }: { where: { id: { in: ReadonlyArray<string> } } }) =>
      Effect.succeed(
        [{ id: "comment-1", postId: "post-1" }].filter(({ id }) => where.id.in.includes(id)),
      ),
  },
} as never);

const makeRelevanceScheduling = () => {
  const scheduled: Array<ScheduleNotificationRelevanceOptions> = [];

  return {
    scheduled,
    layer: Layer.succeed(NotificationRelevanceScheduling, {
      schedule: (options: ScheduleNotificationRelevanceOptions) =>
        Effect.sync(() => {
          scheduled.push(options);
        }),
    }),
  };
};

describe("mention notification relevance", () => {
  it.effect("scores the conversation itself for a mention in a post", () => {
    extras.enabled = true;
    const relevance = makeRelevanceScheduling();

    return Effect.gen(function* () {
      yield* postMention.afterCreate(
        [{ id: "notification-1", memberId: "member-2" }],
        mentionPayload,
      );

      expect(relevance.scheduled).toStrictEqual([
        { notificationIds: ["notification-1"], postId: "post-1", replyIds: [] },
      ]);
    }).pipe(Effect.provide(Layer.merge(RelevancePrismaLayer, relevance.layer)));
  });

  it.effect("scores the reply that carried a mention in a comment", () => {
    extras.enabled = true;
    const relevance = makeRelevanceScheduling();

    return Effect.gen(function* () {
      yield* commentMention.afterCreate(
        [{ id: "notification-2", memberId: "member-2" }],
        mentionPayload,
      );

      expect(relevance.scheduled).toStrictEqual([
        { notificationIds: ["notification-2"], postId: "post-1", replyIds: ["comment-1"] },
      ]);
    }).pipe(Effect.provide(Layer.merge(RelevancePrismaLayer, relevance.layer)));
  });

  it.effect("keeps a member the generic post notification excludes scored", () => {
    extras.enabled = true;
    const relevance = makeRelevanceScheduling();

    return Effect.gen(function* () {
      const notifications = yield* NotificationsTest;

      const excludedMemberIds = yield* schedulePostMentionNotifications({
        actorId: "member-1",
        mentionedMemberIds: ["member-2"],
        postId: "post-1",
      });

      expect(excludedMemberIds).toStrictEqual(["member-2"]);
      expect(yield* notifications.getScheduledNotifications).toStrictEqual([
        {
          id: "person-mentioned-in-post",
          payload: { mentionedMemberId: "member-2", postId: "post-1" },
          actorId: "member-1",
          idempotencyKey: "post-post-1-member-2",
          options: {},
        },
      ]);

      yield* postMention.afterCreate(
        [{ id: "notification-3", memberId: "member-2" }],
        mentionPayload,
      );

      expect(relevance.scheduled).toStrictEqual([
        { notificationIds: ["notification-3"], postId: "post-1", replyIds: [] },
      ]);
    }).pipe(
      Effect.provide(Layer.mergeAll(RelevancePrismaLayer, relevance.layer, NotificationsTestLayer)),
    );
  });

  it.effect("schedules no scoring while the memory extras are off", () => {
    extras.enabled = false;
    const relevance = makeRelevanceScheduling();

    return Effect.gen(function* () {
      yield* postMention.afterCreate(
        [{ id: "notification-4", memberId: "member-2" }],
        mentionPayload,
      );
      yield* commentMention.afterCreate(
        [{ id: "notification-5", memberId: "member-2" }],
        mentionPayload,
      );

      expect(relevance.scheduled).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.merge(RelevancePrismaLayer, relevance.layer)));
  });
});
