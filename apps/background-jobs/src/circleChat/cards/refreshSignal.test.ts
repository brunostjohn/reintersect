import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { commentReactionClientMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, FABIA_CTX, runMutator } from "@reintersect/zero/test";
import { Array, Effect, Option, Schema, TestClock } from "effect";
import { SettledAskInputSchema } from "#circleChat/cards/log";
import { runCardRefresh } from "#circleChat/cards/refresh";
import { cardTestLayer, fileIntoNewConversation, sendAt } from "#circleChat/cards/testFixtures";
import { MemoryFeatureGateOverride } from "#memory/flag";

const MINUTE = 60_000;

const STARTED_BEFORE_MS = 30 * MINUTE;

const PLAN_TEXT = "the export ships as CSV and PDF, with the PDF behind a flag";

const answersFor =
  (planId: string, agreed: boolean) =>
  (task: string): unknown => {
    if (task === "status") {
      return {
        statusId: "discussing",
        waitingOn: [],
        waitingOnRoom: false,
        evidenceMessageIds: [],
        confidence: 0.7,
      };
    }
    if (task === "settled" && agreed) {
      return {
        agreed: true,
        statement: "Ship the export as CSV and PDF, PDF behind a flag",
        evidenceMessageIds: [planId],
        confidence: 0.92,
      };
    }
    if (task === "settled") {
      return { agreed: false, statement: "", evidenceMessageIds: [], confidence: 0.9 };
    }
    if (task === "line") return { line: "The export ships as CSV and PDF" };

    return { title: "Export formats" };
  };

const run = <A, E, R>(effect: Effect.Effect<A, E, R>, planId: string, agreed: boolean) =>
  effect.pipe(
    Effect.locally(MemoryFeatureGateOverride, true),
    Effect.provide(cardTestLayer(answersFor(planId, agreed))),
  );

const refreshAt = Effect.fn("test.refreshAt")(function* (postId: string, atMs: number) {
  const db = yield* PrismaService;
  const requestKey = createId();

  yield* TestClock.setTime(atMs);

  const result = yield* runCardRefresh({ teamId: ALL_HANDS_TEAM_ID, postId, requestKey });

  yield* db.cardTaskLog.updateMany({
    where: { postId, requestKey },
    data: { createdAt: new Date(atMs) },
  });

  return result;
});

const thumbsUp = Effect.fn("test.thumbsUp")(function* (commentId: string, createdAt: number) {
  yield* runMutator(commentReactionClientMutators.create, {
    args: { emoji: "👍", commentId, id: createId(), createdAt },
    ctx: BRUNO_CTX,
  });
});

const planned = Effect.fn("test.planned")(function* (planId: string, startMs: number) {
  yield* sendAt({ ctx: FABIA_CTX, id: planId, text: PLAN_TEXT, createdAt: startMs });

  return yield* fileIntoNewConversation([planId]);
});

const settledAsks = Effect.fn("test.settledAsks")(function* (postId: string) {
  const db = yield* PrismaService;

  const rows = yield* db.cardTaskLog.findMany({
    where: { postId, task: "settled", role: "primary" },
    orderBy: { createdAt: "asc" },
    select: { input: true },
  });

  return Array.map(rows, ({ input }) => Schema.decodeUnknownSync(SettledAskInputSchema)(input).ask);
});

describe("card refresh asks the settled task on an agreement signal", () => {
  it.effect(
    "records Agreed from a thumbs-up alone on a plan the rules never tag, with Jev's proposal score",
    () => {
      const planId = createId();

      return run(
        Effect.gen(function* () {
          const db = yield* PrismaService;
          const startMs = Date.now() - STARTED_BEFORE_MS;
          const postId = yield* planned(planId, startMs);

          yield* thumbsUp(planId, startMs + MINUTE);
          yield* refreshAt(postId, startMs + 2 * MINUTE);

          expect(yield* settledAsks(postId)).toEqual([
            expect.objectContaining({ trigger: "signal", atMs: startMs + 2 * MINUTE }),
          ]);
          expect(
            yield* db.conversationCard.findUniqueOrThrow({
              where: { id: postId },
              select: { phase: true, agreedMessageId: true, agreedProposalScore: true },
            }),
          ).toEqual({ phase: "agreed", agreedMessageId: planId, agreedProposalScore: 0.91 });
        }),
        planId,
        true,
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "asks once per cooldown, and asks a signal that landed inside it once the cooldown ends",
    () => {
      const planId = createId();

      return run(
        Effect.gen(function* () {
          const startMs = Date.now() - STARTED_BEFORE_MS;
          const postId = yield* planned(planId, startMs);
          const reply = (text: string, minutes: number) =>
            sendAt({
              ctx: BRUNO_CTX,
              text,
              createdAt: startMs + minutes * MINUTE,
              postId,
              replyToMessageId: planId,
            });

          yield* thumbsUp(planId, startMs + MINUTE);
          yield* refreshAt(postId, startMs + 2 * MINUTE);
          yield* reply("ok", 3);

          expect(yield* refreshAt(postId, startMs + 4 * MINUTE)).toMatchObject({
            _tag: "Refreshed",
            deferredAskAtMs: Option.some(startMs + 7 * MINUTE),
          });
          expect(yield* settledAsks(postId)).toHaveLength(1);
          expect(yield* refreshAt(postId, startMs + 7 * MINUTE)).toMatchObject({
            _tag: "Refreshed",
            deferredAskAtMs: Option.none(),
          });
          expect(yield* settledAsks(postId)).toEqual([
            expect.objectContaining({ trigger: "signal", atMs: startMs + 2 * MINUTE }),
            expect.objectContaining({ trigger: "signal", atMs: startMs + 7 * MINUTE }),
          ]);

          yield* reply("great", 8);

          expect(yield* refreshAt(postId, startMs + 9 * MINUTE)).toMatchObject({
            deferredAskAtMs: Option.some(startMs + 12 * MINUTE),
          });
          expect(yield* settledAsks(postId)).toHaveLength(2);
        }),
        planId,
        false,
      );
    },
    { timeout: 60_000 },
  );
});
