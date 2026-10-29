import type { JSONContent } from "@tiptap/core";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic";
import {
  STORY_FIXTURE_GATES,
  storyDocument,
  storyTitleNode,
} from "#svelte/nodes/story/storiesFixtures.ts";

const text = (value: string): JSONContent => ({ type: "text", text: value });

const paragraph = (value: string): JSONContent => ({ type: "paragraph", content: [text(value)] });

const heading = (level: 1 | 2 | 3, value: string): JSONContent => ({
  type: "heading",
  attrs: { level },
  content: [text(value)],
});

const list = (type: "bulletList" | "orderedList", ...items: Array<string>): JSONContent => ({
  type,
  content: items.map((item) => ({ type: "listItem", content: [paragraph(item)] })),
});

const section = (blockId: string, ...content: Array<JSONContent>): JSONContent => ({
  type: STORY_NODE.privateSection,
  attrs: { gate: STORY_FIXTURE_GATES.circle, blockId },
  content,
});

const story = (...sections: Array<JSONContent>) =>
  storyDocument(
    storyTitleNode("Agent platform", "🧭"),
    paragraph("The public roadmap ships with the April release."),
    ...sections,
    paragraph("Everyone else picks up their tickets from the board."),
  );

const MCP_DETAIL =
  "Ada wants MCP servers to run inside the workspace sandbox so tokens never leave it, and Grace is pricing the extra compute before the board meeting.";

export const PRIVATE_HEADING_FIRST_STORY = story(
  section("block-mcp", heading(2, "MCP support"), paragraph(MCP_DETAIL)),
);

export const PRIVATE_HEADING_SIZES_STORY = story(
  section("block-h1", heading(1, "Board prep"), paragraph("Numbers go out on Thursday.")),
  section("block-h3", heading(3, "Hiring"), paragraph("Two offers are out this week.")),
);

export const PRIVATE_PARAGRAPH_FIRST_STORY = story(section("block-detail", paragraph(MCP_DETAIL)));

export const PRIVATE_LIST_FIRST_STORY = story(
  section(
    "block-bullets",
    list("bulletList", "Sandbox the MCP servers", "Price the compute", "Tell the board on Friday"),
  ),
  section(
    "block-steps",
    list("orderedList", "Draft the offer", "Check the budget with Grace", "Send it on Monday"),
  ),
);
