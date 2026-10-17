import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  seedAppStream,
} from "#__test__/index";
import { appStreamServerMutators } from "#mutations/server/appStream";

const austinCtx = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const capturedAppStreamEvents = (event: string) =>
  Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
    Effect.map((events) => events.filter((captured) => captured.event === event)),
  );

const dismissalJobs = Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
  Effect.map((jobs) => jobs.filter((job) => job.jobId === "queue-push-notification-dismissals")),
);

const seedStreamNotification = Effect.fn("test.seedStreamNotification")(function* (
  appStreamId: string,
) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.notification.create({
    data: {
      id,
      body: "App activity",
      data: {},
      memberId: FABIA_MEMBER_ID,
      notificationType: "app-stream-activity",
      readKeys: [NotificationKeys.appStream(appStreamId)],
      deleteKeys: [NotificationKeys.appStream(appStreamId)],
    },
  });

  return id;
});

describe("[zero.server] appStream admin settings", () => {
  it.effect(
    "captures one updated event per changed setting and none for unchanged values",
    Effect.fn(
      function* () {
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });

        yield* runMutator(appStreamServerMutators.update, {
          args: { id: streamId, name: "Release bot", avatarToolkitSlug: "github" },
          ctx: austinCtx,
        });
        yield* runMutator(appStreamServerMutators.update, {
          args: { id: streamId, name: "Release bot", avatarToolkitSlug: "github" },
          ctx: austinCtx,
        });
        yield* runMutator(appStreamServerMutators.setDelivery, {
          args: { id: streamId, delivery: "instant" },
          ctx: austinCtx,
        });
        yield* runMutator(appStreamServerMutators.setDelivery, {
          args: { id: streamId, delivery: "instant" },
          ctx: austinCtx,
        });

        const events = yield* capturedAppStreamEvents("app_stream_updated");

        expect(events.map(({ properties }) => properties)).toMatchObject([
          { stream_id: streamId, setting: "name", circle_id: ALL_HANDS_TEAM_ID },
          { stream_id: streamId, setting: "avatar" },
          { stream_id: streamId, setting: "delivery", delivery: "instant" },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures the revoke and clears its notifications only on the call that revoked the stream",
    Effect.fn(
      function* () {
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });

        yield* runMutator(appStreamServerMutators.revoke, {
          args: { id: streamId },
          ctx: austinCtx,
        });
        yield* runMutator(appStreamServerMutators.revoke, {
          args: { id: streamId },
          ctx: austinCtx,
        });

        const events = yield* capturedAppStreamEvents("app_stream_revoked");
        const cleanups = yield* Effect.flatMap(
          BackgroundJobsTest,
          (jobs) => jobs.getScheduledJobs,
        ).pipe(Effect.map((jobs) => jobs.filter((job) => job.jobId === "remove-notifications")));

        expect(events.map(({ properties }) => properties)).toMatchObject([
          { stream_id: streamId, circle_id: ALL_HANDS_TEAM_ID },
        ]);
        expect(cleanups).toEqual([
          expect.objectContaining({
            payload: { deleteKey: NotificationKeys.appStream(streamId) },
            idempotencyKey: streamId,
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
  it.effect(
    "captures one avatar change when an uploaded avatar is cleared",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });

        yield* db.appStream.update({
          where: { id: streamId },
          data: { avatarKey: "app-streams/avatar.png" },
        });
        yield* runMutator(appStreamServerMutators.update, {
          args: { id: streamId, clearAvatarKey: true, avatarToolkitSlug: "github" },
          ctx: austinCtx,
        });
        yield* runMutator(appStreamServerMutators.update, {
          args: { id: streamId, clearAvatarKey: true },
          ctx: austinCtx,
        });

        const stream = yield* db.appStream.findUniqueOrThrow({ where: { id: streamId } });
        const events = yield* capturedAppStreamEvents("app_stream_updated");

        expect(stream.avatarKey).toBeNull();
        expect(events.map(({ properties }) => properties)).toMatchObject([
          { stream_id: streamId, setting: "avatar" },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] appStream subscriptions", () => {
  it.effect(
    "captures real subscription changes and dismisses only deleted notifications",
    Effect.fn(
      function* () {
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const notificationId = yield* seedStreamNotification(streamId);

        yield* runMutator(appStreamServerMutators.subscribe, {
          args: { appStreamId: streamId, id: createId() },
          ctx: fabiaCtx,
        });
        yield* runMutator(appStreamServerMutators.unsubscribe, {
          args: { appStreamId: streamId, id: createId() },
          ctx: fabiaCtx,
        });
        yield* runMutator(appStreamServerMutators.unsubscribe, {
          args: { appStreamId: streamId, id: createId() },
          ctx: fabiaCtx,
        });
        yield* runMutator(appStreamServerMutators.subscribe, {
          args: { appStreamId: streamId, id: createId() },
          ctx: fabiaCtx,
        });

        const events = yield* capturedAppStreamEvents("app_stream_subscription_changed");

        expect(events.map(({ properties }) => properties)).toMatchObject([
          { stream_id: streamId, subscribed: false, circle_id: ALL_HANDS_TEAM_ID },
          { stream_id: streamId, subscribed: true },
        ]);
        expect(yield* dismissalJobs).toMatchObject([
          { payload: { ids: [notificationId], userId: FABIA_USER_ID } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "markSeen dismisses the notifications it read and captures nothing",
    Effect.fn(
      function* () {
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const notificationId = yield* seedStreamNotification(streamId);
        const markSeen = runMutator(appStreamServerMutators.markSeen, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            streams: [{ appStreamId: streamId, id: createId() }],
            throughActivityAt: Date.now(),
          },
          ctx: fabiaCtx,
        });

        yield* markSeen;
        yield* markSeen;

        const posthog = yield* PosthogTest;
        const events = yield* posthog.getCapturedEvents;

        expect(yield* dismissalJobs).toMatchObject([
          { payload: { ids: [notificationId], userId: FABIA_USER_ID } },
        ]);
        expect(events.filter(({ event }) => event.startsWith("app_stream"))).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
