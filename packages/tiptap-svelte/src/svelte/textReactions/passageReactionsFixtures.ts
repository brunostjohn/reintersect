import type { JSONContent } from "@tiptap/core";
import { createTextAnchor } from "@reintersect/tiptap/isomorphic";
import { documentNode, textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";

interface PassageAnchorInOptions {
  readonly blockId: string;
  readonly text: string;
  readonly exact: string;
}

export const LAUNCH_BLOCK_ID = "block-launch";

export const REVIEW_BLOCK_ID = "block-review";

export const LAUNCH_TEXT = "The mobile launch ships Friday once QA signs off on the payments flow.";

export const REVIEW_TEXT = "Grace owns the release checklist and the rollback plan.";

export const passageBlock = (blockId: string, ...content: ReadonlyArray<JSONContent>) => ({
  type: "paragraph",
  attrs: { blockId },
  content: [...content],
});

export const passageAnchorIn = ({ blockId, text, exact }: PassageAnchorInOptions) => {
  const start = text.indexOf(exact);

  return { blockId, ...createTextAnchor({ text: `${text}\n`, start, end: start + exact.length }) };
};

export const PASSAGE_STORY = documentNode([
  { type: STORY_NODE.title, attrs: { emoji: "🚀" }, content: [textNode("Mobile launch")] },
  passageBlock(LAUNCH_BLOCK_ID, textNode(LAUNCH_TEXT)),
  passageBlock(REVIEW_BLOCK_ID, textNode(REVIEW_TEXT)),
]);

export const LAUNCH_DATE_ENTRY = {
  key: "launch-date",
  anchor: passageAnchorIn({ blockId: LAUNCH_BLOCK_ID, text: LAUNCH_TEXT, exact: "ships Friday" }),
};

export const ROLLBACK_ENTRY = {
  key: "rollback",
  anchor: passageAnchorIn({ blockId: REVIEW_BLOCK_ID, text: REVIEW_TEXT, exact: "rollback plan" }),
};

export const WAITLIST_ENTRY = {
  key: "waitlist",
  anchor: passageAnchorIn({
    blockId: LAUNCH_BLOCK_ID,
    text: "Open the beta waitlist.",
    exact: "beta waitlist",
  }),
};

export const TWO_PASSAGE_ENTRIES = [LAUNCH_DATE_ENTRY, ROLLBACK_ENTRY];

export const ORPHANED_PASSAGE_ENTRIES = [LAUNCH_DATE_ENTRY, WAITLIST_ENTRY];
