import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import {
  agentChatUnitText,
  CONVERSATION_TEXT_MESSAGES,
  callUnitText,
  codingSessionUnitText,
  conversationUnitText,
  STORY_UNIT_EXCERPT_MAX_CHARS,
  STORY_UNIT_LINE_MAX_CHARS,
  STORY_UNIT_TEXT_MAX_CHARS,
  storyUnitText,
  storyUnitTextHash,
} from "./text.ts";

const codePoints = (text: string) => Array.fromIterable(text).length;

describe("storyUnitText", () => {
  it("collapses whitespace and drops empty parts", () => {
    expect(storyUnitText(["  Pricing\n\nlaunch ", "", "   ", "Ship\tit"])).toBe(
      "Pricing launch\nShip it",
    );
  });

  it("stops at 1200 characters", () => {
    const text = storyUnitText([
      "a".repeat(STORY_UNIT_TEXT_MAX_CHARS),
      "this part is cut off entirely",
    ]);

    expect(text).toBe("a".repeat(STORY_UNIT_TEXT_MAX_CHARS));
  });

  it("never splits a character made of two code units", () => {
    const text = storyUnitText([`${"a".repeat(STORY_UNIT_TEXT_MAX_CHARS - 1)}😀b`]);

    expect(codePoints(text)).toBe(STORY_UNIT_TEXT_MAX_CHARS);
    expect(text.endsWith("😀")).toBe(true);
  });
});

describe("storyUnitTextHash", () => {
  it("is the sha256 hex digest of the text", () => {
    expect(storyUnitTextHash("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("changes when the text changes", () => {
    expect(storyUnitTextHash("Pricing launch")).not.toBe(storyUnitTextHash("Pricing launch!"));
  });
});

describe("conversationUnitText", () => {
  it("puts the card lines first, then the first six messages that have text", () => {
    const messages = [
      "",
      ...Array.makeBy(CONVERSATION_TEXT_MESSAGES + 2, (index) => `message ${index + 1}`),
    ];
    const text = conversationUnitText({
      title: "Pricing page launch",
      whereStands: Option.some("Copy is ready, design is waiting on legal"),
      agreedStatement: Option.none(),
      decisionTitle: Option.some("Launch on the 14th"),
      messages,
    });

    expect(text.split("\n")).toStrictEqual([
      "Pricing page launch",
      "Copy is ready, design is waiting on legal",
      "Launch on the 14th",
      "message 1",
      "message 2",
      "message 3",
      "message 4",
      "message 5",
      "message 6",
    ]);
  });

  it("clips each message to a line", () => {
    const text = conversationUnitText({
      title: "Pricing",
      whereStands: Option.none(),
      agreedStatement: Option.none(),
      decisionTitle: Option.none(),
      messages: ["b".repeat(STORY_UNIT_LINE_MAX_CHARS + 50)],
    });

    expect(text).toBe(`Pricing\n${"b".repeat(STORY_UNIT_LINE_MAX_CHARS)}`);
  });
});

describe("callUnitText", () => {
  it("lists the title, the headline, the topic titles, then the topic items", () => {
    const text = callUnitText({
      title: Option.some("Weekly pricing sync"),
      headline: Option.some("Pricing moves to usage tiers"),
      topics: [
        { title: "Tiers", items: ["Three tiers", "Free stays"] },
        { title: "Launch date", items: ["The 14th"] },
      ],
    });

    expect(text.split("\n")).toStrictEqual([
      "Weekly pricing sync",
      "Pricing moves to usage tiers",
      "Tiers",
      "Launch date",
      "Three tiers",
      "Free stays",
      "The 14th",
    ]);
  });
});

describe("codingSessionUnitText", () => {
  it("is the prompts alone, one line each, clipped to a line", () => {
    expect(
      codingSessionUnitText([
        "fix the digest\n\nfor web",
        "d".repeat(STORY_UNIT_LINE_MAX_CHARS + 5),
      ]),
    ).toBe(`fix the digest for web\n${"d".repeat(STORY_UNIT_LINE_MAX_CHARS)}`);
  });
});

describe("agentChatUnitText", () => {
  it("excerpts the summary, the first prompt and the final answer", () => {
    const text = agentChatUnitText({
      title: Option.some("Usage tier research"),
      summary: Option.some("c".repeat(STORY_UNIT_EXCERPT_MAX_CHARS + 10)),
      firstUserMessage: Option.some("What do competitors charge?"),
      finalAnswer: Option.none(),
    });

    expect(text.split("\n")).toStrictEqual([
      "Usage tier research",
      "c".repeat(STORY_UNIT_EXCERPT_MAX_CHARS),
      "What do competitors charge?",
    ]);
  });
});
