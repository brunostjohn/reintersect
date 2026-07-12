import { generateHTML, generateJSON } from "@tiptap/html/server";
import { StarterKit } from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { cleanupGoogleDocsHtml } from "@/isomorphic/editorExtensions/pasteCleanupGoogleDocs";
import { cleanupGranolaHtml } from "@/isomorphic/editorExtensions/pasteCleanupGranola";
import { Mention } from "./extension";

const extensions = [StarterKit, Mention().baseNodeCreate()];
const renderedChipHtml = `
  <p>
    Before
    <span
      data-type="mention"
      data-id="post-1"
      data-text="Onboarding"
      data-mention-type="post"
      data-mention-emoji="🎨"
      data-mention-context="Design"
      role="button"
      aria-label="Post mention: Design, Onboarding"
      style="display: inline-flex; background-color: rgba(39, 39, 42, 0.8)"
    >
      <span style="display: inline">🎨</span><span>Design</span><span>Onboarding</span>
    </span>
    after
  </p>
`;
const parsedRenderedChip = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Before " },
        {
          type: "mention",
          attrs: {
            id: "post-1",
            text: "Onboarding",
            itemType: "post",
            emoji: "🎨",
            contextLabel: "Design",
          },
        },
        { type: "text", text: " after" },
      ],
    },
  ],
};

describe("Mention clipboard HTML", () => {
  it("round-trips mention attributes", () => {
    const content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Hello " },
            {
              type: "mention",
              attrs: {
                id: "post-1",
                itemType: "post",
                text: "Onboarding",
                emoji: "🎨",
                contextLabel: "Design",
              },
            },
          ],
        },
      ],
    };

    const html = generateHTML(content, extensions);
    const parsed = generateJSON(html, extensions);

    expect(html).toContain('data-type="mention"');
    expect(parsed).toEqual(content);
  });

  it("parses rendered chip markup into a mention node", () => {
    expect(generateJSON(renderedChipHtml, extensions)).toEqual(parsedRenderedChip);
  });

  it("chip markup survives paste cleanup", () => {
    const cleanedHtml = cleanupGranolaHtml(cleanupGoogleDocsHtml(renderedChipHtml));

    expect(cleanedHtml).toContain('data-id="post-1"');
    expect(generateJSON(cleanedHtml, extensions)).toEqual(parsedRenderedChip);
  });
});
