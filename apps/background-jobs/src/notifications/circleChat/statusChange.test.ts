import type { LoopDigestFlushRequest } from "#notifications/circleChat/types";
import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { BRUNO_CTX } from "@reintersect/zero/test";
import { Array, Effect, Layer, Ref, TestClock } from "effect";
import { recordActivityMemberSignals } from "#activity/recordSignals";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { AGREED_NOTIFICATION } from "#notifications/circleChat/agreed";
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

const storedNotification = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.notification.findUnique({ where: { id }, select: { id: true } }),
  );

interface SeedFabiaRequestOptions {
  readonly kind: "conversation-waiting-on-you" | "conversation-agreed";
  readonly postId: string;
  readonly reason: "waitingOnYou" | "agreed";
  readonly identity: string;
}

const seedFabiaRequest = ({ kind, postId, reason, identity }: SeedFabiaRequestOptions) =>
  recordActivityMemberSignals([
    {
      signal: {
        kind,
        memberId: FABIA_MEMBER_ID,
        subject: { kind: "conversation", id: postId },
        occurrenceKey: identity,
        position: null,
        actorId: null,
        occurredAt: Date.now(),
        readThroughKey: null,
        repliedThroughKey: null,
        readAt: null,
        repliedAt: null,
        watching: false,
        reason,
        tier: "needsYou",
        verb: "answer",
        target: null,
        request: { identity, mode: "conversational" },
      },
      context: {
        circleId: CHAT_TEAM_ID,
        cardId: null,
        title: null,
        titleByMachine: false,
        agentKind: null,
      },
      deleteKeys: [],
    },
  ]);

const fabiaActivity = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findUniqueOrThrow({
      where: {
        memberId_subjectKey: { memberId: FABIA_MEMBER_ID, subjectKey: `conversation:${postId}` },
      },
      select: {
        hasOpenRequest: true,
        tier: true,
        unread: true,
        lastEventAt: true,
        updatedAt: true,
        openRequests: true,
      },
    }),
  );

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
    "leaves every notification and Activity request alone when a waiting conversation goes quiet",
    () =>
      Effect.gen(function* () {
        const flushes = yield* makeFlushes;

        const { postId, changeId } = yield* waitingOnFabia;
        const waiting = yield* storeNotification(WAITING_ON_YOU_NOTIFICATION, postId);
        yield* seedFabiaRequest({
          kind: "conversation-waiting-on-you",
          postId,
          reason: "waitingOnYou",
          identity: `status:${changeId}:${FABIA_MEMBER_ID}`,
        });
        const before = yield* fabiaActivity(postId);
        const quiet = yield* changePhase({ postId, phase: "quiet" });

        yield* notifyConversationStatusChange({
          teamId: CHAT_TEAM_ID,
          postId,
          changeId: quiet,
        }).pipe(Effect.provide(schedulingLayer(flushes)));

        expect(yield* scheduledWaiting).toEqual([]);
        expect(yield* Ref.get(flushes)).toEqual([]);
        expect(yield* storedNotification(waiting.id)).toEqual({ id: waiting.id });
        expect(yield* fabiaActivity(postId)).toEqual(before);
        expect(before).toMatchObject({ hasOpenRequest: true, tier: "needsYou" });
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the agreement notification and request when an agreed conversation goes quiet",
    () =>
      Effect.gen(function* () {
        const flushes = yield* makeFlushes;

        const { postId } = yield* waitingOnFabia;
        const agreed = yield* changePhase({ postId, phase: "agreed" });
        const notification = yield* storeNotification(AGREED_NOTIFICATION, postId);
        yield* seedFabiaRequest({
          kind: "conversation-agreed",
          postId,
          reason: "agreed",
          identity: `status:${agreed}`,
        });
        const before = yield* fabiaActivity(postId);
        const quiet = yield* changePhase({ postId, phase: "quiet" });

        yield* notifyConversationStatusChange({
          teamId: CHAT_TEAM_ID,
          postId,
          changeId: quiet,
        }).pipe(Effect.provide(schedulingLayer(flushes)));

        expect(yield* Ref.get(flushes)).toEqual([]);
        expect(yield* storedNotification(notification.id)).toEqual({ id: notification.id });
        expect(yield* fabiaActivity(postId)).toEqual(before);
        expect(before).toMatchObject({ hasOpenRequest: true, tier: "needsYou" });
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "settles the agreement left open by a quiet move once the conversation reopens",
    () =>
      Effect.gen(function* () {
        const flushes = yield* makeFlushes;

        const { postId } = yield* waitingOnFabia;
        const agreed = yield* changePhase({ postId, phase: "agreed" });
        const notification = yield* storeNotification(AGREED_NOTIFICATION, postId);
        yield* seedFabiaRequest({
          kind: "conversation-agreed",
          postId,
          reason: "agreed",
          identity: `status:${agreed}`,
        });
        yield* changePhase({ postId, phase: "quiet" });
        const reopened = yield* changePhase({ postId, phase: "discussing" });

        yield* notifyConversationStatusChange({
          teamId: CHAT_TEAM_ID,
          postId,
          changeId: reopened,
        }).pipe(Effect.provide(schedulingLayer(flushes)));

        expect(yield* storedNotification(notification.id)).toBeNull();
        expect(yield* fabiaActivity(postId)).toMatchObject({ hasOpenRequest: false });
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
