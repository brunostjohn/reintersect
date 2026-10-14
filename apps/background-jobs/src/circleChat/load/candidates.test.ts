import type { LoadedCard } from "#circleChat/load/cards";
import type { DormantHit } from "#circleChat/load/retrieval";
import { describe, expect, it } from "@effect/vitest";
import { CANDIDATE_CARDS_MAX, RETRIEVED_CARDS_MAX } from "@reintersect/chat-structuring/contract";
import { Array } from "effect";
import { candidateCards, orderLive, withCardExtras } from "#circleChat/load/candidates";
import { dormantQueries } from "#circleChat/load/retrieval";
import { BASE_MS, candidateCard, chatMessage, minutesAfter } from "#circleChat/testFixtures";

const loaded = (id: string, createdMinutes: number, activeMinutes: number): LoadedCard => {
  const { candidateSource: _source, ...card } = candidateCard({
    id,
    lastActivityAt: minutesAfter(activeMinutes),
  });

  return { card, createdAtMs: BASE_MS + createdMinutes * 60_000 };
};

const target = chatMessage({ id: "t-1", authorId: "maya", text: "back to the pricing migration" });

const hit = (postId: string, score: number): DormantHit => ({ messageId: "t-1", postId, score });

describe("orderLive", () => {
  it("keeps the most active cards and orders them by creation for a stable prefix", () => {
    const live = [loaded("late", 30, 1), loaded("early", 10, 5), loaded("idle", 20, -90)];

    expect(Array.map(orderLive(live, 2), ({ id }) => id)).toEqual(["early", "late"]);
  });
});

describe("candidateCards", () => {
  it("caps the total at 20 with at most 6 retrieved cards after the live ones", () => {
    const live = Array.makeBy(25, (index) => loaded(`live-${index}`, index, index));
    const dormant = Array.makeBy(9, (index) =>
      loaded(`dormant-${index}`, -500 - index, -400 - index),
    );
    const hits = Array.makeBy(9, (index) => hit(`dormant-${index}`, 0.9 - index * 0.05));

    const cards = candidateCards({ targets: [target], live, dormant, hits });
    const retrieved = Array.filter(cards, ({ candidateSource }) => candidateSource === "retrieved");

    expect(cards).toHaveLength(CANDIDATE_CARDS_MAX);
    expect(retrieved).toHaveLength(RETRIEVED_CARDS_MAX);
    expect(Array.map(retrieved, ({ id, retrievalRank }) => [id, retrievalRank])).toEqual(
      Array.makeBy(6, (index) => [`dormant-${index}`, index]),
    );
    expect(Array.map(Array.take(cards, 14), ({ id }) => id)).toEqual(
      Array.makeBy(14, (index) => `live-${index + 11}`),
    );
  });

  it("boosts dormant cards waiting on the author, even without a search hit", () => {
    const waiting = {
      ...loaded("waiting", -300, -200),
      card: { ...loaded("waiting", -300, -200).card, waitingOn: ["maya"] },
    };
    const cards = candidateCards({
      targets: [target],
      live: [],
      dormant: [loaded("lexical", -100, -50), waiting, loaded("unrelated", -10, -5)],
      hits: [hit("lexical", 0.2)],
    });

    expect(Array.map(cards, ({ id, retrievalRank }) => [id, retrievalRank])).toEqual([
      ["waiting", 0],
      ["lexical", 1],
    ]);
  });

  it("never retrieves a card that is already live", () => {
    const cards = candidateCards({
      targets: [target],
      live: [loaded("shared", 0, 0)],
      dormant: [loaded("shared", 0, 0)],
      hits: [hit("shared", 0.9)],
    });

    expect(Array.map(cards, ({ id, candidateSource }) => [id, candidateSource])).toEqual([
      ["shared", "live"],
    ]);
  });

  it("fills in references and the last three messages", () => {
    const [card] = withCardExtras([candidateCard({ id: "post-a" })], {
      references: new Map([["post-a", ["github:pr:2118"]]]),
      lastMessages: new Map([
        ["post-a", Array.makeBy(5, (index) => chatMessage({ id: `m-${index}` }))],
      ]),
    });

    expect(card?.references).toEqual(["github:pr:2118"]);
    expect(Array.map(card?.lastMessages ?? [], ({ id }) => id)).toEqual(["m-2", "m-3", "m-4"]);
  });
});

describe("dormantQueries", () => {
  it("searches with each target's model text and skips empty ones", () => {
    expect(dormantQueries([target, chatMessage({ id: "t-2", text: "   " })])).toEqual([
      { messageId: "t-1", text: "back to the pricing migration" },
    ]);
  });
});
