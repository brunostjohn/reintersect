import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { parseSegment } from "./sentences.ts";

const summary = (text: string, final = true) =>
  Array.map(parseSegment({ text, final }), ({ paragraph, text: sentence, cites }) => ({
    paragraph,
    text: sentence,
    cites,
  }));

describe("parseSegment", () => {
  it("reads each sentence with the keys that close it", () => {
    expect(
      summary("The launch moved to Friday. [[e3,e7]] Bo owns the checklist. [[a1]]"),
    ).toStrictEqual([
      { paragraph: 0, text: "The launch moved to Friday.", cites: ["e3", "e7"] },
      { paragraph: 0, text: "Bo owns the checklist.", cites: ["a1"] },
    ]);
  });

  it("moves punctuation written after the marker back onto the sentence", () => {
    expect(summary("The launch moved to Friday [[e3]]. Bo agreed [[e4]]!")).toStrictEqual([
      { paragraph: 0, text: "The launch moved to Friday.", cites: ["e3"] },
      { paragraph: 0, text: "Bo agreed!", cites: ["e4"] },
    ]);
  });

  it("leaves a sentence without its own marker uncited", () => {
    expect(summary("Nobody said this. The launch moved. [[e3]]")).toStrictEqual([
      { paragraph: 0, text: "Nobody said this.", cites: [] },
      { paragraph: 0, text: "The launch moved.", cites: ["e3"] },
    ]);
  });

  it("joins back to back markers onto one sentence", () => {
    expect(summary("The launch moved. [[e3]] [[e4, e3]]")).toStrictEqual([
      { paragraph: 0, text: "The launch moved.", cites: ["e3", "e4"] },
    ]);
  });

  it("numbers paragraphs from blank lines", () => {
    expect(summary("First one. [[e1]]\n\nSecond one. [[e2]]\nThird one. [[e3]]")).toStrictEqual([
      { paragraph: 0, text: "First one.", cites: ["e1"] },
      { paragraph: 1, text: "Second one.", cites: ["e2"] },
      { paragraph: 2, text: "Third one.", cites: ["e3"] },
    ]);
  });

  it("waits for the marker while the stream is open and keeps the tail when it ends", () => {
    const open = "The launch moved. [[e3]] Bo is still typ";

    expect(summary(open, false)).toStrictEqual([
      { paragraph: 0, text: "The launch moved.", cites: ["e3"] },
    ]);
    expect(summary(open, true)).toStrictEqual([
      { paragraph: 0, text: "The launch moved.", cites: ["e3"] },
      { paragraph: 0, text: "Bo is still typ", cites: [] },
    ]);
  });

  it("treats a half written marker as text", () => {
    expect(summary("The launch moved. [[e3", false)).toStrictEqual([]);
    expect(summary("The launch moved. [[e3", true)).toStrictEqual([
      { paragraph: 0, text: "The launch moved.", cites: [] },
      { paragraph: 0, text: "[[e3", cites: [] },
    ]);
  });
});
