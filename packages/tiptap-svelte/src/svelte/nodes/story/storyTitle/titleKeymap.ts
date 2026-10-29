import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic";
import { Extension } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { Option, pipe } from "effect";
import { useSuggestionState } from "#svelte/editor/editorExtensions/suggestionState.svelte.ts";
import {
  bindStoryBackspace,
  bindStoryDelete,
  siblingBeforeTextblock,
  storyCursor,
} from "#svelte/nodes/story/blockBoundaries.ts";
import { firstBodyText, storyStage } from "#svelte/nodes/story/storyStage.ts";
import { selectStoryField } from "./titleField.ts";

type VerticalView = Pick<EditorView, "state" | "dispatch" | "endOfTextblock">;

const isStoryTitle = (node: ProseMirrorNode) => node.type.name === STORY_NODE.title;

export const moveIntoStoryBody = (state: EditorState, dispatch?: (tr: Transaction) => void) => {
  if (!isStoryTitle(state.selection.$from.parent)) return false;
  if (!dispatch) return true;

  const stage = storyStage(state.doc);

  const tr = Option.match(firstBodyText(state.doc, stage), {
    onSome: (selection) => state.tr.setSelection(selection),
    onNone: () => {
      const inserted = state.tr.insert(stage.end, state.schema.nodes.paragraph.create());

      return inserted.setSelection(TextSelection.create(inserted.doc, stage.end + 1));
    },
  });

  dispatch(tr.scrollIntoView());

  return true;
};

export const leaveTitleDown = (view: VerticalView) => {
  const { doc, selection } = view.state;
  const textUnderTitle = Option.exists(
    Option.fromNullable(doc.maybeChild(1)),
    (node) => node.isTextblock,
  );

  return (
    selection.empty &&
    !textUnderTitle &&
    isStoryTitle(selection.$head.parent) &&
    view.endOfTextblock("down") &&
    moveIntoStoryBody(view.state, view.dispatch)
  );
};

export const enterTitleUp = (view: VerticalView) => {
  const { doc, selection } = view.state;
  const { $head } = selection;

  if (!(selection instanceof TextSelection && selection.empty) || $head.depth === 0) return false;

  const firstBlock = pipe(
    firstBodyText(doc, storyStage(doc)),
    Option.exists(({ $from }) => $from.start() === $head.start()),
  );
  const besideTitle = Option.exists(
    Option.fromNullable(doc.resolve($head.before(1)).nodeBefore),
    isStoryTitle,
  );

  if (!firstBlock || besideTitle || !view.endOfTextblock("up")) return false;

  const titleEnd = doc.firstChild?.nodeSize ?? 0;

  view.dispatch(
    view.state.tr
      .setSelection(TextSelection.create(doc, Math.max(1, titleEnd - 1)))
      .scrollIntoView(),
  );

  return true;
};

export const holdStoryTitleBackspace = (state: EditorState) =>
  pipe(
    storyCursor(state),
    Option.exists(($cursor) =>
      isStoryTitle($cursor.parent)
        ? $cursor.parentOffset === 0
        : $cursor.parent.content.size > 0 &&
          Option.exists(siblingBeforeTextblock($cursor), isStoryTitle),
    ),
  );

export const holdStoryTitleDelete = (state: EditorState) =>
  pipe(
    storyCursor(state),
    Option.exists(
      ($cursor) =>
        isStoryTitle($cursor.parent) && $cursor.parentOffset === $cursor.parent.content.size,
    ),
  );

export const StoryTitleKeymap = Extension.create({
  name: "storyTitleKeymap",
  priority: 1000,

  addKeyboardShortcuts() {
    const suggestionOpen = () =>
      useSuggestionState().checkOpenByPrefix(this.editor.storage.editorId?.id ?? "");
    const moveIntoBody = () => moveIntoStoryBody(this.editor.state, this.editor.view.dispatch);

    return {
      Enter: moveIntoBody,
      "Shift-Enter": moveIntoBody,
      "Mod-Enter": moveIntoBody,
      "Mod-a": () => selectStoryField(this.editor.state, this.editor.view.dispatch),
      ArrowDown: () => !suggestionOpen() && leaveTitleDown(this.editor.view),
      ArrowUp: () => !suggestionOpen() && enterTitleUp(this.editor.view),
      ...bindStoryBackspace(() => holdStoryTitleBackspace(this.editor.state)),
      ...bindStoryDelete(() => holdStoryTitleDelete(this.editor.state)),
    };
  },
});
