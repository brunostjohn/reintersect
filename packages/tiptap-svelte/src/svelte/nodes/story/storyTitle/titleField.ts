import type { Node, Slice } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic";
import { Extension } from "@tiptap/core";
import { AllSelection, Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Array, Option, pipe } from "effect";
import {
  isYjsTransaction,
  replacesDocument,
} from "#svelte/editor/editorExtensions/story/transactionOrigin.ts";
import { firstBodyText, lastBodyText, storyStage } from "#svelte/nodes/story/storyStage.ts";

const titleEndOf = (doc: Node) => doc.firstChild?.nodeSize ?? 0;

const inStoryTitle = (doc: Node, pos: number) => pos > 0 && pos < titleEndOf(doc);

const titleText = (doc: Node) => TextSelection.create(doc, 1, titleEndOf(doc) - 1);

const bodyText = (doc: Node) => {
  const stage = storyStage(doc);

  return Option.map(
    Option.all({ first: firstBodyText(doc, stage), last: lastBodyText(doc, stage) }),
    ({ first, last }) => TextSelection.create(doc, first.from, Math.max(first.from, last.to)),
  );
};

const fieldText = (doc: Node, head: number) =>
  inStoryTitle(doc, head) ? Option.some(titleText(doc)) : bodyText(doc);

const spansTitle = (doc: Node, anchor: number, head: number) =>
  inStoryTitle(doc, anchor) !== inStoryTitle(doc, head);

const clampedHead = (doc: Node, anchor: number, head: number) =>
  inStoryTitle(doc, anchor)
    ? Math.min(Math.max(head, 1), titleEndOf(doc) - 1)
    : pipe(
        firstBodyText(doc, storyStage(doc)),
        Option.match({ onNone: () => anchor, onSome: ({ from }) => Math.max(head, from) }),
      );

const withinField = (doc: Node, anchor: number, head: number) =>
  TextSelection.between(doc.resolve(anchor), doc.resolve(clampedHead(doc, anchor, head)));

const selectionInTitle = ({ doc, selection }: EditorState) =>
  inStoryTitle(doc, selection.from) && inStoryTitle(doc, selection.to);

const titleTextKept = (before: Node, after: Node) =>
  pipe(
    Option.all({
      kept: Option.fromNullable(before.firstChild),
      next: Option.fromNullable(after.firstChild),
    }),
    Option.exists(
      ({ kept, next }) => next.type.name === STORY_NODE.title && kept.content.eq(next.content),
    ),
  );

const plainTitleText = (slice: Slice) =>
  slice.content.textBetween(0, slice.content.size, " ", " ").replace(/\s+/gu, " ");

const keepsStoryTitle = (transaction: Transaction, state: EditorState) =>
  !transaction.docChanged ||
  isYjsTransaction(transaction) ||
  titleTextKept(state.doc, transaction.doc) ||
  selectionInTitle(state) ||
  replacesDocument(transaction, state.doc);

export const selectStoryField = (state: EditorState, dispatch?: (tr: Transaction) => void) => {
  const next = fieldText(state.doc, state.selection.head);

  if (dispatch && Option.isSome(next)) dispatch(state.tr.setSelection(next.value));

  return true;
};

const fieldSelectionAfter = (oldState: EditorState, newState: EditorState) => {
  const { selection, doc } = newState;

  if (selection instanceof AllSelection) {
    return pipe(
      fieldText(doc, oldState.selection.head),
      Option.getOrElse(() => titleText(doc)),
      (next) => Option.some(newState.tr.setSelection(next)),
    );
  }
  if (!spansTitle(doc, selection.anchor, selection.head)) return Option.none();

  return Option.some(newState.tr.setSelection(withinField(doc, selection.anchor, selection.head)));
};

export const StoryTitleField = Extension.create({
  name: "storyTitleField",
  priority: 1400,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("storyTitleField"),
        filterTransaction: keepsStoryTitle,
        appendTransaction: (transactions, oldState, newState) =>
          Array.some(transactions, (tr) => tr.selectionSet)
            ? Option.getOrNull(fieldSelectionAfter(oldState, newState))
            : null,
        props: {
          createSelectionBetween: (view, $anchor, $head) =>
            spansTitle(view.state.doc, $anchor.pos, $head.pos)
              ? withinField(view.state.doc, $anchor.pos, $head.pos)
              : null,
          handlePaste: (view, _event, slice) => {
            if (!selectionInTitle(view.state)) return false;

            const text = plainTitleText(slice);

            if (text.trim().length > 0)
              view.dispatch(view.state.tr.insertText(text).scrollIntoView());

            return true;
          },
          handleDrop: (view, event) =>
            pipe(
              Option.fromNullable(view.posAtCoords({ left: event.clientX, top: event.clientY })),
              Option.exists(({ pos }) => inStoryTitle(view.state.doc, pos)),
            ),
        },
      }),
    ];
  },
});
