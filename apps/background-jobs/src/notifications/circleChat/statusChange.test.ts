import type { LoopDigestFlushRequest } from "#notifications/circleChat/types";
import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { BRUNO_CTX } from "@reintersect/zero/test";
import { Array, Effect, Layer, Ref, TestClock } from "effect";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { CircleChatNotificationScheduling } from "#notifications/circleChat/scheduling";
import { notifyConversationStatusChange } from "#notifications/circleChat/statusChange";
import {
  CHAT_TEAM_ID,
  ChatNotificationsOff,
  ChatNotificationsTestLayer,
  changePhase,
  fileIntoNewConversation,
  mentionDocument,
  sendChat,
} from "#notifications/circleChat/testFixtures";
import { WAITING_ON_YOU_NOTIFICATION } from "#notifications/circleChat/waitingOnYou";
import { NotificationsTest } from "#testFixtures/notifications";

const makeFlushes = Ref.make<ReadonlyArray<LoopDigestFlushRequest>>([]);

const schedulingLayer = (flushes: Ref.Ref<ReadonlyArray<LoopDigestFlushRequest>>) =>
  Layer.succeed(CircleChatNotificationScheduling, {
    statusChanged: () => Effect.void,
    flushLoopDigest: (request) => Ref.update(flushes, Array.append(request)),
  });

const waitingOnFabia = Effect.gen(function* () {
  yield* TestClock.setTime(Date.now());

  const question = yield* sendChat({
    ctx: BRUNO_CTX,
    content: mentionDocument(FABIA_MEMBER_ID, " can you confirm the annual discount?"),
  });
  const postId = yield* fileIntoNewConversation([question]);
  const changeId = yield* changePhase({
    postId,
    phase: "waiting",
    waitingOnMemberIds: [FABIA_MEMBER_ID],
    whyMessageId: question,
  });

  return { question, postId, changeId };
});

const scheduledWaiting = Effect.gen(function* () {
  const notifications = yield* NotificationsTest;

  const scheduled = yield* notifications.getScheduledNotifications;

  return Array.filter(scheduled, ({ id }) => id === WAITING_ON_YOU_NOTIFICATION);
});

const storeNotification = Effect.fn("test.storeNotification")(function* (
  notificationType: string,
  postId: string,
) {
  const db = yield* PrismaService;

  return yield* db.notification.create({
    data: {
      memberId: FABIA_MEMBER_ID,
      subject: "Seeded",
      body: "Seeded",
      tags: [],
      deleteKeys: [NotificationKeys.team(CHAT_TEAM_ID), NotificationKeys.post(postId)],
      readKeys: [NotificationKeys.post(postId)],
      data: {},
      notificationType,
    },
    select: { id: true },
  });
});

describe("notifyConversationStatusChange", () => {
  it.effect(
    "tells the person a conversation starts waiting on, keyed by conversation, person and evidence",
    () =>
      Effect.gen(function* () {
        const flushes = yield* makeFlushes;

        const { question, postId, changeId } = yield* waitingOnFabia;

        yield* notifyConversationStatusChange({ teamId: CHAT_TEAM_ID, postId, changeId }).pipe(
          Effect.provide(schedulingLayer(flushes)),
        );

        expect(yield* scheduledWaiting).toEqual([
          expect.objectContaining({
            payload: {
              teamId: CHAT_TEAM_ID,
              postId,
              memberId: FABIA_MEMBER_ID,
              changeId,
              whyMessageId: question,
            },
            idempotencyKey: `${postId}-${FABIA_MEMBER_ID}-${question}`,
          }),
        ]);
        expect(yield* Ref.get(flushes)).toEqual([]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "sends nothing when a conversation goes quiet, even with someone still marked waiting",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const flushes = yield* makeFlushes;

        const { postId } = yield* waitingOnFabia;
        const quiet = yield* db.conversationStatusChange.create({
          data: {
            teamId: CHAT_TEAM_ID,
            postId,
            fromPhase: "waiting",
            toPhase: "quiet",
            source: "machine",
            evidenceAt: new Date(),
          },
          select: { id: true },
        });

        yield* notifyConversationStatusChange({
          teamId: CHAT_TEAM_ID,
          postId,
          changeId: quiet.id,
        }).pipe(Effect.provide(schedulingLayer(flushes)));

        expect(yield* scheduledWaiting).toEqual([]);
        expect(yield* Ref.get(flushes)).toEqual([]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "deletes the Waiting on you notification once the wait clears",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const flushes = yield* makeFlushes;

        const { postId } = yield* waitingOnFabia;
        const waiting = yield* storeNotification(WAITING_ON_YOU_NOTIFICATION, postId);
        const activity = yield* storeNotification("new-post-activity", postId);
        const changeId = yield* changePhase({ postId, phase: "discussing" });

        yield* notifyConversationStatusChange({ teamId: CHAT_TEAM_ID, postId, changeId }).pipe(
          Effect.provide(schedulingLayer(flushes)),
        );

        const remaining = yield* db.notification.findMany({
          where: { id: { in: [waiting.id, activity.id] } },
          select: { id: true },
        });

        expect(remaining).toEqual([{ id: activity.id }]);
        expect(yield* scheduledWaiting).toEqual([]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "opens the loop digest window when a conversation is agreed",
    () =>
      Effect.gen(function* () {
        const flushes = yield* makeFlushes;

        const { postId } = yield* waitingOnFabia;
        const changeId = yield* changePhase({ postId, phase: "agreed" });

        yield* notifyConversationStatusChange({ teamId: CHAT_TEAM_ID, postId, changeId }).pipe(
          Effect.provide(schedulingLayer(flushes)),
        );

        expect(yield* Ref.get(flushes)).toEqual([
          {
            teamId: CHAT_TEAM_ID,
            delayMs: 30 * 60_000,
            idempotencyKey: expect.stringMatching(
              new RegExp(`^conversation-loop-changes:${CHAT_TEAM_ID}-\\d+$`),
            ),
          },
        ]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the loop digest alone when a Waiting on returns to the agreement it had",
    () =>
      Effect.gen(function* () {
        const flushes = yield* makeFlushes;

        const { postId } = yield* waitingOnFabia;

        yield* changePhase({ postId, phase: "agreed" });
        yield* changePhase({ postId, phase: "waiting", waitingOnMemberIds: [FABIA_MEMBER_ID] });

        const returned = yield* changePhase({ postId, phase: "agreed" });

        yield* notifyConversationStatusChange({
          teamId: CHAT_TEAM_ID,
          postId,
          changeId: returned,
        }).pipe(Effect.provide(schedulingLayer(flushes)));

        expect(yield* Ref.get(flushes)).toEqual([]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "does nothing while the notification switch is off",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const flushes = yield* makeFlushes;

        const { postId, changeId } = yield* waitingOnFabia;
        const waiting = yield* storeNotification(WAITING_ON_YOU_NOTIFICATION, postId);
        const agreed = yield* changePhase({ postId, phase: "agreed" });

        yield* Effect.forEach([changeId, agreed], (id) =>
          notifyConversationStatusChange({ teamId: CHAT_TEAM_ID, postId, changeId: id }).pipe(
            Effect.provide(Layer.merge(schedulingLayer(flushes), ChatNotificationsOff)),
          ),
        );

        expect(yield* scheduledWaiting).toEqual([]);
        expect(yield* Ref.get(flushes)).toEqual([]);
        expect(
          yield* db.notification.findUnique({ where: { id: waiting.id }, select: { id: true } }),
        ).toEqual({ id: waiting.id });
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );
});
