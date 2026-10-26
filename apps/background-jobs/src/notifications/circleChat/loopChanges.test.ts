import type { LoopChangeEntry, LoopDigestFlushRequest } from "#notifications/circleChat/types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AGREEMENT_HOLD, STRONG_PROPOSAL_MIN } from "@reintersect/chat-structuring/status";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatSystemMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, runMutator } from "@reintersect/zero/test";
import { Array, Duration, Effect, Layer, Option, Ref, TestClock } from "effect";
import { loopChangesSignals } from "#activity/signals/loopChanges";
import { MemoryFeatureGateOverride } from "#memory/flag";
import {
  isLoopChange,
  loadLoopChanges,
  loopActivityId,
  loopDigestContent,
} from "#notifications/circleChat/loopChangesContent";
import { advanceLoopDigest, flushLoopDigest } from "#notifications/circleChat/loopWindow";
import { CircleChatNotificationScheduling } from "#notifications/circleChat/scheduling";
import {
  CHAT_TEAM_ID,
  ChatNotificationsTestLayer,
  changePhase,
  fileIntoNewConversation,
  sendChat,
} from "#notifications/circleChat/testFixtures";
import { NotificationsTest } from "#testFixtures/notifications";

const CIRCLE = {
  teamId: CHAT_TEAM_ID,
  organizationId: "org-1",
  slug: "all-hands",
  label: "🎨Brand",
};

const PAST_AGREEMENT_HOLD = Duration.sum(AGREEMENT_HOLD, Duration.minutes(1));

const entry = (postId: string, phase: LoopChangeEntry["phase"]): LoopChangeEntry => ({
  changeId: `change-${postId}`,
  changedAt: 0,
  postId,
  title: `Conversation ${postId}`,
  phase,
  statusLabel: Option.none(),
  activityId: postId,
});

const conversation = Effect.gen(function* () {
  const message = yield* sendChat({ ctx: BRUNO_CTX, content: textDocument("pricing?") });

  return yield* fileIntoNewConversation([message]);
});

const activityOf = Effect.fn("test.activityOf")(function* (changeId: string) {
  const db = yield* PrismaService;

  const change = yield* db.conversationStatusChange.findUniqueOrThrow({
    where: { id: changeId },
    select: { id: true, createdAt: true },
  });

  return { activityId: loopActivityId(change), change };
});

const digestOf = Effect.fn("test.digestOf")(function* (
  afterActivityId: string | null,
  throughActivityId: string,
) {
  const entries = yield* loadLoopChanges({
    teamId: CHAT_TEAM_ID,
    afterActivityId,
    throughActivityId,
  });

  return Array.map(entries, ({ postId, phase }) => ({ postId, phase }));
});

const renewAgreement = Effect.fn("test.renewAgreement")(function* (
  postId: string,
  agreedProposalScore = STRONG_PROPOSAL_MIN,
) {
  const db = yield* PrismaService;

  const card = yield* db.conversationCard.findUniqueOrThrow({
    where: { id: postId },
    select: { revision: true },
  });
  const agreedMessageId = yield* sendChat({
    ctx: BRUNO_CTX,
    content: textDocument("let's ship it on monday instead"),
  });
  const changeId = createId();

  yield* runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId: CHAT_TEAM_ID,
      requestKey: createId(),
      newConversations: [],
      placements: [],
      cardUpdates: [
        {
          postId,
          revision: card.revision + 1,
          agreedStatement: "Ship it on Monday",
          agreedMessageId,
          agreedEvidenceMessageIds: [agreedMessageId],
          agreedProposalScore,
        },
      ],
      phaseChanges: [{ postId, phase: "agreed", changeId, evidenceAt: Date.now(), cause: "model" }],
    },
    ctx: BRUNO_CTX,
  });

  return changeId;
});

const loopSchedulingLayer = (flushes: Ref.Ref<ReadonlyArray<LoopDigestFlushRequest>>) =>
  Layer.succeed(CircleChatNotificationScheduling, {
    statusChanged: () => Effect.void,
    flushLoopDigest: (request) => Ref.update(flushes, Array.append(request)),
  });

describe("conversation loop digest", () => {
  it.effect(
    "covers the latest loop change per conversation inside its window",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(Date.now());

        const before = yield* conversation;
        const decided = yield* conversation;
        const reverted = yield* conversation;
        const cursor = yield* activityOf(yield* changePhase({ postId: before, phase: "done" }));

        yield* TestClock.adjust(Duration.minutes(1));
        yield* changePhase({ postId: decided, phase: "agreed" });
        yield* TestClock.adjust(Duration.minutes(1));
        yield* changePhase({ postId: reverted, phase: "done" });
        yield* TestClock.adjust(Duration.minutes(1));
        yield* changePhase({ postId: reverted, phase: "discussing" });
        yield* TestClock.adjust(Duration.minutes(1));

        const through = yield* activityOf(yield* changePhase({ postId: decided, phase: "done" }));
        const entries = yield* loadLoopChanges({
          teamId: CHAT_TEAM_ID,
          afterActivityId: cursor.activityId,
          throughActivityId: through.activityId,
        });

        expect(Array.map(entries, ({ postId, phase }) => ({ postId, phase }))).toEqual([
          { postId: decided, phase: "done" },
        ]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "records a covered change as a notice on its own conversation keyed by the status change",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(Date.now());

        const done = yield* conversation;

        const db = yield* PrismaService;

        const through = yield* activityOf(yield* changePhase({ postId: done, phase: "done" }));
        const build = loopChangesSignals({
          payload: {
            teamId: CHAT_TEAM_ID,
            afterActivityId: null,
            throughActivityId: through.activityId,
          },
          context: {},
          memberIds: [FABIA_MEMBER_ID],
        });
        const signals = yield* build;

        yield* db.conversationStatusChange.update({
          where: { id: through.change.id },
          data: { source: "person", actorMemberId: BRUNO_MEMBER_ID },
        });

        expect(signals).toMatchObject([
          {
            kind: "conversation-loop-changes",
            subject: { kind: "conversation", id: done },
            occurrenceKey: `status:${through.change.id}`,
            actorId: null,
            audience: [
              { memberId: FABIA_MEMBER_ID, reason: "followingCircle", tier: "worthKnowing" },
            ],
          },
        ]);
        expect(yield* build).toMatchObject([{ actorId: BRUNO_MEMBER_ID }]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it("counts a new agreement and skips a Waiting on that returns to the agreement it had", () => {
    const createdAt = new Date("2026-10-10T12:00:00.000Z");
    const earlier = new Date(createdAt.getTime() - 60_000);

    expect(
      isLoopChange({
        fromPhase: "discussing",
        toPhase: "agreed",
        createdAt,
        card: { agreedAt: createdAt },
      }),
    ).toBe(true);
    expect(
      isLoopChange({
        fromPhase: "waiting",
        toPhase: "agreed",
        createdAt,
        card: { agreedAt: createdAt },
      }),
    ).toBe(true);
    expect(
      isLoopChange({
        fromPhase: "waiting",
        toPhase: "agreed",
        createdAt,
        card: { agreedAt: earlier },
      }),
    ).toBe(false);
    expect(
      isLoopChange({
        fromPhase: "waiting",
        toPhase: "done",
        createdAt,
        card: { agreedAt: earlier },
      }),
    ).toBe(true);
  });

  it("counts an Agreed to Agreed change only while it is the one that stamped agreedAt", () => {
    const createdAt = new Date("2026-10-10T12:00:00.000Z");
    const later = new Date(createdAt.getTime() + 60_000);

    expect(
      isLoopChange({
        fromPhase: "agreed",
        toPhase: "agreed",
        createdAt,
        card: { agreedAt: createdAt },
      }),
    ).toBe(true);
    expect(
      isLoopChange({
        fromPhase: "agreed",
        toPhase: "agreed",
        createdAt,
        card: { agreedAt: later },
      }),
    ).toBe(false);
    expect(
      isLoopChange({
        fromPhase: "done",
        toPhase: "done",
        createdAt,
        card: { agreedAt: createdAt },
      }),
    ).toBe(false);
  });

  it.effect(
    "announces a new agreement that replaces the one an Agreed conversation holds, once",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(Date.now());

        const postId = yield* conversation;
        const first = yield* activityOf(yield* changePhase({ postId, phase: "agreed" }));
        const renewal = yield* activityOf(yield* renewAgreement(postId));

        yield* changePhase({ postId, phase: "waiting", waitingOnMemberIds: [FABIA_MEMBER_ID] });

        const returned = yield* activityOf(yield* changePhase({ postId, phase: "agreed" }));

        yield* TestClock.adjust(PAST_AGREEMENT_HOLD);

        expect(yield* digestOf(null, first.activityId)).toEqual([{ postId, phase: "agreed" }]);
        expect(yield* digestOf(first.activityId, renewal.activityId)).toEqual([
          { postId, phase: "agreed" },
        ]);
        expect(yield* digestOf(renewal.activityId, returned.activityId)).toEqual([]);

        yield* renewAgreement(postId);

        expect(yield* digestOf(first.activityId, renewal.activityId)).toEqual([]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "announces a chat agreement only once it has held and Jev scored its proposal strong",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(Date.now());

        const weak = yield* conversation;
        const young = yield* conversation;
        const weakChange = yield* activityOf(
          yield* renewAgreement(weak, STRONG_PROPOSAL_MIN - 0.01),
        );

        yield* TestClock.adjust(Duration.seconds(1));

        const youngChange = yield* activityOf(yield* renewAgreement(young));
        const through = youngChange.activityId;

        expect(weakChange.activityId < through).toBe(true);
        expect(yield* digestOf(null, through)).toEqual([]);

        yield* TestClock.adjust(PAST_AGREEMENT_HOLD);

        expect(yield* digestOf(null, through)).toEqual([{ postId: young, phase: "agreed" }]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "announces an agreement once across a Waiting on round trip",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(Date.now());

        const postId = yield* conversation;
        const agreed = yield* activityOf(yield* changePhase({ postId, phase: "agreed" }));

        yield* changePhase({ postId, phase: "waiting", waitingOnMemberIds: [FABIA_MEMBER_ID] });

        const returned = yield* activityOf(yield* changePhase({ postId, phase: "agreed" }));

        expect(yield* digestOf(null, agreed.activityId)).toEqual([{ postId, phase: "agreed" }]);
        expect(yield* digestOf(agreed.activityId, returned.activityId)).toEqual([]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps an agreement in its digest while the conversation waits on someone",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(Date.now());

        const postId = yield* conversation;
        const agreed = yield* activityOf(yield* changePhase({ postId, phase: "agreed" }));

        yield* changePhase({ postId, phase: "waiting", waitingOnMemberIds: [FABIA_MEMBER_ID] });

        expect(yield* digestOf(null, agreed.activityId)).toEqual([{ postId, phase: "agreed" }]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "drops an agreement that was reopened before its digest went out",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(Date.now());

        const postId = yield* conversation;
        const agreed = yield* activityOf(yield* changePhase({ postId, phase: "agreed" }));

        yield* changePhase({ postId, phase: "discussing" });
        yield* changePhase({ postId, phase: "waiting", waitingOnMemberIds: [FABIA_MEMBER_ID] });

        expect(yield* digestOf(null, agreed.activityId)).toEqual([]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves out a conversation merged into another before its digest went out",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(Date.now());

        const merged = yield* conversation;
        const kept = yield* conversation;
        const agreed = yield* activityOf(yield* changePhase({ postId: merged, phase: "agreed" }));

        expect(yield* digestOf(null, agreed.activityId)).toEqual([
          { postId: merged, phase: "agreed" },
        ]);

        yield* db.teamMessageBoardPost.update({
          where: { id: merged },
          data: { mergedIntoPostId: kept },
        });

        expect(yield* digestOf(null, agreed.activityId)).toEqual([]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );

  it("tallies the loop phases and lists the newest conversations first", () => {
    const content = loopDigestContent({
      circle: CIRCLE,
      entries: [
        entry("a", "done"),
        entry("b", "agreed"),
        entry("c", "agreed"),
        entry("d", "decided"),
        entry("e", "agreed"),
      ],
      teamId: CHAT_TEAM_ID,
      afterActivityId: null,
      firstActivityId: "e",
      throughActivityId: "e",
    });

    expect(content.subject).toBe("🎨Brand: 3 agreed, 1 decided, and 1 done");
    expect(content.body.split("\n")).toEqual([
      "Done · Conversation a",
      "Agreed · Conversation b",
      "Agreed · Conversation c",
      "And 2 more conversations",
    ]);
    expect(content.redirectUrl).toMatch(/\/circles\/all-hands\/conversations$/);
  });

  it("opens the conversation when the digest covers only one", () => {
    const content = loopDigestContent({
      circle: CIRCLE,
      entries: [entry("post-1", "decided")],
      teamId: CHAT_TEAM_ID,
      afterActivityId: null,
      firstActivityId: "post-1",
      throughActivityId: "post-1",
    });

    expect(content.subject).toBe("🎨Brand: 1 decided");
    expect(content.redirectUrl).toMatch(/\/circles\/all-hands\/conversation\/post-1$/);
  });

  it.effect(
    "flushes after the quiet window and resumes from the last digest",
    () =>
      Effect.gen(function* () {
        const notifications = yield* NotificationsTest;
        const flushes = yield* Ref.make<ReadonlyArray<LoopDigestFlushRequest>>([]);

        yield* TestClock.setTime(Date.now());

        const postId = yield* conversation;
        const first = yield* activityOf(yield* changePhase({ postId, phase: "agreed" }));
        const scheduling = loopSchedulingLayer(flushes);

        yield* advanceLoopDigest({ teamId: CHAT_TEAM_ID, change: first.change }).pipe(
          Effect.provide(scheduling),
        );
        yield* flushLoopDigest(CHAT_TEAM_ID).pipe(Effect.provide(scheduling));

        expect(yield* notifications.getScheduledNotifications).toEqual([]);

        yield* TestClock.adjust(Duration.minutes(31));
        yield* flushLoopDigest(CHAT_TEAM_ID).pipe(Effect.provide(scheduling));

        const second = yield* activityOf(yield* changePhase({ postId, phase: "done" }));

        yield* advanceLoopDigest({ teamId: CHAT_TEAM_ID, change: second.change }).pipe(
          Effect.provide(scheduling),
        );
        yield* TestClock.adjust(Duration.minutes(31));
        yield* flushLoopDigest(CHAT_TEAM_ID).pipe(Effect.provide(scheduling));

        const digests = Array.filter(
          yield* notifications.getScheduledNotifications,
          ({ id }) => id === "conversation-loop-changes",
        );

        expect(Array.map(digests, ({ payload }) => payload)).toEqual([
          { teamId: CHAT_TEAM_ID, afterActivityId: null, throughActivityId: first.activityId },
          {
            teamId: CHAT_TEAM_ID,
            afterActivityId: first.activityId,
            throughActivityId: second.activityId,
          },
        ]);
        expect(Array.map(yield* Ref.get(flushes), ({ delayMs }) => delayMs)).toEqual([
          30 * 60_000,
          30 * 60_000,
        ]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(ChatNotificationsTestLayer),
      ),
    { timeout: 60_000 },
  );
});
