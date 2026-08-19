import type { JSONContent } from "@tiptap/core";
import { getSchema } from "@tiptap/core";
import { generateHTML } from "@tiptap/html/server";
import { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "vitest";
import { detailsNode, documentNode, textParagraphNode } from "./contentBuilders";
import { decisionDocumentBlocks } from "./decisionDetails";
import { getBaseExtensions } from "./extensions";

const summary = textParagraphNode("A direct summary.");
const context = textParagraphNode("More context.");
const decisionDocument = documentNode([
  summary,
  detailsNode({ title: "Context", content: [context] }),
]) satisfies JSONContent;

describe("decision details", () => {
  it("accepts details in decision documents", () => {
    const extensions = getBaseExtensions({ type: "decisions" });
    const schema = getSchema(extensions);

    expect(Node.fromJSON(schema, decisionDocument).toJSON()).toEqual(decisionDocument);
    expect(generateHTML(decisionDocument, extensions)).toContain('class="tiptap-details"');
  });

  it("keeps details out of post documents", () => {
    const schema = getSchema(getBaseExtensions({ type: "posts" }));

    expect(() => Node.fromJSON(schema, decisionDocument)).toThrow("Unknown node type: details");
  });

  it("returns the rendered summary and context blocks", () => {
    expect(decisionDocumentBlocks(decisionDocument)).toEqual({
      summary: [summary],
      context: [context],
    });
  });
});
