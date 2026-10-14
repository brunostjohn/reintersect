import type { JevAnswer } from "#circleChat/cards/testFixtures";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { TypeSafeUnavailableError } from "@reintersect/effect/errors";
import { BRUNO_CTX, FABIA_CTX } from "@reintersect/zero/test";
import { Effect, Ref, TestClock } from "effect";
import { AGREED_JEV_QUESTIONS_VERSION } from "#circleChat/agreed/questions";
import { runCardRefresh } from "#circleChat/cards/refresh";
import {
  cardTestLayer,
  fileIntoNewConversation,
  jevAnswers,
  PASSING_JEV,
  sendAt,
} from "#circleChat/cards/testFixtures";
import { MemoryFeatureGateOverride } from "#memory/flag";

const MINUTE = 60_000;

const STARTED_BEFORE_MS = 10 * MINUTE;

const PROPOSAL_TEXT = "let's move the design crit to thursdays";

interface Ids {
  readonly proposal: string;
  readonly backing: string;
}

const answersFor =
  (ids: Ids, agreed: boolean) =>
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
        statement: "Move the design crit to Thursdays",
        evidenceMessageIds: [ids.proposal, ids.backing],
        confidence: 0.93,
      };
    }
    if (task === "settled") {
      return { agreed: false, statement: "", evidenceMessageIds: [], confidence: 0.9 };
    }
    if (task === "line") return { line: "Everyone moves to Thursdays from next week" };

    return { title: "Design crit day" };
  };

const REJECTING_JEV: JevAnswer = () =>
  Effect.succeed(jevAnswers({ agreed: 0.88, proposal: 0.06, pushback: 0.05 }));

const UNAVAILABLE_JEV: JevAnswer = () =>
  Effect.fail(new TypeSafeUnavailableError({ message: "TypeSafe is not configured" }));

const recording =
  (states: Ref.Ref<ReadonlyArray<unknown>>, answer: JevAnswer): JevAnswer =>
  (state) =>
    Ref.updateAndGet(states, (seen) => [...seen, state]).pipe(
      Effect.flatMap((seen) => (seen.length === 1 ? answer(state) : PASSING_JEV(state))),
    );

const proposedAndBacked = Effect.fn("test.proposedAndBacked")(function* (ids: Ids) {
  const startMs = Date.now() - STARTED_BEFORE_MS;

  yield* sendAt({ ctx: FABIA_CTX, id: ids.proposal, text: PROPOSAL_TEXT, createdAt: startMs });
  const postId = yield* fileIntoNewConversation([ids.proposal]);

  yield* sendAt({
    ctx: BRUNO_CTX,
    id: ids.backing,
    text: "sounds good",
    createdAt: startMs + MINUTE,
    postId,
    replyToMessageId: ids.proposal,
  });

  return { postId, startMs };
});

const refreshAt = Effect.fn("test.refreshAt")(function* (postId: string, atMs: number) {
  yield* TestClock.setTime(atMs);
  const requestKey = createId();

  yield* runCardRefresh({ teamId: ALL_HANDS_TEAM_ID, postId, requestKey });

  return requestKey;
});

const settledRowOf = Effect.fn("test.settledRowOf")(function* (requestKey: string) {
  const db = yield* PrismaService;

  return yield* db.cardTaskLog.findFirstOrThrow({
    where: { requestKey, task: "settled", role: "primary" },
    select: { outcome: true, output: true, fallbackReason: true },
  });
});

const cardOf = Effect.fn("test.cardOf")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.conversationCard.findUniqueOrThrow({
    where: { id: postId },
    select: { phase: true, agreedMessageId: true, agreedStatement: true },
  });
});

interface ScenarioOptions {
  readonly agreed: boolean;
  readonly jev: JevAnswer;
  readonly refreshes: number;
}

const scenario = ({ agreed, jev, refreshes }: ScenarioOptions) =>
  Effect.gen(function* () {
    const states = yield* Ref.make<ReadonlyArray<unknown>>([]);
    const ids: Ids = { proposal: createId(), backing: createId() };

    return yield* Effect.gen(function* () {
      const { postId, startMs } = yield* proposedAndBacked(ids);
      const requestKeys = yield* Effect.forEach(
        Array.from({ length: refreshes }, (_, index) => startMs + (index + 2) * MINUTE),
        (atMs) => refreshAt(postId, atMs),
      );
      const rows = yield* Effect.forEach(requestKeys, settledRowOf);
      const card = yield* cardOf(postId);

      return { ids, rows, card, states: yield* Ref.get(states) };
    }).pipe(
      Effect.locally(MemoryFeatureGateOverride, true),
      Effect.provide(cardTestLayer(answersFor(ids, agreed), recording(states, jev))),
    );
  });

describe("card refresh asks Jev as the second key on Agreed", () => {
  it.effect(
    "records Agreed when the settled task and Jev both say yes, and logs Jev's answers on the settled row",
    () =>
      Effect.gen(function* () {
        const { ids, rows, card, states } = yield* scenario({
          agreed: true,
          jev: PASSING_JEV,
          refreshes: 1,
        });

        expect(card).toEqual({
          phase: "agreed",
          agreedMessageId: ids.proposal,
          agreedStatement: "Move the design crit to Thursdays",
        });
        expect(states).toHaveLength(1);
        expect(states[0]).toMatchObject({
          proposal: { author: expect.stringContaining("Fabia"), text: PROPOSAL_TEXT },
          backing: { messages: [1] },
          after: [{ position: 1, text: "sounds good", reply_to: "proposal" }],
        });
        expect(rows).toEqual([
          {
            outcome: "applied",
            fallbackReason: null,
            output: expect.objectContaining({
              agreed: true,
              jev: expect.objectContaining({
                outcome: "accepted",
                questionsVersion: AGREED_JEV_QUESTIONS_VERSION,
                proposalId: ids.proposal,
                answers: { agreed: 0.96, proposal: 0.91, pushback: 0.04 },
              }),
            }),
          },
        ]);
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "records no Agreed when Jev says the message proposes nothing, and marks the answer overridden",
    () =>
      Effect.gen(function* () {
        const { rows, card, states } = yield* scenario({
          agreed: true,
          jev: REJECTING_JEV,
          refreshes: 1,
        });

        expect(card).toEqual({ phase: "discussing", agreedMessageId: null, agreedStatement: null });
        expect(states).toHaveLength(1);
        expect(rows).toEqual([
          {
            outcome: "overridden",
            fallbackReason: "jev_rejected",
            output: expect.objectContaining({
              jev: expect.objectContaining({ outcome: "rejected" }),
            }),
          },
        ]);
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "fails closed while Jev is unavailable, logs why, and asks again on the next refresh",
    () =>
      Effect.gen(function* () {
        const { ids, rows, card, states } = yield* scenario({
          agreed: true,
          jev: UNAVAILABLE_JEV,
          refreshes: 2,
        });

        expect(states).toHaveLength(2);
        expect(rows[0]).toEqual({
          outcome: "unavailable",
          fallbackReason: "jev_TypeSafeUnavailableError",
          output: expect.objectContaining({
            jev: expect.objectContaining({ outcome: "unavailable", answers: null }),
          }),
        });
        expect(rows[1]).toMatchObject({ outcome: "applied" });
        expect(card).toMatchObject({ phase: "agreed", agreedMessageId: ids.proposal });
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "never asks Jev when the settled task says the proposal wasn't agreed",
    () =>
      Effect.gen(function* () {
        const { rows, card, states } = yield* scenario({
          agreed: false,
          jev: PASSING_JEV,
          refreshes: 1,
        });

        expect(states).toHaveLength(0);
        expect(card.phase).toBe("discussing");
        expect(rows[0]?.outcome).toBe("applied");
        expect(rows[0]?.output).not.toHaveProperty("jev");
      }),
    { timeout: 60_000 },
  );
});
