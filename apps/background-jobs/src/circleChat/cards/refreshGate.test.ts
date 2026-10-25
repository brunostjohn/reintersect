import type { SettledOutput } from "@reintersect/chat-structuring/contract";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { BRUNO_CTX, FABIA_CTX } from "@reintersect/zero/test";
import { Effect, Option, TestClock } from "effect";
import { runCardRefresh } from "#circleChat/cards/refresh";
import {
  cardTestLayer,
  fileIntoNewConversation,
  sendAt,
  settledAnswer,
} from "#circleChat/cards/testFixtures";
import { MemoryFeatureGateOverride } from "#memory/flag";

const MINUTE = 60_000;

const STARTED_BEFORE_MS = 10 * MINUTE;

const PROPOSAL_TEXT = "let's move the design crit to thursdays";

const STATEMENT = "Move the design crit to Thursdays";

interface Ids {
  readonly proposal: string;
  readonly backing: string;
  readonly later: string;
}

const thursdays = ({ proposal, backing }: Ids) => ({
  proposalId: proposal,
  acceptanceIds: [backing],
  statement: STATEMENT,
});

const agreedOnThursdays = (ids: Ids) => settledAnswer(thursdays(ids));

const answersFor =
  (settled: SettledOutput) =>
  (task: string): unknown => {
    if (task === "status") {
      return {
        statusId: "discussing",
        waitingOn: [],
        waitingOnRoom: false,
        evidenceMessageIds: [],
        confidence: 0.7,
        relayed: [],
      };
    }
    if (task === "settled") return settled;
    if (task === "line") return { line: "Everyone moves to Thursdays from next week", show: true };

    return { title: "Design crit day" };
  };

const proposedAndBacked = Effect.fn("test.proposedAndBacked")(function* (
  ids: Ids,
  later: Option.Option<string>,
) {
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
  yield* Effect.transposeMapOption(later, (text) =>
    sendAt({ ctx: FABIA_CTX, id: ids.later, text, createdAt: startMs + 1.5 * MINUTE, postId }),
  );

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
    select: {
      phase: true,
      agreedMessageId: true,
      agreedStatement: true,
      agreedEvidenceMessageIds: true,
      agreedProposalScore: true,
    },
  });
});

interface ScenarioOptions {
  readonly settled: (ids: Ids) => SettledOutput;
  readonly refreshes: number;
  readonly later?: string;
}

const scenario = ({ settled, refreshes, later }: ScenarioOptions) =>
  Effect.gen(function* () {
    const ids: Ids = { proposal: createId(), backing: createId(), later: createId() };

    return yield* Effect.gen(function* () {
      const { postId, startMs } = yield* proposedAndBacked(ids, Option.fromNullable(later));
      const requestKeys = yield* Effect.forEach(
        Array.from({ length: refreshes }, (_, index) => startMs + (index + 2) * MINUTE),
        (atMs) => refreshAt(postId, atMs),
      );
      const rows = yield* Effect.forEach(requestKeys, settledRowOf);
      const card = yield* cardOf(postId);

      return { ids, rows, card };
    }).pipe(
      Effect.locally(MemoryFeatureGateOverride, true),
      Effect.provide(cardTestLayer(answersFor(settled(ids)))),
    );
  });

describe("card refresh records the agreement the code gate passes", () => {
  it.effect(
    "records Agreed with the answer's statement, a score of 1 and the plain answer on the settled row",
    () =>
      Effect.gen(function* () {
        const { ids, rows, card } = yield* scenario({ settled: agreedOnThursdays, refreshes: 1 });

        expect(card).toEqual({
          phase: "agreed",
          agreedMessageId: ids.proposal,
          agreedStatement: STATEMENT,
          agreedEvidenceMessageIds: [ids.proposal, ids.backing],
          agreedProposalScore: 1,
        });
        expect(rows).toEqual([
          { outcome: "applied", fallbackReason: null, output: agreedOnThursdays(ids) },
        ]);
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "records no Agreed when the answer names no proposal",
    () =>
      Effect.gen(function* () {
        const { rows, card } = yield* scenario({ settled: () => settledAnswer(), refreshes: 1 });

        expect(card.phase).toBe("discussing");
        expect(rows[0]?.outcome).toBe("applied");
      }),
    { timeout: 60_000 },
  );
});

describe("card refresh records Agreed only on a proposal the code gate passes", () => {
  it.effect.each([
    { kind: "principle", commits: true },
    { kind: "plan", commits: false },
  ] as const)(
    "records no Agreed for a $kind proposal with commits $commits",
    ({ kind, commits }) =>
      Effect.gen(function* () {
        const { rows, card } = yield* scenario({
          settled: (ids) => settledAnswer({ ...thursdays(ids), kind, commits }),
          refreshes: 1,
        });

        expect(card).toEqual({
          phase: "discussing",
          agreedMessageId: null,
          agreedStatement: null,
          agreedEvidenceMessageIds: [],
          agreedProposalScore: null,
        });
        expect(rows[0]?.outcome).toBe("applied");
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "records no Agreed when the answer lists an objection after the acceptance",
    () =>
      Effect.gen(function* () {
        const { card } = yield* scenario({
          settled: (ids) => settledAnswer({ ...thursdays(ids), objectionIds: [ids.later] }),
          refreshes: 1,
          later: "hmm, thursdays clash with the planning sync",
        });

        expect(card).toMatchObject({ phase: "discussing", agreedMessageId: null });
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the agreement through later talk the answer doesn't list as an objection, with the answer's statement and the code gate's evidence",
    () =>
      Effect.gen(function* () {
        const { ids, card } = yield* scenario({
          settled: ({ proposal, backing, later }) =>
            settledAnswer({
              proposalId: proposal,
              acceptanceIds: [backing, later],
              statement: ` ${STATEMENT} `,
            }),
          refreshes: 1,
          later: "great, I'll update the calendar invite",
        });

        expect(card).toEqual({
          phase: "agreed",
          agreedMessageId: ids.proposal,
          agreedStatement: STATEMENT,
          agreedEvidenceMessageIds: [ids.proposal, ids.backing],
          agreedProposalScore: 1,
        });
      }),
    { timeout: 60_000 },
  );
});
