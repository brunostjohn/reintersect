import { describe, expect, it } from "vitest";
import { quoteExcerpt, quoteRange } from "./quoteExcerpt";

describe("quote excerpts", () => {
  it("matches literal punctuation, casing and normalized whitespace", () => {
    expect(quoteRange("Before `@smoke`  already\nworks. After", "`@smoke` already works.")).toEqual(
      { from: 7, to: 31 },
    );
    expect(quoteRange("Keep (a+b) [safe].", "(A+B) [safe]")).toEqual({ from: 5, to: 17 });
  });

  it("keeps a short containing Markdown block without cutting its syntax", () => {
    const paragraph = "Sentence before. The **chosen quote** is still bold. Sentence after.";
    expect(quoteExcerpt(`Intro.\n\n${paragraph}\n\nUnrelated.`, "chosen quote")).toBe(paragraph);
    expect(
      quoteExcerpt(
        "Before.\n\n```ts\nfirst();\nimportant();\nlast();\n```\n\nAfter.",
        "important();",
      ),
    ).toBe("```ts\nfirst();\nimportant();\nlast();\n```");
    expect(quoteExcerpt("Changed source", "Saved quote")).toBe("Saved quote");
  });

  it("bounds long blocks to whole words around the quote with ellipses", () => {
    const before = "Earlier transcript line.\n".repeat(400);
    const after = "\nLater transcript line.".repeat(400);
    const excerpt = quoteExcerpt(
      `${before}Mira: we ship the pilot on Friday.${after}`,
      "ship the pilot",
    );

    expect(excerpt.startsWith("…")).toBe(true);
    expect(excerpt.endsWith("…")).toBe(true);
    expect(excerpt).toContain("Mira: we ship the pilot on Friday.");
    expect(excerpt.length).toBeLessThanOrEqual("ship the pilot".length + 2 * 90 + 2);
    expect(excerpt).not.toMatch(/^…\S*[a-z]ranscript/u);
    expect(excerpt).toMatch(/^…\S+ /u);
  });

  it("omits the leading ellipsis when the quote opens its block", () => {
    const excerpt = quoteExcerpt(
      `Decision: keep the pilot. ${"More detail ".repeat(40)}`,
      "Decision:",
    );

    expect(excerpt.startsWith("Decision: keep the pilot.")).toBe(true);
    expect(excerpt.endsWith("…")).toBe(true);
  });
});
