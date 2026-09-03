import {
  documentNode,
  paragraphNode,
  personMentionNode,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { describe, expect, it } from "vitest";
import { decisionDocumentBlocks, decisionDocumentNode, decisionSummaryDocument } from "./layout";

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

  it("preserves mentions in the summary document", () => {
    const summary = [textNode("Approved by "), personMentionNode("member-1", "Ada")];
    const document = decisionDocumentNode({ summary, actionItems: [], context: [] });

    expect(decisionSummaryDocument(document)).toEqual(documentNode([paragraphNode(summary)]));
  });

  it("preserves a text-only summary document", () => {
    const summary = [textNode("A direct summary.")];
    const document = decisionDocumentNode({ summary, actionItems: [], context: [] });

    expect(decisionSummaryDocument(document)).toEqual(documentNode([paragraphNode(summary)]));
  });

  it("excludes action items and context from the summary document", () => {
    const summary = [textNode("A direct summary.")];
    const document = decisionDocumentNode({
      summary,
      actionItems: [textParagraphNode("An action item.")],
      context: [textParagraphNode("More context.")],
    });

    expect(decisionSummaryDocument(document)).toEqual(documentNode([paragraphNode(summary)]));
  });

  it("passes absent decision documents through", () => {
    expect(decisionSummaryDocument(null)).toBeNull();
    expect(decisionSummaryDocument(undefined)).toBeUndefined();
  });

  it("returns undefined when a decision document has no summary", () => {
    expect(decisionSummaryDocument(documentNode())).toBeUndefined();
  });
});
