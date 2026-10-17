import type { JSONContent } from "@tiptap/core";

interface BlockMargins {
  readonly top: number;
  readonly bottom: number;
}

const LIST_MARGINS: BlockMargins = { top: 16, bottom: 16 };
const CARD_MARGINS: BlockMargins = { top: 12, bottom: 12 };
const MEDIA_MARGINS: BlockMargins = { top: 6, bottom: 6 };

const BLOCK_MARGINS: Readonly<Record<string, BlockMargins>> = {
  paragraph: { top: 12, bottom: 0 },
  heading: { top: 24, bottom: 12 },
  bulletList: LIST_MARGINS,
  orderedList: LIST_MARGINS,
  taskList: LIST_MARGINS,
  blockquote: { top: 16, bottom: 16 },
  codeBlock: { top: 16, bottom: 16 },
  horizontalRule: { top: 24, bottom: 24 },
  table: { top: 12, bottom: 12 },
  quote: { top: 12, bottom: 12 },
  referenceBlock: CARD_MARGINS,
  integrationBlock: CARD_MARGINS,
  image: MEDIA_MARGINS,
  imagePlaceholder: MEDIA_MARGINS,
  file: MEDIA_MARGINS,
  filePlaceholder: MEDIA_MARGINS,
  video: MEDIA_MARGINS,
  videoPlaceholder: MEDIA_MARGINS,
  poll: MEDIA_MARGINS,
  agentBlock: MEDIA_MARGINS,
  details: MEDIA_MARGINS,
};

const GAP_CLASSES: Readonly<Record<number, string>> = {
  6: "mt-1.5",
  8: "mt-2",
  12: "mt-3",
  16: "mt-4",
  24: "mt-6",
};

const LIST_TYPES = new Set(["bulletList", "orderedList", "taskList"]);

const previousSibling = (parent: JSONContent | undefined, node: JSONContent) => {
  const index = parent?.content?.indexOf(node) ?? -1;
  return index > 0 ? parent?.content?.[index - 1] : undefined;
};

const marginsOf = (node: JSONContent) => BLOCK_MARGINS[node.type ?? ""];

const siblingGap = (previous: JSONContent, node: JSONContent) => {
  const above = marginsOf(previous);
  const below = marginsOf(node);
  if (above === undefined) return node.type === "paragraph" ? 0 : (below?.top ?? 0);

  return Math.max(above.bottom, below?.top ?? 0);
};

const listItemGap = (node: JSONContent) => (LIST_TYPES.has(node.type ?? "") ? 8 : 6);

export const blockGap = (parent: JSONContent | undefined, node: JSONContent) => {
  const previous = previousSibling(parent, node);
  if (previous === undefined) return 0;

  return parent?.type === "listItem" ? listItemGap(node) : siblingGap(previous, node);
};

export const blockGapClass = (parent: JSONContent | undefined, node: JSONContent) =>
  GAP_CLASSES[blockGap(parent, node)];
