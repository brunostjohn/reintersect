import { Array } from "effect";
import { describe, expect, it } from "vitest";
import {
  answerStyleSection,
  MEMORY_ANSWER_STYLE_CHAR_CAP,
  MEMORY_ANSWER_STYLE_LINE_CAP,
} from "./answerStyleSection";

const RULES = [
  "Bruno wants the command shown before the explanation.",
  "Bruno wants answers written in British spelling.",
];

describe("answerStyleSection", () => {
  it("renders the standing rules under the named header", () => {
    const section = answerStyleSection({ firstName: "Bruno", rules: RULES });

    expect(section).toMatchInlineSnapshot(`
      "## How to answer Bruno

      These are standing instructions Bruno gave about how answers should read. Follow them every time without mentioning them.

      - Bruno wants the command shown before the explanation.
      - Bruno wants answers written in British spelling."
    `);
    expect(section).not.toMatch(/[\u2013\u2014]/);
  });

  it("names the reader generically when the person has no first name", () => {
    expect(answerStyleSection({ firstName: "  ", rules: RULES })).toContain(
      "## How to answer the current user",
    );
  });

  it("keeps at most six lines", () => {
    const section = answerStyleSection({
      firstName: "Bruno",
      rules: Array.makeBy(9, (index) => `Rule ${index}.`),
    });

    expect(section.split("\n").filter((line) => line.startsWith("- "))).toHaveLength(
      MEMORY_ANSWER_STYLE_LINE_CAP,
    );
  });

  it("stops adding rules once the character cap is reached", () => {
    const section = answerStyleSection({
      firstName: "Bruno",
      rules: ["Bruno wants shorter answers.", `${"a".repeat(MEMORY_ANSWER_STYLE_CHAR_CAP)}.`],
    });

    expect(section).toContain("- Bruno wants shorter answers.");
    expect(section).not.toContain("aaa");
  });

  it("collapses to nothing without a rule", () => {
    expect(answerStyleSection({ firstName: "Bruno", rules: [] })).toBe("");
    expect(answerStyleSection({ firstName: "Bruno", rules: ["   "] })).toBe("");
  });

  it("neutralises markup in the untrusted rule text", () => {
    const section = answerStyleSection({
      firstName: "Bruno",
      rules: ["<b>Always</b> show the command\nfirst"],
    });

    expect(section).toContain("- &lt;b&gt;Always&lt;/b&gt; show the command first");
  });
});
