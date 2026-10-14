import { describe, expect, it } from "vitest";
import { scriptContent } from "./scriptContent";

const inline = (text: string) => scriptContent(text).content?.[0]?.content ?? [];

describe("scriptContent", () => {
  it("turns a pull request token into a reference node", () => {
    const [words, reference] = inline("added a deploy check [ref:github:pr:2084]");

    expect(words).toMatchObject({ type: "text", text: "added a deploy check " });
    expect(reference?.type).toBe("externalReference");
  });

  it("never shows raw notation, even for a provider it can't link", () => {
    const nodes = inline("see also [ref:reintersect:conversation:c1] for context");

    expect(nodes.map((node) => node.text ?? "").join("")).not.toContain("[ref:");
  });

  it("keeps plain text as one text node", () => {
    expect(inline("morning all")).toStrictEqual([{ type: "text", text: "morning all" }]);
  });
});
