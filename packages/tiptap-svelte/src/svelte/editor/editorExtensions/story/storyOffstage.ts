import type { Node } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import type { StoryStage } from "#svelte/nodes/story/storyStage.ts";
import { m } from "@reintersect/copy/messages";
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, Selection, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Array, Option, pipe } from "effect";
import { useSuggestionState } from "#svelte/editor/editorExtensions/suggestionState.svelte.ts";
import {
  isBodyTextblock,
  isEmptyParagraph,
  lastOnstageBlock,
  storyStage,
  storyStageEnd,
} from "#svelte/nodes/story/storyStage.ts";
import { STORY_OFFSTAGE_CLASS } from "#svelte/nodes/story/visual.ts";
import { keepsOffstage, onstageSelection } from "./offstageSelection";
import { isYjsTransaction, replacesDocument } from "./transactionOrigin";
import { openWritableLine } from "./writableLine";

interface OffstageState {
  readonly stage: StoryStage;
  readonly hidden: DecorationSet;
  readonly writable: DecorationSet;
}

type StageEndView = Pick<EditorView, "state" | "dispatch" | "focus" | "editable">;

type StageExitView = StageEndView & Pick<EditorView, "endOfTextblock">;

const storyOffstageKey = new PluginKey<OffstageState>("storyOffstage");

const hiddenDecorations = (stage: StoryStage) =>
  Array.map(stage.offstage, ({ pos, end }) =>
    Decoration.node(pos, end, { class: STORY_OFFSTAGE_CLASS, "data-story-offstage": "" }),
  );

const trailingEmptyParagraph = (stage: StoryStage) =>
  Option.filter(lastOnstageBlock(stage), ({ node }) => isEmptyParagraph(node));

const placeholderDecorations = (stage: StoryStage) =>
  Option.toArray(
    Option.map(trailingEmptyParagraph(stage), ({ pos, end }) =>
      Decoration.node(pos, end, {
        class: "is-empty",
        "data-placeholder": m.editor_stories_body_placeholder(),
      }),
    ),
  );

const offstageState = (doc: Node): OffstageState => {
  const stage = storyStage(doc);
  const hidden = hiddenDecorations(stage);

  return {
    stage,
    hidden: DecorationSet.create(doc, hidden),
    writable: DecorationSet.create(doc, [...hidden, ...placeholderDecorations(stage)]),
  };
};

const atStageEnd = (state: EditorState, stage: StoryStage) => {
  const { selection } = state;

  if (!(selection instanceof TextSelection && selection.empty)) return false;
  if (selection.head < stage.titleEnd) return false;

  return pipe(
    Option.fromNullable(Selection.findFrom(state.doc.resolve(selection.$head.after()), 1, true)),
    Option.match({ onNone: () => true, onSome: (next) => next.from >= stage.end }),
  );
};

export const leaveStageDown = (view: StageExitView) => {
  const stage = storyOffstageKey.getState(view.state)?.stage;

  if (stage === undefined || !atStageEnd(view.state, stage)) return false;
  if (!view.endOfTextblock("down")) return false;
  if (Option.isSome(trailingEmptyParagraph(stage)) || !view.editable) return true;

  return openWritableLine(view, stage.end);
};

export const openStageEnd = (view: StageEndView) => {
  const stage = storyOffstageKey.getState(view.state)?.stage;

  if (stage === undefined || !view.editable) return false;

  return Option.match(
    Option.filter(lastOnstageBlock(stage), ({ node }) => isBodyTextblock(node)),
    {
      onNone: () => openWritableLine(view, stage.end),
      onSome: ({ end }) => {
        view.dispatch(
          view.state.tr
            .setSelection(TextSelection.create(view.state.doc, end - 1))
            .scrollIntoView(),
        );
        view.focus();

        return true;
      },
    },
  );
};

export const storyEndOf = (state: EditorState) =>
  storyStageEnd(storyOffstageKey.getState(state)?.stage ?? storyStage(state.doc));

export const StoryOffstage = Extension.create({
  name: "storyOffstage",
  priority: 1000,

  addKeyboardShortcuts() {
    const suggestionOpen = () =>
      useSuggestionState().checkOpenByPrefix(this.editor.storage.editorId?.id ?? "");

    return {
      ArrowDown: () => !suggestionOpen() && leaveStageDown(this.editor.view),
    };
  },

  addProseMirrorPlugins() {
    const { editor } = this;

    return [
      new Plugin<OffstageState>({
        key: storyOffstageKey,
        state: {
          init: (_config, state) => offstageState(state.doc),
          apply: (transaction, value, _oldState, newState) =>
            transaction.docChanged ? offstageState(newState.doc) : value,
        },
        props: {
          decorations: (state) => {
            const value = storyOffstageKey.getState(state);

            return editor.isEditable ? value?.writable : value?.hidden;
          },
        },
        filterTransaction: (transaction, state) =>
          !transaction.docChanged ||
          isYjsTransaction(transaction) ||
          replacesDocument(transaction, state.doc) ||
          keepsOffstage(state.doc, transaction.doc),
        appendTransaction: (transactions, oldState, newState) => {
          const stage = storyOffstageKey.getState(newState)?.stage;

          if (stage === undefined) return null;
          if (!Array.some(transactions, (tr) => tr.selectionSet || tr.docChanged)) return null;

          return pipe(
            onstageSelection(newState, stage, oldState.selection.head),
            Option.map((selection) => newState.tr.setSelection(selection)),
            Option.getOrNull,
          );
        },
      }),
    ];
  },
});
