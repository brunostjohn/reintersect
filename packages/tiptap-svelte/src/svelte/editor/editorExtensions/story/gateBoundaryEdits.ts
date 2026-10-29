import type { Node, ResolvedPos } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import type { Direction, DocRange } from "./types";
import { Selection, TextSelection } from "@tiptap/pm/state";
import { Array, Option, pipe } from "effect";
import { adjacentNode, skipAnchors } from "./anchorPositions";
import { crossesBoundary, isSection } from "./gateBoundaryContext";

interface BoundaryPart extends DocRange {
  readonly insideSection: boolean;
}

interface LocatedNode {
  readonly node: Node;
  readonly pos: number;
}

const childPositions = (doc: Node) =>
  Array.zipWith(
    doc.children,
    Array.scan(doc.children, 0, (pos, child) => pos + child.nodeSize),
    (node, pos) => ({ node, pos }),
  );

const boundaryPart = ({ node, pos }: LocatedNode, { from, to }: DocRange) => {
  const end = pos + node.nodeSize;
  const insideSection = isSection(node) && (from > pos || to < end);
  const inset = insideSection ? 1 : 0;

  return { from: Math.max(from, pos + inset), to: Math.min(to, end - inset), insideSection };
};

const boundaryParts = (doc: Node, range: DocRange) =>
  pipe(
    childPositions(doc),
    Array.filter(({ node, pos }) => pos < range.to && pos + node.nodeSize > range.from),
    Array.map((child) => boundaryPart(child, range)),
    Array.filter(({ from, to }) => to > from),
    Array.match({
      onEmpty: Array.empty<Array.NonEmptyArray<BoundaryPart>>,
      onNonEmpty: (parts) =>
        Array.groupWith(parts, (left, right) => !(left.insideSection || right.insideSection)),
    }),
    Array.map((group) => ({
      from: Array.headNonEmpty(group).from,
      to: Array.lastNonEmpty(group).to,
    })),
  );

export const deleteAcrossBoundary = (state: EditorState, range: DocRange) => {
  const parts = boundaryParts(state.doc, range);
  const caretPart =
    state.selection.anchor > state.selection.head ? Array.last(parts) : Array.head(parts);
  const tr = Array.reduce(Array.reverse(parts), state.tr, (next, part) =>
    next.delete(part.from, part.to),
  );

  return Option.match(caretPart, {
    onNone: () => tr,
    onSome: ({ from }) =>
      tr.setSelection(Selection.near(tr.doc.resolve(tr.mapping.map(from, -1)), 1)),
  });
};

export const deleteRangeAcross = (view: EditorView, range: DocRange) => {
  if (!crossesBoundary(view.state.doc, range)) return false;

  view.dispatch(deleteAcrossBoundary(view.state, range).scrollIntoView());

  return true;
};

const cursorOf = (selection: Selection) =>
  Option.fromNullable(selection instanceof TextSelection ? selection.$cursor : null);

const leaveSection = ($cursor: ResolvedPos, dir: Direction) => {
  const section = $cursor.node(1);
  const outside = $cursor.doc.resolve(dir < 0 ? $cursor.before(1) : $cursor.after(1));

  return Option.liftPredicate(
    Selection.findFrom(outside, dir, true) ?? TextSelection.create($cursor.doc, $cursor.pos),
    () => $cursor.index(1) === (dir < 0 ? 0 : section.childCount - 1),
  );
};

const enterSection = ($cursor: ResolvedPos, dir: Direction) => {
  const { doc } = $cursor;
  const edge = doc.resolve(dir < 0 ? $cursor.before(1) : $cursor.after(1));
  const $beside = doc.resolve(skipAnchors(edge, dir));
  const section = adjacentNode($beside, dir);

  if (section === null || !isSection(section) || $cursor.parent.content.size === 0) {
    return Option.none();
  }

  const start = dir < 0 ? $beside.pos - section.nodeSize : $beside.pos;

  return Option.filter(
    Option.fromNullable(Selection.findFrom($beside, dir, true)),
    ({ head }) => head > start && head < start + section.nodeSize,
  );
};

const edgeCrossing = (selection: Selection, dir: Direction) =>
  pipe(
    cursorOf(selection),
    Option.filter(
      ($cursor) => $cursor.parentOffset === (dir < 0 ? 0 : $cursor.parent.content.size),
    ),
    Option.flatMap(($cursor) => {
      if ($cursor.depth === 2 && isSection($cursor.node(1))) return leaveSection($cursor, dir);
      if ($cursor.depth === 1) return enterSection($cursor, dir);

      return Option.none();
    }),
  );

export const deleteKey = (view: EditorView, dir: Direction) => {
  const { selection } = view.state;

  if (!selection.empty) return deleteRangeAcross(view, selection);

  return Option.match(edgeCrossing(selection, dir), {
    onNone: () => false,
    onSome: (target) => {
      view.dispatch(view.state.tr.setSelection(target).scrollIntoView());

      return true;
    },
  });
};

const isEmptyLastSectionLine = ($cursor: ResolvedPos) =>
  $cursor.depth === 2 &&
  isSection($cursor.node(1)) &&
  $cursor.parent.type === $cursor.node(1).type.contentMatch.defaultType &&
  $cursor.parent.content.size === 0 &&
  $cursor.index(1) === $cursor.node(1).childCount - 1;

export const exitSection = (view: EditorView) =>
  pipe(
    cursorOf(view.state.selection),
    Option.filter(isEmptyLastSectionLine),
    Option.match({
      onNone: () => false,
      onSome: ($cursor) => {
        const { state } = view;
        const sectionEnd = $cursor.after(1);
        const inserted = state.tr.insert(sectionEnd, state.schema.nodes.paragraph.create());
        const tr =
          $cursor.node(1).childCount > 1
            ? inserted.delete($cursor.before(), $cursor.after())
            : inserted;

        view.dispatch(
          tr
            .setSelection(TextSelection.create(tr.doc, tr.mapping.map(sectionEnd, -1) + 1))
            .scrollIntoView(),
        );

        return true;
      },
    }),
  );

export const cutAcrossBoundary = (view: EditorView, event: ClipboardEvent) => {
  const { state } = view;
  const { clipboardData } = event;

  if (clipboardData === null || !crossesBoundary(state.doc, state.selection)) return false;

  const { dom, text } = view.serializeForClipboard(state.selection.content());

  event.preventDefault();
  clipboardData.clearData();
  clipboardData.setData("text/html", dom.innerHTML);
  clipboardData.setData("text/plain", text);
  view.dispatch(
    deleteAcrossBoundary(state, state.selection).scrollIntoView().setMeta("uiEvent", "cut"),
  );

  return true;
};
