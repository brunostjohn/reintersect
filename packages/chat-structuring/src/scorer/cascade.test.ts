import type { CandidateCard, ChatMessage } from "#contract/index";
import type { MessageLabel, Placement } from "#rules/index";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { runCascade } from "./cascade.ts";
import { tfidfSimilarity } from "./similarity.ts";
import { buildIdf, tokenize } from "./tfidf.ts";
import { DEFAULT_SCORER_WEIGHTS } from "./weights.ts";

const at = (minute: number, second = 0) =>
  new Date(Date.UTC(2026, 9, 5, 9, minute, second)).toISOString();

const message = (overrides: Partial<ChatMessage> & Pick<ChatMessage, "id">): ChatMessage => ({
  authorId: "kai",
  authorKind: "member",
  createdAt: at(30),
  text: "",
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
  ...overrides,
});

const DKIM = message({
  id: "h1",
  createdAt: at(0),
  text: "DKIM passes but the from domain is still the old one",
});

const SPAM_CARD: CandidateCard = {
  id: "c1",
  title: "Invite emails landing in spam",
  line: "",
  status: "discussing",
  explicit: false,
  participants: [
    { id: "kai", messageCount: 3, lastAt: at(0) },
    { id: "theo", messageCount: 1, lastAt: at(0) },
  ],
  openQuestions: [],
  waitingOn: [],
  references: [],
  lastMessages: [DKIM],
  messageCount: 4,
  lastActivityAt: at(0),
  candidateSource: "live",
};

const PRICE_CARD: CandidateCard = {
  ...SPAM_CARD,
  id: "c2",
  title: "Team plan price",
  participants: [{ id: "ada", messageCount: 2, lastAt: at(0) }],
  lastMessages: [],
};

const BOUNCE = message({ id: "t1", text: "Bounce rate on invite emails is 14% this week" });

const REPLY = message({
  id: "t2",
  authorId: "theo",
  createdAt: at(30, 5),
  replyToId: "t1",
  text: "that number looks off",
});

const THANKS = message({ id: "t3", authorId: "ada", createdAt: at(30, 9), text: "thanks all" });

const idf = buildIdf(
  Array.map([DKIM, BOUNCE, REPLY, THANKS], ({ text }) => tokenize(text)).concat([
    tokenize(SPAM_CARD.title),
    tokenize(PRICE_CARD.title),
  ]),
);

const run = (cards: ReadonlyArray<CandidateCard>) =>
  runCascade({
    batchId: "b1",
    targets: [BOUNCE, REPLY, THANKS],
    stream: [DKIM, BOUNCE, REPLY, THANKS],
    cards,
    labels: new Map<string, MessageLabel>([
      ["h1", { conversation: "c1", confidence: 1, provisional: false }],
    ]),
    anchors: new Map(),
    similarity: tfidfSimilarity({ idf, cards }),
    fallback: "bestGuess",
  });

const placementOf = (placements: ReadonlyArray<Placement>, id: string) =>
  Option.getOrThrow(Array.findFirst(placements, ({ messageId }) => messageId === id));

describe("runCascade", () => {
  it("runs tier 0 first, then scores the rest as one LINK batch", () => {
    const { placements, link } = run([SPAM_CARD, PRICE_CARD]);
    const thanks = placementOf(placements, "t3");

    expect(thanks).toMatchObject({ source: "tier0:greeting", conversation: "smalltalk" });
    expect(thanks.batch).toEqual(
      Option.some({ batchId: "b1", position: Option.none(), inBatchRef: Option.none() }),
    );
    expect(Array.map(link.results, ({ messageId }) => messageId)).toEqual(["t1", "t2"]);
  });

  it("files the bounce message with the spam card and lets the reply follow it in-batch", () => {
    const { placements } = run([SPAM_CARD, PRICE_CARD]);
    const bounce = placementOf(placements, "t1");
    const reply = placementOf(placements, "t2");

    expect(bounce.conversation).toBe("c1");
    expect(reply.conversation).toBe("c1");
    expect(Option.map(reply.batch, ({ position, inBatchRef }) => [position, inBatchRef])).toEqual(
      Option.some([Option.some(1), Option.some("new:0")]),
    );
  });

  it("opens one new conversation for a chain when no card fits", () => {
    const { placements } = run([]);

    expect(placementOf(placements, "t1").conversation).toBe("new:msg-t1");
    expect(placementOf(placements, "t2").conversation).toBe("new:msg-t1");
  });

  it("escalates provisional rule labels and anything tier 1 did not accept", () => {
    const { escalated, placements } = run([SPAM_CARD, PRICE_CARD]);
    const accepted = Array.filter(placements, ({ provisional }) => !provisional);

    expect(escalated).toContain("t3");
    expect(Array.every(accepted, ({ messageId }) => !Array.contains(escalated, messageId))).toBe(
      true,
    );
  });

  it("leaves escalated messages unplaced without a fallback", () => {
    const { placements, escalated } = runCascade({
      batchId: "b2",
      targets: [message({ id: "q1", text: "the vendor portal" })],
      stream: [],
      cards: [SPAM_CARD, PRICE_CARD],
      labels: new Map(),
      anchors: new Map(),
      similarity: tfidfSimilarity({ idf, cards: [SPAM_CARD, PRICE_CARD] }),
      thresholds: { accept: 0.99, margin: 0.9, provisional: 0.99 },
    });

    expect(placements).toEqual([]);
    expect(escalated).toEqual(["q1"]);
  });

  it("keeps an inline reply with its parent unless NEW clears the override threshold", () => {
    const drift = message({
      id: "d1",
      authorId: "theo",
      createdAt: at(30, 20),
      replyToId: "h1",
      text: "unrelated, but who owns the SSO bug?",
    });
    const cascade = (newBias: number) =>
      runCascade({
        batchId: "b3",
        targets: [drift],
        stream: [DKIM, drift],
        cards: [SPAM_CARD, PRICE_CARD],
        labels: new Map([["h1", { conversation: "c1", confidence: 1, provisional: false }]]),
        anchors: new Map(),
        similarity: tfidfSimilarity({ idf, cards: [SPAM_CARD, PRICE_CARD] }),
        weights: {
          ...DEFAULT_SCORER_WEIGHTS,
          new: { ...DEFAULT_SCORER_WEIGHTS.new, bias: newBias },
        },
      }).placements;

    expect(cascade(DEFAULT_SCORER_WEIGHTS.new.bias)).toMatchObject([
      { conversation: "c1", source: "tier0:inlineReply", overridable: true },
    ]);
    expect(cascade(12)).toMatchObject([
      { conversation: "new:msg-d1", source: "tier1:replyOverride", overridable: false },
    ]);
  });

  it("keeps an emoji reply with its parent's conversation now that tier 0 leaves emoji alone", () => {
    const thumbs = message({
      id: "e1",
      authorId: "theo",
      createdAt: at(30, 40),
      replyToId: "t1",
      text: "👍",
    });
    const { placements } = runCascade({
      batchId: "b4",
      targets: [thumbs],
      stream: [DKIM, BOUNCE, thumbs],
      cards: [SPAM_CARD, PRICE_CARD],
      labels: new Map([
        ["h1", { conversation: "c1", confidence: 1, provisional: false }],
        ["t1", { conversation: "c2", confidence: 0.9, provisional: false }],
      ]),
      anchors: new Map(),
      similarity: tfidfSimilarity({ idf, cards: [SPAM_CARD, PRICE_CARD] }),
      fallback: "bestGuess",
    });

    expect(placements).toMatchObject([{ messageId: "e1", conversation: "c2" }]);
  });
});
