import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { afterEach, beforeEach, vi } from "vitest";
import { NewPostNotification } from "#notifications/newPost";
import { appActorRow, memberActorRow } from "#testFixtures/actors";

vi.mock("#lib/notifications/index", () => ({
  createNotification: (options: unknown) => options,
}));

const content = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const team = { id: "team-1", name: "Circle", emoji: "🌀", slug: "circle" };
const memberPost = {
  id: "post-1",
  title: content("Post title"),
  content: content("Post body"),
  aiGeneratedSummary: "A summary of the conversation.",
  appStreamId: null,
  team,
  author: memberActorRow({ id: "member-1", user: { firstName: "Ada", image: "ada.png" } }),
  promotedByMember: null,
};
const appAuthor = appActorRow({ id: "app-1", streamId: "stream-1" });
const longBody = `${"word ".repeat(80)}tail`;
const appPost = {
  ...memberPost,
  content: content(longBody),
  aiGeneratedSummary: null,
  appStreamId: "stream-1",
  author: { ...appAuthor, appStream: { ...appAuthor.appStream, avatarKey: "streams/github.png" } },
  promotedByMember: { user: { firstName: "Grace", lastName: "Hopper", name: "Grace Hopper" } },
};

interface NewPostPayloadForTest {
  excludedMemberIds: string[];
  postId: string;
  reason: "created" | "promoted";
}

interface NewPostNotificationForTest {
  body: string;
  subject: string;
  avatar: string | undefined;
  data: Record<string, unknown>;
  deleteKeys: string[];
  readKeys: string[];
}

interface NewPostDefinitionForTest {
  create: (payload: NewPostPayloadForTest) => Effect.Effect<NewPostNotificationForTest, unknown>;
}

const newPostDefinition = NewPostNotification as unknown as NewPostDefinitionForTest;

const layerFor = (post: unknown) =>
  Layer.merge(
    Layer.succeed(PrismaService, {
      teamMessageBoardPost: { findUniqueOrThrow: () => Effect.succeed(post) },
    } as never),
    S3TestLayer,
  );

describe("NewPostNotification", () => {
  beforeEach(() => {
    vi.stubEnv("IN_PLAYWRIGHT", "true");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.effect("announces a created conversation with its summary and the member avatar", () =>
    Effect.gen(function* () {
      const notification = yield* newPostDefinition.create({
        excludedMemberIds: [],
        postId: "post-1",
        reason: "created",
      });

      expect(notification.subject).toBe("New conversation in 🌀Circle.");
      expect(notification.body).toBe("A summary of the conversation.");
      expect(notification.avatar).toBe("https://apollo.cdn.reintersect.com/ada.png");
      expect(notification.deleteKeys).toEqual(["team::team-1", "post::post-1"]);
      expect(notification.readKeys).toEqual(["post::post-1"]);
      expect(notification.data).toMatchObject({
        appStreamId: null,
        postId: "post-1",
        reason: "created",
        workflow: "new-circle-post",
      });
    }).pipe(Effect.provide(layerFor(memberPost))),
  );

  it.effect("requires a summary for a created conversation", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        newPostDefinition.create({ excludedMemberIds: [], postId: "post-1", reason: "created" }),
      );

      expect(error).toMatchObject({ _tag: "AssertionError" });
    }).pipe(Effect.provide(layerFor({ ...memberPost, aiGeneratedSummary: null }))),
  );

  it.effect("announces a promotion with the promoter copy, an excerpt and the stream avatar", () =>
    Effect.gen(function* () {
      const notification = yield* newPostDefinition.create({
        excludedMemberIds: [],
        postId: "post-1",
        reason: "promoted",
      });

      expect(notification.subject).toBe('Grace moved "Post title" into 🌀Circle.');
      expect(notification.body.endsWith("word…")).toBe(true);
      expect(notification.body.length).toBeLessThanOrEqual(280);
      expect(notification.avatar).toBe("https://apollo.cdn.reintersect.com/streams/github.png");
      expect(notification.deleteKeys).toEqual(["team::team-1", "post::post-1"]);
      expect(notification.readKeys).toEqual(["post::post-1"]);
      expect(notification.data).toMatchObject({
        appStreamId: "stream-1",
        postId: "post-1",
        reason: "promoted",
        workflow: "new-circle-post",
      });
    }).pipe(Effect.provide(layerFor(appPost))),
  );

  it.effect("prefers the summary for a promotion when one exists", () =>
    Effect.gen(function* () {
      const notification = yield* newPostDefinition.create({
        excludedMemberIds: [],
        postId: "post-1",
        reason: "promoted",
      });

      expect(notification.body).toBe("Summarised.");
    }).pipe(Effect.provide(layerFor({ ...appPost, aiGeneratedSummary: "Summarised." }))),
  );
});
