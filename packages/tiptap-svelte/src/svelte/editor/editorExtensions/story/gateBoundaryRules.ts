import type { Fragment, Mark, Node } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import type { Step } from "@tiptap/pm/transform";
import type { GateContext } from "./types";
import { STORY_GATE_MARK } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Slice } from "@tiptap/pm/model";
import {
  AddMarkStep,
  AddNodeMarkStep,
  AttrStep,
  RemoveMarkStep,
  RemoveNodeMarkStep,
  ReplaceAroundStep,
  ReplaceStep,
} from "@tiptap/pm/transform";
import { Array, Equal, Match, Option } from "effect";
import { isHiddenAnchor } from "./anchorPositions";
import {
  contextAt,
  crossesBoundary,
  isGateMark,
  isSection,
  notifyPrivateTextStays,
  SECTION_GATE_ATTR,
  sectionContext,
} from "./gateBoundaryContext";
import { isYjsTransaction } from "./transactionOrigin";

interface PlacedSlice {
  readonly slice: Slice;
  readonly context: GateContext;
}

interface StepInDoc {
  readonly step: Step;
  readonly before: Node;
  readonly after: Node;
}

const leafContexts = ({ slice, context }: PlacedSlice): ReadonlyArray<GateContext> =>
  Array.dedupe(
    Array.flatMap(slice.content.content, (node, index) => {
      const start = index === 0 ? slice.openStart : 0;
      const end = index === slice.content.childCount - 1 ? slice.openEnd : 0;

      if (node.isLeaf) return isHiddenAnchor(node) ? [] : [context];

      return leafContexts({
        slice: new Slice(node.content, Math.max(start - 1, 0), Math.max(end - 1, 0)),
        context: isSection(node) && start === 0 && end === 0 ? sectionContext(node) : context,
      });
    }),
  );

const descendants = (fragment: Fragment): ReadonlyArray<Node> =>
  Array.flatMap(fragment.content, (node) => [node, ...descendants(node.content)]);

const replacesGate = (mark: Mark, nodes: ReadonlyArray<Node>) =>
  Option.exists(Option.fromNullable(mark.type.schema.marks[STORY_GATE_MARK]), (gate) =>
    mark.type.excludes(gate),
  ) &&
  Array.some(nodes, (node) =>
    Array.some(node.marks, (existing) => isGateMark(existing) && !existing.eq(mark)),
  );

const changesSectionGate = (step: AttrStep, doc: Node) =>
  step.attr === SECTION_GATE_ATTR &&
  Option.exists(
    Option.fromNullable(doc.nodeAt(step.pos)),
    (node) => isSection(node) && node.attrs[SECTION_GATE_ATTR] !== step.value,
  );

const movesGap = (step: ReplaceAroundStep, { before, after }: StepInDoc) =>
  step.gapTo > step.gapFrom &&
  !Equal.equals(contextAt(before, step.gapFrom), contextAt(after, step.from + step.insert));

const breaksBoundary = (inDoc: StepInDoc) => {
  const { step, before } = inDoc;

  return Match.value(step).pipe(
    Match.when(Match.instanceOf(ReplaceStep), (each) => crossesBoundary(before, each)),
    Match.when(
      Match.instanceOf(ReplaceAroundStep),
      (each) => crossesBoundary(before, each) || movesGap(each, inDoc),
    ),
    Match.when(Match.instanceOf(RemoveMarkStep), (each) => isGateMark(each.mark)),
    Match.when(Match.instanceOf(RemoveNodeMarkStep), (each) => isGateMark(each.mark)),
    Match.when(Match.instanceOf(AddMarkStep), (each) =>
      replacesGate(each.mark, descendants(before.slice(each.from, each.to).content)),
    ),
    Match.when(Match.instanceOf(AddNodeMarkStep), (each) =>
      replacesGate(each.mark, Option.toArray(Option.fromNullable(before.nodeAt(each.pos)))),
    ),
    Match.when(Match.instanceOf(AttrStep), (each) => changesSectionGate(each, before)),
    Match.orElse(() => false),
  );
};

const replacedLeaves = ({ step, before }: StepInDoc) =>
  step instanceof ReplaceStep
    ? Option.some({
        removed: leafContexts({
          slice: before.slice(step.from, step.to),
          context: contextAt(before, step.from),
        }),
        inserted: leafContexts({ slice: step.slice, context: contextAt(before, step.from) }),
      })
    : Option.none();

const movesAcrossBoundary = (steps: ReadonlyArray<StepInDoc>) => {
  const replaced = Array.filterMap(steps, replacedLeaves);

  return Array.some(
    replaced,
    ({ removed, inserted }, index) =>
      Array.isEmptyReadonlyArray(removed) &&
      Array.some(
        Array.take(replaced, index),
        (earlier) =>
          Array.isEmptyReadonlyArray(earlier.inserted) &&
          Array.some(earlier.removed, (source) =>
            Array.some(inserted, (target) => !Equal.equals(source, target)),
          ),
      ),
  );
};

export const keepsGateBoundary = (tr: Transaction) => {
  if (!tr.docChanged || isYjsTransaction(tr)) return true;

  const steps = Array.zipWith(
    Array.zip(tr.steps, tr.docs),
    [...Array.drop(tr.docs, 1), tr.doc],
    ([step, before], after) => ({ step, before, after }),
  );
  const kept = !(Array.some(steps, breaksBoundary) || movesAcrossBoundary(steps));

  if (!kept) notifyPrivateTextStays();

  return kept;
};
