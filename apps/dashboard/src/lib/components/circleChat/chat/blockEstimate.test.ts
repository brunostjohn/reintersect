import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { estimateContentBlocks, textBesideBlocks } from "./blockEstimate";
import { estimateBlockFallback } from "./blockTreeEstimate";

const text = (value: string) => ({ type: "text", text: value });

describe("estimateContentBlocks", () => {
  const node = {
    type: "integrationBlock",
    attrs: {
      blockId: "block-1",
      appId: "app-1",
      blockType: "deploy",
      title: "Deploy",
      summary: "Ready to promote.",
    },
  };

  it("finds nothing to price in a message without blocks", () => {
    expect(
      estimateContentBlocks(
        { type: "doc", content: [{ type: "paragraph", content: [text("hi")] }] },
        { blocks: [], mirrors: [] },
      ),
    ).toEqual(Option.none());
  });

  it("prices a block it has no row for from its title and summary", () => {
    expect(
      estimateContentBlocks({ type: "doc", content: [node] }, { blocks: [], mirrors: [] }),
    ).toEqual(
      Option.some({ height: estimateBlockFallback("Deploy", "Ready to promote."), textless: true }),
    );
  });

  it("reads the words beside a block without the block's own title", () => {
    const content = {
      type: "doc",
      content: [{ type: "paragraph", content: [text("Shipping now")] }, node],
    };

    expect(textBesideBlocks({ content, plainText: "Shipping now Deploy" })).toBe("Shipping now");
  });
});
