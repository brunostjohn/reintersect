import type { ConversationCard } from "#contract/index";
import type { Candidate } from "./types.ts";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  assembleCandidates,
  RETRIEVAL_BOOSTS,
  recencyBoost,
  retrieveDormant,
  spokeLast,
} from "./retrieval.ts";
import { decide, logitOf, softmax } from "./score.ts";
import { scaleWeights, tuneScorer } from "./tune.ts";
import { DEFAULT_SCORER_THRESHOLDS, DEFAULT_SCORER_WEIGHTS } from "./weights.ts";

const zeroCard = {
  simCard: 0,
  simLast: 0,
  recency: 0,
  logAgeHours: 0,
  authorInCard: 0,
  addressesParticipant: 0,
  turnTaking: 0,
  refJaccard: 0,
  refRelated: 0,
  sameAuthorPrev: 0,
  reactionParent: 0,
  reactionPrevious: 0,
  openQuestionToAuthor: 0,
  lexicalTfidf: 0,
  retrieved: 0,
  retrievalRankInv: 0,
};

const cardCandidate = (key: string, features: Partial<typeof zeroCard>): Candidate => ({
  _tag: "Card",
  key,
  features: { ...zeroCard, ...features },
});

const NEW: Candidate = {
  _tag: "New",
  key: "new",
  features: { maxSim: 0, question: 0, proposal: 0, newReference: 0, length: 0, noCards: 0 },
};

const SMALLTALK: Candidate = {
  _tag: "Smalltalk",
  key: "smalltalk",
  features: { smalltalkAct: 0, reactionOnly: 0, short: 0, workAct: 0, prevSmalltalk: 0 },
};

describe("softmax and decisions", () => {
  it("normalises logits into probabilities", () => {
    const probabilities = softmax([2, 1, 0]);

    expect(Array.reduce(probabilities, 0, (sum, value) => sum + value)).toBeCloseTo(1, 10);
    expect(probabilities[0]).toBeGreaterThan(probabilities[1] ?? 1);
    expect(softmax([1000, 1000])).toEqual([0.5, 0.5]);
  });

  it("adds the bias to the weighted features", () => {
    expect(logitOf(DEFAULT_SCORER_WEIGHTS, cardCandidate("c1", { simCard: 1 }))).toBeCloseTo(
      DEFAULT_SCORER_WEIGHTS.card.bias + DEFAULT_SCORER_WEIGHTS.card.simCard,
      10,
    );
  });

  it("accepts only a confident, clear winner and keeps the middle provisional", () => {
    const scores = (first: number, second: number) => [
      { candidate: "c1", score: first },
      { candidate: "c2", score: second },
    ];

    expect(decide(scores(0.8, 0.1), DEFAULT_SCORER_THRESHOLDS).decision).toBe("accept");
    expect(decide(scores(0.6, 0.4), DEFAULT_SCORER_THRESHOLDS).decision).toBe("provisional");
    expect(decide(scores(0.45, 0.4), DEFAULT_SCORER_THRESHOLDS).decision).toBe("escalate");
    expect(decide([], DEFAULT_SCORER_THRESHOLDS).decision).toBe("escalate");
  });
});

describe("tuneScorer", () => {
  const examples = Array.map(Array.range(1, 40), (index) => {
    const strong = index % 4 !== 0;

    return {
      messageId: `m${index}`,
      candidates: [
        cardCandidate("c1", { simCard: strong ? 0.9 : 0.3, recency: 1 }),
        cardCandidate("c2", { simCard: strong ? 0.1 : 0.35, recency: 1 }),
        NEW,
        SMALLTALK,
      ],
      correct: [strong ? "c1" : "c2"],
    };
  });

  it("keeps escalation under the cap and never does worse than the hand-set weights", () => {
    const tuned = tuneScorer({ examples });

    expect(tuned.evaluated).toBeGreaterThan(1000);
    expect(Option.isSome(tuned.best)).toBe(true);
    expect(Option.map(tuned.best, ({ escalation }) => escalation <= 0.4)).toEqual(
      Option.some(true),
    );
    expect(
      Option.map(
        tuned.best,
        ({ acceptedPrecision }) => acceptedPrecision >= tuned.baseline.acceptedPrecision,
      ),
    ).toEqual(Option.some(true));
  });

  it("scales feature groups and shifts the pseudo-card biases", () => {
    const weights = scaleWeights(DEFAULT_SCORER_WEIGHTS, {
      similarity: 2,
      context: 1,
      retrieval: 0.5,
      newBias: 1,
      smalltalkBias: -1,
    });

    expect(weights.card.simCard).toBe(DEFAULT_SCORER_WEIGHTS.card.simCard * 2);
    expect(weights.card.recency).toBe(DEFAULT_SCORER_WEIGHTS.card.recency);
    expect(weights.card.retrievalRankInv).toBe(DEFAULT_SCORER_WEIGHTS.card.retrievalRankInv / 2);
    expect(weights.new.bias).toBe(DEFAULT_SCORER_WEIGHTS.new.bias + 1);
    expect(weights.smalltalk.bias).toBe(DEFAULT_SCORER_WEIGHTS.smalltalk.bias - 1);
  });
});

const dormantCard = (id: string, lastActivityAt: string): ConversationCard => ({
  id,
  title: id,
  line: "",
  status: "quiet",
  explicit: false,
  participants: [],
  openQuestions: [],
  waitingOn: [],
  references: [],
  lastMessages: [],
  messageCount: 3,
  lastActivityAt,
});

describe("dormant retrieval", () => {
  const message = {
    id: "m1",
    authorId: "kai",
    authorKind: "member" as const,
    createdAt: "2026-10-09T09:00:00.000Z",
    text: "back on the webhook secret",
    mentions: [],
    references: [],
    attachments: [],
    reactions: [],
    source: "native" as const,
  };
  const similarities: Record<string, number> = { d1: 0.2, d2: 0.6, d3: 0, d4: 0.2 };
  const dormant = [
    dormantCard("d1", "2026-10-01T09:00:00.000Z"),
    dormantCard("d2", "2026-10-02T09:00:00.000Z"),
    { ...dormantCard("d3", "2026-10-03T09:00:00.000Z"), waitingOn: ["kai"] },
    dormantCard("d4", "2026-10-04T09:00:00.000Z"),
    dormantCard("d5", "2026-10-05T09:00:00.000Z"),
  ];

  it("ranks by similarity plus boosts, breaks ties by recency and drops non-matches", () => {
    const retrieved = retrieveDormant({
      targets: [message],
      dormant,
      similarity: (_, card) => similarities[card.id] ?? 0,
    });

    expect(Array.map(retrieved, ({ id, retrievalRank }) => [id, retrievalRank])).toEqual([
      ["d2", 0],
      ["d3", 1],
      ["d4", 2],
      ["d1", 3],
    ]);
    expect(Array.every(retrieved, ({ candidateSource }) => candidateSource === "retrieved")).toBe(
      true,
    );
  });

  it("lifts the card the author spoke last in and recent cards, without admitting cards on recency alone", () => {
    const spokenIn: ConversationCard = {
      ...dormantCard("spoken", "2026-10-01T09:00:00.000Z"),
      participants: [
        { id: "theo", messageCount: 2, lastAt: "2026-10-01T08:00:00.000Z" },
        { id: "kai", messageCount: 1, lastAt: "2026-10-01T09:00:00.000Z" },
      ],
    };
    const cards = [
      dormantCard("old", "2026-10-01T09:00:00.000Z"),
      spokenIn,
      dormantCard("recent", "2026-10-08T21:00:00.000Z"),
      dormantCard("silent", "2026-10-09T08:00:00.000Z"),
    ];
    const scores: Record<string, number> = { old: 0.25, spoken: 0.1, recent: 0.2, silent: 0 };
    const retrieved = retrieveDormant({
      targets: [message],
      dormant: cards,
      similarity: (_, card) => scores[card.id] ?? 0,
    });

    expect(spokeLast(message, spokenIn)).toBe(true);
    expect(recencyBoost(message, cards[2] ?? spokenIn)).toBeCloseTo(
      RETRIEVAL_BOOSTS.recency * Math.SQRT1_2,
    );
    expect(Array.map(retrieved, ({ id, retrievalRank }) => [id, retrievalRank])).toEqual([
      ["spoken", 0],
      ["recent", 1],
      ["old", 2],
    ]);
  });

  it("caps the candidate list at 20, keeping retrieved cards", () => {
    const live = Array.map(Array.range(1, 18), (index) =>
      dormantCard(`l${index}`, "2026-10-09T08:59:00.000Z"),
    );
    const retrieved = retrieveDormant({ targets: [message], dormant, similarity: () => 0.5 });
    const candidates = assembleCandidates({ live, retrieved });

    expect(candidates).toHaveLength(20);
    expect(
      Array.filter(candidates, ({ candidateSource }) => candidateSource === "retrieved"),
    ).toHaveLength(5);
  });
});
