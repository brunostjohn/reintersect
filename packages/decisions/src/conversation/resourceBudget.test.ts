import { describe, expect, it } from "vitest";
import { applyResourceBudget, encodedLength, truncateText } from "./resourceBudget";
import { DECISION_RESOURCE_PARTS_MAX } from "./schemas";

const part = (partId: string, kind: "body" | "comment" | "transcript", length: number) => ({
  partId,
  kind,
  author: null,
  bot: false,
  url: null,
  text: "x".repeat(length),
  createdAt: null,
});

const UNLIMITED = { limit: 1_000_000, textLimit: 1_000_000 };

describe("applyResourceBudget", () => {
  it.each([DECISION_RESOURCE_PARTS_MAX, DECISION_RESOURCE_PARTS_MAX + 1])(
    "caps %s short parts at the schema limit, keeping the lead part and the newest parts",
    (count) => {
      const parts = Array.from({ length: count }, (_, index) =>
        part(`comment:${index}`, "comment", 10),
      );
      const result = applyResourceBudget({ parts, ...UNLIMITED });
      const expected = [parts[0], ...parts.slice(count - DECISION_RESOURCE_PARTS_MAX + 1)];

      expect(result.parts.map(({ partId }) => partId)).toEqual(
        expected.map((item) => item?.partId),
      );
      expect(result.omittedKinds).toEqual(count > DECISION_RESOURCE_PARTS_MAX ? ["comment"] : []);
      expect(result.truncated).toBe(false);
    },
  );

  it("preserves source truncation when the captured part fits", () => {
    const source = { ...part("body:v2", "body", 100), truncated: true };
    const result = applyResourceBudget({ parts: [source], ...UNLIMITED });

    expect(result.parts).toEqual([source]);
    expect(result).toMatchObject({ omittedKinds: [], truncated: true });
  });

  it("charges each kept part its encoded size", () => {
    const parts = [part("body", "body", 100), part("comment:1", "comment", 50)];
    const result = applyResourceBudget({ parts, ...UNLIMITED });

    expect(result.parts.map((item) => [item.partId, item.truncated])).toEqual([
      ["body", false],
      ["comment:1", false],
    ]);
    expect(result.used).toBe(
      result.parts.reduce((total, item) => total + encodedLength(item) + 1, 0),
    );
  });

  it("keeps the newest discussion when the text limit cuts older parts", () => {
    const result = applyResourceBudget({
      parts: [
        part("body", "body", 500),
        part("comment:1", "comment", 900),
        part("comment:2", "comment", 10),
        part("comment:3", "comment", 10),
      ],
      limit: 1_000_000,
      textLimit: 1000,
    });

    expect(result.parts.map((item) => [item.partId, item.text.length, item.truncated])).toEqual([
      ["body", 500, false],
      ["comment:1", 480, true],
      ["comment:2", 10, false],
      ["comment:3", 10, false],
    ]);
    expect(result.omittedKinds).toEqual([]);
    expect(result.truncated).toBe(true);
  });

  it("omits every older part once a part is truncated", () => {
    const result = applyResourceBudget({
      parts: [
        part("body", "body", 500),
        part("comment:1", "comment", 10),
        part("comment:2", "comment", 900),
        part("comment:3", "comment", 10),
      ],
      limit: 1_000_000,
      textLimit: 1000,
    });

    expect(result.parts.map((item) => [item.partId, item.truncated])).toEqual([
      ["body", false],
      ["comment:2", true],
      ["comment:3", false],
    ]);
    expect(result.omittedKinds).toEqual(["comment"]);
  });

  it("fits truncated text to the encoded room, counting escapes", () => {
    const quoted = { ...part("body", "body", 0), text: '"'.repeat(2000) };
    const result = applyResourceBudget({ parts: [quoted], limit: 1000, textLimit: 40_000 });
    const [kept] = result.parts;

    expect(kept?.truncated).toBe(true);
    expect(result.used).toBeLessThanOrEqual(1000);
    expect(encodedLength(kept) + 1).toBe(result.used);
  });

  it("omits rather than truncates when too little budget remains for a useful excerpt", () => {
    const result = applyResourceBudget({
      parts: [part("body", "body", 950), part("comment:1", "comment", 400)],
      limit: 1_000_000,
      textLimit: 1000,
    });

    expect(result.parts.map((item) => item.partId)).toEqual(["body"]);
    expect(result.omittedKinds).toEqual(["comment"]);
    expect(result.truncated).toBe(false);
  });

  it("returns no parts when the limit is already spent", () => {
    const result = applyResourceBudget({
      parts: [part("body", "body", 10)],
      limit: 0,
      textLimit: 0,
    });

    expect(result.parts).toEqual([]);
    expect(result.omittedKinds).toEqual(["body"]);
  });
});

describe("truncateText", () => {
  it("never leaves a lone high surrogate at the cut", () => {
    expect(truncateText("a😀b", 2)).toBe("a");
    expect(truncateText("a😀b", 3)).toBe("a😀");
    expect(truncateText("short", 10)).toBe("short");
  });
});
