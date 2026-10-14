import type { ChatMessage, ConversationCard } from "#contract/index";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { tfidfSimilarity } from "./similarity.ts";
import { buildIdf, cosine, idfOf, tfidfVector, tokenize } from "./tfidf.ts";

const message = (
  id: string,
  text: string,
  references: ReadonlyArray<string> = [],
): ChatMessage => ({
  id,
  authorId: "ada",
  authorKind: "member",
  createdAt: "2026-10-05T09:00:00.000Z",
  text,
  mentions: [],
  references,
  attachments: [],
  reactions: [],
  source: "native",
});

const card = (id: string, title: string, lastText: string): ConversationCard => ({
  id,
  title,
  line: "",
  status: "discussing",
  explicit: false,
  participants: [],
  openQuestions: [],
  waitingOn: [],
  references: [],
  lastMessages: [message(`${id}-last`, lastText)],
  messageCount: 2,
  lastActivityAt: "2026-10-05T08:59:00.000Z",
});

describe("tokenize", () => {
  it("drops stopwords, mentions and short words, stems plurals and keeps references", () => {
    expect(
      tokenize("@Kai the invite emails are going to spam [ref:github:pr:2084] again", [
        "github:pr:2084",
      ]),
    ).toEqual(["invite", "email", "going", "spam", "ref:github:pr:2084"]);
  });
});

describe("tf-idf", () => {
  const documents = [
    tokenize("invite emails land in spam"),
    tokenize("pricing page banner for teams"),
    tokenize("spam filter on gmail"),
  ];
  const idf = buildIdf(documents);

  it("weights rare terms above common ones", () => {
    expect(idfOf(idf, "pricing")).toBeGreaterThan(idfOf(idf, "spam"));
    expect(idfOf(idf, "unseen")).toBeGreaterThan(idfOf(idf, "pricing"));
  });

  it("builds unit vectors whose cosine is 1 with themselves and 0 without overlap", () => {
    const spam = tfidfVector(idf, tokenize("gmail spam spam"));
    const pricing = tfidfVector(idf, tokenize("pricing banner"));
    const norm = Math.hypot(...Array.fromIterable(spam.values()));

    expect(norm).toBeCloseTo(1, 10);
    expect(cosine(spam, spam)).toBeCloseTo(1, 10);
    expect(cosine(spam, pricing)).toBe(0);
  });

  it("gives empty text a zero similarity", () => {
    expect(cosine(tfidfVector(idf, tokenize("")), tfidfVector(idf, tokenize("spam")))).toBe(0);
  });
});

describe("tfidfSimilarity", () => {
  const cards = [
    card("c1", "Invite emails landing in spam", "gmail still flags the invite"),
    card("c2", "Team plan price", "15 a seat with a launch discount"),
  ];
  const idf = buildIdf(
    Array.map([...cards, ...cards], ({ title, lastMessages }) =>
      tokenize(`${title} ${lastMessages[0]?.text ?? ""}`),
    ),
  );
  const similarity = tfidfSimilarity({
    idf,
    cards,
    documents: new Map([["c2", "discount for the first 50 teams"]]),
  });

  it("scores a message closest to the card that shares its words", () => {
    const text = message("m1", "is gmail still sending our invites to spam?");

    expect(similarity.card(text, cards[0])).toBeGreaterThan(similarity.card(text, cards[1]));
  });

  it("uses the extra card document and the last message", () => {
    const text = message("m2", "keep the discount for 50 teams");
    const [, live] = cards;

    expect(similarity.card(text, live)).toBeGreaterThan(0);
    expect(similarity.last(text, live)).toBeGreaterThan(0);
    expect(similarity.message(text, message("m3", "the discount"))).toBeGreaterThan(0);
  });
});
