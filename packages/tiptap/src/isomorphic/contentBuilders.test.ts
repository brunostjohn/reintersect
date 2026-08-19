import { describe, expect, it } from "vitest";
import {
  bulletListNode,
  detailsNode,
  documentNode,
  headingNode,
  paragraphNode,
  textDocument,
  textNode,
  textParagraphNode,
} from "./contentBuilders";

describe("Tiptap content builders", () => {
  it("builds marked text and headings", () => {
    const marked = textNode("Decision", [{ type: "bold" }]);

    expect(marked).toEqual({ type: "text", text: "Decision", marks: [{ type: "bold" }] });
    expect(headingNode(2, [marked])).toEqual({
      type: "heading",
      attrs: { level: 2 },
      content: [marked],
    });
  });

  it("builds text documents from one or many paragraphs", () => {
    expect(textDocument("One")).toEqual(documentNode([textParagraphNode("One")]));
    expect(textDocument(["One", "Two"])).toEqual(
      documentNode([textParagraphNode("One"), textParagraphNode("Two")]),
    );
  });

  it("builds lists and collapsible details from readonly content", () => {
    const first = [textNode("First")] as const;
    const second = [textNode("Second")] as const;

    expect(detailsNode({ title: "Context", content: [bulletListNode([first, second])] })).toEqual({
      type: "details",
      attrs: { open: false },
      content: [
        { type: "detailsSummary", content: [textNode("Context")] },
        {
          type: "detailsContent",
          content: [
            {
              type: "bulletList",
              content: [
                { type: "listItem", content: [paragraphNode(first)] },
                { type: "listItem", content: [paragraphNode(second)] },
              ],
            },
          ],
        },
      ],
    });
  });
});
