import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { BRUNO_CTX } from "@reintersect/zero/test";
import { Array, Effect, TestClock } from "effect";
import { runCardRefresh } from "#circleChat/cards/refresh";
import { cardTestLayer, sendAt } from "#circleChat/cards/testFixtures";
import { applyPlacements } from "#circleChat/place/apply";
import { MemoryFeatureGateOverride } from "#memory/flag";

const MENTION = "@Reintersect can you check the deploy?";

const ANSWERS: Record<string, unknown> = {
  status: {
    statusId: "discussing",
    waitingOn: [],
    waitingOnRoom: false,
    evidenceMessageIds: [],
    confidence: 0.6,
    relayed: [],
  },
  line: { line: "Bruno asked Reintersect to check the deploy" },
  title: { title: "Deploy check" },
};

describe("applyPlacements", () => {
  it.effect(
    "gives a new conversation a fallback title that its first card refresh replaces",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const createdAt = Date.now();
        const messageId = yield* sendAt({ ctx: BRUNO_CTX, text: MENTION, createdAt });
        const { createdPostIds } = yield* applyPlacements({
          teamId: ALL_HANDS_TEAM_ID,
          requestKey: createId(),
          moves: [{ messageId, conversation: "new:N1" }],
          titleHints: new Map(),
          ctx: BRUNO_CTX,
        });
        const postId = yield* Array.head(createdPostIds);

        expect(
          yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } }),
        ).toMatchObject({ titleText: MENTION, titleSource: "machine" });

        yield* TestClock.setTime(createdAt + 30_000);

        const requestKey = createId();

        yield* runCardRefresh({ teamId: ALL_HANDS_TEAM_ID, postId, requestKey });

        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });
        const titleRows = yield* db.cardTaskLog.findMany({
          where: { requestKey, task: "title" },
          select: { role: true, outcome: true },
        });

        expect(card).toMatchObject({ titleText: "Deploy check", titleSource: "machine" });
        expect(titleRows).toEqual([{ role: "primary", outcome: "applied" }]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(cardTestLayer((task) => ANSWERS[task])),
      ),
    { timeout: 60_000 },
  );
});
