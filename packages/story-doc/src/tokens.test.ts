import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { BOLD, paragraph, storyTestSchema, text } from "#testing/index";
import { alignKeys, tokenize, tokenKey, tokenMarks, tokenSize } from "./tokens.ts";

const schema = storyTestSchema();

const contentOf = (...inline: ReadonlyArray<StoryNodeJson>) =>
  schema.nodeFromJSON(paragraph("p1", ...inline)).content;

describe("tokenize", () => {
  it("emits one token per code point and one per inline atom", () => {
    const tokens = tokenize(
      contentOf(
        text("a😀", BOLD),
        { type: "mention", attrs: { id: "ana", text: "ana" } },
        { type: "hardBreak" },
      ),
    );

    expect(Array.map(tokens, (token) => token._tag)).toEqual(["Text", "Text", "Atom", "Atom"]);
    expect(Array.map(tokens, tokenSize)).toEqual([1, 2, 1, 1]);
    expect(Array.map(tokens, (token) => tokenMarks(token).length)).toEqual([1, 1, 0, 0]);
  });

  it("keys text and atoms apart even when the text is a private-use code point", () => {
    const [privateUse] = tokenize(contentOf(text("\uE000")));
    const [atom] = tokenize(contentOf({ type: "mention", attrs: { id: "ana", text: "ana" } }));

    expect(tokenKey(privateUse)).not.toBe(tokenKey(atom));
    expect(alignKeys([tokenKey(privateUse)], [tokenKey(atom)])).toEqual([
      { _tag: "Change", base: 0, baseLength: 1, next: 0, nextLength: 1 },
    ]);
  });

  it("keys atoms without their marks", () => {
    const mention = { type: "mention", attrs: { id: "ana", text: "ana" } };
    const [plain] = tokenize(contentOf(mention));
    const [bold] = tokenize(contentOf({ ...mention, marks: [BOLD] }));

    expect(tokenKey(plain)).toBe(tokenKey(bold));
  });
});

describe("alignKeys", () => {
  it("returns equal runs and merged change runs in base and next coordinates", () => {
    expect(alignKeys(["x", "y", "z"], ["x", "q", "r", "z"])).toEqual([
      { _tag: "Equal", base: 0, next: 0, length: 1 },
      { _tag: "Change", base: 1, baseLength: 1, next: 1, nextLength: 2 },
      { _tag: "Equal", base: 2, next: 3, length: 1 },
    ]);
  });

  it("merges an adjacent delete and insert into one change", () => {
    expect(alignKeys(["a", "b"], ["c", "d"])).toEqual([
      { _tag: "Change", base: 0, baseLength: 2, next: 0, nextLength: 2 },
    ]);
  });

  it("returns nothing for two empty sequences", () => {
    expect(alignKeys([], [])).toEqual([]);
  });

  it("falls back to one whole change when the alphabet outgrows the encoding", () => {
    const keys = Array.makeBy(64_000, (index) => `k${index}`);

    expect(alignKeys(keys, [])).toEqual([
      { _tag: "Change", base: 0, baseLength: 64_000, next: 0, nextLength: 0 },
    ]);
  });
});
