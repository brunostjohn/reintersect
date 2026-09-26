import { Either } from "effect";
import { describe, expect, it } from "vitest";
import {
  createTextAnchor,
  decodeTextAnchor,
  remapTextAnchor,
  resolveTextAnchor,
  type TextAnchor,
  textAnchorKey,
} from "#isomorphic/anchor/index.ts";

const anchorOn = (text: string, exact: string) => {
  const start = text.indexOf(exact);
  return createTextAnchor({ text, start, end: start + exact.length });
};

const remap = (oldText: string, newText: string, anchor: TextAnchor) => {
  const remapped = remapTextAnchor({ oldText, newText, anchor });
  expect(Either.isRight(decodeTextAnchor(remapped))).toBe(true);
  return remapped;
};

describe("remapTextAnchor", () => {
  const oldText = "First paragraph here.\nThe important claim is true.\n";
  const anchor = anchorOn(oldText, "important claim");

  it("keeps the span when text is appended after it", () => {
    const newText = `${oldText}A new closing line.\n`;
    const remapped = remap(oldText, newText, anchor);

    expect(remapped.start).toBe(anchor.start);
    expect(remapped.exact).toBe("important claim");
  });

  it("shifts the span when text is prepended", () => {
    const newText = `Preface.\n${oldText}`;
    const remapped = remap(oldText, newText, anchor);

    expect(remapped.start).toBe(anchor.start + 9);
    expect(remapped.exact).toBe("important claim");
    expect(remapped.prefix.endsWith("The ")).toBe(true);
  });

  it("grows the span for an insertion inside it", () => {
    const newText = oldText.replace("important claim", "important central claim");

    expect(remap(oldText, newText, anchor).exact).toBe("important central claim");
  });

  it("follows a typo fix inside the span", () => {
    const typoText = "The importnat claim is true.\n";
    const remapped = remap(
      typoText,
      "The important claim is true.\n",
      anchorOn(typoText, "importnat claim"),
    );

    expect(remapped.exact).toBe("important claim");
    expect(remapped.start).toBe(4);
  });

  it("is unaffected by edits in another paragraph after it", () => {
    const text = "The important claim is true.\nSecond paragraph.\n";
    const newText = "The important claim is true.\nSecond, rewritten paragraph!\n";
    const remapped = remap(text, newText, anchorOn(text, "important claim"));

    expect(remapped.start).toBe(4);
    expect(remapped.exact).toBe("important claim");
  });

  it("shifts for edits in another paragraph before it", () => {
    const newText = oldText.replace("First paragraph", "First, much longer paragraph");
    const remapped = remap(oldText, newText, anchor);

    expect(remapped.exact).toBe("important claim");
    expect(remapped.start).toBe(newText.indexOf("important claim"));
  });

  it("still resolves after a paragraph reorder", () => {
    const newText = "The important claim is true.\nFirst paragraph here.\n";
    const remapped = remap(oldText, newText, anchor);

    expect(resolveTextAnchor({ text: newText, anchor: remapped })).toEqual({
      start: 4,
      end: 19,
    });
  });

  it("shrinks the span to its surviving part after a partial delete", () => {
    const newText = oldText.replace("important claim", "important");

    expect(remap(oldText, newText, anchor).exact).toBe("important ");
  });

  it("returns the original anchor when the span is deleted", () => {
    const newText = oldText.replace("important claim", "");

    expect(remap(oldText, newText, anchor)).toBe(anchor);
  });

  it("does not extend the span for insertions exactly at its boundaries", () => {
    const text = "abc XYZ def";
    const boundaryAnchor = anchorOn(text, "XYZ");

    const atStart = remap(text, "abc __XYZ def", boundaryAnchor);
    expect(atStart).toMatchObject({ exact: "XYZ", start: 6 });

    const atEnd = remap(text, "abc XYZ__ def", boundaryAnchor);
    expect(atEnd).toMatchObject({ exact: "XYZ", start: 4 });
  });

  it("returns the anchor unchanged when it does not resolve in the old text", () => {
    const orphan = createTextAnchor({ text: "gone", start: 0, end: 4 });

    expect(remap(oldText, `${oldText}more`, orphan)).toBe(orphan);
  });

  it("keeps the anchor unchanged when the remapped span would exceed the exact limit", () => {
    const text = "a b";
    const smallAnchor = createTextAnchor({ text, start: 0, end: 3 });
    const newText = `a ${"x".repeat(2100)} b`;

    expect(remap(text, newText, smallAnchor)).toBe(smallAnchor);
  });
});

describe("textAnchorKey", () => {
  it("is shared by anchors on the same range and stable when nothing shifts", () => {
    const text = "one two three";
    const first = createTextAnchor({ text, start: 4, end: 7 });
    const second = createTextAnchor({ text, start: 4, end: 7 });
    const remapped = remapTextAnchor({ oldText: text, newText: `${text} four`, anchor: first });

    expect(textAnchorKey(first)).toBe(textAnchorKey(second));
    expect(textAnchorKey(remapped)).toBe(textAnchorKey(first));
  });

  it("moves identically for every anchor on a shifted range", () => {
    const text = "one two three";
    const first = createTextAnchor({ text, start: 4, end: 7 });
    const second = { ...first };
    const newText = `zero ${text}`;

    expect(textAnchorKey(remapTextAnchor({ oldText: text, newText, anchor: first }))).toBe(
      textAnchorKey(remapTextAnchor({ oldText: text, newText, anchor: second })),
    );
    expect(textAnchorKey(remapTextAnchor({ oldText: text, newText, anchor: first }))).toBe("9:two");
  });
});
