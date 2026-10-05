import { describe, expect, it } from "vitest";
import { matchTokens, pickMatchedField } from "./snippet";

const render = (tokens: ReturnType<typeof matchTokens>) =>
  tokens.map((token) => (token.highlighted ? `[${token.text}]` : token.text)).join("");

describe("matchTokens", () => {
  it("converts UTF-8 byte offsets before slicing Unicode text", () => {
    const text = "🚀 Café — ship résumé today";
    const encoder = new TextEncoder();
    const start = encoder.encode("🚀 Café — ship ").length;
    const { length } = encoder.encode("résumé");

    expect(render(matchTokens(text, [{ start, length }]))).toBe("🚀 Café — ship [résumé] today");
  });

  it("keeps a match when the context window falls inside its word", () => {
    expect(render(matchTokens("prefix abcdefghij target", [{ start: 10, length: 3 }], 2))).toBe(
      "…bc[def]ghij target",
    );
  });

  it("returns no tokens without matches", () => {
    expect(matchTokens("hello world", [])).toEqual([]);
  });

  it("highlights matches and keeps surrounding text", () => {
    const tokens = matchTokens("ship the launch plan", [
      { start: 0, length: 4 },
      { start: 9, length: 6 },
    ]);

    expect(tokens).toEqual([
      { text: "ship", highlighted: true },
      { text: " the ", highlighted: false },
      { text: "launch", highlighted: true },
      { text: " plan", highlighted: false },
    ]);
  });

  it("does not emit a trailing text token when the match ends the text", () => {
    expect(matchTokens("go launch", [{ start: 3, length: 6 }])).toEqual([
      { text: "go ", highlighted: false },
      { text: "launch", highlighted: true },
    ]);
  });

  it("keeps the whole prefix when the match is within the context window", () => {
    const text = `${"a".repeat(10)} match`;

    expect(render(matchTokens(text, [{ start: 11, length: 5 }], 20))).toBe(
      `${"a".repeat(10)} [match]`,
    );
  });

  it("truncates to the next word boundary with an ellipsis", () => {
    const text = "one two three four five six seven eight target end";
    const start = text.indexOf("target");
    const tokens = matchTokens(text, [{ start, length: 6 }], 10);

    expect(tokens[0]).toEqual({ text: "…", highlighted: false });
    expect(render(tokens)).toBe("…eight [target] end");
  });

  it("starts exactly at the window when no later space exists", () => {
    const text = `${"x".repeat(30)}target`;
    const tokens = matchTokens(text, [{ start: 30, length: 6 }], 10);

    expect(render(tokens)).toBe(`…${"x".repeat(10)}[target]`);
  });

  it("does not truncate when the window starts exactly at zero", () => {
    const text = "0123456789target";

    expect(render(matchTokens(text, [{ start: 10, length: 6 }], 10))).toBe("0123456789[target]");
  });

  it("uses a 50 character context by default", () => {
    const text = `${"word ".repeat(20)}target`;
    const start = text.indexOf("target");
    const rendered = render(matchTokens(text, [{ start, length: 6 }]));

    expect(rendered.startsWith("…")).toBe(true);
    expect(rendered.length).toBeLessThanOrEqual(1 + 50 + 8);
  });

  it("emits adjacent matches without an empty gap token", () => {
    const tokens = matchTokens("abcd", [
      { start: 0, length: 2 },
      { start: 2, length: 2 },
    ]);

    expect(tokens).toEqual([
      { text: "ab", highlighted: true },
      { text: "cd", highlighted: true },
    ]);
  });
});

describe("pickMatchedField", () => {
  const fields = ["decisionTitle", "contentWithoutMarkdown", "summaryWithoutMarkdown"] as const;

  it("picks the first field in priority order that has matches and text", () => {
    const hit = {
      decisionTitle: "Ship",
      contentWithoutMarkdown: "we should ship",
      summaryWithoutMarkdown: "ship summary",
      _matchesPosition: {
        contentWithoutMarkdown: [{ start: 10, length: 4 }],
        summaryWithoutMarkdown: [{ start: 0, length: 4 }],
      },
    };

    expect(pickMatchedField(hit, fields)).toEqual({
      field: "contentWithoutMarkdown",
      text: "we should ship",
      matches: [{ start: 10, length: 4 }],
    });
  });

  it("skips fields whose text is missing", () => {
    const hit = {
      summaryWithoutMarkdown: "ship summary",
      _matchesPosition: {
        decisionTitle: [{ start: 0, length: 4 }],
        summaryWithoutMarkdown: [{ start: 0, length: 4 }],
      },
    };

    expect(pickMatchedField(hit, fields)?.field).toBe("summaryWithoutMarkdown");
  });

  it("returns null without match positions", () => {
    expect(pickMatchedField({ decisionTitle: "Ship" }, fields)).toBeNull();
    expect(pickMatchedField({ decisionTitle: "Ship", _matchesPosition: {} }, fields)).toBeNull();
  });
});
