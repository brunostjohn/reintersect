import { describe, expect, it } from "vitest";
import { PREVIEW_TEXT_MAX_LENGTH, truncatePreviewText } from "./previewFields.ts";

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

const isWellFormed = (text: string) => !LONE_SURROGATE.test(text);

const ALPHABET = ["a", "Z", " ", "é", "中", "\n", "😀", "𝒜", "👩‍💻", "🇮🇪"];

const randomStrings = (count: number) => {
  const next = (seed: number) => (seed * 1_103_515_245 + 12_345) % 2_147_483_648;

  return Array.from({ length: count }, (_unused, index) => {
    const pieces = Array.from({ length: (index * 7) % 61 }, (_piece, offset) => {
      const pick = next(index * 1009 + offset * 31 + 1) % ALPHABET.length;

      return ALPHABET[pick];
    });

    return pieces.join("");
  });
};

describe("truncatePreviewText", () => {
  it("returns text within the limit unchanged", () => {
    expect(truncatePreviewText("short")).toBe("short");
    expect(truncatePreviewText("a".repeat(PREVIEW_TEXT_MAX_LENGTH))).toHaveLength(
      PREVIEW_TEXT_MAX_LENGTH,
    );
  });

  it("cuts long text to the limit with an ellipsis", () => {
    expect(truncatePreviewText("a".repeat(20), 10)).toBe(`${"a".repeat(9)}…`);
  });

  it("never splits an emoji that straddles the cut", () => {
    const text = `${"a".repeat(8)}😀${"b".repeat(10)}`;
    const truncated = truncatePreviewText(text, 10);

    expect(truncated).toBe(`${"a".repeat(8)}…`);
    expect(isWellFormed(truncated)).toBe(true);
  });

  it("keeps an emoji that ends right at the cut", () => {
    expect(truncatePreviewText(`${"a".repeat(7)}😀${"b".repeat(10)}`, 10)).toBe(
      `${"a".repeat(7)}😀…`,
    );
  });

  it("stays within the limit and well formed for text full of astral characters", () => {
    const failures = randomStrings(400).flatMap((text) =>
      [2, 3, 5, 10, 17, 40].flatMap((maxLength) => {
        const truncated = truncatePreviewText(text, maxLength);
        const prefix = truncated.endsWith("…") ? truncated.slice(0, -1) : truncated;
        const valid =
          truncated.length <= maxLength &&
          isWellFormed(truncated) &&
          text.startsWith(prefix) &&
          (text.length <= maxLength ? truncated === text : truncated.endsWith("…"));

        return valid ? [] : [{ text, maxLength, truncated }];
      }),
    );

    expect(failures).toStrictEqual([]);
  });
});
