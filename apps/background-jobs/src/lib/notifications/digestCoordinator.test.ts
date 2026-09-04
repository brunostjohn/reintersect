import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsTestLayer,
  observeRedisPublications,
  RedisTestLayer,
  runRedisCommand,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { Duration, Effect, Exit, Layer, Option } from "effect";
import { notificationKey } from "#lib/notifications/util";
import { AddBulkError, NotificationsOnWorker } from "#services/index";
import {
  coordinateDigestEvent,
  digestClaimKey,
  digestRecipientScopeId,
  makeDigestScope,
} from "./digestCoordinator";

type AddBulk = NotificationsOnWorker["addBulk"];
type ScheduledDigestJob = Parameters<AddBulk>[0][number];

interface NotificationInsert {
  memberId: string;
  subject?: string | null;
  body: string;
  avatar?: string | null;
  redirectUrl?: string | null;
  deleteKeys: string[];
  readKeys: string[];
  data: unknown;
  notificationType: string;
  primaryActionLabel?: string | null;
  primaryActionUrl?: string | null;
  secondaryActionLabel?: string | null;
  secondaryActionUrl?: string | null;
  tags: string[];
}

interface PrismaLayerOptions {
  failCreate?: boolean;
}

const digest = Duration.minutes(5);
const firstNotification = {
  subject: "A reply",
  body: "Reply body",
  tags: ["replies"],
  deleteKeys: [],
  readKeys: [],
  data: {},
};

const makeQueueLayer = (addBulk: AddBulk) =>
  Layer.succeed(NotificationsOnWorker, {
    _tag: "@reintersect/worker/notificationsOnWorker",
    addBulk,
  });

const makePrismaLayer = ({ failCreate = false }: PrismaLayerOptions = {}) => {
  const notifications = new Map<string, NotificationInsert & { id: string }>();
  let sequence = 0;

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
      createManyAndReturn: ({ data }: { data: NotificationInsert[] }) =>
        failCreate
          ? Effect.fail("notification persistence failed")
          : Effect.sync(() =>
              data.map((insert) => {
                sequence += 1;
                const now = new Date("2026-07-15T00:00:00.000Z");
                const notification = {
                  ...insert,
                  id: `notification-${sequence}`,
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
                notifications.set(notification.id, notification);
                return notification;
              }),
            ),
    },
  } as never);

  return { layer, notifications };
};

const makeCoordinatorOptions = (
  memberId: string,
  notificationId: string,
  groupId: string,
  eventId: string,
) => ({
  memberIds: [memberId],
  scope: makeDigestScope(notificationId, groupId),
  eventId,
  digest,
  payload: { replyId: eventId },
  createFirst: Effect.succeed(firstNotification),
});

describe("coordinateDigestEvent", () => {
  it.effect("allows only one concurrent caller to initialize and schedule a digest", () => {
    const scheduledJobs: ScheduledDigestJob[] = [];
    const queueLayer = makeQueueLayer((jobs) =>
      Effect.sync(() => {
        scheduledJobs.push(...jobs);
        return [];
      }),
    );
    const prisma = makePrismaLayer();

    return Effect.gen(function* () {
      const options = makeCoordinatorOptions("member-1", "new-post-reply", "post-1", "reply-1");
      const results = yield* Effect.all(
        [coordinateDigestEvent(options), coordinateDigestEvent(options)],
        { concurrency: "unbounded" },
      );

      expect(results.flatMap(({ membersStartingDigest }) => membersStartingDigest)).toEqual([
        "member-1",
      ]);
      expect(results.flatMap(({ membersJoiningDigest }) => membersJoiningDigest)).toEqual([
        "member-1",
      ]);
      expect(scheduledJobs).toHaveLength(1);
      expect(scheduledJobs[0]?.opts.delay).toBe(300_000);
      expect(prisma.notifications.size).toBe(1);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          AnalyticsTestLayer,
          RedisTestLayer,
          WebPushTestLayer,
          queueLayer,
          prisma.layer,
        ),
      ),
    );
  });

  it.effect("releases the claim when first-notification initialization fails", () => {
    const scheduledJobs: ScheduledDigestJob[] = [];
    const queueLayer = makeQueueLayer((jobs) =>
      Effect.sync(() => {
        scheduledJobs.push(...jobs);
        return [];
      }),
    );
    const prisma = makePrismaLayer();
    const scope = makeDigestScope("new-post-reply", "post-1");

    return Effect.gen(function* () {
      const result = yield* coordinateDigestEvent({
        ...makeCoordinatorOptions("member-1", "new-post-reply", "post-1", "reply-1"),
        createFirst: Effect.fail("first notification failed"),
      }).pipe(Effect.exit);

      expect(Exit.isFailure(result)).toBe(true);
      expect(
        yield* runRedisCommand((redis) => redis.exists(digestClaimKey(scope, "member-1"))),
      ).toBe(0);
      expect(scheduledJobs).toHaveLength(0);
      expect(prisma.notifications.size).toBe(0);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          AnalyticsTestLayer,
          RedisTestLayer,
          WebPushTestLayer,
          queueLayer,
          prisma.layer,
        ),
      ),
    );
  });

  it.effect("releases the claim when first-notification persistence fails", () => {
    const scheduledJobs: ScheduledDigestJob[] = [];
    const queueLayer = makeQueueLayer((jobs) =>
      Effect.sync(() => {
        scheduledJobs.push(...jobs);
        return [];
      }),
    );
    const prisma = makePrismaLayer({ failCreate: true });
    const options = makeCoordinatorOptions("member-1", "new-post-reply", "post-1", "reply-1");

    return Effect.gen(function* () {
      const result = yield* coordinateDigestEvent(options).pipe(Effect.exit);

      expect(Exit.isFailure(result)).toBe(true);
      expect(
        yield* runRedisCommand((redis) => redis.exists(digestClaimKey(options.scope, "member-1"))),
      ).toBe(0);
      expect(scheduledJobs).toHaveLength(0);
      expect(prisma.notifications.size).toBe(0);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          AnalyticsTestLayer,
          RedisTestLayer,
          WebPushTestLayer,
          queueLayer,
          prisma.layer,
        ),
      ),
    );
  });

  it.effect("keeps the first notification when scheduling fails and releases the claim", () => {
    let schedulingAttempts = 0;
    const queueLayer = makeQueueLayer(() => {
      schedulingAttempts += 1;
      if (schedulingAttempts === 1) {
        return Effect.fail(new AddBulkError({ originalError: Option.none() }));
      }
      return Effect.succeed([]);
    });
    const prisma = makePrismaLayer();
    const options = makeCoordinatorOptions("member-1", "new-post-reply", "post-1", "reply-1");

    return Effect.gen(function* () {
      const { publications, result: firstAttempt } = yield* observeRedisPublications({
        operation: coordinateDigestEvent(options),
      });

      expect(publications).toStrictEqual([
        expect.objectContaining({ channel: notificationKey("member-1") }),
      ]);
      expect(firstAttempt.membersStartingDigest).toEqual(["member-1"]);
      expect(
        yield* runRedisCommand((redis) => redis.exists(digestClaimKey(options.scope, "member-1"))),
      ).toBe(0);
      expect(prisma.notifications.size).toBe(1);

      const secondAttempt = yield* coordinateDigestEvent(options);
      expect(secondAttempt.membersStartingDigest).toEqual(["member-1"]);
      expect(schedulingAttempts).toBe(2);
      expect(prisma.notifications.size).toBe(2);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          AnalyticsTestLayer,
          RedisTestLayer,
          WebPushTestLayer,
          queueLayer,
          prisma.layer,
        ),
      ),
    );
  });

  it.effect("uses one canonical scope for notification, group, and recipient", () => {
    const scheduledJobs: ScheduledDigestJob[] = [];
    const queueLayer = makeQueueLayer((jobs) =>
      Effect.sync(() => {
        scheduledJobs.push(...jobs);
        return [];
      }),
    );
    const prisma = makePrismaLayer();

    return Effect.gen(function* () {
      yield* coordinateDigestEvent(
        makeCoordinatorOptions("member-1", "new-post-reply", "post-1", "reply-1"),
      );
      yield* coordinateDigestEvent(
        makeCoordinatorOptions("member-1", "new-post-reply", "post-2", "reply-2"),
      );
      yield* coordinateDigestEvent(
        makeCoordinatorOptions("member-1", "new-post-reply", "post-1", "reply-3"),
      );
      yield* coordinateDigestEvent(
        makeCoordinatorOptions("member-2", "new-post-reply", "post-1", "reply-4"),
      );
      yield* coordinateDigestEvent(
        makeCoordinatorOptions("member-1", "new-post-subreply", "post-1", "reply-5"),
      );

      const deduplicationIds = scheduledJobs.map(({ opts }) => opts.deduplication?.id);
      expect(scheduledJobs).toHaveLength(4);
      expect(new Set(deduplicationIds).size).toBe(4);
      expect(deduplicationIds).toContain(
        digestRecipientScopeId(makeDigestScope("new-post-reply", "post-1"), "member-1"),
      );
      expect(deduplicationIds).toContain(
        digestRecipientScopeId(makeDigestScope("new-post-subreply", "post-1"), "member-1"),
      );
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          AnalyticsTestLayer,
          RedisTestLayer,
          WebPushTestLayer,
          queueLayer,
          prisma.layer,
        ),
      ),
    );
  });
});
