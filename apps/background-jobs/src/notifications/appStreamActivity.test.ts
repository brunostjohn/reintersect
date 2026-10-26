import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_OWNER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { S3TestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Exit, Layer, Order } from "effect";
import { vi } from "vitest";
import { appStreamSignals } from "#activity/signals/apps";
import { AppStreamActivityNotification } from "#notifications/appStreamActivity";

vi.mock("#lib/notifications/index", () => ({
  createNotificationEpisode: (options: unknown) => options,
}));

const STREAM_ID = "app-stream-activity-stream";
const ACTOR_ID = "app-stream-activity-actor";
const MINUTE = 60_000;

const content = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const activityIds = [
  deterministicUlid(1000, "activity-1"),
  deterministicUlid(2000, "activity-2"),
  deterministicUlid(3000, "activity-3"),
  deterministicUlid(9000, "activity-9"),
] as const;

interface AppStreamPayloadForTest {
  appStreamId: string;
  delivery: "digest" | "instant";
  eventId: string;
  postId: string;
  replyId: string | null;
  teamId: string;
}

interface AppStreamEpisodeForTest {
  body: string;
  data: unknown;
  firstActivityId: string;
  memberId: string;
  throughActivityId: string;
}

interface AppStreamNotificationForTest {
  avatar?: string;
  body: string;
  data: Record<string, unknown>;
  deleteKeys: string[];
  readKeys: string[];
  redirectUrl: string;
  subject: string;
  tags: string[];
}

interface AppStreamScheduleForTest {
  alertOnUpdate: boolean;
  initial: { maximumDuration: Duration.Duration; quietPeriod: Duration.Duration };
  subsequent: { maximumDuration: Duration.Duration; quietPeriod: Duration.Duration };
}

interface AppStreamDefinitionForTest {
  createDigested: (options: {
    current: AppStreamEpisodeForTest;
    payload: AppStreamPayloadForTest;
    throughActivityId: string;
  }) => Effect.Effect<AppStreamNotificationForTest | undefined, unknown, PrismaService>;
  createFirst: (
    payload: AppStreamPayloadForTest,
  ) => Effect.Effect<AppStreamNotificationForTest, unknown, PrismaService>;
  digest: (payload: AppStreamPayloadForTest) => AppStreamScheduleForTest;
  extractActivity: (
    payload: AppStreamPayloadForTest,
  ) => Effect.Effect<{ id: string; occurredAt: number }>;
  extractGroupId: (payload: AppStreamPayloadForTest) => Effect.Effect<string>;
  id: string;
  membersToNotify: (
    payload: AppStreamPayloadForTest,
  ) => Effect.Effect<string[], unknown, PrismaService>;
}

const definition = AppStreamActivityNotification as unknown as AppStreamDefinitionForTest;

const basePayload: AppStreamPayloadForTest = {
  appStreamId: STREAM_ID,
  delivery: "digest",
  eventId: activityIds[0],
  postId: "post-1",
  replyId: null,
  teamId: ALL_HANDS_TEAM_ID,
};

const episode: AppStreamEpisodeForTest = {
  body: "Body of post-1",
  data: {},
  firstActivityId: activityIds[0],
  memberId: BRUNO_MEMBER_ID,
  throughActivityId: activityIds[0],
};

const TestLayer = () => Layer.mergeAll(createAllDbsLayer({ seed: true }), S3TestLayer);

const seedStream = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.appStream.create({
    data: { id: STREAM_ID, name: "Deploys", teamId: ALL_HANDS_TEAM_ID },
  });
  yield* db.actor.create({
    data: { appStreamId: STREAM_ID, id: ACTOR_ID, kind: "app", personaKey: "" },
  });
});

interface InsertPostOptions {
  id: string;
  promotedAt?: Date;
  time: number;
  title?: string;
}

const insertPost = ({ id, promotedAt, time, title = `Title ${id}` }: InsertPostOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.teamMessageBoardPost.create({
      data: {
        aiGeneratedTitle: title,
        appStreamId: STREAM_ID,
        authorId: ACTOR_ID,
        content: content(`Body of ${id}`),
        createdAt: new Date(time),
        id,
        lastAppActivityAt: new Date(time),
        promotedAt,
        teamId: ALL_HANDS_TEAM_ID,
        title: content(title),
      },
    });
  });

interface InsertReplyOptions {
  id: string;
  postId: string;
  text: string;
  time: number;
}

const insertReply = ({ id, postId, text, time }: InsertReplyOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.teamMessageBoardPostComment.create({
      data: { authorId: ACTOR_ID, content: content(text), createdAt: new Date(time), id, postId },
    });
    yield* db.teamMessageBoardPost.update({
      where: { id: postId },
      data: { lastAppActivityAt: new Date(time) },
    });
  });

const setSubscription = (subscription: { lastSeenAt: Date | null; subscribed: boolean }) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.appStreamSubscription.upsert({
      where: {
        appStreamId_teamMemberId: {
          appStreamId: STREAM_ID,
          teamMemberId: ALL_HANDS_OWNER_TEAM_MEMBER_ID,
        },
      },
      create: {
        ...subscription,
        appStreamId: STREAM_ID,
        teamMemberId: ALL_HANDS_OWNER_TEAM_MEMBER_ID,
      },
      update: subscription,
    });
  });

const digestThrough = (throughActivityId: string, payload = basePayload) =>
  definition.createDigested({ current: episode, payload, throughActivityId });

const DB_TIMEOUT = { timeout: 60_000 };

describe("AppStreamActivityNotification", () => {
  it.effect("groups by stream and reads activity time from the event ULID", () =>
    Effect.gen(function* () {
      expect(definition.id).toBe("app-stream-activity");
      expect(yield* definition.extractGroupId(basePayload)).toBe(STREAM_ID);
      expect(yield* definition.extractActivity(basePayload)).toEqual({
        id: activityIds[0],
        occurredAt: 1000,
      });
    }),
  );

  it("picks the schedule from the payload delivery", () => {
    const digest = definition.digest(basePayload);
    const instant = definition.digest({ ...basePayload, delivery: "instant" });

    expect(digest.alertOnUpdate).toBe(false);
    expect(Duration.toMillis(digest.initial.quietPeriod)).toBe(Duration.toMillis("10 minutes"));
    expect(Duration.toMillis(digest.initial.maximumDuration)).toBe(Duration.toMillis("30 minutes"));
    expect(digest.subsequent).toEqual(digest.initial);
    expect(instant.alertOnUpdate).toBe(true);
    expect(Duration.toMillis(instant.initial.quietPeriod)).toBe(0);
    expect(Duration.toMillis(instant.subsequent.maximumDuration)).toBe(0);
  });

  it.effect(
    "notifies circle members about a live unpromoted event",
    () =>
      Effect.gen(function* () {
        yield* seedStream;
        yield* insertPost({ id: "post-1", time: 1000 });
        yield* insertReply({ id: "reply-1", postId: "post-1", text: "Retry", time: 2000 });

        const forPost = yield* definition.membersToNotify(basePayload);
        const forReply = yield* definition.membersToNotify({ ...basePayload, replyId: "reply-1" });

        expect(Array.sort(forPost, Order.string)).toEqual(
          Array.sort([AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, FABIA_MEMBER_ID], Order.string),
        );
        expect(Array.sort(forReply, Order.string)).toEqual(Array.sort(forPost, Order.string));
      }).pipe(Effect.provide(TestLayer())),
    DB_TIMEOUT,
  );

  it.effect(
    "notifies nobody when the conversation was promoted during the enqueue delay",
    () =>
      Effect.gen(function* () {
        yield* seedStream;
        yield* insertPost({ id: "post-1", promotedAt: new Date(1500), time: 1000 });

        expect(yield* definition.membersToNotify(basePayload)).toEqual([]);
        expect(Exit.isFailure(yield* Effect.exit(definition.createFirst(basePayload)))).toBe(true);
      }).pipe(Effect.provide(TestLayer())),
    DB_TIMEOUT,
  );

  it.effect(
    "notifies nobody when the conversation or reply was deleted during the enqueue delay",
    () =>
      Effect.gen(function* () {
        yield* seedStream;
        yield* insertPost({ id: "post-1", time: 1000 });

        expect(yield* definition.membersToNotify({ ...basePayload, postId: "post-gone" })).toEqual(
          [],
        );
        expect(
          yield* definition.membersToNotify({ ...basePayload, replyId: "reply-gone" }),
        ).toEqual([]);
      }).pipe(Effect.provide(TestLayer())),
    DB_TIMEOUT,
  );

  it.effect(
    "creates a single new conversation notification",
    () =>
      Effect.gen(function* () {
        yield* seedStream;
        yield* insertPost({ id: "post-1", time: 1000, title: "Build failed" });

        const notification = yield* definition.createFirst(basePayload);

        expect(notification.subject).toBe("Deploys · Build failed");
        expect(notification.body).toBe("Body of post-1");
        expect(notification.tags).toEqual(["circles", "apps"]);
        expect(notification.avatar).toBeUndefined();
        expect(notification.deleteKeys).toEqual([
          `team::${ALL_HANDS_TEAM_ID}`,
          `appStream::${STREAM_ID}`,
          "post::post-1",
        ]);
        expect(notification.readKeys).toEqual([`appStream::${STREAM_ID}`, "post::post-1"]);
        expect(notification.redirectUrl).toMatch(/\/circles\/[^/]+\/conversation\/post-1$/);
        expect(notification.data).toEqual({
          workflow: "app-stream-activity",
          workflowVariant: "single",
          browserTag: `app-stream-activity:${STREAM_ID}`,
          browserRenotify: false,
          delivery: "digest",
          circleId: ALL_HANDS_TEAM_ID,
          appStreamId: STREAM_ID,
          appStreamName: "Deploys",
          firstActivityId: activityIds[0],
          throughActivityId: activityIds[0],
          conversationCount: 1,
          newConversationCount: 1,
          eventCount: 1,
          conversations: [{ postId: "post-1", title: "Build failed" }],
          postId: "post-1",
        });
      }).pipe(Effect.provide(TestLayer())),
    DB_TIMEOUT,
  );

  it.effect(
    "uses the appended reply as the excerpt and renotifies instant streams",
    () =>
      Effect.gen(function* () {
        yield* seedStream;
        yield* insertPost({ id: "post-1", time: 1000, title: "Build failed" });
        yield* insertReply({
          id: "reply-1",
          postId: "post-1",
          text: `Retry ${"passed ".repeat(40)}`,
          time: 2000,
        });

        const notification = yield* definition.createFirst({
          ...basePayload,
          delivery: "instant",
          eventId: activityIds[1],
          replyId: "reply-1",
        });

        expect(notification.subject).toBe("Deploys · Build failed");
        expect(notification.body.length).toBeLessThanOrEqual(200);
        expect(notification.body).toMatch(/^Retry passed .*passed…$/);
        expect(notification.data).toMatchObject({
          browserRenotify: true,
          delivery: "instant",
          newConversationCount: 0,
          firstActivityId: activityIds[1],
          throughActivityId: activityIds[1],
        });
      }).pipe(Effect.provide(TestLayer())),
    DB_TIMEOUT,
  );

  it.effect(
    "resolves the stream avatar by key, then url, then toolkit",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedStream;
        yield* insertPost({ id: "post-1", time: 1000 });
        const setAvatar = (data: {
          avatarKey?: null | string;
          avatarToolkitSlug?: string;
          avatarUrl?: null | string;
        }) => db.appStream.update({ where: { id: STREAM_ID }, data });

        yield* setAvatar({
          avatarKey: "streams/logo.png",
          avatarToolkitSlug: "github",
          avatarUrl: "https://example.com/logo.png",
        });
        const fromKey = yield* definition.createFirst(basePayload);
        yield* setAvatar({ avatarKey: null });
        const fromUrl = yield* definition.createFirst(basePayload);
        yield* setAvatar({ avatarUrl: null });
        const fromToolkit = yield* definition.createFirst(basePayload);

        expect(fromKey.avatar).toBe("https://apollo.cdn.reintersect.com/streams/logo.png");
        expect(fromUrl.avatar).toBe("https://example.com/logo.png");
        expect(fromToolkit.avatar).toMatch(/\/toolkit-logo\/github\?v=2$/);
      }).pipe(Effect.provide(TestLayer())),
    DB_TIMEOUT,
  );

  it.effect(
    "counts updates on one conversation in a digest",
    () =>
      Effect.gen(function* () {
        yield* seedStream;
        yield* insertPost({ id: "post-1", time: 1000, title: "Build failed" });
        yield* insertReply({ id: "reply-1", postId: "post-1", text: "Step two", time: 2000 });
        yield* insertReply({ id: "reply-2", postId: "post-1", text: "Step three", time: 3000 });

        const notification = yield* digestThrough(activityIds[2]);

        expect(notification?.subject).toBe("Deploys · Build failed");
        expect(notification?.body).toBe("3 updates · Step three");
        expect(notification?.readKeys).toEqual([`appStream::${STREAM_ID}`, "post::post-1"]);
        expect(notification?.data).toMatchObject({
          workflowVariant: "single",
          eventCount: 3,
          firstActivityId: activityIds[0],
          throughActivityId: activityIds[2],
          postId: "post-1",
        });
      }).pipe(Effect.provide(TestLayer())),
    DB_TIMEOUT,
  );

  it.effect(
    "summarises many new conversations with capped titles and stream keys",
    () =>
      Effect.gen(function* () {
        yield* seedStream;
        yield* Effect.forEach(Array.range(0, 6), (index) =>
          insertPost({ id: `post-${index + 1}`, time: 1000 + index * 100 }),
        );

        const notification = yield* digestThrough(activityIds[2]);

        expect(notification?.subject).toBe("Deploys · 7 new conversations");
        expect(notification?.body).toBe(
          [
            "Title post-7",
            "Title post-6",
            "Title post-5",
            "Title post-4",
            "Title post-3",
            "and 2 more",
          ].join("\n"),
        );
        expect(notification?.deleteKeys).toEqual([
          `team::${ALL_HANDS_TEAM_ID}`,
          `appStream::${STREAM_ID}`,
        ]);
        expect(notification?.readKeys).toEqual([`appStream::${STREAM_ID}`]);
        expect(notification?.redirectUrl).toMatch(
          new RegExp(`/circles/[^/]+/app-streams\\?stream=${STREAM_ID}$`),
        );
        expect(notification?.data).toMatchObject({
          workflowVariant: "multiple",
          conversationCount: 7,
          newConversationCount: 7,
          eventCount: 7,
          conversations: [
            { postId: "post-7", title: "Title post-7" },
            { postId: "post-6", title: "Title post-6" },
            { postId: "post-5", title: "Title post-5" },
            { postId: "post-4", title: "Title post-4" },
            { postId: "post-3", title: "Title post-3" },
          ],
        });
        expect(notification?.data).not.toHaveProperty("postId");
      }).pipe(Effect.provide(TestLayer())),
    DB_TIMEOUT,
  );

  it.effect(
    "says updated when a digest includes replies to older conversations",
    () =>
      Effect.gen(function* () {
        yield* seedStream;
        yield* insertPost({ id: "post-0", time: 500, title: "Older" });
        yield* insertPost({ id: "post-1", time: 1000, title: "Build failed" });
        yield* insertReply({ id: "reply-1", postId: "post-0", text: "Rolled back", time: 2500 });

        const digest = yield* digestThrough(activityIds[2]);
        const instant = yield* digestThrough(activityIds[2], {
          ...basePayload,
          delivery: "instant",
        });

        expect(digest?.subject).toBe("Deploys · 2 conversations updated");
        expect(digest?.body).toBe("Older\nBuild failed");
        expect(instant?.subject).toBe("Deploys · Older");
        expect(instant?.body).toBe("Rolled back\n+1 more conversations");
        expect(instant?.data.browserRenotify).toBe(true);
      }).pipe(Effect.provide(TestLayer())),
    DB_TIMEOUT,
  );

  it.effect(
    "excludes promoted conversations and events the member has seen",
    () =>
      Effect.gen(function* () {
        yield* seedStream;
        yield* insertPost({ id: "post-1", time: 1000 });
        yield* insertPost({ id: "post-2", promotedAt: new Date(2100), time: 2000 });
        yield* insertPost({ id: "post-3", time: 2500 });
        yield* insertPost({ id: "post-4", time: 3000 });
        yield* setSubscription({ lastSeenAt: new Date(2500), subscribed: true });

        const notification = yield* digestThrough(activityIds[2]);

        expect(notification?.data).toMatchObject({
          conversationCount: 1,
          conversations: [{ postId: "post-4", title: "Title post-4" }],
          postId: "post-4",
        });
      }).pipe(Effect.provide(TestLayer())),
    DB_TIMEOUT,
  );

  it.effect(
    "counts only the last 30-minute digest window of a long-open episode",
    () =>
      Effect.gen(function* () {
        yield* seedStream;
        yield* insertPost({ id: "post-1", time: 1000, title: "Build failed" });
        yield* insertReply({ id: "reply-1", postId: "post-1", text: "Early", time: 20 * MINUTE });
        yield* insertReply({ id: "reply-2", postId: "post-1", text: "Late", time: 45 * MINUTE });

        const notification = yield* digestThrough(deterministicUlid(45 * MINUTE, "activity-late"));

        expect(notification?.body).toBe("2 updates · Late");
        expect(notification?.data).toMatchObject({ eventCount: 2, newConversationCount: 0 });
      }).pipe(Effect.provide(TestLayer())),
    DB_TIMEOUT,
  );

  it.effect(
    "skips revoked streams, unsubscribed members, and already delivered events",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedStream;
        yield* insertPost({ id: "post-1", time: 1000 });
        yield* insertPost({ id: "post-2", time: 2000 });

        yield* db.appStream.update({
          where: { id: STREAM_ID },
          data: { revokedAt: new Date(1500) },
        });
        const revoked = yield* digestThrough(activityIds[1]);
        yield* db.appStream.update({ where: { id: STREAM_ID }, data: { revokedAt: null } });

        yield* setSubscription({ lastSeenAt: null, subscribed: false });
        const unsubscribed = yield* digestThrough(activityIds[1]);

        yield* setSubscription({ lastSeenAt: null, subscribed: true });
        const nothingNew = yield* definition.createDigested({
          current: { ...episode, throughActivityId: activityIds[3] },
          payload: basePayload,
          throughActivityId: activityIds[3],
        });

        yield* setSubscription({ lastSeenAt: new Date(2000), subscribed: true });
        const allSeen = yield* digestThrough(activityIds[1]);

        expect(revoked).toBeUndefined();
        expect(unsubscribed).toBeUndefined();
        expect(nothingNew).toBeUndefined();
        expect(allSeen).toBeUndefined();
      }).pipe(Effect.provide(TestLayer())),
    DB_TIMEOUT,
  );
});

describe("app-stream-activity Activity signal", () => {
  it.effect("records stream progress keyed by the stream event", () =>
    Effect.gen(function* () {
      yield* seedStream;

      const signals = yield* appStreamSignals({
        payload: { appStreamId: STREAM_ID, eventId: activityIds[1] },
        context: {},
        memberIds: [BRUNO_MEMBER_ID],
      });

      expect(signals).toMatchObject([
        {
          kind: "app-stream-activity",
          subject: { kind: "appStream", id: STREAM_ID },
          position: { streamKind: "appStream", streamId: STREAM_ID, key: activityIds[1] },
          occurredAt: 2000,
          context: { circleId: ALL_HANDS_TEAM_ID, title: "Deploys" },
          audience: [{ memberId: BRUNO_MEMBER_ID, reason: "appActivity", verb: "openApp" }],
        },
      ]);
    }).pipe(Effect.provide(TestLayer())),
  );
});
