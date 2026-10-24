import type { ProactiveFeedback } from "@reintersect/database/generatedClient";
import type { ProactiveLane } from "@reintersect/effect/schema";
import type { ProactiveRowFixture } from "./testFixtures.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test";
import { sharedConversationIds } from "@reintersect/zero/mutations";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, TestClock } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { PROACTIVE_OUTCOME_BATCH_SIZE, scoreProactiveOutcomes } from "./outcomes.ts";
import {
  hoursAgo,
  PROACTIVE_NOW,
  seedConversation,
  seedProactive,
  seedReply,
} from "./testFixtures.ts";

const testLayer = createAllDbsLayer({ seed: true });

const TEST_TIMEOUT = { timeout: 60_000 };

const MINUTE_MS = 60_000;

const minutesAfter = (at: Date, minutes: number) => new Date(at.getTime() + minutes * MINUTE_MS);

const CONTENT = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Sounds right" }] }],
};

interface NoteFixture extends ProactiveRowFixture {
  readonly feedback?: ProactiveFeedback;
  readonly anchorMessageId?: string;
  readonly turnId?: string;
}

const seedNote = Effect.fn("test.outcomes.seedNote")(function* ({
  feedback,
  anchorMessageId,
  turnId,
  messageId = createId(),
  ...fixture
}: NoteFixture) {
  const db = yield* PrismaService;

  yield* seedProactive({ ...fixture, messageId });

  const note = yield* db.proactiveMessage.update({
    where: { messageId },
    data: {
      feedback: feedback ?? null,
      feedbackAt: feedback === undefined ? null : fixture.at,
      anchorMessageId: anchorMessageId ?? null,
      turnId: turnId ?? null,
    },
    select: { id: true },
  });

  return { id: note.id, messageId };
});

interface MessageFixture {
  readonly memberId: string;
  readonly at: Date;
  readonly postId?: string;
  readonly replyToMessageId?: string;
}

const seedMessage = Effect.fn("test.outcomes.seedMessage")(function* ({
  memberId,
  at,
  postId,
  replyToMessageId,
}: MessageFixture) {
  const db = yield* PrismaService;

  const message = yield* db.teamMessageBoardPostComment.create({
    data: {
      postId: postId ?? null,
      teamId: ALL_HANDS_TEAM_ID,
      replyToMessageId: replyToMessageId ?? null,
      authorId: memberId,
      content: CONTENT,
      createdAt: at,
    },
    select: { id: true },
  });

  return message.id;
});

const seedRun = Effect.fn("test.outcomes.seedRun")(function* (postId: string, at: Date) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      purpose: "execute",
      initiatedFromPostId: postId,
      lastMessageAt: at,
      createdAt: at,
    },
  });
});

const seedProactiveTurn = Effect.fn("test.outcomes.seedProactiveTurn")(function* (
  lane: ProactiveLane,
) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.circleAgentTurn.create({
    data: {
      id,
      sourceKey: `outcomes-turn-${id}`,
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      trigger: "proactive",
      origin: {
        _tag: "Proactive",
        lane,
        scene: "who_knows",
        detectionId: id,
        anchorMessageId: null,
        connectionMemberId: null,
      },
      agentReplyId: `${id}-reply`,
      runConversationId: `${id}-run`,
      chatConversationId: `${id}-chat`,
      decisionRunId: `${id}-decision`,
      resultDecisionId: `${id}-result`,
    },
  });

  return id;
});

const score = Effect.gen(function* () {
  yield* TestClock.setTime(PROACTIVE_NOW);

  return yield* scoreProactiveOutcomes;
});

const scoring = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.proactiveMessage.findUniqueOrThrow({
      where: { id },
      select: { outcome: true, scoredAt: true },
    }),
  );

const outcomeOf = (id: string) => Effect.map(scoring(id), ({ outcome }) => outcome);

const signalEvents = (ids: ReadonlyArray<string>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.proactiveFeedbackEvent.findMany({
      where: { proactiveMessageId: { in: [...ids] } },
      orderBy: { proactiveMessageId: "asc" },
      select: {
        proactiveMessageId: true,
        proactiveId: true,
        memberId: true,
        feedback: true,
        signal: true,
        dismissed: true,
      },
    }),
  );

const scoredEvents = Effect.flatMap(PosthogTest, ({ getCapturedEvents }) =>
  Effect.map(getCapturedEvents, (events) =>
    Array.filter(events, ({ event }) => event === "circle_chat_proactive_scored"),
  ),
);

describe("scoreProactiveOutcomes", () => {
  it.effect(
    "scores a dismissed note as dismissed even when people replied, and unhelpful feedback as dismissed",
    () =>
      Effect.gen(function* () {
        const postId = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const dismissed = yield* seedNote({
          at: hoursAgo(5),
          postId,
          dismissedAt: hoursAgo(4),
          dismissedByMemberId: BRUNO_MEMBER_ID,
        });
        const unhelpful = yield* seedNote({ at: hoursAgo(5), postId, feedback: "unhelpful" });

        yield* seedReply({ postId, memberId: AUSTIN_MEMBER_ID, at: minutesAfter(hoursAgo(5), 10) });
        yield* score;

        expect(yield* outcomeOf(dismissed.id)).toBe("dismissed");
        expect(yield* outcomeOf(unhelpful.id)).toBe("dismissed");
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "scores helpful feedback as acted before the 24 hour mark",
    () =>
      Effect.gen(function* () {
        const helpful = yield* seedNote({ at: hoursAgo(2), feedback: "helpful" });

        yield* score;

        expect(yield* outcomeOf(helpful.id)).toBe("acted");
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "scores an execute run started on the conversation after the note as acted, but not one started before it",
    () =>
      Effect.gen(function* () {
        const ranAfter = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const ranBefore = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const acted = yield* seedNote({ at: hoursAgo(5), postId: ranAfter });
        const early = yield* seedNote({ at: hoursAgo(5), postId: ranBefore });

        yield* seedRun(ranAfter, hoursAgo(4));
        yield* seedRun(ranBefore, hoursAgo(6));
        yield* score;

        expect(yield* outcomeOf(acted.id)).toBe("acted");
        expect(yield* scoring(early.id)).toEqual({ outcome: null, scoredAt: null });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "scores a person joining the shared conversation of an overlap opener as acted, and leaves an unjoined opener unscored",
    () =>
      Effect.gen(function* () {
        const joinedId = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const quietId = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const otherSide = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const joined = yield* seedNote({
          at: hoursAgo(5),
          kind: "overlap",
          postId: joinedId,
          relatedPostId: otherSide,
          messageId: sharedConversationIds(joinedId).openerMessageId,
        });
        const quiet = yield* seedNote({
          at: hoursAgo(5),
          kind: "overlap",
          postId: quietId,
          relatedPostId: otherSide,
          messageId: sharedConversationIds(quietId).openerMessageId,
        });

        yield* seedReply({ postId: joinedId, memberId: FABIA_MEMBER_ID, at: hoursAgo(1) });
        yield* score;

        expect(yield* outcomeOf(joined.id)).toBe("acted");
        expect(yield* scoring(quiet.id)).toEqual({ outcome: null, scoredAt: null });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "scores an inline reply to the note as acted, even outside a conversation",
    () =>
      Effect.gen(function* () {
        const note = yield* seedNote({ at: hoursAgo(5) });

        yield* seedMessage({
          memberId: AUSTIN_MEMBER_ID,
          at: hoursAgo(1),
          replyToMessageId: note.messageId,
        });
        yield* score;

        expect(yield* outcomeOf(note.id)).toBe("acted");
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "scores a mentioned member posting in the conversation after the note as replied, even past the 2 hour window",
    () =>
      Effect.gen(function* () {
        const postId = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const note = yield* seedNote({
          at: hoursAgo(5),
          postId,
          mentionedMemberIds: [AUSTIN_MEMBER_ID],
        });

        yield* seedReply({ postId, memberId: AUSTIN_MEMBER_ID, at: hoursAgo(2) });
        yield* score;

        expect(yield* outcomeOf(note.id)).toBe("replied");
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "scores any person message within 2 hours of the note as replied, but not one after 2 hours",
    () =>
      Effect.gen(function* () {
        const soonId = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const lateId = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const soon = yield* seedNote({ at: hoursAgo(5), postId: soonId });
        const late = yield* seedNote({ at: hoursAgo(5), postId: lateId });

        yield* seedReply({ postId: soonId, memberId: FABIA_MEMBER_ID, at: hoursAgo(4) });
        yield* seedReply({ postId: lateId, memberId: FABIA_MEMBER_ID, at: hoursAgo(2) });
        yield* score;

        expect(yield* outcomeOf(soon.id)).toBe("replied");
        expect(yield* scoring(late.id)).toEqual({ outcome: null, scoredAt: null });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "treats the anchor author's messages in the 2 minutes after the note as the tail of their burst, not a reply",
    () =>
      Effect.gen(function* () {
        const tailId = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const laterId = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const othersId = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const noteAt = hoursAgo(5);
        const anchorIn = (postId: string) =>
          seedMessage({ memberId: BRUNO_MEMBER_ID, at: minutesAfter(noteAt, -1), postId });
        const tail = yield* seedNote({
          at: noteAt,
          postId: tailId,
          anchorMessageId: yield* anchorIn(tailId),
        });
        const later = yield* seedNote({
          at: noteAt,
          postId: laterId,
          anchorMessageId: yield* anchorIn(laterId),
        });
        const others = yield* seedNote({
          at: noteAt,
          postId: othersId,
          anchorMessageId: yield* anchorIn(othersId),
        });

        yield* seedReply({
          postId: tailId,
          memberId: BRUNO_MEMBER_ID,
          at: minutesAfter(noteAt, 1),
        });
        yield* seedReply({
          postId: laterId,
          memberId: BRUNO_MEMBER_ID,
          at: minutesAfter(noteAt, 10),
        });
        yield* seedReply({
          postId: othersId,
          memberId: AUSTIN_MEMBER_ID,
          at: minutesAfter(noteAt, 1),
        });
        yield* score;

        expect(yield* scoring(tail.id)).toEqual({ outcome: null, scoredAt: null });
        expect(yield* outcomeOf(later.id)).toBe("replied");
        expect(yield* outcomeOf(others.id)).toBe("replied");
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves a note with no signal unscored until it is 24 hours old, then scores it ignored",
    () =>
      Effect.gen(function* () {
        const young = yield* seedNote({ at: hoursAgo(23) });
        const old = yield* seedNote({ at: hoursAgo(25) });

        yield* score;

        expect(yield* scoring(young.id)).toEqual({ outcome: null, scoredAt: null });
        expect(yield* scoring(old.id)).toEqual({
          outcome: "ignored",
          scoredAt: new Date(PROACTIVE_NOW),
        });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "only reads notes between 1 hour and 3 days old",
    () =>
      Effect.gen(function* () {
        const fresh = yield* seedNote({ at: minutesAfter(hoursAgo(1), 30), feedback: "helpful" });
        const stale = yield* seedNote({ at: hoursAgo(73) });

        yield* score;

        expect(yield* scoring(fresh.id)).toEqual({ outcome: null, scoredAt: null });
        expect(yield* scoring(stale.id)).toEqual({ outcome: null, scoredAt: null });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "marks overlap pointer notes scored with no outcome, no signal event and no analytics",
    () =>
      Effect.gen(function* () {
        const shared = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const home = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const pointer = yield* seedNote({
          at: hoursAgo(30),
          kind: "overlap",
          postId: home,
          relatedPostId: shared,
          messageId: sharedConversationIds(shared).pointerMessageIds.home,
        });

        yield* seedReply({ postId: home, memberId: AUSTIN_MEMBER_ID, at: hoursAgo(29) });
        yield* score;

        expect(yield* scoring(pointer.id)).toEqual({
          outcome: null,
          scoredAt: new Date(PROACTIVE_NOW),
        });
        expect(yield* signalEvents([pointer.id])).toEqual([]);
        expect(yield* scoredEvents).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "writes one system signal event and one analytics event per scored note, and a second run changes nothing",
    () =>
      Effect.gen(function* () {
        const ambientTurn = yield* seedProactiveTurn("ambient");
        const shared = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const otherSide = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const acted = yield* seedNote({
          at: hoursAgo(5),
          feedback: "helpful",
          turnId: ambientTurn,
          mentionedMemberIds: [AUSTIN_MEMBER_ID, FABIA_MEMBER_ID],
        });
        const dismissed = yield* seedNote({
          at: hoursAgo(5),
          dismissedAt: hoursAgo(4),
          dismissedByMemberId: AUSTIN_MEMBER_ID,
        });
        const opener = yield* seedNote({
          at: hoursAgo(5),
          kind: "overlap",
          postId: shared,
          relatedPostId: otherSide,
          messageId: sharedConversationIds(shared).openerMessageId,
        });

        yield* seedReply({ postId: shared, memberId: FABIA_MEMBER_ID, at: hoursAgo(4) });

        const firstRun = yield* score;
        const secondRun = yield* score;
        const events = yield* signalEvents([acted.id, dismissed.id, opener.id]);
        const systemSignal = (id: string, signal: "acted" | "dismissed") => ({
          proactiveMessageId: id,
          proactiveId: id,
          memberId: null,
          feedback: null,
          signal,
          dismissed: signal === "dismissed",
        });

        expect(firstRun).toBe(3);
        expect(secondRun).toBe(0);
        expect(events).toHaveLength(3);
        expect(events).toEqual(
          expect.arrayContaining([
            systemSignal(acted.id, "acted"),
            systemSignal(dismissed.id, "dismissed"),
            systemSignal(opener.id, "acted"),
          ]),
        );
        expect(
          Array.map(yield* scoredEvents, ({ distinctId, properties }) => ({
            distinctId,
            properties,
          })),
        ).toEqual(
          expect.arrayContaining([
            {
              distinctId: CIRCLE_AGENT_ACTOR_ID,
              properties: expect.objectContaining({
                proactive_id: acted.id,
                proactive_case: "who_knows",
                lane: "ambient",
                outcome: "acted",
                mention_count: 2,
                $insert_id: `proactive-scored-${acted.id}`,
              }),
            },
            {
              distinctId: CIRCLE_AGENT_ACTOR_ID,
              properties: expect.objectContaining({
                proactive_id: dismissed.id,
                lane: "sweep",
                outcome: "dismissed",
                mention_count: 0,
                $insert_id: `proactive-scored-${dismissed.id}`,
              }),
            },
            {
              distinctId: CIRCLE_AGENT_ACTOR_ID,
              properties: expect.objectContaining({
                proactive_id: opener.id,
                proactive_case: "overlap",
                lane: "overlap",
                outcome: "acted",
                $insert_id: `proactive-scored-${opener.id}`,
              }),
            },
          ]),
        );
        expect(yield* scoredEvents).toHaveLength(3);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "pages through more notes than one batch holds",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const total = PROACTIVE_OUTCOME_BATCH_SIZE + 1;
        const messageIds = Array.makeBy(total, () => createId());

        yield* ensureAgentActor;
        yield* db.teamMessageBoardPostComment.createMany({
          data: Array.map(messageIds, (id) => ({
            id,
            teamId: ALL_HANDS_TEAM_ID,
            authorId: CIRCLE_AGENT_ACTOR_ID,
            content: CONTENT,
            createdAt: hoursAgo(30),
          })),
        });
        yield* db.proactiveMessage.createMany({
          data: Array.map(messageIds, (messageId) => ({
            teamId: ALL_HANDS_TEAM_ID,
            messageId,
            kind: "who_knows" as const,
            createdAt: hoursAgo(30),
          })),
        });

        const firstRun = yield* score;
        const secondRun = yield* score;
        const notes = yield* db.proactiveMessage.findMany({
          where: { messageId: { in: messageIds } },
          select: { id: true, outcome: true },
        });

        expect(firstRun).toBe(total);
        expect(secondRun).toBe(0);
        expect(Array.dedupe(Array.map(notes, ({ outcome }) => outcome))).toEqual(["ignored"]);
        expect(yield* signalEvents(Array.map(notes, ({ id }) => id))).toHaveLength(total);
        expect(yield* scoredEvents).toHaveLength(total);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );

  it.effect(
    "still scores notes when analytics capture fails",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        const note = yield* seedNote({ at: hoursAgo(30) });

        yield* posthog.failCaptures;
        yield* score;

        expect(yield* outcomeOf(note.id)).toBe("ignored");
        expect(yield* signalEvents([note.id])).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});
