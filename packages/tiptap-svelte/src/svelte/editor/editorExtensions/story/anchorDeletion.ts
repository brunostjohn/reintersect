import type { ResolvedPos } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import type { Direction } from "./types";
import {
  chainCommands,
  deleteSelection,
  joinBackward,
  joinForward,
  selectNodeBackward,
  selectNodeForward,
} from "@tiptap/pm/commands";
import { GapCursor } from "@tiptap/pm/gapcursor";
import { EditorState, type Selection, TextSelection } from "@tiptap/pm/state";
import { StepMap } from "@tiptap/pm/transform";
import { Array, Option, pipe } from "effect";
import {
  adjacentNode,
  documentEdge,
  graphemeLength,
  settleCaret,
  skipAnchors,
} from "./anchorPositions";

interface DocumentRange {
  readonly from: number;
  readonly to: number;
}

interface DeleteAcrossOptions {
  readonly view: EditorView;
  readonly run: DocumentRange;
  readonly caret: Selection;
  readonly dir: Direction;
}

const deleteBackward = chainCommands(deleteSelection, joinBackward, selectNodeBackward);

const deleteForward = chainCommands(deleteSelection, joinForward, selectNodeForward);

const hiddenRun = ($edge: ResolvedPos, dir: Direction) => {
  const end = skipAnchors($edge, dir);

  return Option.liftPredicate(
    { from: Math.min($edge.pos, end), to: Math.max($edge.pos, end) },
    ({ from, to }) => from !== to,
  );
};

const deleteAcrossHiddenBlocks = ({ view, run, caret, dir }: DeleteAcrossOptions) => {
  const tr = view.state.tr.setSelection(caret).delete(run.from, run.to);
  const scratch = EditorState.create({ doc: tr.doc, selection: tr.selection });
  const command = dir < 0 ? deleteBackward : deleteForward;

  command(scratch, (inner) => {
    Array.reduce(inner.steps, tr, (next, step) => next.step(step)).setSelection(
      inner.selection.map(tr.doc, StepMap.empty),
    );
  });
  view.dispatch(tr.scrollIntoView());

  return true;
};

export const deleteAcrossAnchors = (view: EditorView, dir: Direction) => {
  const { doc, selection } = view.state;

  if (!selection.empty) return false;

  if (selection instanceof GapCursor) {
    return Option.match(hiddenRun(selection.$head, dir), {
      onNone: () => false,
      onSome: (run) => deleteAcrossHiddenBlocks({ view, run, caret: selection, dir }),
    });
  }

  if (!(selection instanceof TextSelection)) return false;

  const start = skipAnchors(selection.$head, dir);
  const $start = doc.resolve(start);
  const next = adjacentNode($start, dir);

  if (next !== null && start === selection.head) return false;

  if (next !== null) {
    const end = start + dir * (next.isText ? graphemeLength($start, dir) : next.nodeSize);

    view.dispatch(
      view.state.tr.delete(Math.min(start, end), Math.max(start, end)).scrollIntoView(),
    );

    return true;
  }

  return pipe(
    documentEdge({ $pos: $start, dir, crossIsolating: false }),
    Option.flatMap((edge) => hiddenRun(doc.resolve(edge), dir)),
    Option.match({
      onNone: () => settleCaret(view, start),
      onSome: (run) =>
        deleteAcrossHiddenBlocks({ view, run, caret: TextSelection.create(doc, start), dir }),
    }),
  );
};
