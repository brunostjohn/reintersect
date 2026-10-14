import { describe, expect, it } from "@effect/vitest";
import { MODEL_TEXT_HEAD } from "@reintersect/chat-structuring/contract";
import { Array, Option } from "effect";
import { peopleName, pickPeople, referencedPeople } from "#circleChat/load/people";
import { dormantQueries } from "#circleChat/load/retrieval";
import { candidateCard, chatMessage } from "#circleChat/testFixtures";

describe("referencedPeople", () => {
  it("collects authors, mentions and everyone a card names", () => {
    expect(
      referencedPeople({
        messages: [chatMessage({ id: "m-1", authorId: "kai", mentions: ["noor", "kai"] })],
        cards: [
          candidateCard({
            id: "post-a",
            participants: [{ id: "ada", messageCount: 2, lastAt: "2026-10-10T09:00:00.000Z" }],
            waitingOn: ["theo"],
            openQuestions: [{ messageId: "m-0", askedBy: "mira", addressedTo: ["juno"] }],
            lastMessages: [chatMessage({ id: "m-0", authorId: "mira", mentions: ["lee"] })],
          }),
        ],
      }),
    ).toEqual(["kai", "noor", "ada", "theo", "mira", "juno", "lee"]);
  });
});

describe("pickPeople", () => {
  it("keeps only the people a request refers to", () => {
    expect(pickPeople({ kai: "Kai", noor: "Noor", ada: "Ada" }, ["ada", "kai", "ghost"])).toEqual({
      ada: "Ada",
      kai: "Kai",
    });
  });
});

describe("peopleName", () => {
  it("trims names, drops blank ones and caps them at 120 code points", () => {
    expect(peopleName("  Maya  ")).toEqual(Option.some("Maya"));
    expect(peopleName("   ")).toEqual(Option.none());
    expect(
      Option.map(peopleName("😀".repeat(130)), (name) => Array.fromIterable(name).length),
    ).toEqual(Option.some(120));
  });
});

describe("dormantQueries", () => {
  it("searches with the same code-point head the models see", () => {
    const [query] = dormantQueries([chatMessage({ id: "m-1", text: "🙂".repeat(700) })]);

    expect(Array.fromIterable(query?.text ?? "")).toHaveLength(MODEL_TEXT_HEAD + 1);
    expect(query?.text.endsWith("…")).toBe(true);
  });
});
