import type { RedisClientService, WebPush } from "@reintersect/effect/services";
import type { NotificationEpisodeSchedule } from "./notificationEpisodeDelivery";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { AnalyticsTestLayer, RedisTestLayer, WebPushTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import {
  Clock,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Schema,
  TestClock,
} from "effect";
import { beforeEach, vi } from "vitest";
import { NotificationsOnWorker } from "#services/notificationsOnWorker";
import { createNotificationEpisode } from "./createNotificationEpisode";
import { advanceNotificationEpisodeWindows } from "./notificationEpisodeWindow";
import { sendNotificationAlerts } from "./util";
import { sendNewNotificationPushes } from "./webPush";

vi.mock("./util", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./util")>();
  return { ...actual, sendNotificationAlerts: vi.fn(actual.sendNotificationAlerts) };
});

vi.mock("./webPush", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./webPush")>();
  return { ...actual, sendNewNotificationPushes: vi.fn(actual.sendNewNotificationPushes) };
});

type ScheduledJob = Parameters<NotificationsOnWorker["addBulk"]>[0][number];
type Delivery = "digest" | "instant";

interface NotificationContentOptions {
  body: string;
  firstActivityId: string;
  throughActivityId: string;
}

interface MakeDefinitionOptions {
  holdDigest?: (throughActivityId: string) => Effect.Effect<void>;
  lateActivityDuringDigest?: boolean;
}

interface DigestHold {
  entered: Deferred.Deferred<void>;
  release: Deferred.Deferred<void>;
}

const DIGEST_SCHEDULE: NotificationEpisodeSchedule = {
  alertOnUpdate: false,
  initial: { maximumDuration: Duration.minutes(30), quietPeriod: Duration.minutes(10) },
  subsequent: { maximumDuration: Duration.minutes(30), quietPeriod: Duration.minutes(10) },
};

const INSTANT_SCHEDULE: NotificationEpisodeSchedule = {
  alertOnUpdate: true,
  initial: { maximumDuration: Duration.zero, quietPeriod: Duration.zero },
  subsequent: { maximumDuration: Duration.zero, quietPeriod: Duration.zero },
};

const notificationContent = ({
  body,
  firstActivityId,
  throughActivityId,
}: NotificationContentOptions) => ({
  subject: "Stream activity",
  body,
  tags: ["streams"],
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

const scheduleFor = (delivery: Delivery) =>
  delivery === "digest" ? DIGEST_SCHEDULE : INSTANT_SCHEDULE;

const makeDigestHold = Effect.all({
  entered: Deferred.make<void>(),
  release: Deferred.make<void>(),
});

const holdDigestsAt = (holds: ReadonlyMap<string, DigestHold>) => (throughActivityId: string) =>
  Option.match(Option.fromNullable(holds.get(throughActivityId)), {
    onNone: () => Effect.void,
    onSome: ({ entered, release }) =>
      Deferred.succeed(entered, undefined).pipe(Effect.zipRight(Deferred.await(release))),
  });

const makeDefinition = ({
  holdDigest = () => Effect.void,
  lateActivityDuringDigest = false,
}: MakeDefinitionOptions = {}) =>
  createNotificationEpisode({
    activity: () => Effect.succeed([]),
    id: "episode-digest-test",
    payload: Schema.Struct({
      delivery: Schema.Literal("digest", "instant"),
      eventAt: Schema.Number,
      eventId: Schema.String,
      groupId: Schema.String,
    }),
    membersToNotify: () => Effect.succeed([BRUNO_MEMBER_ID]),
    digest: ({ delivery }) => scheduleFor(delivery),
    createFirst: ({ eventId }) =>
      Effect.succeed(
        notificationContent({
          body: "First activity",
          firstActivityId: eventId,
          throughActivityId: eventId,
        }),
      ),
    createDigested: ({ current, payload, throughActivityId }) =>
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;

        yield* advanceNotificationEpisodeWindows({
          activity: { id: `${throughActivityId}-late`, occurredAt: now },
          episodes: [
            {
              memberId: BRUNO_MEMBER_ID,
              notificationId: current.id,
              ...scheduleFor(payload.delivery).subsequent,
            },
          ],
        }).pipe(Effect.when(() => lateActivityDuringDigest));
        yield* holdDigest(throughActivityId);

        return notificationContent({
          body: `Digest through ${throughActivityId}`,
          firstActivityId: current.firstActivityId,
          throughActivityId,
        });
      }),
    extractActivity: ({ eventAt, eventId }) => Effect.succeed({ id: eventId, occurredAt: eventAt }),
    extractGroupId: ({ groupId }) => Effect.succeed(groupId),
  });

type EpisodeDefinition = ReturnType<typeof makeDefinition>;
type EpisodePayload = Effect.Effect.Success<ReturnType<EpisodeDefinition["first"]["parsePayload"]>>;

const runFirst = (definition: EpisodeDefinition, payload: EpisodePayload) =>
  definition.first.run(payload, {}) as Effect.Effect<
    void,
    unknown,
    NotificationsOnWorker | PrismaService | RedisClientService | WebPush
  >;

const runDigestJob = (definition: EpisodeDefinition, job: ScheduledJob | undefined) =>
  Effect.gen(function* () {
    const scheduled = yield* Option.fromNullable(job);
    const payload = yield* definition.digested.parsePayload(scheduled.data.payload);

    yield* definition.digested.run(payload) as Effect.Effect<
      void,
      unknown,
      NotificationsOnWorker | PrismaService | RedisClientService | WebPush
    >;
  });

const deadlineOf = (job: ScheduledJob | undefined) =>
  (job?.data.payload as { deadlineAt: number } | undefined)?.deadlineAt;

const TestServices = (queueLayer: Layer.Layer<NotificationsOnWorker>) =>
  Layer.mergeAll(
    AnalyticsTestLayer,
    createAllDbsLayer({ seed: true }),
    RedisTestLayer,
    WebPushTestLayer,
    queueLayer,
  );

const activityFor = (delivery: Delivery, groupId: string) => ({
  first: { delivery, eventAt: 1000, eventId: "activity-1", groupId },
  second: { delivery, eventAt: 2000, eventId: "activity-2", groupId },
});

interface RunEpisodeOptions {
  activity: ReturnType<typeof activityFor>;
  digestAt: number;
  queue: ReturnType<typeof makeQueueLayer>;
}

describe("runNotificationEpisodeDigest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.effect(
    "updates the row without publishing or pushing when the schedule skips update alerts",
    () => {
      const definition = makeDefinition();
      const queue = makeQueueLayer();
      const { first, second } = activityFor("digest", "stream-1");

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(1000);
        yield* runFirst(definition, first);
        yield* TestClock.setTime(2000);
        yield* runFirst(definition, second);

        expect(queue.jobs.map(({ opts }) => opts.delay)).toEqual([600_000, 600_000]);
        expect(queue.jobs.map(deadlineOf)).toEqual([601_000, 602_000]);

        vi.clearAllMocks();
        yield* TestClock.setTime(602_000);
        yield* runDigestJob(definition, queue.jobs.at(-1));

        expect(
          yield* db.notification.findFirstOrThrow({
            where: { memberId: BRUNO_MEMBER_ID, notificationType: "episode-digest-test" },
          }),
        ).toEqual(
          expect.objectContaining({
            body: "Digest through activity-2",
            data: { firstActivityId: "activity-1", throughActivityId: "activity-2" },
          }),
        );
        expect(sendNotificationAlerts).not.toHaveBeenCalled();
        expect(sendNewNotificationPushes).not.toHaveBeenCalled();
      }).pipe(Effect.provide(TestServices(queue.layer)));
    },
    { timeout: 30_000 },
  );

  it.effect(
    "publishes the updated row without an Activity push when the schedule alerts on update",
    () => {
      const definition = makeDefinition();
      const queue = makeQueueLayer();
      const { first, second } = activityFor("instant", "stream-1");

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(1000);
        yield* runFirst(definition, first);
        yield* TestClock.setTime(2000);
        yield* runFirst(definition, second);

        expect(queue.jobs.map(({ opts }) => opts.delay)).toEqual([0]);
        expect(queue.jobs.map(deadlineOf)).toEqual([1000]);

        vi.clearAllMocks();
        yield* runDigestJob(definition, queue.jobs.at(-1));

        expect(
          (yield* db.notification.findFirstOrThrow({
            where: { memberId: BRUNO_MEMBER_ID, notificationType: "episode-digest-test" },
          })).body,
        ).toBe("Digest through activity-2");
        expect(sendNotificationAlerts).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({
            deliveries: [
              expect.objectContaining({
                memberId: BRUNO_MEMBER_ID,
                body: "Digest through activity-2",
              }),
            ],
          }),
        );
        expect(sendNewNotificationPushes).not.toHaveBeenCalled();
      }).pipe(Effect.provide(TestServices(queue.layer)));
    },
    { timeout: 30_000 },
  );

  it.live(
    "rebases a past-due digest that loses its row to an overlapping digest",
    () => {
      const queue = makeQueueLayer();
      const { first, second } = activityFor("digest", "stream-overlap");
      const third = { ...second, eventAt: 3000, eventId: "activity-3" };

      return Effect.gen(function* () {
        const db = yield* PrismaService;
        const olderHold = yield* makeDigestHold;
        const newerHold = yield* makeDigestHold;
        const definition = makeDefinition({
          holdDigest: holdDigestsAt(
            new Map([
              ["activity-2", olderHold],
              ["activity-3", newerHold],
            ]),
          ),
        });

        yield* runFirst(definition, first);
        yield* runFirst(definition, second);
        const olderDigest = yield* Effect.fork(runDigestJob(definition, queue.jobs.at(-1)));
        yield* Deferred.await(olderHold.entered);

        yield* runFirst(definition, third);
        const newerDigest = yield* Effect.fork(runDigestJob(definition, queue.jobs.at(-1)));
        yield* Deferred.await(newerHold.entered);

        yield* Deferred.succeed(olderHold.release, undefined);
        yield* Fiber.join(olderDigest);
        yield* Deferred.succeed(newerHold.release, undefined);

        expect(yield* Fiber.await(newerDigest)).toEqual(Exit.void);
        expect(
          (yield* db.notification.findFirstOrThrow({
            where: { memberId: BRUNO_MEMBER_ID, notificationType: "episode-digest-test" },
          })).data,
        ).toEqual({ firstActivityId: "activity-1", throughActivityId: "activity-3" });
      }).pipe(Effect.provide(TestServices(queue.layer)));
    },
    { timeout: 30_000 },
  );

  it.effect(
    "schedules the follow-up window from the digest payload's schedule",
    () => {
      const definition = makeDefinition({ lateActivityDuringDigest: true });
      const digestQueue = makeQueueLayer();
      const instantQueue = makeQueueLayer();
      const digest = activityFor("digest", "stream-digest");
      const instant = activityFor("instant", "stream-instant");

      const runEpisode = ({ activity, digestAt, queue }: RunEpisodeOptions) =>
        Effect.gen(function* () {
          yield* TestClock.setTime(1000);
          yield* runFirst(definition, activity.first);
          yield* TestClock.setTime(2000);
          yield* runFirst(definition, activity.second);
          yield* TestClock.setTime(digestAt);
          yield* runDigestJob(definition, queue.jobs.at(-1));
        }).pipe(Effect.provide(TestServices(queue.layer)));

      return Effect.gen(function* () {
        yield* runEpisode({ activity: digest, digestAt: 602_000, queue: digestQueue });
        yield* runEpisode({ activity: instant, digestAt: 2000, queue: instantQueue });

        expect(digestQueue.jobs.at(-1)?.opts.delay).toBe(600_000);
        expect(deadlineOf(digestQueue.jobs.at(-1))).toBe(1_202_000);
        expect(instantQueue.jobs.at(-1)?.opts.delay).toBe(0);
        expect(deadlineOf(instantQueue.jobs.at(-1))).toBe(2000);
      });
    },
    { timeout: 30_000 },
  );
});
