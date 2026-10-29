import { Extension } from "@tiptap/core";
import { Fragment, Slice } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Array, Match, Option } from "effect";
import { deleteAcrossAnchors } from "./anchorDeletion";
import { moveGapCursor, moveHorizontally } from "./anchorNavigation";
import { isHiddenAnchor } from "./anchorPositions";
import { restoreRemovedAnchors } from "./anchorRestore";

const withoutAnchors = (fragment: Fragment): Fragment =>
  Fragment.fromArray(
    Array.filterMap(fragment.content, (node) =>
      isHiddenAnchor(node)
        ? Option.none()
        : Option.some(node.isLeaf ? node : node.copy(withoutAnchors(node.content))),
    ),
  );

const stripAnchors = (slice: Slice) => {
  const content = withoutAnchors(slice.content);

  return content.size === 0 ? Slice.empty : new Slice(content, slice.openStart, slice.openEnd);
};

export const HiddenAnchors = Extension.create({
  name: "hiddenAnchors",
  priority: 200,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("hiddenAnchors"),
        props: {
          handleKeyDown: (view, event) => {
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;

            return Match.value(event.key).pipe(
              Match.when("ArrowLeft", () => moveHorizontally(view, "left")),
              Match.when("ArrowRight", () => moveHorizontally(view, "right")),
              Match.when("ArrowUp", () => moveGapCursor(view, -1)),
              Match.when("ArrowDown", () => moveGapCursor(view, 1)),
              Match.when("Backspace", () => deleteAcrossAnchors(view, -1)),
              Match.when("Delete", () => deleteAcrossAnchors(view, 1)),
              Match.orElse(() => false),
            );
          },
          transformCopied: stripAnchors,
          transformPasted: stripAnchors,
        },
        appendTransaction: (transactions, oldState, newState) =>
          restoreRemovedAnchors({ transactions, oldState, newState }),
      }),
    ];
  },
});
