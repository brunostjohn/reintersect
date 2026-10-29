import { describe, expect, it } from "vitest";
import { storyMemoTurns } from "./storyMemos";

const line = (speaker: string, text: string) => ({ speaker, probable: false, text });

const guessed = (speaker: string, text: string) => ({ speaker, probable: true, text });

describe("storyMemoTurns", () => {
  it("folds a speaker's consecutive lines into one turn and keeps the order", () => {
    expect(
      storyMemoTurns({
        lines: [
          line("Theo Park", "Quick one before Thursday."),
          line("Theo Park", " The build waits on review. "),
          line("Voice 2", "Support needs the article."),
          line("Theo Park", "Then the date holds."),
        ],
      }),
    ).toEqual([
      {
        key: 0,
        speaker: "Theo Park",
        text: "Quick one before Thursday. The build waits on review.",
      },
      { key: 1, speaker: "Voice 2", text: "Support needs the article." },
      { key: 2, speaker: "Theo Park", text: "Then the date holds." },
    ]);
  });

  it("reads a guessed speaker as probably them, apart from a sure line by the same name", () => {
    expect(
      storyMemoTurns({
        lines: [guessed("Sam Lee", "I can send it tonight."), line("Sam Lee", "Done.")],
      }),
    ).toEqual([
      { key: 0, speaker: "Probably Sam Lee", text: "I can send it tonight." },
      { key: 1, speaker: "Sam Lee", text: "Done." },
    ]);
  });

  it("has no turns for a memo without lines", () => {
    expect(storyMemoTurns({ lines: [] })).toEqual([]);
  });
});
