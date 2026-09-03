import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityTestLayer, S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { afterEach, beforeEach, vi } from "vitest";
import { PostActivityNotification } from "#notifications/postActivity";

vi.mock("#lib/notifications/index", () => ({
  createNotification: (options: unknown) => options,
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
const events = [
  { id: "activity-1", replyId: "reply-1" },
  { id: "activity-2", replyId: "reply-2" },
  { id: "activity-3", replyId: "reply-3" },
];

const PrismaTestLayer = Layer.succeed(PrismaService, {
  teamMessageBoardPost: { findUniqueOrThrow: () => Effect.succeed(post) },
  teamMessageBoardPostComment: {
    findFirstOrThrow: () => Effect.succeed({ ...replies[0], post }),
    findMany: () => Effect.succeed([replies[2], replies[0], replies[1]]),
  },
  teamMessageBoardPostEvent: { findMany: () => Effect.succeed(events) },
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
  eventId: "activity-1",
  excludedMemberIds: [],
  postId: "post-1",
  repliesToId: null,
  replyId: "reply-1",
  teamId: "team-1",
};

interface PostActivityDefinitionForTest {
  createDigested: (
    payload: PostActivityPayloadForTest,
    eventIds: string[],
  ) => Effect.Effect<unknown, unknown, never>;
  createFirst: (payload: PostActivityPayloadForTest) => Effect.Effect<unknown, unknown, never>;
  extractGroupId: (payload: PostActivityPayloadForTest) => Effect.Effect<string>;
  extractId: (payload: PostActivityPayloadForTest) => Effect.Effect<string>;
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
        eventId: "activity-2",
        repliesToId: "reply-1",
        replyId: "reply-2",
      };

      expect(yield* postActivityDefinition.extractId(basePayload)).toBe("activity-1");
      expect(yield* postActivityDefinition.extractId(nestedPayload)).toBe("activity-2");
      expect(yield* postActivityDefinition.extractGroupId(basePayload)).toBe("post-1");
      expect(yield* postActivityDefinition.extractGroupId(nestedPayload)).toBe("post-1");
    }),
  );

  it.effect("creates the single activity contract without repeating the author name", () =>
    Effect.gen(function* () {
      const notification = (yield* postActivityDefinition.createFirst(basePayload)) as {
        body: string;
        data: unknown;
      };

      expect(notification.body).toBe("First reply");
      expect(notification.data).toEqual({
        workflow: "new-post-activity",
        workflowVariant: "single",
        circleId: "team-1",
        postId: "post-1",
        replyCount: 1,
        threadCount: 1,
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
      const notification = (yield* postActivityDefinition.createDigested(basePayload, [
        "activity-3",
        "activity-1",
        "activity-2",
      ])) as { data: unknown };

      expect(notification.data).toEqual({
        workflow: "new-post-activity",
        workflowVariant: "multiple",
        circleId: "team-1",
        postId: "post-1",
        replyCount: 3,
        threadCount: 2,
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
});
