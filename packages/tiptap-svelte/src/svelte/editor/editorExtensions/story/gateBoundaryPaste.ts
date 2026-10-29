import type { StoryGate } from "@reintersect/effect/schema";
import type { Mark, Node, ResolvedPos } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { STORY_GATE_MARK } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, Slice } from "@tiptap/pm/model";
import { Array, Data, Equal, Option, pipe, Schema } from "effect";
import {
  contextAt,
  crossesBoundary,
  isGateMark,
  isSection,
  notifyPrivateTextStays,
  SECTION_GATE_ATTR,
  sectionContext,
} from "./gateBoundaryContext";
import { deleteAcrossBoundary } from "./gateBoundaryEdits";

interface OpenContent {
  readonly content: Fragment;
  readonly openStart: number;
  readonly openEnd: number;
}

interface OpenNode {
  readonly node: Node;
  readonly openStart: number;
  readonly openEnd: number;
}

const decodeGate = Schema.decodeUnknownOption(StoryGateSchema);

const openSections = ({ content, openStart, openEnd }: Slice) =>
  Array.filter(
    Array.getSomes([
      Option.filter(Option.fromNullable(content.firstChild), () => openStart > 0),
      Option.filter(Option.fromNullable(content.lastChild), () => openEnd > 0),
    ]),
    isSection,
  );

const sourceGate = (sections: ReadonlyArray<Node>) =>
  pipe(
    Option.all(Array.map(sections, (section) => decodeGate(section.attrs[SECTION_GATE_ATTR]))),
    Option.map((gates) => Array.dedupe(gates)),
    Option.filter((gates) => gates.length === 1),
    Option.flatMap((gates) => Array.head(gates)),
  );

const closeContent = ({ content, openStart, openEnd }: OpenContent): Option.Option<Fragment> =>
  pipe(
    Option.all(
      Array.map(content.content, (node, index) =>
        closeNode({
          node,
          openStart: index === 0 ? openStart : 0,
          openEnd: index === content.childCount - 1 ? openEnd : 0,
        }),
      ),
    ),
    Option.map((nodes) => Fragment.fromArray(nodes)),
  );

const closeNode = ({ node, openStart, openEnd }: OpenNode): Option.Option<Node> =>
  openStart === 0 && openEnd === 0
    ? Option.some(node)
    : pipe(
        closeContent({
          content: node.content,
          openStart: Math.max(openStart - 1, 0),
          openEnd: Math.max(openEnd - 1, 0),
        }),
        Option.flatMap((content) =>
          Option.fromNullable(node.type.createAndFill(node.attrs, content, node.marks)),
        ),
      );

const inlineRun = ({ content, openStart, openEnd }: Slice) =>
  pipe(
    Option.fromNullable(content.firstChild),
    Option.filter(
      (section) =>
        content.childCount === 1 && section.childCount === 1 && openStart > 1 && openEnd > 1,
    ),
    Option.flatMap((section) => Option.fromNullable(section.firstChild)),
    Option.filter((block) => block.isTextblock),
  );

const markedRun = (block: Node, gate: Mark) =>
  pipe(
    Option.all(
      Array.map(block.children, (node) =>
        Option.liftPredicate(
          node.mark(gate.addToSet(node.marks)),
          (marked) =>
            gate.isInSet(marked.marks) &&
            Array.every(node.marks, (existing) => !isGateMark(existing) || existing.eq(gate)),
        ),
      ),
    ),
    Option.map((nodes) => new Slice(Fragment.fromArray(nodes), 0, 0)),
  );

const gatedSlice = ($target: ResolvedPos, slice: Slice, gate: StoryGate) => {
  const gateType = $target.doc.type.schema.marks[STORY_GATE_MARK];

  if ($target.parent.inlineContent && !$target.parent.type.allowsMarkType(gateType)) {
    return Option.none();
  }

  return pipe(
    inlineRun(slice),
    Option.flatMap((block) => markedRun(block, gateType.create({ gate }))),
    Option.orElse(() => Option.map(closeContent(slice), (content) => new Slice(content, 0, 0))),
  );
};

export type BoundaryPlacement = Data.TaggedEnum<{
  Native: Record<never, never>;
  Refused: Record<never, never>;
  Gated: { readonly slice: Slice };
}>;

export const BoundaryPlacement = Data.taggedEnum<BoundaryPlacement>();

export const boundaryPlacement = ($target: ResolvedPos, slice: Slice) => {
  const sections = openSections(slice);
  const target = contextAt($target.doc, $target.pos);

  if (Array.every(sections, (section) => Equal.equals(sectionContext(section), target))) {
    return BoundaryPlacement.Native();
  }

  return Option.match(
    Option.flatMap(sourceGate(sections), (gate) => gatedSlice($target, slice, gate)),
    {
      onNone: () => BoundaryPlacement.Refused(),
      onSome: (gated) => BoundaryPlacement.Gated({ slice: gated }),
    },
  );
};

const pasteTransaction = (state: EditorState, slice: Slice) =>
  pipe(
    Option.fromNullable(slice.content.firstChild),
    Option.filter(
      () => slice.openStart === 0 && slice.openEnd === 0 && slice.content.childCount === 1,
    ),
    Option.match({
      onNone: () => state.tr.replaceSelection(slice),
      onSome: (node) => state.tr.replaceSelectionWith(node, false),
    }),
  )
    .scrollIntoView()
    .setMeta("paste", true)
    .setMeta("uiEvent", "paste");

const dispatchCleared = (view: EditorView, cleared: Option.Option<Transaction>) => {
  if (Option.isSome(cleared)) view.dispatch(cleared.value.scrollIntoView());
};

export const pasteAcrossBoundary = (view: EditorView, slice: Slice) => {
  const { state } = view;
  const cleared = Option.map(
    Option.liftPredicate(state.selection, (selection) => crossesBoundary(state.doc, selection)),
    (selection) => deleteAcrossBoundary(state, selection),
  );
  const $target = Option.match(cleared, {
    onNone: () => state.selection.$from,
    onSome: ({ selection }) => selection.$from,
  });

  return BoundaryPlacement.$match(boundaryPlacement($target, slice), {
    Native: () => {
      dispatchCleared(view, cleared);

      return false;
    },
    Refused: () => {
      notifyPrivateTextStays();

      return true;
    },
    Gated: ({ slice: gated }) => {
      dispatchCleared(view, cleared);
      view.dispatch(pasteTransaction(view.state, gated));

      return true;
    },
  });
};
