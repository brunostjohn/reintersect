import type { Editor } from "@tiptap/core";
import { STORY_GATE_MARK } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Array, Match, Option, Order, pipe, Record } from "effect";
import { dropAcrossBoundary } from "./gateBoundaryDrop";
import { cutAcrossBoundary, deleteKey, deleteRangeAcross, exitSection } from "./gateBoundaryEdits";
import { pasteAcrossBoundary } from "./gateBoundaryPaste";
import { keepsGateBoundary } from "./gateBoundaryRules";
import { HiddenAnchors } from "./hiddenAnchors";

export const STORY_GATE_BOUNDARY_GUARD_VERSION = 1;

const STORY_GATE_BOUNDARY_GUARD = "storyGateBoundaryGuard";

const HIDDEN_ANCHORS_GUARD_VERSION = 1;

const STORY_GUARD_VERSIONS = {
  [HiddenAnchors.name]: HIDDEN_ANCHORS_GUARD_VERSION,
  [STORY_GATE_BOUNDARY_GUARD]: STORY_GATE_BOUNDARY_GUARD_VERSION,
};

const StoryGateKeepingMarks = Extension.create({
  name: "storyGateKeepingMarks",

  addCommands() {
    return {
      unsetAllMarks:
        () =>
        ({ tr, dispatch }) => {
          if (tr.selection.empty || dispatch === undefined) return true;

          const clearable = Array.filter(
            Record.values(tr.doc.type.schema.marks),
            (type) => type.name !== STORY_GATE_MARK,
          );

          Array.forEach(tr.selection.ranges, ({ $from, $to }) => {
            Array.forEach(clearable, (type) => {
              tr.removeMark($from.pos, $to.pos, type);
            });
          });

          return true;
        },
    };
  },
});

const StoryGateClipboard = Extension.create({
  name: "storyGateClipboard",
  priority: 1300,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("storyGateClipboard"),
        props: {
          handlePaste: (view, _event, slice) => pasteAcrossBoundary(view, slice),
          handleDrop: (view, event, slice, moved) =>
            !moved &&
            Option.match(
              Option.fromNullable(view.posAtCoords({ left: event.clientX, top: event.clientY })),
              {
                onNone: () => false,
                onSome: ({ pos }) => dropAcrossBoundary(view, { slice, at: pos }),
              },
            ),
        },
      }),
    ];
  },
});

export const StoryGateBoundaryGuard = Extension.create({
  name: STORY_GATE_BOUNDARY_GUARD,
  priority: 250,

  addExtensions() {
    return [StoryGateKeepingMarks, StoryGateClipboard];
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey(STORY_GATE_BOUNDARY_GUARD),
        filterTransaction: keepsGateBoundary,
        props: {
          handleKeyDown: (view, event) =>
            Match.value(event.key).pipe(
              Match.when("Backspace", () => deleteKey(view, -1)),
              Match.when("Delete", () => deleteKey(view, 1)),
              Match.when(
                "Enter",
                () =>
                  !(event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) &&
                  exitSection(view),
              ),
              Match.orElse(() => false),
            ),
          handleTextInput: (view, from, to, text) => {
            if (!deleteRangeAcross(view, { from, to })) return false;

            view.dispatch(view.state.tr.insertText(text).scrollIntoView());

            return true;
          },
          handleDOMEvents: {
            cut: (view, event) => cutAcrossBoundary(view, event),
            compositionstart: (view) => {
              deleteRangeAcross(view, view.state.selection);

              return false;
            },
          },
        },
      }),
    ];
  },
});

export const storyEditorGuards = (editor: Editor) =>
  pipe(
    editor.extensionManager.extensions,
    Array.filterMap(({ name }) =>
      Option.map(Record.get(STORY_GUARD_VERSIONS, name), (version) => `${name}@${version}`),
    ),
    Array.dedupe,
    Array.sort(Order.string),
  );
