import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { NotificationsTest, NotificationsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { AiObservabilityTestLayer, S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { afterEach, beforeEach, vi } from "vitest";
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
import { memberActorRow } from "#testFixtures/actors";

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
    circleStreamEntry: { findUnique: () => Effect.succeed(null) },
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
              some: {
                comments: {
                  some: {
                    id: "comment-1",
                    authorId: "member-1",
                    OR: [
                      { triggeredByMemberId: null },
                      { triggeredByMemberId: { not: "member-2" } },
                    ],
                  },
                },
              },
            },
          },
        },
        select: { memberId: true },
      });
      expect(teamMemberFindFirst).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(layer));
  });

  it.effect("falls back to the circle of an unfiled chat message", () => {
    const teamMemberFindFirst = vi.fn(({ where }: { where: { team: object } }) =>
      Effect.succeed("comments" in where.team ? { memberId: "member-2" } : null),
    );
    const layer = Layer.succeed(PrismaService, {
      circleStreamEntry: { findUnique: () => Effect.succeed(null) },
      teamMember: { findFirst: teamMemberFindFirst },
    } as never);

    return Effect.gen(function* () {
      expect(
        yield* resolveCommentMentionRecipients({
          commentId: "comment-1",
          actorId: "member-1",
          mentionedMemberId: "member-2",
        }),
      ).toEqual(["member-2"]);
      expect(teamMemberFindFirst).toHaveBeenCalledTimes(2);
      expect(teamMemberFindFirst).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            team: {
              comments: {
                some: {
                  id: "comment-1",
                  authorId: "member-1",
                  postId: null,
                  OR: [{ triggeredByMemberId: null }, { triggeredByMemberId: { not: "member-2" } }],
                },
              },
            },
          }),
        }),
      );
    }).pipe(Effect.provide(layer));
  });
});

interface MentionDefinitionForTest {
  afterCreate: (
    rows: ReadonlyArray<{ id: string; memberId: string }>,
    payload: { commentId: string; mentionedMemberId: string; postId: string },
  ) => Effect.Effect<void>;
  create: (
    payload: { commentId: string; mentionedMemberId: string; postId: string },
    context: { actorId?: string },
  ) => Effect.Effect<MentionNotificationForTest, unknown>;
}

interface MentionNotificationForTest {
  avatar?: string;
  body: string;
  richSubject?: JSONContent;
  subject: string;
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

const CUSTOM_EMOJI = { type: "customEmoji", attrs: { id: "emoji-1", name: "party" } };
const paragraph = (content: JSONContent[]): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content }],
});
const mentionPerson = (id: string, firstName: string) => ({
  id,
  user: { firstName, image: null, imageTransformedAt: null },
});

const ADA = memberActorRow({ id: "member-1", user: { firstName: "Ada", lastName: "Byron" } });

const AGENT_AUTHOR = {
  id: CIRCLE_AGENT_ACTOR_ID,
  kind: "agent",
  displayName: null,
  avatarUrl: null,
  member: null,
  appStream: null,
} as const;

const MAYA_ASKER = {
  userId: "user-maya",
  user: { firstName: "Maya", lastName: "Ortiz", name: "Maya Ortiz" },
};

interface MentionSourceOptions {
  readonly commentAuthor?: typeof ADA | typeof AGENT_AUTHOR;
  readonly triggeredByMember?: typeof MAYA_ASKER | null;
}

const mentionSourceLayer = ({
  commentAuthor = ADA,
  triggeredByMember = null,
}: MentionSourceOptions = {}) => {
  const post = () =>
    Effect.succeed({
      id: "post-1",
      title: paragraph([{ type: "text", text: "Launch " }, CUSTOM_EMOJI]),
      content: paragraph([{ type: "text", text: "Post body" }]),
      author: ADA,
      team: { id: "team-1", name: "Circle", slug: "circle", orgId: "org-1" },
      comments: [
        {
          content: paragraph([{ type: "text", text: "Reply body" }]),
          repliesToId: null,
          author: commentAuthor,
          triggeredByMember,
        },
      ],
    });

  return Layer.succeed(PrismaService, {
    member: {
      findUniqueOrThrow: () => Effect.succeed(mentionPerson("member-2", "Fabia")),
    },
    teamMessageBoardPost: { findFirst: post, findFirstOrThrow: post },
  } as never);
};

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

describe("mention notification subjects", () => {
  beforeEach(() => {
    vi.stubEnv("IN_PLAYWRIGHT", "true");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.effect("splice a custom emoji post title into the rich subject", () =>
    Effect.gen(function* () {
      const inPost = yield* postMention.create(mentionPayload, { actorId: "member-1" });
      const inComment = yield* commentMention.create(mentionPayload, { actorId: "member-1" });

      expect(inPost.subject).toBe("Ada mentioned you in “Launch :party:”");
      expect(inPost.richSubject).toStrictEqual(
        paragraph([
          { type: "text", text: "Ada mentioned you in “Launch " },
          CUSTOM_EMOJI,
          { type: "text", text: "”" },
        ]),
      );
      expect(inComment.subject).toBe("Ada mentioned you in a reply to “Launch :party:”");
      expect(inComment.richSubject?.content?.[0]?.content).toContainEqual(CUSTOM_EMOJI);
      expect(inComment.body).toBe("Reply body");
    }).pipe(
      Effect.provide(Layer.mergeAll(mentionSourceLayer(), S3TestLayer, AiObservabilityTestLayer)),
    ),
  );

  it.effect("names Reintersect and the asker for a mention in an agent reply", () =>
    Effect.gen(function* () {
      const inComment = yield* commentMention.create(mentionPayload, {
        actorId: CIRCLE_AGENT_ACTOR_ID,
      });

      expect(inComment.subject).toBe("Reintersect mentioned you in “Launch :party:”");
      expect(inComment.richSubject?.content?.[0]?.content).toContainEqual(CUSTOM_EMOJI);
      expect(inComment.body).toBe("Reply body Asked by Maya.");
      expect(inComment.avatar).toBeUndefined();
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          mentionSourceLayer({ commentAuthor: AGENT_AUTHOR, triggeredByMember: MAYA_ASKER }),
          S3TestLayer,
          AiObservabilityTestLayer,
        ),
      ),
    ),
  );

  it.effect("leaves out the asker line when an agent reply has no asker", () =>
    Effect.gen(function* () {
      const inComment = yield* commentMention.create(mentionPayload, {
        actorId: CIRCLE_AGENT_ACTOR_ID,
      });

      expect(inComment.subject).toBe("Reintersect mentioned you in “Launch :party:”");
      expect(inComment.body).toBe("Reply body");
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          mentionSourceLayer({ commentAuthor: AGENT_AUTHOR }),
          S3TestLayer,
          AiObservabilityTestLayer,
        ),
      ),
    ),
  );
});
