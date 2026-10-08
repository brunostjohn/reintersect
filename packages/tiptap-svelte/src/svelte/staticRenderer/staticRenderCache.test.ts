import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { renderContentHTML, renderStaticHTML } from "./staticRenderCache";

const linkDocument = (title?: string | null): JSONContent => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "ad2a301",
          marks: [{ type: "link", attrs: { href: "https://example.com/commit/ad2a301", title } }],
        },
      ],
    },
  ],
});

describe.each(["posts", "comments", "messages", "decisions", "resolutionNote"] as const)(
  "%s link attributes",
  (type) => {
    it.each([undefined, null])("omits a missing link title (%s)", (title) => {
      const options = { content: linkDocument(title), type, config: {} };

      for (const html of [
        renderContentHTML(options),
        renderStaticHTML({ ...options, memoKey: `link-${type}-${title}` }),
      ]) {
        expect(html).toContain('href="https://example.com/commit/ad2a301"');
        expect(html).toContain("ad2a301</a>");
        expect(html).not.toContain("title=");
        expect(html).not.toMatch(/="(?:null|undefined)"/);
      }
    });

    it("preserves and escapes a supplied title", () => {
      const html = renderContentHTML({
        content: linkDocument('Fix "links" & previews'),
        type,
        config: {},
      });

      expect(html).toContain('title="Fix &quot;links&quot; &amp; previews"');
    });
  },
);
