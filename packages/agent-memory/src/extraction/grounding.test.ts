import type { MemoryNewMessageSource } from "#source/types";
import { describe, expect, it } from "vitest";
import { groundQuote, groundSource, normalizeQuote } from "./grounding";

const MESSAGE_TEXT =
  "I keep **PRs** under 750 lines of source and split them otherwise.\nThe rewrite ships this week.";

const message = {
  handle: "s1",
  from: "m1",
  role: "person",
  observedOn: "2026-09-12",
  context: false,
  evidenceFor: null,
  repositoryHandle: null,
  text: MESSAGE_TEXT,
  servingRequestOf: null,
} satisfies MemoryNewMessageSource;

describe("normalizeQuote", () => {
  it("drops markdown emphasis, collapses whitespace and casefolds", () => {
    expect(normalizeQuote("  **Keep**   _PRs_ `small`  ")).toBe("keep prs small");
  });

  it("applies NFKC", () => {
    expect(normalizeQuote("\ufb01le")).toBe("file");
  });
});

describe("groundQuote", () => {
  it.each([
    { name: "verbatim", quote: "under 750 lines of source" },
    { name: "re-wrapped whitespace", quote: "under 750 lines\n   of source" },
    { name: "stripped emphasis", quote: "I keep PRs under 750 lines" },
    { name: "added emphasis", quote: "I keep **PRs** under _750 lines_" },
    { name: "different case", quote: "UNDER 750 LINES OF SOURCE" },
  ])("accepts a $name quote", ({ quote }) => {
    expect(groundQuote({ quote, messageText: MESSAGE_TEXT })).toBe(true);
  });

  it("grounds a quote carrying an underscored custom emoji shortcode", () => {
    expect(
      groundQuote({
        quote: "the release bot posts :party_parrot: when a deploy lands",
        messageText: "Heads up: the release bot posts :party_parrot: when a deploy lands.",
      }),
    ).toBe(true);
  });

  it.each([
    { name: "paraphrase", quote: "Bruno keeps pull requests small" },
    { name: "invented number", quote: "under 500 lines of source" },
    { name: "empty", quote: "   " },
  ])("rejects a $name quote", ({ quote }) => {
    expect(groundQuote({ quote, messageText: MESSAGE_TEXT })).toBe(false);
  });
});

describe("groundSource", () => {
  it("keeps a verbatim quote", () => {
    expect(groundSource({ message, quote: "under 750 lines of source" })).toStrictEqual({
      outcome: "grounded",
      quote: "under 750 lines of source",
    });
  });

  it("keeps a source that carries no quote", () => {
    expect(groundSource({ message, quote: null })).toStrictEqual({
      outcome: "grounded",
      quote: null,
    });
  });

  it("drops a quote that is not in the message", () => {
    expect(groundSource({ message, quote: "Bruno keeps pull requests small" })).toStrictEqual({
      outcome: "quote_not_verbatim",
      quote: null,
    });
  });

  it("rejects a background message", () => {
    expect(groundSource({ message: { ...message, context: true }, quote: null })).toStrictEqual({
      outcome: "context_message",
    });
  });
});
