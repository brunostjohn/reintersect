import type { ActivitySignal, ActivitySubjectRef } from "@reintersect/effect/schema";
import type { ReplyEvent } from "./picks";
import { AUSTIN_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Clock, Duration, Effect, Option } from "effect";
import { applyActivityActs } from "#activity/applyActs";
import { recordActivitySignals } from "#activity/recordSignals";
import { needsAttentionSignals } from "#activity/signals/agentRequests";
import { taskOutcomeSignals } from "#activity/signals/agents";
import { appStreamSignals } from "#activity/signals/apps";
import { callMissedSignals, callReminderSignals } from "#activity/signals/calls";
import { addedToCircleSignals, appPublishRequestedSignals } from "#activity/signals/circleKinds";
import { postActivitySignals } from "#activity/signals/conversationKinds";
import { newDirectMessageSignals } from "#activity/signals/directMessages";
import {
  counterpartOverdueSignals,
  moveRequestedSignals,
  promiseDueSignals,
} from "#activity/signals/dmExtras";
import { integrationReconnectSignals } from "#activity/signals/integrations";
import { loopChangesSignals } from "#activity/signals/loopChanges";
import { commentMentionSignals, inlineReplySignals } from "#activity/signals/messageKinds";
import { applySeedControl } from "./controls";
import { seedCounterpartOverduePromise } from "./counterpartPromise";
import { ensureActivityFixtures, SEED_ACTIVITY_IDS } from "./fixtures";
import {
  circleAustinJoined,
  circleWithStatusChanges,
  conversationsWithReplies,
  latestDirectMessagesToAustin,
  replyAnsweredByAustin,
} from "./picks";
import { seedCircleAdder } from "./sources";
import { seedAppStreamEvent, seedReconnectIntegration } from "./systemSources";

const forAustin = { context: {}, memberIds: [AUSTIN_MEMBER_ID] } as const;

const record = <E, R>(build: Effect.Effect<ReadonlyArray<ActivitySignal>, E, R>) =>
  Effect.flatMap(build, recordActivitySignals);

const postActivity = ({ eventId, postId, replyId }: ReplyEvent) =>
  record(postActivitySignals({ ...forAustin, payload: { eventId, postId, replyId } }));

const conversation = (postId: string): ActivitySubjectRef => ({ kind: "conversation", id: postId });

const readNow = Effect.fn("seed.activity.read")(function* (subject: ActivitySubjectRef) {
  yield* applyActivityActs([
    {
      _tag: "readThrough",
      memberId: AUSTIN_MEMBER_ID,
      subject,
      position: null,
      at: yield* Clock.currentTimeMillis,
    },
  ]);
});

const lastReply = (events: ReadonlyArray<ReplyEvent>) => Array.last(events);

const seedConversationStates = Effect.fn("seed.activity.conversations")(function* () {
  const conversations = yield* conversationsWithReplies(4);
  const pick = (index: number) => Option.fromNullable(conversations[index]);
  const now = yield* Clock.currentTimeMillis;

  yield* Effect.transposeMapOption(pick(0), (events) =>
    Effect.forEach(Array.takeRight(events, 3), postActivity, { discard: true }),
  );
  yield* Effect.transposeMapOption(pick(1), (events) =>
    Effect.gen(function* () {
      const [earlier, later] = Array.takeRight(events, 2);

      if (earlier === undefined || later === undefined) return;

      yield* postActivity(earlier);
      yield* readNow(conversation(earlier.postId));
      yield* postActivity(later);
    }),
  );
  yield* Effect.forEach([pick(2), pick(3)], (picked, index) =>
    Effect.transposeMapOption(Option.flatMap(picked, lastReply), ({ replyId, postId }) =>
      Effect.gen(function* () {
        yield* record(commentMentionSignals({ ...forAustin, payload: { commentId: replyId } }));
        yield* Effect.when(readNow(conversation(postId)), () => index === 1);
      }),
    ),
  );
  yield* Effect.forEach(
    [
      { picked: pick(4), until: now - Duration.toMillis(Duration.minutes(5)) },
      { picked: pick(5), until: now + Duration.toMillis(Duration.days(3)) },
    ],
    ({ picked, until }) =>
      Effect.transposeMapOption(Option.flatMap(picked, lastReply), (event) =>
        Effect.gen(function* () {
          yield* postActivity(event);
          yield* applySeedControl({
            subject: conversation(event.postId),
            control: { _tag: "snooze", until },
            when: (row) => row.deletedAt === null,
          });
        }),
      ),
  );
  yield* Effect.transposeMapOption(Option.flatMap(pick(6), lastReply), ({ replyId, postId }) =>
    Effect.gen(function* () {
      const mention = commentMentionSignals({ ...forAustin, payload: { commentId: replyId } });

      yield* record(mention);
      yield* applySeedControl({
        subject: conversation(postId),
        control: { _tag: "delete" },
        when: (row) => row.deletedAt === null,
      });
      yield* record(mention);
    }),
  );
  yield* Effect.transposeMapOption(Option.flatMap(pick(7), lastReply), (event) =>
    Effect.gen(function* () {
      yield* postActivity(event);
      yield* applyActivityActs([
        {
          _tag: "accessLost",
          memberId: AUSTIN_MEMBER_ID,
          subject: conversation(event.postId),
          at: yield* Clock.currentTimeMillis,
        },
      ]);
    }),
  );
  yield* Effect.transposeMapOption(yield* replyAnsweredByAustin(), (messageId) =>
    record(
      inlineReplySignals({
        ...forAustin,
        payload: { messageId, recipientMemberId: AUSTIN_MEMBER_ID },
      }),
    ),
  );
});

const seedDirectAndDomainKinds = Effect.fn("seed.activity.domainKinds")(function* (
  finishedEventId: string,
) {
  const messages = yield* latestDirectMessagesToAustin(3);

  yield* Effect.forEach(
    messages,
    (messageId) => record(newDirectMessageSignals({ ...forAustin, payload: { messageId } })),
    { discard: true },
  );
  yield* record(
    needsAttentionSignals({
      ...forAustin,
      payload: {
        conversationId: SEED_ACTIVITY_IDS.approvalChat,
        approvalId: SEED_ACTIVITY_IDS.approval,
      },
    }),
  );
  yield* record(
    taskOutcomeSignals({
      ...forAustin,
      payload: { conversationId: SEED_ACTIVITY_IDS.finishedChat, runEventId: finishedEventId },
    }),
  );
  yield* record(
    callMissedSignals({ ...forAustin, payload: { callId: SEED_ACTIVITY_IDS.missedCall } }),
  );
  yield* record(
    callReminderSignals({
      ...forAustin,
      payload: { callId: SEED_ACTIVITY_IDS.scheduledCall, recipientMemberId: AUSTIN_MEMBER_ID },
    }),
  );
  yield* record(
    moveRequestedSignals({
      ...forAustin,
      payload: { moveRequestId: SEED_ACTIVITY_IDS.moveRequest },
    }),
  );
  yield* record(
    appPublishRequestedSignals({
      ...forAustin,
      payload: { requestId: SEED_ACTIVITY_IDS.publishRequest },
    }),
  );
});

const seedCircleKinds = Effect.fn("seed.activity.circleKinds")(function* () {
  yield* Effect.transposeMapOption(yield* circleAustinJoined(), (teamId) =>
    Effect.gen(function* () {
      yield* seedCircleAdder({
        teamId,
        adderMemberId: FABIA_MEMBER_ID,
        addedMemberId: AUSTIN_MEMBER_ID,
      });
      yield* record(
        addedToCircleSignals({
          context: { actorId: FABIA_MEMBER_ID },
          memberIds: [AUSTIN_MEMBER_ID],
          payload: { teamId, memberId: AUSTIN_MEMBER_ID },
        }),
      );
    }),
  );
  yield* Effect.transposeMapOption(yield* circleWithStatusChanges(), (teamId) =>
    Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;

      yield* record(
        loopChangesSignals({
          ...forAustin,
          payload: {
            teamId,
            afterActivityId: null,
            throughActivityId: deterministicUlid(now, "seedact-loop"),
          },
        }),
      );
    }),
  );
});

const seedSystemKinds = Effect.fn("seed.activity.systemKinds")(function* () {
  const now = yield* Clock.currentTimeMillis;

  yield* Effect.transposeMapOption(yield* seedReconnectIntegration(now), (payload) =>
    record(integrationReconnectSignals({ ...forAustin, payload })),
  );
  yield* record(appStreamSignals({ ...forAustin, payload: yield* seedAppStreamEvent(now) }));
});

export const seedAustinActivity = Effect.fn("seed.activity.austin")(function* () {
  const { promiseDueAt, finishedEventId } = yield* ensureActivityFixtures();

  yield* seedConversationStates();
  yield* seedDirectAndDomainKinds(finishedEventId);
  yield* seedCircleKinds();
  yield* seedSystemKinds();
  yield* record(
    promiseDueSignals({
      ...forAustin,
      payload: {
        promiseId: SEED_ACTIVITY_IDS.promise,
        overdue: false,
        dueAt: promiseDueAt,
      },
    }),
  );
  yield* record(
    counterpartOverdueSignals({
      ...forAustin,
      payload: yield* seedCounterpartOverduePromise(yield* Clock.currentTimeMillis),
    }),
  );
});
