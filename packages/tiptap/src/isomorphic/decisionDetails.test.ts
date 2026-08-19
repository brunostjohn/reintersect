import type { JSONContent } from "@tiptap/core";
import { getSchema } from "@tiptap/core";
import { generateHTML } from "@tiptap/html/server";
import { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "vitest";
import { getBaseExtensions } from "./extensions";

const decisionDocument = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "A direct summary." }] },
    {
      type: "details",
      attrs: { open: false },
      content: [
        { type: "detailsSummary", content: [{ type: "text", text: "Context" }] },
        {
          type: "detailsContent",
          content: [{ type: "paragraph", content: [{ type: "text", text: "More context." }] }],
        },
      ],
    },
  ],
} satisfies JSONContent;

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
});
