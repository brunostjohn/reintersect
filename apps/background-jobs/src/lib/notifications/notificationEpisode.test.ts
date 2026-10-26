import type { ActivitySignal } from "@reintersect/effect/schema";
import type { RedisClientService, WebPush } from "@reintersect/effect/services";
import type { JSONContent } from "@tiptap/core";
import type { CreatedNotificationEpisodeWindow, CreatedNotificationRow } from "./types";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  AnalyticsTestLayer,
  observeRedisPublications,
  RedisTestLayer,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Exit, Layer, Option, Ref, Schema, TestClock } from "effect";
import { parse } from "superjson";
import { contextOfFacts } from "#activity/signals/conversation";
import { NotificationsOnWorker } from "#services/notificationsOnWorker";
import { EMPTY_ACTIVITY_FACTS } from "./activityFields";
import { createNotificationEpisode } from "./createNotificationEpisode";
import { decodeNotificationEpisode } from "./notificationEpisode";
import { updateNotificationEpisode } from "./notificationEpisodePersistence";
import {
  advanceNotificationEpisodeWindows,
  completeNotificationEpisodeWindow,
  readNotificationEpisodeWindow,
} from "./notificationEpisodeWindow";

type ScheduledJob = Parameters<NotificationsOnWorker["addBulk"]>[0][number];

interface NotificationContentOptions {
  body: string;
  firstActivityId: string;
  throughActivityId: string;
}

interface EpisodeFollowUpCall {
  notificationIds: ReadonlyArray<string>;
  window: CreatedNotificationEpisodeWindow;
}

interface MakeDefinitionOptions {
  activityCircleId?: string;
  onAfterCreate?: (
    rows: ReadonlyArray<CreatedNotificationRow>,
    payload: unknown,
    window: CreatedNotificationEpisodeWindow,
  ) => Effect.Effect<void, string>;
  onCreateFirst?: (eventId: string) => Effect.Effect<void>;
  selectAlertMembers?: (memberIds: string[]) => Effect.Effect<string[], string>;
  selectCreationMembers?: (memberIds: string[]) => Effect.Effect<string[]>;
}

const STALE_RICH_BODY: JSONContent = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Stale digest" }] }],
};

const notificationContent = ({
  body,
  firstActivityId,
  throughActivityId,
}: NotificationContentOptions) => ({
  subject: "Post activity",
  body,
  tags: ["posts"],
  deleteKeys: [],
  readKeys: [],
  data: { firstActivityId, throughActivityId },
});

const makeQueueLayer = () => {
  const jobs: ScheduledJob[] = [];
  const deduplicationIds = new Set<string>();
  const layer = Layer.succeed(NotificationsOnWorker, {
    _tag: "@reintersect/worker/notificationsOnWorker",
    addBulk: (scheduledJobs) =>
      Effect.sync(() => {
        for (const job of scheduledJobs) {
          const deduplicationId = job.opts.deduplication?.id;
          if (deduplicationId && deduplicationIds.has(deduplicationId)) continue;
          if (deduplicationId) deduplicationIds.add(deduplicationId);
          jobs.push(job);
        }
        return [];
      }),
  });

  return { jobs, layer };
};

const circleNotice = (circleId: string, eventAt: number): ActivitySignal => ({
  kind: "new-circle-post",
  organizationId: REINTERSECT_ORG_ID,
  context: contextOfFacts({ ...EMPTY_ACTIVITY_FACTS, circleId: Option.some(circleId) }),
  subject: { kind: "conversation", id: `post-${circleId}` },
  occurrenceKey: `circleMember:${circleId}:${eventAt}`,
  actorId: null,
  occurredAt: eventAt,
  watchingMemberIds: [],
  audience: [
    {
      memberId: BRUNO_MEMBER_ID,
      reason: "followingCircle",
      tier: "worthKnowing",
      verb: null,
      target: null,
      readAt: null,
    },
  ],
});

const makeDefinition = ({
  activityCircleId,
  onAfterCreate,
  onCreateFirst = () => Effect.void,
  selectAlertMembers,
  selectCreationMembers,
}: MakeDefinitionOptions = {}) =>
  createNotificationEpisode({
    ...(onAfterCreate ? { afterCreate: onAfterCreate } : {}),
    ...(activityCircleId === undefined
      ? {}
      : {
          activity: ({ payload }: { payload: { eventAt: number } }) =>
            Effect.succeed([circleNotice(activityCircleId, payload.eventAt)]),
        }),
    id: "episode-test",
    payload: Schema.Struct({
      eventAt: Schema.Number,
      eventId: Schema.String,
      excludedMemberIds: Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] }),
      groupId: Schema.String,
    }),
    membersToNotify: () => Effect.succeed([BRUNO_MEMBER_ID]),
    membersToCreate: (memberIds, { excludedMemberIds }) =>
      selectCreationMembers
        ? selectCreationMembers(memberIds)
        : Effect.succeed(excludedMemberIds.includes(BRUNO_MEMBER_ID) ? [] : memberIds),
    ...(selectAlertMembers ? { filterAlertRecipients: selectAlertMembers } : {}),
    digest: () => ({
      alertOnUpdate: true,
      initial: {
        maximumDuration: Duration.minutes(5),
        quietPeriod: Duration.seconds(90),
      },
      subsequent: {
        maximumDuration: Duration.minutes(5),
        quietPeriod: Duration.minutes(5),
      },
    }),
    createFirst: ({ eventId }) =>
      onCreateFirst(eventId).pipe(
        Effect.as(
          notificationContent({
            body: "First activity",
            firstActivityId: eventId,
            throughActivityId: eventId,
          }),
        ),
      ),
    createDigested: ({ current, throughActivityId }) =>
      Effect.succeed(
        notificationContent({
          body: `Digest through ${throughActivityId}`,
          firstActivityId: current.firstActivityId,
          throughActivityId,
        }),
      ),
    extractActivity: ({ eventAt, eventId }) => Effect.succeed({ id: eventId, occurredAt: eventAt }),
    extractGroupId: ({ groupId }) => Effect.succeed(groupId),
  });

type EpisodeDefinition = ReturnType<typeof makeDefinition>;
type EpisodePayload = Effect.Effect.Success<ReturnType<EpisodeDefinition["first"]["parsePayload"]>>;
type DigestPayload = Effect.Effect.Success<
  ReturnType<EpisodeDefinition["digested"]["parsePayload"]>
>;

const runFirst = (definition: EpisodeDefinition, payload: EpisodePayload) =>
  definition.first.run(payload, {}) as Effect.Effect<
    void,
    unknown,
    NotificationsOnWorker | PrismaService | RedisClientService | WebPush
  >;

const runDigest = (definition: EpisodeDefinition, payload: DigestPayload) =>
  definition.digested.run(payload) as Effect.Effect<
    void,
    unknown,
    PrismaService | RedisClientService | WebPush
  >;

const parseDigestJob = (definition: EpisodeDefinition, job: ScheduledJob) =>
  definition.digested.parsePayload(job.data.payload);

const TestServices = (queueLayer: Layer.Layer<NotificationsOnWorker>) =>
  Layer.mergeAll(
    AnalyticsTestLayer,
    createAllDbsLayer({ seed: true }),
    RedisTestLayer,
    WebPushTestLayer,
    queueLayer,
  );

describe("notification episodes", () => {
  it.effect(
    "records the episode's Activity in the transaction that opens it",
    () => {
      const queue = makeQueueLayer();

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        const failed = yield* runFirst(makeDefinition({ activityCircleId: "missing-circle" }), {
          eventAt: 1000,
          eventId: "activity-1",
          excludedMemberIds: [],
          groupId: "post-1",
        }).pipe(Effect.exit);

        expect(Exit.isFailure(failed)).toBe(true);
        expect(yield* db.notification.count({ where: { notificationType: "episode-test" } })).toBe(
          0,
        );
        expect(yield* db.activityItem.count({ where: { memberId: BRUNO_MEMBER_ID } })).toBe(0);

        yield* runFirst(makeDefinition({ activityCircleId: ALL_HANDS_TEAM_ID }), {
          eventAt: 2000,
          eventId: "activity-2",
          excludedMemberIds: [],
          groupId: "post-1",
        });

        expect(yield* db.notification.count({ where: { notificationType: "episode-test" } })).toBe(
          1,
        );
        expect(
          yield* db.activityItem.count({
            where: {
              memberId: BRUNO_MEMBER_ID,
              subjectKey: `conversation:post-${ALL_HANDS_TEAM_ID}`,
            },
          }),
        ).toBe(1);
      }).pipe(Effect.provide(TestServices(queue.layer)));
    },
    { timeout: 30_000 },
  );

  it.effect(
    "lets excluded activity advance an open episode without creating one",
    () => {
      const definition = makeDefinition();
      const queue = makeQueueLayer();

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* runFirst(definition, {
          eventAt: 1000,
          eventId: "activity-1",
          excludedMemberIds: [BRUNO_MEMBER_ID],
          groupId: "post-1",
        });
        expect(
          yield* db.notification.count({
            where: { memberId: BRUNO_MEMBER_ID, notificationType: "episode-test" },
          }),
        ).toBe(0);
        expect(queue.jobs).toHaveLength(0);

        yield* runFirst(definition, {
          eventAt: 2000,
          eventId: "activity-2",
          excludedMemberIds: [],
          groupId: "post-1",
        });
        const episode = yield* db.notification.findFirstOrThrow({
          where: { memberId: BRUNO_MEMBER_ID, notificationType: "episode-test" },
        });

        yield* runFirst(definition, {
          eventAt: 1000,
          eventId: "activity-1",
          excludedMemberIds: [BRUNO_MEMBER_ID],
          groupId: "post-1",
        });
        expect(queue.jobs).toHaveLength(1);
        expect(yield* db.notification.findUniqueOrThrow({ where: { id: episode.id } })).toEqual(
          expect.objectContaining({
            body: "First activity",
            data: { firstActivityId: "activity-2", throughActivityId: "activity-2" },
          }),
        );

        yield* runFirst(definition, {
          eventAt: 3000,
          eventId: "activity-3",
          excludedMemberIds: [BRUNO_MEMBER_ID],
          groupId: "post-1",
        });
        expect(queue.jobs).toHaveLength(2);
        expect(yield* db.notification.findUniqueOrThrow({ where: { id: episode.id } })).toEqual(
          expect.objectContaining({
            body: "First activity",
            data: { firstActivityId: "activity-2", throughActivityId: "activity-2" },
          }),
        );
        expect(yield* readNotificationEpisodeWindow(episode.id)).toEqual(
          Option.some({
            deadlineAt: 93_000,
            lastActivityAt: 3000,
            notificationId: episode.id,
            startedAt: 2000,
            throughActivityId: "activity-3",
          }),
        );
      }).pipe(Effect.provide(TestServices(queue.layer)));
    },
    { timeout: 30_000 },
  );

  it.effect(
    "renders first content only for creation or lower-activity reconciliation",
    () => {
      const queue = makeQueueLayer();

      return Effect.gen(function* () {
        const renderedActivityIds = yield* Ref.make<string[]>([]);
        const definition = makeDefinition({
          onCreateFirst: (eventId) => Ref.update(renderedActivityIds, Array.append(eventId)),
        });

        yield* runFirst(definition, {
          eventAt: 1000,
          eventId: "activity-1",
          excludedMemberIds: [],
          groupId: "post-1",
        });
        yield* runFirst(definition, {
          eventAt: 2000,
          eventId: "activity-2",
          excludedMemberIds: [],
          groupId: "post-1",
        });

        expect(yield* Ref.get(renderedActivityIds)).toEqual(["activity-1"]);

        yield* runFirst(definition, {
          eventAt: 0,
          eventId: "activity-0",
          excludedMemberIds: [],
          groupId: "post-1",
        });

        expect(yield* Ref.get(renderedActivityIds)).toEqual(["activity-1", "activity-0"]);
      }).pipe(Effect.provide(TestServices(queue.layer)));
    },
    { timeout: 30_000 },
  );

  it.effect(
    "keeps the durable episode when initial alert preparation fails",
    () => {
      const queue = makeQueueLayer();
      const definition = makeDefinition({
        selectAlertMembers: () => Effect.fail("alert preparation failed"),
      });

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* runFirst(definition, {
          eventAt: 1000,
          eventId: "activity-1",
          excludedMemberIds: [],
          groupId: "post-1",
        });

        expect(
          yield* db.notification.count({
            where: { memberId: BRUNO_MEMBER_ID, notificationType: "episode-test" },
          }),
        ).toBe(1);
        expect(queue.jobs).toHaveLength(1);
      }).pipe(Effect.provide(TestServices(queue.layer)));
    },
    { timeout: 30_000 },
  );

  it.effect(
    "hands the committed row to the follow-up when it opens and after it digests",
    () => {
      const queue = makeQueueLayer();

      return Effect.gen(function* () {
        const db = yield* PrismaService;
        const followUps = yield* Ref.make<ReadonlyArray<EpisodeFollowUpCall>>([]);

        const definition = makeDefinition({
          onAfterCreate: (rows, _payload, window) =>
            Ref.update(
              followUps,
              Array.append({
                notificationIds: rows.map(({ id }) => id),
                window,
              }),
            ),
        });

        yield* TestClock.setTime(1000);
        yield* runFirst(definition, {
          eventAt: 1000,
          eventId: "activity-1",
          excludedMemberIds: [],
          groupId: "post-1",
        });

        const episode = yield* db.notification.findFirstOrThrow({
          where: { memberId: BRUNO_MEMBER_ID, notificationType: "episode-test" },
        });

        yield* TestClock.setTime(61_000);
        yield* runFirst(definition, {
          eventAt: 61_000,
          eventId: "activity-2",
          excludedMemberIds: [],
          groupId: "post-1",
        });

        const digestJob = yield* Option.fromNullable(queue.jobs[1]);
        yield* TestClock.setTime(151_000);
        yield* runDigest(definition, yield* parseDigestJob(definition, digestJob));

        expect(yield* Ref.get(followUps)).toEqual([
          {
            notificationIds: [episode.id],
            window: {
              firstActivityId: "activity-1",
              groupId: "post-1",
              throughActivityId: "activity-1",
            },
          },
          {
            notificationIds: [episode.id],
            window: {
              firstActivityId: "activity-1",
              groupId: "post-1",
              throughActivityId: "activity-2",
            },
          },
        ]);
      }).pipe(Effect.provide(TestServices(queue.layer)));
    },
    { timeout: 30_000 },
  );

  it.effect(
    "keeps the episode and its alert when the follow-up fails",
    () => {
      const queue = makeQueueLayer();
      const definition = makeDefinition({
        onAfterCreate: () => Effect.fail("follow-up failed"),
      });

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* runFirst(definition, {
          eventAt: 1000,
          eventId: "activity-1",
          excludedMemberIds: [],
          groupId: "post-1",
        });

        expect(
          yield* db.notification.count({
            where: { memberId: BRUNO_MEMBER_ID, notificationType: "episode-test" },
          }),
        ).toBe(1);
        expect(queue.jobs).toHaveLength(1);
      }).pipe(Effect.provide(TestServices(queue.layer)));
    },
    { timeout: 30_000 },
  );

  it.effect(
    "revalidates creation eligibility inside the insertion transaction",
    () => {
      const queue = makeQueueLayer();

      return Effect.gen(function* () {
        const db = yield* PrismaService;
        const admissionChecks = yield* Ref.make(0);

        const definition = makeDefinition({
          selectCreationMembers: (memberIds) =>
            Ref.updateAndGet(admissionChecks, (count) => count + 1).pipe(
              Effect.map((count) => (count === 1 ? memberIds : [])),
            ),
        });

        yield* runFirst(definition, {
          eventAt: 1000,
          eventId: "activity-1",
          excludedMemberIds: [],
          groupId: "post-1",
        });

        expect(yield* Ref.get(admissionChecks)).toBe(2);
        expect(
          yield* db.notification.count({
            where: { memberId: BRUNO_MEMBER_ID, notificationType: "episode-test" },
          }),
        ).toBe(0);
        expect(queue.jobs).toHaveLength(0);
      }).pipe(Effect.provide(TestServices(queue.layer)));
    },
    { timeout: 30_000 },
  );

  it.live(
    "reconciles a lower activity that reaches an episode after a higher activity",
    () => {
      const definition = makeDefinition();
      const queue = makeQueueLayer();

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* runFirst(definition, {
          eventAt: 3000,
          eventId: "activity-3",
          excludedMemberIds: [],
          groupId: "post-1",
        });
        yield* Effect.all(
          [
            runFirst(definition, {
              eventAt: 2000,
              eventId: "activity-2",
              excludedMemberIds: [],
              groupId: "post-1",
            }),
            runFirst(definition, {
              eventAt: 1000,
              eventId: "activity-1",
              excludedMemberIds: [],
              groupId: "post-1",
            }),
          ],
          { concurrency: "unbounded", discard: true },
        );

        const episode = yield* db.notification.findFirstOrThrow({
          where: { memberId: BRUNO_MEMBER_ID, notificationType: "episode-test" },
        });
        expect(episode.data).toEqual({
          firstActivityId: "activity-1",
          throughActivityId: "activity-1",
        });
        expect(yield* readNotificationEpisodeWindow(episode.id)).toEqual(
          Option.some({
            deadlineAt: 93_000,
            lastActivityAt: 3000,
            notificationId: episode.id,
            startedAt: 3000,
            throughActivityId: "activity-3",
          }),
        );

        const digestJob = yield* Option.fromNullable(queue.jobs[0]);
        yield* runDigest(definition, yield* parseDigestJob(definition, digestJob));
        expect(yield* db.notification.findUniqueOrThrow({ where: { id: episode.id } })).toEqual(
          expect.objectContaining({
            data: { firstActivityId: "activity-1", throughActivityId: "activity-3" },
          }),
        );
      }).pipe(Effect.provide(TestServices(queue.layer)));
    },
    { timeout: 30_000 },
  );

  it.effect("starts another digest window only for activity arriving during a digest", () =>
    Effect.gen(function* () {
      const episode = { memberId: BRUNO_MEMBER_ID, notificationId: "notification-1" };
      const duration = {
        maximumDuration: Duration.minutes(5),
        quietPeriod: Duration.seconds(90),
      };
      const activities = [0, 60_000, 120_000, 180_000, 240_000].map((occurredAt, index) => ({
        id: `activity-${index + 1}`,
        occurredAt,
      }));

      yield* Effect.forEach(activities, (activity) =>
        advanceNotificationEpisodeWindows({
          activity,
          episodes: [{ ...episode, ...duration }],
        }),
      );

      const storedWindow = yield* readNotificationEpisodeWindow(episode.notificationId);
      const digestingWindow = yield* storedWindow;
      expect(digestingWindow).toEqual({
        deadlineAt: 300_000,
        lastActivityAt: 240_000,
        notificationId: "notification-1",
        startedAt: 0,
        throughActivityId: "activity-5",
      });

      yield* advanceNotificationEpisodeWindows({
        activity: { id: "activity-6", occurredAt: 301_000 },
        episodes: [{ ...episode, ...duration }],
      });
      const nextWindow = yield* completeNotificationEpisodeWindow({
        ...duration,
        window: digestingWindow,
      });
      const pending = yield* nextWindow;

      expect(pending).toEqual({
        deadlineAt: 391_000,
        lastActivityAt: 301_000,
        notificationId: "notification-1",
        startedAt: 301_000,
        throughActivityId: "activity-6",
      });

      expect(yield* completeNotificationEpisodeWindow({ ...duration, window: pending })).toEqual(
        Option.none(),
      );
      expect(yield* readNotificationEpisodeWindow(episode.notificationId)).toEqual(Option.none());
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect(
    "keeps joined activity in Redis until the quiet deadline renders one row update",
    () => {
      const definition = makeDefinition();
      const queue = makeQueueLayer();
      const first = {
        eventAt: 1000,
        eventId: "activity-1",
        excludedMemberIds: [],
        groupId: "post-1",
      };
      const second = {
        eventAt: 61_000,
        eventId: "activity-2",
        excludedMemberIds: [],
        groupId: "post-1",
      };

      return Effect.gen(function* () {
        const db = yield* PrismaService;
        yield* TestClock.setTime(1000);

        const { publications } = yield* observeRedisPublications({
          operation: Effect.all([runFirst(definition, first), runFirst(definition, first)], {
            concurrency: "unbounded",
            discard: true,
          }),
        });

        expect(publications).toHaveLength(1);
        expect(parse(publications[0]?.message ?? "")).not.toHaveProperty("activeEpisodeGroupId");
        expect(queue.jobs).toHaveLength(1);
        expect(queue.jobs[0]?.opts.delay).toBe(90_000);

        const episode = yield* db.notification.findFirstOrThrow({
          where: { memberId: BRUNO_MEMBER_ID, notificationType: "episode-test" },
        });

        yield* TestClock.setTime(61_000);
        const joinedPublications = yield* observeRedisPublications({
          operation: runFirst(definition, second),
        });

        expect(joinedPublications.publications).toHaveLength(0);
        expect(queue.jobs).toHaveLength(2);
        expect(queue.jobs[1]?.opts.delay).toBe(90_000);
        expect(yield* db.notification.findUniqueOrThrow({ where: { id: episode.id } })).toEqual(
          expect.objectContaining({
            body: "First activity",
            data: { firstActivityId: "activity-1", throughActivityId: "activity-1" },
          }),
        );

        const earlyJob = yield* Option.fromNullable(queue.jobs[0]);
        yield* TestClock.setTime(91_000);
        yield* runDigest(definition, yield* parseDigestJob(definition, earlyJob));
        expect((yield* db.notification.findUniqueOrThrow({ where: { id: episode.id } })).body).toBe(
          "First activity",
        );

        const currentJob = yield* Option.fromNullable(queue.jobs[1]);
        yield* TestClock.setTime(151_000);
        yield* runDigest(definition, yield* parseDigestJob(definition, currentJob));
        expect(yield* db.notification.findUniqueOrThrow({ where: { id: episode.id } })).toEqual(
          expect.objectContaining({
            body: "Digest through activity-2",
            data: { firstActivityId: "activity-1", throughActivityId: "activity-2" },
          }),
        );

        yield* TestClock.setTime(200_000);
        yield* runFirst(definition, {
          eventAt: 200_000,
          eventId: "activity-3",
          excludedMemberIds: [],
          groupId: "post-1",
        });
        const subsequentJob = yield* Option.fromNullable(queue.jobs[2]);
        expect(subsequentJob.opts.delay).toBe(300_000);
        expect((subsequentJob.data.payload as { deadlineAt: number }).deadlineAt).toBe(500_000);
      }).pipe(Effect.provide(TestServices(queue.layer)));
    },
    { timeout: 30_000 },
  );

  it.effect(
    "caps the moving quiet deadline at five minutes",
    () => {
      const definition = makeDefinition();
      const queue = makeQueueLayer();
      const activities = [0, 60_000, 120_000, 180_000, 240_000].map((eventAt, index) => ({
        eventAt,
        eventId: `activity-${index + 1}`,
        excludedMemberIds: [],
        groupId: "post-1",
      }));

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* Effect.forEach(activities, (activity) =>
          TestClock.setTime(activity.eventAt).pipe(Effect.zipRight(runFirst(definition, activity))),
        );

        expect(queue.jobs).toHaveLength(5);
        expect(
          queue.jobs.map(({ data }) => (data.payload as { deadlineAt: number }).deadlineAt),
        ).toEqual([90_000, 150_000, 210_000, 270_000, 300_000]);

        const episode = yield* db.notification.findFirstOrThrow({
          where: { memberId: BRUNO_MEMBER_ID, notificationType: "episode-test" },
        });
        expect(episode.data).toEqual({
          firstActivityId: "activity-1",
          throughActivityId: "activity-1",
        });

        const cappedJob = yield* Option.fromNullable(queue.jobs[4]);
        yield* TestClock.setTime(300_000);
        yield* runDigest(definition, yield* parseDigestJob(definition, cappedJob));
        expect(yield* db.notification.findUniqueOrThrow({ where: { id: episode.id } })).toEqual(
          expect.objectContaining({
            body: "Digest through activity-5",
            data: { firstActivityId: "activity-1", throughActivityId: "activity-5" },
          }),
        );
      }).pipe(Effect.provide(TestServices(queue.layer)));
    },
    { timeout: 30_000 },
  );

  it.effect(
    "turns a stale digest into a no-op after read closure and opens a new row later",
    () => {
      const definition = makeDefinition();
      const queue = makeQueueLayer();
      const first = {
        eventAt: 1000,
        eventId: "activity-1",
        excludedMemberIds: [],
        groupId: "post-1",
      };
      const second = {
        eventAt: 61_000,
        eventId: "activity-2",
        excludedMemberIds: [],
        groupId: "post-1",
      };
      const third = {
        eventAt: 160_000,
        eventId: "activity-3",
        excludedMemberIds: [],
        groupId: "post-1",
      };

      return Effect.gen(function* () {
        const db = yield* PrismaService;
        yield* TestClock.setTime(1000);
        yield* runFirst(definition, first);
        yield* TestClock.setTime(61_000);
        yield* runFirst(definition, second);

        const closedEpisode = yield* db.notification.findFirstOrThrow({
          where: { memberId: BRUNO_MEMBER_ID, notificationType: "episode-test" },
        });
        yield* db.notification.update({
          where: { id: closedEpisode.id },
          data: { activeEpisodeGroupId: null, isRead: true },
        });

        yield* TestClock.setTime(62_000);
        yield* runFirst(definition, second);
        expect(
          yield* db.notification.count({
            where: { memberId: BRUNO_MEMBER_ID, notificationType: "episode-test" },
          }),
        ).toBe(1);
        expect(queue.jobs).toHaveLength(2);

        const staleJob = yield* Option.fromNullable(queue.jobs[1]);
        yield* TestClock.setTime(151_000);
        yield* runDigest(definition, yield* parseDigestJob(definition, staleJob));
        expect(
          (yield* db.notification.findUniqueOrThrow({ where: { id: closedEpisode.id } })).body,
        ).toBe("First activity");

        yield* TestClock.setTime(160_000);
        yield* runFirst(definition, third);
        expect(
          yield* db.notification.count({
            where: { memberId: BRUNO_MEMBER_ID, notificationType: "episode-test" },
          }),
        ).toBe(2);
        const openEpisode = yield* db.notification.findFirstOrThrow({
          where: {
            activeEpisodeGroupId: "post-1",
            memberId: BRUNO_MEMBER_ID,
            notificationType: "episode-test",
          },
        });
        expect(openEpisode).toEqual(
          expect.objectContaining({
            body: "First activity",
            data: { firstActivityId: "activity-3", throughActivityId: "activity-3" },
          }),
        );

        yield* TestClock.setTime(161_000);
        yield* runFirst(definition, second);
        expect(queue.jobs).toHaveLength(3);
        expect(yield* db.notification.findUniqueOrThrow({ where: { id: openEpisode.id } })).toEqual(
          expect.objectContaining({
            body: "First activity",
            data: { firstActivityId: "activity-3", throughActivityId: "activity-3" },
          }),
        );
      }).pipe(Effect.provide(TestServices(queue.layer)));
    },
    { timeout: 30_000 },
  );

  it.effect(
    "clears a stale rich body when a digest update carries none",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const row = yield* db.notification.create({
          data: {
            ...notificationContent({
              body: "First activity",
              firstActivityId: "activity-1",
              throughActivityId: "activity-1",
            }),
            activeEpisodeGroupId: "post-rich",
            memberId: BRUNO_MEMBER_ID,
            notificationType: "episode-test",
            richBody: STALE_RICH_BODY,
          },
        });
        const episode = yield* decodeNotificationEpisode(row);
        const updated = yield* updateNotificationEpisode({
          episode,
          notification: notificationContent({
            body: "Digest through activity-2",
            firstActivityId: "activity-1",
            throughActivityId: "activity-2",
          }),
        });

        expect(Option.map(updated, ({ body, richBody }) => ({ body, richBody }))).toEqual(
          Option.some({ body: "Digest through activity-2", richBody: null }),
        );
        expect(
          yield* db.notification.findUniqueOrThrow({
            where: { id: row.id },
            select: { richBody: true },
          }),
        ).toEqual({ richBody: null });
      }).pipe(Effect.provide(TestServices(makeQueueLayer().layer))),
    { timeout: 30_000 },
  );
});
