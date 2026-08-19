import { textNode, textParagraphNode } from "@reintersect/tiptap/isomorphic";
import { describe, expect, it } from "vitest";
import { decisionDocumentBlocks, decisionDocumentNode } from "./layout";

describe("decision document layout", () => {
  it("reads the summary and context written by the layout", () => {
    const summary = [textNode("A direct summary.")];
    const actionItems = [textParagraphNode("An action item.")];
    const context = [textParagraphNode("More context.")];
    const document = decisionDocumentNode({ summary, actionItems, context });

    expect(decisionDocumentBlocks(document)).toEqual({
      summary: [textParagraphNode("A direct summary.")],
      context,
    });
  });
});
