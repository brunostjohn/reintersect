import { describe, expect, it } from "vitest";
import { looksLikeQuestion } from "./question";

describe("looksLikeQuestion", () => {
  it.each([
    "roadmap?",
    "who owns billing",
    "What shipped last week",
    "  how do refunds work  ",
    "¿where is the spec",
    '"why did we pick postgres',
    "is the launch on track",
    "Should we migrate",
    "might this break",
    "one two three four five six",
  ])("treats %j as a question", (query) => {
    expect(looksLikeQuestion(query)).toBe(true);
  });

  it.each([
    "",
    "   ",
    "roadmap",
    "billing owner",
    "whoever",
    "island notes",
    "one two three four five",
    "launch? plan",
  ])("treats %j as a lookup", (query) => {
    expect(looksLikeQuestion(query)).toBe(false);
  });
});
