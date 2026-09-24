import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import {
  AnalyticsTestLayer,
  observeRedisPublications,
  RedisTestLayer,
  runRedisCommand,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { Duration, Effect, Exit, Layer, Schema } from "effect";
import { vi } from "vitest";
import { notificationKey } from "#lib/notifications/util";
import { PostReplyNotification } from "#notifications/postReply";
import { PostSubReplyNotification } from "#notifications/postSubReply";
import { NotificationsOnWorker } from "#services/index";
import { createDigestedNotification } from "./createDigestedNotification";
import { digestArrayKey, digestClaimKey, makeDigestScope } from "./digestCoordinator";
import { tryPipeline } from "./redis";

class CreateDigestTestError extends Schema.TaggedError<CreateDigestTestError>()(
  "CreateDigestTestError",
  {
    message: Schema.String,
  },
) {}

const notification = {
  subject: "Digest notification",
  body: "Digest body",
  tags: ["replies"],
  deleteKeys: [],
  readKeys: [],
  data: {},
};

const makePrismaLayer = () => {
  const notifications: unknown[] = [];

  const layer = Layer.succeed(PrismaService, {
    member: {
      findMany: ({
        where: {
          id: { in: memberIds },
        },
      }: {
        where: { id: { in: string[] } };
      }) => Effect.succeed(memberIds.map((id) => ({ id, organizationId: `organization-${id}` }))),
    },
    notification: {
      createManyAndReturn: ({ data }: { data: Record<string, unknown>[] }) =>
        Effect.sync(() =>
          data.map((insert, index) => {
            const now = new Date("2026-07-15T00:00:00.000Z");
            const created = {
              ...insert,
              id: `notification-${index + 1}`,
              isRead: false,
              isArchived: false,
              isSnoozed: false,
              snoozedUntil: null,
              deliveredAt: [],
              createdAt: now,
              updatedAt: now,
              readAt: null,
              firstSeenAt: null,
              archivedAt: null,
            };
            notifications.push(created);
            return created;
          }),
        ),
    },
  } as never);

  return { layer, notifications };
};

const makeQueueLayer = () =>
  Layer.succeed(NotificationsOnWorker, {
    _tag: "@reintersect/worker/notificationsOnWorker",
    addBulk: () => Effect.succeed([]),
  } as never);

interface FollowUpCall {
  readonly eventIds: ReadonlyArray<string>;
  readonly payload: unknown;
  readonly rows: ReadonlyArray<{ readonly id: string; readonly memberId: string }>;
}

const makeFollowUpDigest = (id: string, afterCreate: (call: FollowUpCall) => Effect.Effect<void>) =>
  createDigestedNotification<
    string,
    { eventId: typeof Schema.String },
    never,
    never,
    never,
    never,
    never,
    never,
    never,
    never,
    never,
    never
  >({
    id,
    payload: Schema.Struct({ eventId: Schema.String }),
    membersToNotify: () => Effect.succeed(["member-1"]),
    digest: Duration.minutes(5),
    afterCreate: (rows, payload, eventIds) => afterCreate({ eventIds, payload, rows }),
    createFirst: () => Effect.succeed(notification),
    createDigested: () => Effect.succeed(notification),
    extractGroupId: () => Effect.succeed("group-1"),
    extractId: ({ eventId }) => Effect.succeed(eventId),
  });

describe("createDigestedNotification", () => {
  it.effect("persists a muted digest without realtime or Push delivery", () => {
    const prisma = makePrismaLayer();
    const filterAlertRecipients = vi.fn(() => Effect.succeed([]));
    const digestNotification = createDigestedNotification<
      "filtered-digest",
      { eventId: typeof Schema.String },
      never,
      never,
      never,
      never,
      never,
      never,
      never,
      never,
      never,
      never
    >({
      id: "filtered-digest",
      payload: Schema.Struct({ eventId: Schema.String }),
      membersToNotify: () => Effect.succeed([]),
      digest: Duration.minutes(5),
      createFirst: () => Effect.succeed(notification),
      createDigested: () => Effect.succeed(notification),
      extractGroupId: () => Effect.succeed("group-1"),
      extractId: ({ eventId }) => Effect.succeed(eventId),
      filterAlertRecipients,
    });
    const scope = makeDigestScope("filtered-digest", "group-1");
    const memberId = "muted-member";
    const eventsKey = digestArrayKey(scope, memberId);
    const claimKey = digestClaimKey(scope, memberId);
    const originalPayload = { eventId: "event-1" };
    const payload = { memberId, groupId: "group-1", payload: originalPayload };
    const runDigest = digestNotification.digested.run(payload) as Effect.Effect<
      void,
      unknown,
      PrismaService | RedisClientService
    >;

    return Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const pipeline = redis.getConnection.pipeline();
      pipeline.set(claimKey, Date.now(), "NX");
      pipeline.lpush(eventsKey, "event-2");
      yield* tryPipeline(async () => await pipeline.exec(), pipeline);

      const { publications } = yield* observeRedisPublications({ operation: runDigest });

      expect(filterAlertRecipients).toHaveBeenCalledWith([memberId], originalPayload, ["event-2"]);
      expect(prisma.notifications).toHaveLength(1);
      expect(publications).toStrictEqual([]);
      expect(yield* runRedisCommand((client) => client.exists(claimKey))).toBe(0);
      expect(yield* runRedisCommand((client) => client.exists(eventsKey))).toBe(0);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(AnalyticsTestLayer, RedisTestLayer, WebPushTestLayer, prisma.layer),
      ),
    );
  });

  it.effect("keeps digest state after failure and deletes it after a successful retry", () => {
    const prisma = makePrismaLayer();
    const seenEventIds: string[][] = [];
    let attempts = 0;

    const digestNotification = createDigestedNotification<
      "retry-safe-digest",
      { eventId: typeof Schema.String },
      never,
      never,
      never,
      never,
      CreateDigestTestError,
      never,
      never,
      never,
      never,
      never
    >({
      id: "retry-safe-digest",
      payload: Schema.Struct({ eventId: Schema.String }),
      membersToNotify: () => Effect.succeed([]),
      digest: Duration.minutes(5),
      createFirst: () => Effect.succeed(notification),
      createDigested: (_payload, eventIds) =>
        Effect.gen(function* () {
          attempts += 1;
          seenEventIds.push([...eventIds]);
          if (attempts === 1) {
            return yield* new CreateDigestTestError({ message: "transient digest failure" });
          }
          return notification;
        }),
      extractGroupId: () => Effect.succeed("group-1"),
      extractId: ({ eventId }) => Effect.succeed(eventId),
      filterDigestedEvents: (_memberId, _payload, eventIds) =>
        Effect.succeed(eventIds.filter((eventId) => eventId === "event-2")),
    });

    const scope = makeDigestScope("retry-safe-digest", "group-1");
    const memberId = "member-1";
    const eventsKey = digestArrayKey(scope, memberId);
    const claimKey = digestClaimKey(scope, memberId);
    const payload = { memberId, groupId: "group-1", payload: { eventId: "event-1" } };
    const runDigest = (input: typeof payload) =>
      digestNotification.digested.run(input) as Effect.Effect<
        void,
        unknown,
        PrismaService | RedisClientService
      >;

    return Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const pipeline = redis.getConnection.pipeline();
      pipeline.set(claimKey, Date.now(), "NX");
      pipeline.lpush(eventsKey, "event-2", "event-3");
      yield* tryPipeline(async () => await pipeline.exec(), pipeline);

      const firstAttempt = yield* runDigest(payload).pipe(Effect.exit);

      expect(Exit.isFailure(firstAttempt)).toBe(true);
      expect(yield* runRedisCommand((client) => client.exists(claimKey))).toBe(1);
      expect(yield* runRedisCommand((client) => client.lrange(eventsKey, 0, -1))).toEqual([
        "event-3",
        "event-2",
      ]);
      expect(prisma.notifications).toHaveLength(0);

      const { publications } = yield* observeRedisPublications({
        operation: runDigest(payload),
      });

      expect(seenEventIds).toEqual([["event-2"], ["event-2"]]);
      expect(yield* runRedisCommand((client) => client.exists(claimKey))).toBe(0);
      expect(yield* runRedisCommand((client) => client.exists(eventsKey))).toBe(0);
      expect(prisma.notifications).toHaveLength(1);
      expect(publications).toStrictEqual([
        expect.objectContaining({ channel: notificationKey(memberId) }),
      ]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(AnalyticsTestLayer, RedisTestLayer, WebPushTestLayer, prisma.layer),
      ),
    );
  });

  it.effect("treats a deleted top-level digest as empty", () => {
    if (!PostReplyNotification.isDigested) return Effect.dieMessage("Expected a digest definition");

    const findMany = vi
      .fn()
      .mockReturnValueOnce(Effect.succeed([{ id: "deleted-reply" }]))
      .mockReturnValueOnce(Effect.succeed([{ id: "deleted-reply", postId: "post-1" }]));
    const findUnique = vi.fn(() => Effect.succeed(null));
    const prismaLayer = Layer.succeed(PrismaService, {
      teamMessageBoardPostSubscriber: {
        findFirst: () => Effect.succeed({ lastSeenReplyTime: null }),
      },
      teamMessageBoardPostComment: { findMany },
      teamMessageBoardPost: { findUnique },
    } as never);
    const scope = makeDigestScope("new-post-reply", "post-1");
    const memberId = "member-1";
    const eventsKey = digestArrayKey(scope, memberId);
    const claimKey = digestClaimKey(scope, memberId);
    const payload = {
      memberId,
      groupId: "post-1",
      payload: { excludedMemberIds: [], replyId: "deleted-reply" },
    };
    const runDigest = PostReplyNotification.digested.run(payload) as Effect.Effect<
      void,
      unknown,
      PrismaService | RedisClientService
    >;

    return Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const pipeline = redis.getConnection.pipeline();
      pipeline.set(claimKey, Date.now(), "NX");
      pipeline.lpush(eventsKey, "deleted-reply");
      yield* tryPipeline(async () => await pipeline.exec(), pipeline);

      const { publications } = yield* observeRedisPublications({
        operation: runDigest,
      });

      expect(findMany).toHaveBeenCalledTimes(2);
      expect(findUnique).toHaveBeenCalledOnce();
      expect(yield* runRedisCommand((client) => client.exists(claimKey))).toBe(0);
      expect(yield* runRedisCommand((client) => client.exists(eventsKey))).toBe(0);
      expect(publications).toStrictEqual([]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(AnalyticsTestLayer, RedisTestLayer, WebPushTestLayer, prismaLayer),
      ),
    );
  });

  it.effect("treats a cascade-deleted subreply digest as empty", () => {
    if (!PostSubReplyNotification.isDigested) {
      return Effect.dieMessage("Expected a digest definition");
    }

    const findMany = vi
      .fn()
      .mockReturnValueOnce(Effect.succeed([{ id: "deleted-subreply" }]))
      .mockReturnValueOnce(Effect.succeed([{ id: "deleted-subreply", postId: "post-1" }]));
    const findFirst = vi.fn(() => Effect.succeed(null));
    const prismaLayer = Layer.succeed(PrismaService, {
      teamMessageBoardPostCommentThreadSubscriber: {
        findFirst: () => Effect.succeed({ lastSeenSubreplyTime: null }),
      },
      teamMessageBoardPostComment: { findFirst, findMany },
    } as never);
    const scope = makeDigestScope("new-post-subreply", "post-1-root-reply");
    const memberId = "member-1";
    const eventsKey = digestArrayKey(scope, memberId);
    const claimKey = digestClaimKey(scope, memberId);
    const payload = {
      memberId,
      groupId: "post-1-root-reply",
      payload: {
        excludedMemberIds: [],
        repliesToId: "root-reply",
        replyId: "deleted-subreply",
      },
    };
    const runDigest = PostSubReplyNotification.digested.run(payload) as Effect.Effect<
      void,
      unknown,
      PrismaService | RedisClientService
    >;

    return Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const pipeline = redis.getConnection.pipeline();
      pipeline.set(claimKey, Date.now(), "NX");
      pipeline.lpush(eventsKey, "deleted-subreply");
      yield* tryPipeline(async () => await pipeline.exec(), pipeline);

      const { publications } = yield* observeRedisPublications({
        operation: runDigest,
      });

      expect(findMany).toHaveBeenCalledTimes(2);
      expect(findFirst).toHaveBeenCalledOnce();
      expect(yield* runRedisCommand((client) => client.exists(claimKey))).toBe(0);
      expect(yield* runRedisCommand((client) => client.exists(eventsKey))).toBe(0);
      expect(publications).toStrictEqual([]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(AnalyticsTestLayer, RedisTestLayer, WebPushTestLayer, prismaLayer),
      ),
    );
  });

  it.effect("hands the rows opening a digest to the follow-up", () => {
    const prisma = makePrismaLayer();
    const calls: FollowUpCall[] = [];
    const digestNotification = makeFollowUpDigest("follow-up-first", (call) =>
      Effect.sync(() => {
        calls.push(call);
      }),
    );
    const runFirst = digestNotification.first.run({ eventId: "event-1" }, {}) as Effect.Effect<
      void,
      unknown,
      PrismaService | RedisClientService
    >;

    return Effect.gen(function* () {
      yield* runFirst;

      expect(calls).toStrictEqual([
        {
          eventIds: ["event-1"],
          payload: { eventId: "event-1" },
          rows: [expect.objectContaining({ id: "notification-1", memberId: "member-1" })],
        },
      ]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          AnalyticsTestLayer,
          RedisTestLayer,
          WebPushTestLayer,
          makeQueueLayer(),
          prisma.layer,
        ),
      ),
    );
  });

  it.effect("hands the digested row and its events to the follow-up", () => {
    const prisma = makePrismaLayer();
    const calls: FollowUpCall[] = [];
    const digestNotification = makeFollowUpDigest("follow-up-digested", (call) =>
      Effect.sync(() => {
        calls.push(call);
      }),
    );
    const scope = makeDigestScope("follow-up-digested", "group-1");
    const memberId = "member-1";
    const runDigest = digestNotification.digested.run({
      memberId,
      groupId: "group-1",
      payload: { eventId: "event-1" },
    }) as Effect.Effect<void, unknown, PrismaService | RedisClientService>;

    return Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const pipeline = redis.getConnection.pipeline();
      pipeline.set(digestClaimKey(scope, memberId), Date.now(), "NX");
      pipeline.lpush(digestArrayKey(scope, memberId), "event-2");
      yield* tryPipeline(async () => await pipeline.exec(), pipeline);

      yield* runDigest;

      expect(calls).toStrictEqual([
        {
          eventIds: ["event-2"],
          payload: { eventId: "event-1" },
          rows: [expect.objectContaining({ id: "notification-1", memberId })],
        },
      ]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(AnalyticsTestLayer, RedisTestLayer, WebPushTestLayer, prisma.layer),
      ),
    );
  });

  it.effect("keeps the created row when the follow-up fails", () => {
    const prisma = makePrismaLayer();
    const digestNotification = makeFollowUpDigest("follow-up-failing", () =>
      Effect.die(new Error("follow-up exploded")),
    );
    const runFirst = digestNotification.first.run({ eventId: "event-1" }, {}) as Effect.Effect<
      void,
      unknown,
      PrismaService | RedisClientService
    >;

    return Effect.gen(function* () {
      expect(Exit.isSuccess(yield* runFirst.pipe(Effect.exit))).toBe(true);
      expect(prisma.notifications).toHaveLength(1);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          AnalyticsTestLayer,
          RedisTestLayer,
          WebPushTestLayer,
          makeQueueLayer(),
          prisma.layer,
        ),
      ),
    );
  });
});
