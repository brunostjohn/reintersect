import type { Node } from "@tiptap/pm/model";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Array } from "effect";

export const STORY_NOT_DRAGGABLE_CLASS = "not-draggable";

const PINNED_BLOCKS: ReadonlyArray<string> = [
  STORY_NODE.title,
  STORY_NODE.region,
  STORY_NODE.hiddenBlock,
];

const storyDragGuardKey = new PluginKey<DecorationSet>("storyDragGuard");

const holdsHiddenInline = (node: Node): boolean =>
  Array.some(
    node.children,
    (child) => child.type.name === STORY_NODE.hiddenInline || holdsHiddenInline(child),
  );

const isPinned = (node: Node) =>
  Array.contains(PINNED_BLOCKS, node.type.name) || holdsHiddenInline(node);

const pinnedDecorations = (doc: Node) => {
  const decorations: Decoration[] = [];

  doc.forEach((node, offset) => {
    if (!isPinned(node)) return;

    decorations.push(
      Decoration.node(offset, offset + node.nodeSize, { class: STORY_NOT_DRAGGABLE_CLASS }),
    );
  });

  return DecorationSet.create(doc, decorations);
};

export const StoryDragGuard = Extension.create({
  name: "storyDragGuard",

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: storyDragGuardKey,
        state: {
          init: (_config, state) => pinnedDecorations(state.doc),
          apply: (transaction, decorations) =>
            transaction.docChanged ? pinnedDecorations(transaction.doc) : decorations,
        },
        props: {
          decorations: (state) => storyDragGuardKey.getState(state),
        },
      }),
    ];
  },
});
