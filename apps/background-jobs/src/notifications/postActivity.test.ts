import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID, CIRCLE_AGENT_DISPLAY_NAME } from "@reintersect/effect/schema";
import { AiObservabilityTestLayer, S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer, TestClock } from "effect";
import { afterEach, beforeEach, vi } from "vitest";
import { PostActivityNotification } from "#notifications/postActivity";
import {
  NotificationRelevanceScheduling,
  type ScheduleNotificationRelevanceOptions,
} from "#notifications/relevance";
import { appActorRow, memberActorRow } from "#testFixtures/actors";

const extras = vi.hoisted(() => ({ enabled: true }));

vi.mock("#lib/notifications/index", () => ({
  createNotificationEpisode: (options: unknown) => options,
}));

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    logMemoryExtrasOff: () => EffectModule.void,
    memoryExtrasEnabled: () => EffectModule.succeed(extras.enabled),
    memoryExtrasOn: () => EffectModule.succeed(extras.enabled),
  };
});

const content = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const post = {
  id: "post-1",
  title: content("Post title"),
  content: content("Post body"),
  author: memberActorRow({ id: "member-0", user: { firstName: "Post author" } }),
  team: { id: "team-1", name: "Circle", slug: "circle" },
};
const replies = [
  {
    id: "reply-1",
    repliesToId: null,
    content: content("First reply"),
    author: memberActorRow({ id: "member-1", user: { firstName: "Ada", image: "ada.png" } }),
  },
  {
    id: "reply-2",
    repliesToId: "reply-1",
    content: content("Nested reply"),
    author: memberActorRow({ id: "member-2", user: { firstName: "Grace" } }),
  },
  {
    id: "reply-3",
    repliesToId: "reply-root-2",
    content: content("Other thread"),
    author: appActorRow({ id: "app-actor-1", streamName: "GitHub" }),
  },
];
const agentAuthor = {
  id: CIRCLE_AGENT_ACTOR_ID,
  kind: "agent",
  displayName: null,
  avatarUrl: null,
  member: null,
  appStream: null,
} as const;
const activityIds = [
  deterministicUlid(1000, "activity-1"),
  deterministicUlid(2000, "activity-2"),
  deterministicUlid(3000, "activity-3"),
] as const;
const events = [
  { id: activityIds[0], replyId: "reply-1" },
  { id: activityIds[1], replyId: "reply-2" },
  { id: activityIds[2], replyId: "reply-3" },
];

interface PostActivityTestContent {
  readonly firstReplyContent: JSONContent;
  readonly title: JSONContent;
}

const makeTestLayer = ({ firstReplyContent, title }: PostActivityTestContent) => {
  const testPost = { ...post, title };

  return Layer.mergeAll(
    Layer.succeed(PrismaService, {
      teamMessageBoardPost: {
        findFirst: () => Effect.succeed(null),
        findUnique: () => Effect.succeed({ team: { orgId: "org-1" } }),
        findUniqueOrThrow: () => Effect.succeed(testPost),
      },
      teamMessageBoardPostComment: {
        findFirst: () => Effect.succeed(null),
        findFirstOrThrow: () =>
          Effect.succeed({ ...replies[0], content: firstReplyContent, post: testPost }),
        findMany: ({ select }: { select?: { event?: unknown } }) =>
          select?.event
            ? Effect.succeed(
                replies.map((reply, index) => ({
                  event: { id: events[index]?.id },
                  repliesToId: reply.repliesToId,
                })),
              )
            : Effect.succeed([replies[2], replies[0], replies[1]]),
      },
      teamMessageBoardPostEvent: {
        findMany: ({ where }: { where: { id: { gte?: string; in?: string[]; lte?: string } } }) =>
          Effect.succeed(
            where.id.in
              ? events.filter(({ id }) => where.id.in?.includes(id))
              : events.filter(({ id }) => id >= (where.id.gte ?? "") && id <= (where.id.lte ?? "")),
          ),
      },
      teamMember: { findFirst: () => Effect.succeed({ id: "team-member-1" }) },
      teamMessageBoardPostSubscriber: { findFirst: () => Effect.succeed(null) },
      teamMessageBoardPostCommentThreadSubscriber: { findMany: () => Effect.succeed([]) },
    } as never),
    S3TestLayer,
    AiObservabilityTestLayer,
  );
};

const TestLayer = makeTestLayer({ firstReplyContent: content("First reply"), title: post.title });
const CUSTOM_EMOJI = { type: "customEmoji", attrs: { id: "emoji-1", name: "party" } };
const RichTestLayer = makeTestLayer({
  firstReplyContent: {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Line one" }] },
      { type: "paragraph", content: [{ type: "text", text: "Line " }, CUSTOM_EMOJI] },
    ],
  },
  title: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Launch " }, CUSTOM_EMOJI] }],
  },
});

interface PostActivityPayloadForTest {
  eventId: string;
  excludedMemberIds: string[];
  postId: string;
  repliesToId: string | null;
  replyId: string;
  teamId: string;
}

const basePayload: PostActivityPayloadForTest = {
  eventId: activityIds[0],
  excludedMemberIds: [],
  postId: "post-1",
  repliesToId: null,
  replyId: "reply-1",
  teamId: "team-1",
};

const makeRelevanceScheduling = () => {
  const scheduled: ScheduleNotificationRelevanceOptions[] = [];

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

interface PostActivityDefinitionForTest {
  afterCreate: (
    rows: ReadonlyArray<{ id: string; memberId: string }>,
    payload: PostActivityPayloadForTest,
    window: { firstActivityId: string; groupId: string; throughActivityId: string },
  ) => Effect.Effect<void>;
  createDigested: (options: {
    current: PostActivityEpisodeForTest;
    payload: PostActivityPayloadForTest;
    throughActivityId: string;
  }) => Effect.Effect<unknown, unknown, never>;
  createFirst: (payload: PostActivityPayloadForTest) => Effect.Effect<unknown, unknown, never>;
  extractActivity: (
    payload: PostActivityPayloadForTest,
  ) => Effect.Effect<{ id: string; occurredAt: number }>;
  extractGroupId: (payload: PostActivityPayloadForTest) => Effect.Effect<string>;
}

interface PostActivityEpisodeForTest {
  body: string;
  data: unknown;
  firstActivityId: string;
  memberId: string;
  throughActivityId: string;
}

const episode: PostActivityEpisodeForTest = {
  body: "First reply",
  data: {
    firstParentReplyId: null,
    firstReplyId: "reply-1",
    postTitle: "Post title",
  },
  firstActivityId: activityIds[0],
  memberId: "member-recipient",
  throughActivityId: activityIds[0],
};

interface RichNotificationForTest {
  body: string;
  richBody?: JSONContent;
  richSubject?: JSONContent;
  subject: string;
}

const postActivityDefinition = PostActivityNotification as unknown as PostActivityDefinitionForTest;

describe("PostActivityNotification", () => {
  beforeEach(() => {
    vi.stubEnv("IN_PLAYWRIGHT", "true");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.effect("uses post identity for top-level and nested replies", () =>
    Effect.gen(function* () {
      const nestedPayload = {
        ...basePayload,
        eventId: activityIds[1],
        repliesToId: "reply-1",
        replyId: "reply-2",
      };

      expect(yield* postActivityDefinition.extractGroupId(basePayload)).toBe("post-1");
      expect(yield* postActivityDefinition.extractGroupId(nestedPayload)).toBe("post-1");
      expect(yield* postActivityDefinition.extractActivity(basePayload)).toEqual({
        id: activityIds[0],
        occurredAt: 1000,
      });
    }),
  );

  it.effect("starts a late-filed message's quiet window when the worker sees it", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(1_801_000);

      expect(yield* postActivityDefinition.extractActivity(basePayload)).toEqual({
        id: activityIds[0],
        occurredAt: 1_801_000,
      });
    }),
  );

  it.effect("creates the single activity contract without repeating the author name", () =>
    Effect.gen(function* () {
      const notification = (yield* postActivityDefinition.createFirst(basePayload)) as {
        body: string;
        data: unknown;
        deleteKeys: string[];
        subject: string;
      };

      expect(notification.body).toBe("First reply");
      expect(notification.subject).toBe('Ada replied to "Post title".');
      expect(notification.deleteKeys).toEqual(["team::team-1", "post::post-1", "reply::reply-1"]);
      expect(notification.data).toEqual({
        workflow: "new-post-activity",
        workflowVariant: "single",
        browserTag: "new-post-activity:post-1",
        circleId: "team-1",
        postId: "post-1",
        postTitle: "Post title",
        replyCount: 1,
        threadCount: 1,
        firstActivityId: activityIds[0],
        throughActivityId: activityIds[0],
        firstReplyId: "reply-1",
        firstParentReplyId: null,
        replyAuthors: [
          {
            firstName: "Ada",
            avatar: "https://apollo.cdn.reintersect.com/ada.png",
            id: "member-1",
            kind: "member",
          },
        ],
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("orders digest replies by event ULID and counts root threads", () =>
    Effect.gen(function* () {
      const notification = (yield* postActivityDefinition.createDigested({
        current: episode,
        payload: basePayload,
        throughActivityId: activityIds[2],
      })) as { data: unknown; deleteKeys: string[]; subject: string };

      expect(notification.subject).toBe('3 new replies across 2 threads in "Post title".');
      expect(notification.deleteKeys).toEqual(["team::team-1", "post::post-1", "reply::reply-1"]);
      expect(notification.data).toEqual({
        workflow: "new-post-activity",
        workflowVariant: "multiple",
        browserTag: "new-post-activity:post-1",
        browserRenotify: true,
        circleId: "team-1",
        postId: "post-1",
        postTitle: "Post title",
        replyCount: 3,
        threadCount: 2,
        firstActivityId: activityIds[0],
        throughActivityId: activityIds[2],
        firstReplyId: "reply-1",
        firstParentReplyId: null,
        replyAuthors: [
          {
            firstName: "Ada",
            avatar: "https://apollo.cdn.reintersect.com/ada.png",
            id: "member-1",
            kind: "member",
          },
          { firstName: "Grace", avatar: undefined, id: "member-2", kind: "member" },
          { firstName: "GitHub", avatar: undefined, id: "app-actor-1", kind: "app" },
        ],
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("advances count copy when summary generation is unavailable", () =>
    Effect.gen(function* () {
      vi.stubEnv("IN_PLAYWRIGHT", undefined);
      vi.stubEnv("AI_SUMMARY_MODEL", undefined);

      const notification = (yield* postActivityDefinition.createDigested({
        current: episode,
        payload: basePayload,
        throughActivityId: activityIds[2],
      })) as { body: string; data: { replyCount: number }; subject: string };

      expect(notification.body).toBe("Ada: First reply; Grace: Nested reply; GitHub: Other thread");
      expect(notification.subject).toBe('3 new replies across 2 threads in "Post title".');
      expect(notification.data.replyCount).toBe(3);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps the episode title and reply destination stable across digests", () =>
    Effect.gen(function* () {
      const notification = (yield* postActivityDefinition.createDigested({
        current: {
          ...episode,
          data: {
            firstParentReplyId: "original-parent",
            firstReplyId: "original-reply",
            postTitle: "Original title",
          },
        },
        payload: basePayload,
        throughActivityId: activityIds[2],
      })) as {
        data: Record<string, unknown>;
        deleteKeys: string[];
        redirectUrl: string;
        subject: string;
      };

      expect(notification.subject).toBe('3 new replies across 2 threads in "Original title".');
      expect(notification.redirectUrl).toContain("original-parent");
      expect(notification.redirectUrl).toContain("original-reply");
      expect(notification.deleteKeys).toEqual([
        "team::team-1",
        "post::post-1",
        "reply::original-parent",
        "reply::original-reply",
      ]);
      expect(notification.data).toEqual(
        expect.objectContaining({
          firstParentReplyId: "original-parent",
          firstReplyId: "original-reply",
          postTitle: "Original title",
        }),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("continues in-flight episodes that predate stable titles", () =>
    Effect.gen(function* () {
      const notification = (yield* postActivityDefinition.createDigested({
        current: {
          ...episode,
          data: {
            firstParentReplyId: null,
            firstReplyId: "reply-1",
          },
        },
        payload: basePayload,
        throughActivityId: activityIds[2],
      })) as { data: { postTitle: string }; subject: string };

      expect(notification.subject).toBe('3 new replies across 2 threads in "Post title".');
      expect(notification.data.postTitle).toBe("Post title");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps a first reply's custom emoji and line breaks in the rich fields", () =>
    Effect.gen(function* () {
      const notification = (yield* postActivityDefinition.createFirst(
        basePayload,
      )) as RichNotificationForTest;

      expect(notification.subject).toBe('Ada replied to "Launch :party:".');
      expect(notification.body).toBe("Line one\nLine :party:");
      expect(notification.richSubject).toStrictEqual({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: 'Ada replied to "Launch ' },
              CUSTOM_EMOJI,
              { type: "text", text: '".' },
            ],
          },
        ],
      });
      expect(notification.richBody).toStrictEqual({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Line one" },
              { type: "hardBreak" },
              { type: "text", text: "Line " },
              CUSTOM_EMOJI,
            ],
          },
        ],
      });
    }).pipe(Effect.provide(RichTestLayer)),
  );

  it.effect("splices the rich title into digest subjects only while the title is unchanged", () =>
    Effect.gen(function* () {
      const digest = (postTitle: string) =>
        postActivityDefinition.createDigested({
          current: {
            ...episode,
            data: { firstParentReplyId: null, firstReplyId: "reply-1", postTitle },
          },
          payload: basePayload,
          throughActivityId: activityIds[2],
        });

      const unchanged = (yield* digest("Launch :party:")) as RichNotificationForTest;
      const renamed = (yield* digest("Original title")) as RichNotificationForTest;

      expect(unchanged.subject).toBe('3 new replies across 2 threads in "Launch :party:".');
      expect(unchanged.richSubject?.content?.[0]?.content).toContainEqual(CUSTOM_EMOJI);
      expect(unchanged.richBody).toBeUndefined();
      expect(renamed.subject).toBe('3 new replies across 2 threads in "Original title".');
      expect(renamed.richSubject).toBeUndefined();
    }).pipe(Effect.provide(RichTestLayer)),
  );

  it.effect("schedules relevance scoring for the replies the episode window covers", () => {
    extras.enabled = true;
    const relevance = makeRelevanceScheduling();

    return Effect.gen(function* () {
      yield* postActivityDefinition.afterCreate(
        [{ id: "notification-1", memberId: "member-recipient" }],
        basePayload,
        {
          firstActivityId: activityIds[0],
          groupId: "post-1",
          throughActivityId: activityIds[1],
        },
      );

      expect(relevance.scheduled).toEqual([
        {
          notificationIds: ["notification-1"],
          postId: "post-1",
          replyIds: ["reply-1", "reply-2"],
        },
      ]);
    }).pipe(Effect.provide(Layer.mergeAll(TestLayer, relevance.layer)));
  });

  it.effect("schedules no relevance scoring while the memory extras are off", () => {
    extras.enabled = false;
    const relevance = makeRelevanceScheduling();

    return Effect.gen(function* () {
      yield* postActivityDefinition.afterCreate(
        [{ id: "notification-1", memberId: "member-recipient" }],
        basePayload,
        {
          firstActivityId: activityIds[0],
          groupId: "post-1",
          throughActivityId: activityIds[2],
        },
      );

      expect(relevance.scheduled).toEqual([]);
    }).pipe(Effect.provide(Layer.mergeAll(TestLayer, relevance.layer)));
  });

  it.effect("does not rebuild a digest without eligible activity past its checkpoint", () =>
    Effect.gen(function* () {
      expect(
        yield* postActivityDefinition.createDigested({
          current: { ...episode, throughActivityId: activityIds[2] },
          payload: basePayload,
          throughActivityId: activityIds[2],
        }),
      ).toBeUndefined();
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("shows the agent as the author of an agent reply, with no image", () =>
    Effect.gen(function* () {
      const notification = (yield* postActivityDefinition.createFirst(basePayload)) as {
        avatar: string | undefined;
        data: { replyAuthors: unknown };
        subject: string;
      };

      expect(notification.subject).toBe(`${CIRCLE_AGENT_DISPLAY_NAME} replied to "Post title".`);
      expect(notification.avatar).toBeUndefined();
      expect(notification.data.replyAuthors).toEqual([
        {
          firstName: CIRCLE_AGENT_DISPLAY_NAME,
          avatar: undefined,
          id: CIRCLE_AGENT_ACTOR_ID,
          kind: "agent",
        },
      ]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.succeed(PrismaService, {
            teamMessageBoardPostComment: {
              findFirstOrThrow: () => Effect.succeed({ ...replies[0], author: agentAuthor, post }),
            },
          } as never),
          S3TestLayer,
          AiObservabilityTestLayer,
        ),
      ),
    ),
  );
});
