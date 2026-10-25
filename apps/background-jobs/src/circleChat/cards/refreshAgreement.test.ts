import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { circleChatClientMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, FABIA_CTX, runMutator } from "@reintersect/zero/test";
import { Effect, TestClock } from "effect";
import { runCardRefresh } from "#circleChat/cards/refresh";
import {
  cardTestLayer,
  fileIntoNewConversation,
  sendAt,
  settledAnswer,
} from "#circleChat/cards/testFixtures";
import { applyStatusEvent } from "#circleChat/status/event";
import { MemoryFeatureGateOverride } from "#memory/flag";

const MINUTE = 60_000;

const MICRO_AGREEMENT = "nice, i like it";

const AGREED_BEFORE_WRITE_MS = 90_000;

interface Ids {
  readonly proposal: string;
  readonly backing: string;
}

const MOVED_PROPOSAL = "let's move the exports to monday instead";

interface AnswersOptions {
  readonly agreement: Ids;
  readonly moved: Ids;
}

const answersFor =
  ({ agreement: { proposal, backing }, moved }: AnswersOptions) =>
  (task: string, prompt: string): unknown => {
    const onFriday = {
      proposalId: proposal,
      acceptanceIds: [backing],
      statement: "Ship the exports on Friday",
    };

    if (task === "status") {
      return {
        statusId: "agreed",
        waitingOn: [],
        waitingOnRoom: false,
        evidenceMessageIds: [proposal],
        confidence: 0.9,
        relayed: [],
      };
    }
    if (task === "settled" && prompt.includes(MICRO_AGREEMENT)) return settledAnswer();
    if (task === "settled" && prompt.includes(MOVED_PROPOSAL)) {
      return settledAnswer(onFriday, {
        proposalId: moved.proposal,
        acceptanceIds: [moved.backing],
        statement: "Ship the exports on Monday",
      });
    }
    if (task === "settled") return settledAnswer(onFriday);
    if (task === "line")
      return { line: "Fabia ships them once QA signs off this week", show: true };

    return { title: "Friday exports" };
  };

const newIds = (): Ids => ({ proposal: createId(), backing: createId() });

const run = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  answers: (task: string, prompt: string) => unknown,
) =>
  effect.pipe(
    Effect.locally(MemoryFeatureGateOverride, true),
    Effect.provide(cardTestLayer(answers)),
  );

const refreshAt = Effect.fn("test.refreshAt")(function* (postId: string, atMs: number) {
  yield* TestClock.setTime(atMs);

  return yield* runCardRefresh({ teamId: ALL_HANDS_TEAM_ID, postId, requestKey: createId() });
});

const cardOf = Effect.fn("test.cardOf")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.conversationCard.findUniqueOrThrow({
    where: { id: postId },
    select: {
      phase: true,
      agreedMessageId: true,
      agreedStatement: true,
      agreedAt: true,
      members: { where: { waitingOn: true }, select: { memberId: true } },
    },
  });
});

const settledCalls = Effect.fn("test.settledCalls")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.cardTaskLog.count({ where: { postId, task: "settled", role: "primary" } });
});

interface ChatterOptions {
  readonly postId: string;
  readonly fromMs: number;
}

const releaseNotesChatter = Effect.fn("test.releaseNotesChatter")(function* ({
  postId,
  fromMs,
}: ChatterOptions) {
  yield* sendAt({
    ctx: BRUNO_CTX,
    text: "I'll write the release notes",
    createdAt: fromMs,
    postId,
  });
  yield* sendAt({
    ctx: FABIA_CTX,
    text: "booked the launch slot with marketing",
    createdAt: fromMs + MINUTE,
    postId,
  });
  yield* sendAt({
    ctx: FABIA_CTX,
    text: "the release notes draft is in the doc now",
    createdAt: fromMs + 2 * MINUTE,
    postId,
  });
  yield* sendAt({
    ctx: BRUNO_CTX,
    text: MICRO_AGREEMENT,
    createdAt: fromMs + 3 * MINUTE,
    postId,
  });
});

const agreedInChat = Effect.fn("test.agreedInChat")(function* ({
  ids,
  startMs,
}: {
  readonly ids: Ids;
  readonly startMs: number;
}) {
  yield* sendAt({
    ctx: FABIA_CTX,
    id: ids.proposal,
    text: "let's ship the exports on friday",
    createdAt: startMs,
  });
  const postId = yield* fileIntoNewConversation([ids.proposal]);

  yield* sendAt({
    ctx: BRUNO_CTX,
    id: ids.backing,
    text: "sounds good",
    createdAt: startMs + MINUTE,
    postId,
  });
  yield* refreshAt(postId, startMs + 2 * MINUTE);

  expect(yield* cardOf(postId)).toMatchObject({ phase: "agreed", agreedMessageId: ids.proposal });
  expect(yield* settledCalls(postId)).toBe(1);

  return postId;
});

describe("card refresh keeps a standing agreement", () => {
  it.effect(
    "keeps a chat agreement and its anchor through a later 'nice, i like it' to a status line, without a settled call",
    () => {
      const agreement = newIds();

      return run(
        Effect.gen(function* () {
          const startMs = Date.now() - AGREED_BEFORE_WRITE_MS;
          const postId = yield* agreedInChat({ ids: agreement, startMs });
          const { agreedAt } = yield* cardOf(postId);

          yield* releaseNotesChatter({ postId, fromMs: startMs + 3 * MINUTE });
          yield* refreshAt(postId, startMs + 8 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({
            phase: "agreed",
            agreedMessageId: agreement.proposal,
            agreedStatement: "Ship the exports on Friday",
            agreedAt,
          });
          expect(yield* settledCalls(postId)).toBe(1);
        }),
        answersFor({ agreement, moved: newIds() }),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a call's agreement through a later 'nice, i like it' to a status line, without a settled call",
    () => {
      const agreement = newIds();

      return run(
        Effect.gen(function* () {
          const startMs = Date.now() - AGREED_BEFORE_WRITE_MS;

          yield* sendAt({
            ctx: FABIA_CTX,
            id: agreement.proposal,
            text: "should we ship the exports on friday",
            createdAt: startMs,
          });
          const postId = yield* fileIntoNewConversation([agreement.proposal]);

          yield* TestClock.setTime(startMs + MINUTE);
          yield* applyStatusEvent({
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            requestKey: createId(),
            event: {
              _tag: "CallAgreedItem",
              callId: "call-1",
              itemId: "item-1",
              statement: "Ship the exports on Friday",
            },
            atMs: startMs + MINUTE,
          });
          yield* releaseNotesChatter({ postId, fromMs: startMs + 2 * MINUTE });
          yield* refreshAt(postId, startMs + 7 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({
            phase: "agreed",
            agreedMessageId: null,
            agreedStatement: "Ship the exports on Friday",
          });
          expect(yield* settledCalls(postId)).toBe(0);
        }),
        answersFor({ agreement, moved: newIds() }),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "waits on Fabia after 'sounds good, when does the rollout start?' and returns to the same agreement once she answers",
    () => {
      const agreement = newIds();

      return run(
        Effect.gen(function* () {
          const startMs = Date.now() - AGREED_BEFORE_WRITE_MS;
          const postId = yield* agreedInChat({ ids: agreement, startMs });
          const { agreedAt } = yield* cardOf(postId);

          yield* sendAt({
            ctx: BRUNO_CTX,
            text: "sounds good, when does the rollout start?",
            createdAt: startMs + 3 * MINUTE,
            postId,
            replyToMessageId: agreement.proposal,
          });
          yield* refreshAt(postId, startMs + 4 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({
            phase: "waiting",
            agreedMessageId: agreement.proposal,
            members: [{ memberId: FABIA_CTX.memberId }],
          });

          yield* sendAt({
            ctx: FABIA_CTX,
            text: "monday morning",
            createdAt: startMs + 5 * MINUTE,
            postId,
          });
          yield* refreshAt(postId, startMs + 6 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({
            phase: "agreed",
            agreedMessageId: agreement.proposal,
            agreedAt,
            members: [],
          });
          expect(yield* settledCalls(postId)).toBe(1);
        }),
        answersFor({ agreement, moved: newIds() }),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "never brings back an agreement dismissed with Not yet once a later Waiting on clears",
    () => {
      const agreement = newIds();

      return run(
        Effect.gen(function* () {
          const startMs = Date.now() - AGREED_BEFORE_WRITE_MS;
          const postId = yield* agreedInChat({ ids: agreement, startMs });

          yield* runMutator(circleChatClientMutators.dismissAgreed, {
            args: {
              teamId: ALL_HANDS_TEAM_ID,
              postId,
              dismissedAt: Date.now(),
              correctionId: createId(),
            },
            ctx: BRUNO_CTX,
          });

          expect(yield* cardOf(postId)).toMatchObject({
            phase: "discussing",
            agreedMessageId: null,
            agreedStatement: null,
          });

          yield* sendAt({
            ctx: BRUNO_CTX,
            text: "sounds good, when does the rollout start?",
            createdAt: startMs + 3 * MINUTE,
            postId,
            replyToMessageId: agreement.proposal,
          });
          yield* refreshAt(postId, startMs + 4 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({
            phase: "waiting",
            members: [{ memberId: FABIA_CTX.memberId }],
          });

          yield* sendAt({
            ctx: FABIA_CTX,
            text: "monday morning",
            createdAt: startMs + 5 * MINUTE,
            postId,
          });
          yield* refreshAt(postId, startMs + 6 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({
            phase: "discussing",
            agreedMessageId: null,
            agreedStatement: null,
            members: [],
          });
        }),
        answersFor({ agreement, moved: newIds() }),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "replaces the agreement with a newer proposal the settled task confirms, and records the renewal once",
    () => {
      const agreement = newIds();
      const moved = newIds();

      return run(
        Effect.gen(function* () {
          const db = yield* PrismaService;
          const startMs = Date.now() - AGREED_BEFORE_WRITE_MS;
          const postId = yield* agreedInChat({ ids: agreement, startMs });
          const { agreedAt } = yield* cardOf(postId);

          yield* sendAt({
            ctx: FABIA_CTX,
            id: moved.proposal,
            text: MOVED_PROPOSAL,
            createdAt: startMs + 3 * MINUTE,
            postId,
          });
          yield* sendAt({
            ctx: BRUNO_CTX,
            id: moved.backing,
            text: "agreed, monday works",
            createdAt: startMs + 4 * MINUTE,
            postId,
            replyToMessageId: moved.proposal,
          });
          yield* refreshAt(postId, startMs + 5 * MINUTE);

          const renewed = yield* cardOf(postId);

          expect(renewed).toMatchObject({
            phase: "agreed",
            agreedMessageId: moved.proposal,
            agreedStatement: "Ship the exports on Monday",
          });
          expect(renewed.agreedAt?.getTime()).toBeGreaterThan(agreedAt?.getTime() ?? 0);
          expect(yield* settledCalls(postId)).toBe(2);
          expect(
            yield* db.conversationStatusChange.findMany({
              where: { postId, fromPhase: "agreed", toPhase: "agreed" },
              select: { createdAt: true },
            }),
          ).toEqual([{ createdAt: renewed.agreedAt }]);

          yield* refreshAt(postId, startMs + 6 * MINUTE);

          expect(yield* settledCalls(postId)).toBe(2);
          expect(
            yield* db.conversationStatusChange.count({
              where: { postId, fromPhase: "agreed", toPhase: "agreed" },
            }),
          ).toBe(1);
        }),
        answersFor({ agreement, moved }),
      );
    },
    { timeout: 60_000 },
  );
});
