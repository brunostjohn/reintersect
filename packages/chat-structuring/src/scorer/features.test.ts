import type { CandidateCard, ChatMessage } from "#contract/index";
import type { TargetContext } from "./features.ts";
import type { SimilarityModel } from "./types.ts";
import { describe, expect, it } from "vitest";
import { tagActs } from "#acts/index";
import { cardCandidate, jaccard, logAgeHours } from "./features.ts";
import { inBatchCandidate, newCandidate, smalltalkCandidate } from "./pseudoCards.ts";

const at = (seconds: number) => new Date(Date.UTC(2026, 9, 5, 9, 0, seconds)).toISOString();

const message = (overrides: Partial<ChatMessage> & Pick<ChatMessage, "id">): ChatMessage => ({
  authorId: "kai",
  authorKind: "member",
  createdAt: at(120),
  text: "",
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
  ...overrides,
});

const FLAT: SimilarityModel = {
  card: () => 0.4,
  lexical: () => 0.3,
  last: () => 0.2,
  message: () => 0.5,
};

const QUESTION = message({
  id: "q1",
  authorId: "theo",
  createdAt: at(60),
  text: "@Kai can you check the bounce rate?",
  mentions: ["kai"],
});

const CARD: CandidateCard = {
  id: "c1",
  title: "Invite emails landing in spam",
  line: "",
  status: "waiting",
  explicit: false,
  participants: [{ id: "theo", messageCount: 2, lastAt: at(60) }],
  openQuestions: [{ messageId: "q1", askedBy: "theo", addressedTo: ["kai"] }],
  waitingOn: ["kai"],
  references: ["github:pr:2084"],
  lastMessages: [QUESTION],
  messageCount: 2,
  lastActivityAt: at(60),
  candidateSource: "retrieved",
  retrievalRank: 1,
};

const targetFor = (target: ChatMessage, labels = new Map()): TargetContext => ({
  message: target,
  acts: tagActs({ message: target, context: [QUESTION] }),
  context: { recent: [QUESTION], labels, anchors: new Map() },
  similarity: FLAT,
});

describe("card features", () => {
  it("reads turn-taking, open questions, references and retrieval provenance", () => {
    const answer = message({
      id: "a1",
      text: "14% this week, PR is up [ref:github:pr:2084]",
      references: ["github:pr:2084"],
    });
    const { features } = cardCandidate(targetFor(answer), CARD);

    expect(features).toMatchObject({
      simCard: 0.4,
      simLast: 0.2,
      lexicalTfidf: 0.3,
      authorInCard: 0,
      addressesParticipant: 0,
      turnTaking: 1,
      refJaccard: 1,
      sameAuthorPrev: 0,
      openQuestionToAuthor: 1,
      retrieved: 1,
      retrievalRankInv: 0.5,
    });
    expect(features.recency).toBeCloseTo(2 ** (-60 / 300), 6);
  });

  it("treats a Reintersect conversation reference as related, never as an anchor", () => {
    const seeAlso = message({
      id: "s1",
      text: "see also [ref:reintersect:conversation:c1]",
      references: ["reintersect:conversation:c1"],
    });
    const { features } = cardCandidate(targetFor(seeAlso), CARD);

    expect(features.refRelated).toBe(1);
    expect(features.refJaccard).toBe(0);
  });

  it("points a lone emoji at the previous message's card, or a reply at its parent's", () => {
    const labels = new Map([["q1", { conversation: "c1", confidence: 1, provisional: false }]]);
    const emoji = message({ id: "r1", text: "👍" });
    const reply = message({ id: "r2", text: "👍", replyToId: "q1" });

    expect(cardCandidate(targetFor(emoji, labels), CARD).features).toMatchObject({
      reactionParent: 0,
      reactionPrevious: 1,
    });
    expect(cardCandidate(targetFor(reply, labels), CARD).features).toMatchObject({
      reactionParent: 1,
      reactionPrevious: 0,
    });
  });

  it("scales age logarithmically over a month", () => {
    expect(logAgeHours(0)).toBe(0);
    expect(logAgeHours(3 * 86_400_000)).toBeGreaterThan(logAgeHours(3_600_000));
    expect(logAgeHours(90 * 86_400_000)).toBe(1);
  });

  it("computes jaccard over reference keys", () => {
    expect(jaccard(["a", "b"], ["b", "c"])).toBeCloseTo(1 / 3, 10);
    expect(jaccard([], [])).toBe(0);
  });
});

describe("pseudo-card features", () => {
  it("links a reply to the earlier batch target it answers", () => {
    const earlier = message({ id: "e1", authorId: "theo", createdAt: at(110), mentions: ["kai"] });
    const reply = message({ id: "r1", replyToId: "e1", text: "on it" });

    expect(inBatchCandidate({ target: targetFor(reply), earlier, position: 0 })).toMatchObject({
      key: "new:0",
      features: { simTarget: 0.5, sameAuthor: 0, replyTo: 1, addressed: 1 },
    });
  });

  it("marks NEW for a fresh question with a new reference", () => {
    const fresh = message({
      id: "n1",
      text: "anyone looked at the stripe webhook retries? [ref:linear:REI-77]",
      references: ["linear:REI-77"],
    });
    const target = targetFor(fresh);
    const cards = [cardCandidate(target, CARD)];

    expect(
      newCandidate({ target, cards, knownReferences: CARD.references, earlierTargets: 0 }).features,
    ).toMatchObject({ maxSim: 0.4, question: 1, newReference: 1, noCards: 0 });
  });

  it("marks small talk for laughter after small talk", () => {
    const laugh = message({ id: "l1", text: "😂" });
    const labels = new Map([
      ["q1", { conversation: "smalltalk", confidence: 1, provisional: false }],
    ]);

    expect(smalltalkCandidate(targetFor(laugh, labels)).features).toEqual({
      smalltalkAct: 1,
      reactionOnly: 1,
      short: 0,
      workAct: 0,
      prevSmalltalk: 1,
    });
  });
});
