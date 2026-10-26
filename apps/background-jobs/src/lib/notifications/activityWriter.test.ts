import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { type ActivityReasonEntry, NotificationKeys } from "@reintersect/effect/schema";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { createAllDbsLayer, migratedActivityFields } from "@reintersect/zero/test";
import { Effect, Layer, TestClock } from "effect";
import { clearDmDirect, markDmWaiting } from "#notifications/dmActivity";
import { clearReconnectedIntegrations } from "#notifications/integrationActivity";
import { recordEphemeralActivity } from "./activityEphemeral";
import { clearActivityForActs } from "./activityWriter";
import { deleteNotificationsOfType } from "./cleanup";
import { createNotifications } from "./util";

const SUBJECT_KEY = `conversation:${ALL_HANDS_DISCUSSION_POST_ID}`;

const FlagOn = Layer.succeed(
  CircleChatFlag,
  CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) }),
);

const withDbs = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(Layer.mergeAll(createAllDbsLayer({ seed: true }), RedisTestLayer)));

const createDeferredNotifications = createNotifications as unknown as (
  ...args: Parameters<typeof createNotifications>
) => Effect.Effect<ReadonlyArray<{ readonly id: string }>, unknown, PrismaService>;

const waitingOnBruno = createDeferredNotifications(
  [BRUNO_MEMBER_ID],
  {
    notificationType: "conversation-waiting-on-you",
    tags: [],
    deleteKeys: [NotificationKeys.post(ALL_HANDS_DISCUSSION_POST_ID)],
    readKeys: [NotificationKeys.post(ALL_HANDS_DISCUSSION_POST_ID)],
    subject: "Fabia is waiting on you",
    body: "Can you check the rate limits?",
    data: {
      workflow: "conversation-waiting-on-you",
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      evidenceMessageId: "message-1",
      actor: { id: FABIA_MEMBER_ID },
    },
  },
  { deferDelivery: true },
);

const itemsFor = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findMany({ where: { memberId }, orderBy: { subjectKey: "asc" } }),
  );

describe("activity writer", () => {
  it.effect(
    "writes the item in the same transaction as the notification",
    () =>
      withDbs(
        Effect.gen(function* () {
          const [notification] = yield* waitingOnBruno.pipe(Effect.provide(FlagOn));
          const [item] = yield* itemsFor(BRUNO_MEMBER_ID);

          expect(item).toMatchObject({
            subjectKey: SUBJECT_KEY,
            subjectKind: "conversation",
            circleId: ALL_HANDS_TEAM_ID,
            tier: "needsYou",
            reason: "waitingOnYou",
            reasonActorId: FABIA_MEMBER_ID,
            primaryVerb: "answer",
            target: "message-1",
            state: "new",
            sourceKeys: [notification?.id],
            deleteKeys: [NotificationKeys.post(ALL_HANDS_DISCUSSION_POST_ID)],
          });
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the circle on an item about a chat message that isn't filed yet",
    () =>
      withDbs(
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const author = yield* db.actor.findFirstOrThrow({
            where: { memberId: FABIA_MEMBER_ID },
            select: { id: true },
          });
          const message = yield* db.teamMessageBoardPostComment.create({
            data: {
              teamId: ALL_HANDS_TEAM_ID,
              authorId: author.id,
              content: { type: "doc", content: [{ type: "paragraph" }] },
            },
            select: { id: true },
          });

          yield* createDeferredNotifications(
            [BRUNO_MEMBER_ID],
            {
              notificationType: "chat-inline-reply",
              tags: [],
              deleteKeys: [NotificationKeys.reply(message.id)],
              readKeys: [NotificationKeys.reply(message.id)],
              subject: "Fabia replied to you in All hands",
              body: "Tuesday at 10 works",
              data: {
                workflow: "chat-inline-reply",
                circleId: ALL_HANDS_TEAM_ID,
                messageId: message.id,
                postId: null,
                actor: { id: FABIA_MEMBER_ID },
              },
            },
            { deferDelivery: true },
          ).pipe(Effect.provide(FlagOn));

          const [item] = yield* itemsFor(BRUNO_MEMBER_ID);

          expect(item).toMatchObject({
            subjectKey: `chatMessage:${message.id}`,
            subjectKind: "chatMessage",
            circleId: ALL_HANDS_TEAM_ID,
            postId: null,
            title: null,
            reason: "repliedToYou",
            target: message.id,
          });
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "writes nothing when the circle chat flag isn't installed",
    () =>
      withDbs(
        Effect.gen(function* () {
          yield* waitingOnBruno;

          expect(yield* itemsFor(BRUNO_MEMBER_ID)).toStrictEqual([]);
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "drops the request but keeps the row once the notification behind it is deleted",
    () =>
      withDbs(
        Effect.gen(function* () {
          yield* waitingOnBruno.pipe(Effect.provide(FlagOn));
          yield* deleteNotificationsOfType({
            notificationType: "conversation-waiting-on-you",
            deleteKey: NotificationKeys.post(ALL_HANDS_DISCUSSION_POST_ID),
            keepMemberIds: [],
          }).pipe(Effect.provide(FlagOn));

          const [item] = yield* itemsFor(BRUNO_MEMBER_ID);

          expect(item).toMatchObject({
            state: "seen",
            tier: "worthKnowing",
            hasOpenRequest: false,
          });
          expect(item?.sourceKeys).toStrictEqual([]);
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "settles the request and reads the row when the member acts on it",
    () =>
      withDbs(
        Effect.gen(function* () {
          yield* waitingOnBruno.pipe(Effect.provide(FlagOn));
          yield* clearActivityForActs({
            refs: [{ memberId: BRUNO_MEMBER_ID, subjectKey: SUBJECT_KEY }],
            acts: ["reply"],
          });

          const [item] = yield* itemsFor(BRUNO_MEMBER_ID);

          expect(item).toMatchObject({
            state: "seen",
            tier: "worthKnowing",
            hasOpenRequest: false,
          });
        }),
      ),
    { timeout: 60_000 },
  );
});

describe("agent chat items", () => {
  it.effect(
    "records which agent the chat belongs to",
    () =>
      withDbs(
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const conversation = yield* db.memberAgentConversation.create({
            data: {
              memberId: FABIA_MEMBER_ID,
              organizationId: REINTERSECT_ORG_ID,
              title: "Chunked imports",
              conversationType: "codex",
            },
            select: { id: true },
          });
          yield* createDeferredNotifications(
            [BRUNO_MEMBER_ID],
            {
              notificationType: "agent-conversation-shared",
              tags: [],
              deleteKeys: [],
              readKeys: [],
              subject: "Fabia shared an agent conversation with you.",
              body: "Chunked imports",
              data: { workflow: "agent-conversation-shared", conversationId: conversation.id },
            },
            { deferDelivery: true },
          ).pipe(Effect.provide(FlagOn));

          expect(yield* itemsFor(BRUNO_MEMBER_ID)).toMatchObject([
            {
              subjectKey: `agentChat:${conversation.id}`,
              agentKind: "codex",
              title: "Chunked imports",
              reasonActorId: FABIA_MEMBER_ID,
              reason: "agentShared",
            },
          ]);
        }),
      ),
    { timeout: 60_000 },
  );
});

const directMessage = (from: string, to: string, messageId: string) =>
  recordEphemeralActivity({
    notificationType: "new-direct-message",
    notification: {
      tags: ["messages"],
      deleteKeys: [],
      readKeys: [],
      subject: "New message",
      body: "Hi",
      data: { messageId, workflow: "new-direct-message", actor: { id: from } },
    },
    memberIds: [to],
    actorId: from,
  }).pipe(Effect.provide(FlagOn));

describe("direct message activity", () => {
  it.effect(
    "opens the recipient's DM item and settles the sender's when they reply",
    () =>
      withDbs(
        Effect.gen(function* () {
          yield* directMessage(FABIA_MEMBER_ID, BRUNO_MEMBER_ID, "dm-1");
          expect(yield* itemsFor(BRUNO_MEMBER_ID)).toMatchObject([
            {
              subjectKey: `dm:${FABIA_MEMBER_ID}`,
              tier: "needsYou",
              reason: "direct",
              target: "dm-1",
              state: "new",
            },
          ]);

          yield* TestClock.adjust("1 second");
          yield* directMessage(BRUNO_MEMBER_ID, FABIA_MEMBER_ID, "dm-2");

          expect((yield* itemsFor(BRUNO_MEMBER_ID))[0]).toMatchObject({
            state: "seen",
            hasOpenRequest: false,
          });
          expect((yield* itemsFor(FABIA_MEMBER_ID))[0]).toMatchObject({
            subjectKey: `dm:${BRUNO_MEMBER_ID}`,
            reason: "direct",
            state: "new",
          });
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "drops the DM from Needs you when structuring says it isn't waiting, keeping the row",
    () =>
      withDbs(
        Effect.gen(function* () {
          yield* directMessage(FABIA_MEMBER_ID, BRUNO_MEMBER_ID, "dm-1");
          yield* TestClock.adjust("1 second");
          yield* markDmWaiting({
            memberId: BRUNO_MEMBER_ID,
            partnerMemberId: FABIA_MEMBER_ID,
            evidenceMessageId: "dm-1",
          }).pipe(Effect.provide(FlagOn));
          expect((yield* itemsFor(BRUNO_MEMBER_ID))[0]?.reason).toBe("waitingOnYou");

          yield* clearDmDirect({
            memberId: BRUNO_MEMBER_ID,
            partnerMemberId: FABIA_MEMBER_ID,
          }).pipe(Effect.provide(FlagOn));

          expect((yield* itemsFor(BRUNO_MEMBER_ID))[0]).toMatchObject({
            tier: "worthKnowing",
            hasOpenRequest: false,
          });
        }),
      ),
    { timeout: 60_000 },
  );
});

const LOST: ActivityReasonEntry = {
  reason: "integrationLost",
  tier: "needsYou",
  actorId: null,
  at: Date.UTC(2026, 9, 11, 9),
  sourceKey: "n-lost",
  target: null,
  verb: "reconnect",
};

describe("integration activity", () => {
  it.effect(
    "clears a lost-access item once the integration is no longer failing",
    () =>
      withDbs(
        Effect.gen(function* () {
          const db = yield* PrismaService;

          yield* db.activityItem.create({
            data: {
              memberId: BRUNO_MEMBER_ID,
              subjectKey: "integration:integration-gone",
              subjectKind: "integration",
              subjectId: "integration-gone",
              tier: "needsYou",
              reason: "integrationLost",
              reasonAt: new Date("2026-10-11T09:00:00.000Z"),
              reasons: [LOST],
              sourceKeys: ["n-lost"],
              lastEventAt: new Date("2026-10-11T09:00:00.000Z"),
              ...migratedActivityFields({
                subject: { kind: "integration", id: "integration-gone" },
                reasons: [LOST],
              }),
            },
          });

          yield* clearReconnectedIntegrations.pipe(Effect.provide(FlagOn));

          expect((yield* itemsFor(BRUNO_MEMBER_ID))[0]).toMatchObject({
            tier: "worthKnowing",
            hasOpenRequest: false,
          });
        }),
      ),
    { timeout: 60_000 },
  );
});
