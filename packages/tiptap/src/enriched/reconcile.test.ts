import { describe, expect, it } from "vitest";
import { reconcileCodeBlockLanguages } from "./reconcile";
import { codeBlock, doc, p, text } from "./testFixtures";

describe("reconcileCodeBlockLanguages", () => {
  it("pairs code blocks by document order", () => {
    const previous = doc(codeBlock("a", "python"), codeBlock("b", "rust"));
    const next = doc(codeBlock("a edited"), codeBlock("b"));

    expect(reconcileCodeBlockLanguages({ next, previous })).toStrictEqual(
      doc(codeBlock("a edited", "python"), codeBlock("b", "rust")),
    );
  });

  it("leaves surplus new blocks at the default language", () => {
    const previous = doc(codeBlock("a", "python"));
    const next = doc(codeBlock("a"), codeBlock("brand new"));

    expect(reconcileCodeBlockLanguages({ next, previous })).toStrictEqual(
      doc(codeBlock("a", "python"), codeBlock("brand new")),
    );
  });

  it("ignores removed blocks", () => {
    const previous = doc(codeBlock("a", "python"), codeBlock("b", "rust"));
    const next = doc(codeBlock("only one"));

    expect(reconcileCodeBlockLanguages({ next, previous })).toStrictEqual(
      doc(codeBlock("only one", "python")),
    );
  });

  it("returns the next document untouched when previous had no code blocks", () => {
    const previous = doc(p(text("no code")));
    const next = doc(codeBlock("new"));

    expect(reconcileCodeBlockLanguages({ next, previous })).toBe(next);
  });
});
