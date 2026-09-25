import { describe, expect, it } from "@effect/vitest";
import { isMarkdownTooComplex } from "./markdownComplexity";

const PARAGRAPH =
  "The queue owns the retry schedule and the worker only acknowledges an event after the conversation commits, so a crash replays the event instead of losing it. See the [runbook](https://example.com/runbook) and `ingestEvent`.\n\n";

const timedCheck = (markdown: string) => {
  const startedAt = performance.now();
  const tooComplex = isMarkdownTooComplex(markdown);

  return { tooComplex, elapsed: performance.now() - startedAt };
};

describe("isMarkdownTooComplex", () => {
  it.each([
    { label: '"*a " x 6500 (2.3 s unguarded under Bun)', markdown: "*a ".repeat(6500) },
    { label: '">" x 39000 (stack overflow unguarded)', markdown: ">".repeat(39_000) },
    { label: '"- > " x 9000 (stack overflow unguarded)', markdown: "- > ".repeat(9000) },
    { label: '"a\\n\\n" x 13333 (6.2 s unguarded under Bun)', markdown: "a\n\n".repeat(13_333) },
    { label: '"[" x 40000 (4.1 s unguarded under Bun)', markdown: "[".repeat(40_000) },
    { label: '"<" x 40000 (3.9 s unguarded under Bun)', markdown: "<".repeat(40_000) },
    {
      label: "2100 short blocks in 40k chars (420-450 ms unguarded under Bun)",
      markdown:
        "## Section\n\nSome **bold** text with a [link](https://example.com).\n\n- a\n- b\n\n"
          .repeat(560)
          .slice(0, 40_000),
    },
  ])("flags $label within 20 ms", ({ markdown }) => {
    const { tooComplex, elapsed } = timedCheck(markdown);

    expect(tooComplex).toBe(true);
    expect(elapsed).toBeLessThan(20);
  });

  it("accepts 16 nesting levels and flags 17", () => {
    expect(isMarkdownTooComplex(`${">".repeat(16)} deep`)).toBe(false);
    expect(isMarkdownTooComplex(`${">".repeat(17)} deep`)).toBe(true);
    expect(isMarkdownTooComplex(`${" ".repeat(64)}indented`)).toBe(false);
    expect(isMarkdownTooComplex(`${" ".repeat(68)}indented`)).toBe(true);
  });

  it("ignores indentation on blank lines", () => {
    expect(isMarkdownTooComplex(`first\n${" ".repeat(200)}\nsecond`)).toBe(false);
  });

  it("accepts 40k chars of prose paragraphs", () => {
    const markdown = PARAGRAPH.repeat(Math.floor(40_000 / PARAGRAPH.length));

    expect(markdown.length).toBeGreaterThan(39_000);
    expect(isMarkdownTooComplex(markdown)).toBe(false);
  });
});
