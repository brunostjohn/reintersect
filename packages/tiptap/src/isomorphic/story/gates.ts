import { mergeAttributes } from "@tiptap/core";
import { createMarkBase } from "#lib/mark.ts";
import { createNodeBase } from "#lib/node.ts";
import { STORY_ANCHOR_ID_ATTR, STORY_GATE_MARK, STORY_NODE, STORY_TOP_GROUP } from "./attrs.ts";
import { storyDataAttribute } from "./html.ts";

const gateAttribute = () => ({
  gate: storyDataAttribute({ key: "gate", html: "data-story-gate" }),
});

const anchorIdAttribute = () => ({
  [STORY_ANCHOR_ID_ATTR]: {
    ...storyDataAttribute({ key: STORY_ANCHOR_ID_ATTR, html: "data-id" }),
    keepOnSplit: false,
  },
});

export const PrivateSection = createNodeBase({
  name: STORY_NODE.privateSection,
  group: STORY_TOP_GROUP,
  content: "block+",
  isolating: true,
  defining: true,

  addAttributes: gateAttribute,

  parseHTML: () => [
    { tag: `section[data-type="${STORY_NODE.privateSection}"][data-story-gate]`, priority: 60 },
  ],

  renderHTML: ({ HTMLAttributes }) => [
    "section",
    mergeAttributes(HTMLAttributes, { "data-type": STORY_NODE.privateSection }),
    0,
  ],

  renderText: undefined,
  renderMarkdown: (node, helpers) => helpers.renderChildren(node.content ?? [], "\n\n"),
});

export const GateMark = createMarkBase({
  name: STORY_GATE_MARK,
  priority: 1001,
  excludes: STORY_GATE_MARK,
  inclusive: true,
  exitable: true,

  addAttributes: gateAttribute,

  parseHTML: () => [{ tag: "span[data-story-gate]" }],

  renderHTML: ({ HTMLAttributes }) => ["span", HTMLAttributes, 0],

  renderMarkdown: (node, helpers) => helpers.renderChildren(node),
});

export const HiddenBlock = createNodeBase({
  name: STORY_NODE.hiddenBlock,
  group: STORY_TOP_GROUP,
  atom: true,
  selectable: false,
  draggable: false,

  addAttributes: anchorIdAttribute,

  parseHTML: () => [
    { tag: `div[data-type="${STORY_NODE.hiddenBlock}"]`, priority: 1001, ignore: true },
  ],

  renderHTML: ({ HTMLAttributes }) => [
    "div",
    mergeAttributes(HTMLAttributes, { "data-type": STORY_NODE.hiddenBlock, "aria-hidden": "true" }),
  ],

  renderText: () => "",
  renderMarkdown: () => "",
});

export const HiddenInline = createNodeBase({
  name: STORY_NODE.hiddenInline,
  group: "inline",
  inline: true,
  atom: true,
  marks: "",
  selectable: false,

  addAttributes: anchorIdAttribute,

  extendNodeSchema: (extension) =>
    extension.name === STORY_NODE.hiddenInline ? { leafText: () => "" } : {},

  parseHTML: () => [
    { tag: `span[data-type="${STORY_NODE.hiddenInline}"]`, priority: 1001, ignore: true },
  ],

  renderHTML: ({ HTMLAttributes }) => [
    "span",
    mergeAttributes(HTMLAttributes, {
      "data-type": STORY_NODE.hiddenInline,
      "aria-hidden": "true",
    }),
  ],

  renderText: () => "",
  renderMarkdown: () => "",
});
