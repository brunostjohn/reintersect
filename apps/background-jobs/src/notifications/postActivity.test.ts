import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { AiObservabilityTestLayer, S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { afterEach, beforeEach, vi } from "vitest";
import { PostActivityNotification } from "#notifications/postActivity";

vi.mock("#lib/notifications/index", () => ({
  createNotificationEpisode: (options: unknown) => options,
}));

const content = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const post = {
  id: "post-1",
  title: content("Post title"),
  content: content("Post body"),
  author: { user: { firstName: "Post author" } },
  team: { id: "team-1", name: "Circle", slug: "circle" },
};
const replies = [
  {
    id: "reply-1",
    repliesToId: null,
    content: content("First reply"),
    author: { id: "member-1", user: { firstName: "Ada", image: "ada.png" } },
  },
  {
    id: "reply-2",
    repliesToId: "reply-1",
    content: content("Nested reply"),
    author: { id: "member-2", user: { firstName: "Grace", image: null } },
  },
  {
    id: "reply-3",
    repliesToId: "reply-root-2",
    content: content("Other thread"),
    author: { id: "member-3", user: { firstName: "Linus", image: null } },
  },
];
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

const PrismaTestLayer = Layer.succeed(PrismaService, {
  teamMessageBoardPost: { findUniqueOrThrow: () => Effect.succeed(post) },
  teamMessageBoardPostComment: {
    findFirstOrThrow: () => Effect.succeed({ ...replies[0], post }),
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
  teamMessageBoardPostEvent: { findMany: () => Effect.succeed(events) },
  teamMember: { findFirst: () => Effect.succeed({ id: "team-member-1" }) },
  teamMessageBoardPostSubscriber: { findFirst: () => Effect.succeed(null) },
  teamMessageBoardPostCommentThreadSubscriber: { findMany: () => Effect.succeed([]) },
} as never);
const TestLayer = Layer.mergeAll(PrismaTestLayer, S3TestLayer, AiObservabilityTestLayer);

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

interface PostActivityDefinitionForTest {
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
  data: {},
  firstActivityId: activityIds[0],
  memberId: "member-recipient",
  throughActivityId: activityIds[0],
};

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

  it.effect("creates the single activity contract without repeating the author name", () =>
    Effect.gen(function* () {
      const notification = (yield* postActivityDefinition.createFirst(basePayload)) as {
        body: string;
        data: unknown;
        deleteKeys: string[];
      };

      expect(notification.body).toBe("First reply");
      expect(notification.deleteKeys).toEqual(["team::team-1", "post::post-1", "reply::reply-1"]);
      expect(notification.data).toEqual({
        workflow: "new-post-activity",
        workflowVariant: "single",
        browserTag: "new-post-activity:post-1",
        circleId: "team-1",
        postId: "post-1",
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
      })) as { data: unknown; deleteKeys: string[] };

      expect(notification.deleteKeys).toEqual(["team::team-1", "post::post-1", "reply::reply-1"]);
      expect(notification.data).toEqual({
        workflow: "new-post-activity",
        workflowVariant: "multiple",
        browserTag: "new-post-activity:post-1",
        browserRenotify: true,
        circleId: "team-1",
        postId: "post-1",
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
          },
          { firstName: "Grace", avatar: undefined, id: "member-2" },
          { firstName: "Linus", avatar: undefined, id: "member-3" },
        ],
      });
    }).pipe(Effect.provide(TestLayer)),
  );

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
});
