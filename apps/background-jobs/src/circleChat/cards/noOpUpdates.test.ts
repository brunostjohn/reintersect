import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { BRUNO_CTX, FABIA_CTX } from "@reintersect/zero/test";
import { Array, Effect, Option, TestClock } from "effect";
import { runCardDescribe } from "#circleChat/cards/describe";
import { runCardState } from "#circleChat/cards/state";
import { cardTestLayer, fileIntoNewConversation, sendAt } from "#circleChat/cards/testFixtures";
import { MemoryFeatureGateOverride } from "#memory/flag";

const MINUTE = 60_000;

const TITLE = "Launch email owner";

const SHORT_LINE = "Fabia owns it";

const ANSWERS: Record<string, unknown> = {
  status: {
    statusId: "discussing",
    waitingOn: [],
    waitingOnRoom: false,
    evidenceMessageIds: [],
    confidence: 0.6,
    relayed: [],
  },
  settled: { proposals: [] },
  line: { line: SHORT_LINE, show: true },
  title: { title: TITLE },
};

const storedCard = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.conversationCard.findUniqueOrThrow({
      where: { id: postId },
      select: {
        revision: true,
        titleText: true,
        whereStands: true,
        lineShown: true,
        openQuestions: true,
      },
    }),
  );

const primaryOutcomes = (requestKey: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.cardTaskLog.findMany({
      where: { requestKey, role: "primary" },
      orderBy: { task: "asc" },
      select: { task: true, outcome: true },
    }),
  );

describe("card updates the card already holds", () => {
  it.effect(
    "reports a title and line the card already shows as applied and still plans the retry",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const startMs = Date.now() - 10 * MINUTE;
        const ask = yield* sendAt({
          ctx: BRUNO_CTX,
          text: "who is writing the launch email?",
          createdAt: startMs,
        });
        const postId = yield* fileIntoNewConversation([ask]);

        yield* sendAt({
          ctx: FABIA_CTX,
          text: "I can take it",
          createdAt: startMs + MINUTE,
          postId,
        });
        yield* db.conversationCard.update({
          where: { id: postId },
          data: { titleText: TITLE, whereStands: SHORT_LINE, lineShown: true },
        });
        yield* TestClock.setTime(startMs + 2 * MINUTE);

        const before = yield* storedCard(postId);
        const requestKey = createId();
        const described = yield* runCardDescribe({ teamId: ALL_HANDS_TEAM_ID, postId, requestKey });

        expect(described).toMatchObject({
          _tag: "Described",
          revision: before.revision,
          applied: true,
          titled: true,
        });
        expect(described._tag === "Described" && Option.isSome(described.lineRetryAtMs)).toBe(true);
        expect(yield* storedCard(postId)).toEqual(before);
        expect(yield* primaryOutcomes(requestKey)).toEqual([
          { task: "title", outcome: "applied" },
          { task: "line", outcome: "applied" },
        ]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(cardTestLayer((task) => ANSWERS[task])),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "reports a state write the card already holds as applied without a revision bump",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const startMs = Date.now() - 10 * MINUTE;
        const copy = yield* sendAt({
          ctx: FABIA_CTX,
          text: "the copy for the export page is up",
          createdAt: startMs,
        });
        const postId = yield* fileIntoNewConversation([copy]);

        yield* sendAt({
          ctx: BRUNO_CTX,
          text: "can you also add the PDF option?",
          createdAt: startMs + MINUTE,
          postId,
          replyToMessageId: copy,
        });
        yield* TestClock.setTime(startMs + 2 * MINUTE);

        const first = yield* runCardState({
          teamId: ALL_HANDS_TEAM_ID,
          postId,
          requestKey: createId(),
        });
        const written = yield* storedCard(postId);

        yield* db.cardTaskLog.deleteMany({ where: { postId } });

        const requestKey = createId();
        const again = yield* runCardState({ teamId: ALL_HANDS_TEAM_ID, postId, requestKey });
        const outcomes = yield* primaryOutcomes(requestKey);

        expect(first).toMatchObject({ _tag: "Refreshed", applied: true });
        expect(again).toMatchObject({ _tag: "Refreshed", applied: true, modelled: true });
        expect(yield* storedCard(postId)).toEqual(written);
        expect(Array.isNonEmptyReadonlyArray(outcomes)).toBe(true);
        expect(Array.every(outcomes, ({ outcome }) => outcome !== "stale")).toBe(true);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(cardTestLayer((task) => ANSWERS[task])),
      ),
    { timeout: 60_000 },
  );
});
