import { mergeAttributes } from "@tiptap/core";
import { Option, pipe, Schema } from "effect";
import { createNodeBase } from "#lib/node.ts";
import { STORY_NODE, STORY_TOP_GROUP } from "./attrs.ts";
import { storyDataAttribute } from "./html.ts";

export const StoryDocument = createNodeBase({
  name: "doc",
  topNode: true,
  content: `${STORY_NODE.title} (block | ${STORY_TOP_GROUP})*`,
  parseHTML: () => [],
  renderHTML: undefined,
  renderText: undefined,
  renderMarkdown: (node, helpers) => helpers.renderChildren(node.content ?? [], "\n\n"),
});

export const StoryTitle = createNodeBase({
  name: STORY_NODE.title,
  content: "text*",
  marks: "",

  addAttributes: () => ({
    emoji: storyDataAttribute({ key: "emoji", html: "data-story-emoji" }),
  }),

  parseHTML: () => [{ tag: "h1[data-story-title]", priority: 60 }],

  renderHTML: ({ HTMLAttributes }) => [
    "h1",
    mergeAttributes(HTMLAttributes, { "data-story-title": "" }),
    0,
  ],

  renderText: undefined,

  renderMarkdown: (node, helpers) =>
    pipe(
      Schema.decodeUnknownOption(Schema.NonEmptyString)(node.attrs?.emoji),
      Option.match({ onNone: () => "", onSome: (emoji) => `${emoji} ` }),
      (emoji) => `# ${emoji}${helpers.renderChildren(node.content ?? [])}`,
    ),
});

export const StoryRegion = createNodeBase({
  name: STORY_NODE.region,
  group: STORY_TOP_GROUP,
  atom: true,
  selectable: false,
  draggable: false,

  addAttributes: () => ({
    kind: storyDataAttribute({ key: "kind", html: "data-story-region" }),
  }),

  parseHTML: () => [{ tag: `div[data-type="${STORY_NODE.region}"]`, priority: 1001, ignore: true }],

  renderHTML: ({ HTMLAttributes }) => [
    "div",
    mergeAttributes(HTMLAttributes, { "data-type": STORY_NODE.region }),
  ],

  renderText: () => "",
  renderMarkdown: () => "",
});
