import type { Mark, Node } from "@tiptap/pm/model";
import type { GuardDrop, GuardStepOptions } from "./types.ts";
import {
  STORY_ANCHOR_ID_ATTR,
  STORY_BLOCK_ID_ATTR,
  STORY_GATE_MARK,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import {
  AddMarkStep,
  AddNodeMarkStep,
  AttrStep,
  DocAttrStep,
  RemoveMarkStep,
  RemoveNodeMarkStep,
  ReplaceAroundStep,
  ReplaceStep,
  type Step,
} from "@tiptap/pm/transform";
import { Array, Match, Option, pipe } from "effect";
import { anchorKindOf } from "./anchors.ts";
import {
  blockIdAttrOf,
  firstDrop,
  gateMarkIn,
  gateMarksIn,
  insertedSectionGates,
  insertionChecks,
  insideTitle,
  isGateMark,
  isRegion,
  removesRegion,
  sectionGatesOpenedIn,
  survivingGateLoss,
  when,
} from "./guardSlice.ts";
import { passesGate } from "./leak.ts";

interface MarkAddition {
  readonly mark: Mark;
  readonly existing: ReadonlyArray<Mark>;
  readonly pos: number;
}

const GATE_ATTR = "gate";

const excludesGate = (mark: Mark, { schema }: GuardStepOptions) =>
  Option.exists(Option.fromNullable(schema.marks[STORY_GATE_MARK]), (gate) =>
    mark.type.excludes(gate),
  );

const markAdditionChecks = ({ mark, existing, pos }: MarkAddition, options: GuardStepOptions) =>
  isGateMark(mark)
    ? [
        when("gateInTitle", () => insideTitle(options.doc, pos)),
        when("foreignGate", () => !passesGate(options.signature, mark.attrs.gate)),
        when("gateChanged", () => Array.some(existing, (gate) => !gate.eq(mark))),
      ]
    : [
        when(
          "gateRemoved",
          () => excludesGate(mark, options) && Array.isNonEmptyReadonlyArray(existing),
        ),
      ];

const replaceDrop = (step: ReplaceStep, options: GuardStepOptions) =>
  firstDrop([
    ...insertionChecks(step, options),
    when("regionChanged", () => removesRegion(options.doc, [step])),
    () =>
      survivingGateLoss({
        removed: [options.doc.slice(step.from, step.to).content],
        inserted: step.slice.content,
      }),
  ]);

const retypeChangesId = (step: ReplaceAroundStep, doc: Node) =>
  pipe(
    Option.all([
      Option.fromNullable(doc.nodeAt(step.from)),
      Option.fromNullable(step.slice.content.firstChild),
    ]),
    Option.filter(
      ([node]) =>
        step.gapFrom === step.from + 1 &&
        step.gapTo === step.to - 1 &&
        node.nodeSize === step.to - step.from &&
        step.slice.content.childCount === 1,
    ),
    Option.exists(([node, next]) => blockIdAttrOf(node) !== blockIdAttrOf(next)),
  );

const retypeDropsGate = (step: ReplaceAroundStep, { doc, schema }: GuardStepOptions) =>
  pipe(
    Option.all([
      Option.fromNullable(step.slice.content.firstChild),
      Option.fromNullable(schema.marks[STORY_GATE_MARK]),
    ]),
    Option.filter(
      ([node, gate]) =>
        step.insert === 1 &&
        step.slice.content.childCount === 1 &&
        node.inlineContent &&
        !node.type.allowsMarkType(gate),
    ),
    Option.exists(() =>
      Array.isNonEmptyReadonlyArray(gateMarksIn(doc.slice(step.gapFrom, step.gapTo).content)),
    ),
  );

const replaceAroundDrop = (step: ReplaceAroundStep, options: GuardStepOptions) => {
  const { doc } = options;
  const removed = [
    { from: step.from, to: step.gapFrom },
    { from: step.gapTo, to: step.to },
  ];
  const unwrapped = sectionGatesOpenedIn(doc, removed[0]);
  const wrapped = insertedSectionGates(step.slice);

  return firstDrop([
    ...insertionChecks(step, options),
    when("regionChanged", () => removesRegion(doc, removed)),
    when("gateChanged", () =>
      Array.some(wrapped, (gate) => Array.some(unwrapped, (previous) => previous !== gate)),
    ),
    when("idChanged", () => retypeChangesId(step, doc)),
    when("gateRemoved", () => retypeDropsGate(step, options)),
    () =>
      survivingGateLoss({
        removed: Array.map(removed, ({ from, to }) => doc.slice(from, to).content),
        inserted: step.slice.content,
      }),
  ]);
};

const addMarkDrop = (step: AddMarkStep, options: GuardStepOptions) =>
  firstDrop(
    markAdditionChecks(
      {
        mark: step.mark,
        existing: gateMarksIn(options.doc.slice(step.from, step.to).content),
        pos: step.from,
      },
      options,
    ),
  );

const addNodeMarkDrop = (step: AddNodeMarkStep, options: GuardStepOptions) =>
  Option.flatMap(Option.fromNullable(options.doc.nodeAt(step.pos)), (node) =>
    firstDrop([
      when("regionChanged", () => isRegion(node)),
      ...markAdditionChecks(
        { mark: step.mark, existing: Option.toArray(gateMarkIn(node.marks)), pos: step.pos },
        options,
      ),
    ]),
  );

const removeNodeMarkDrop = (step: RemoveNodeMarkStep, { doc }: GuardStepOptions) =>
  Option.flatMap(Option.fromNullable(doc.nodeAt(step.pos)), (node) =>
    firstDrop([
      when("regionChanged", () => isRegion(node)),
      when("gateRemoved", () => isGateMark(step.mark)),
    ]),
  );

const attrDrop = (step: AttrStep, { doc }: GuardStepOptions) =>
  Option.flatMap(Option.fromNullable(doc.nodeAt(step.pos)), (node) => {
    const changes = (attr: string) => step.attr === attr && step.value !== node.attrs[attr];

    return firstDrop([
      when("regionChanged", () => isRegion(node)),
      when(
        "idChanged",
        () =>
          changes(STORY_BLOCK_ID_ATTR) ||
          (Option.isSome(anchorKindOf(node)) && changes(STORY_ANCHOR_ID_ATTR)),
      ),
      when("gateChanged", () => changes(GATE_ATTR)),
    ]);
  });

const docAttrDrop = (step: DocAttrStep, { doc }: GuardStepOptions) => {
  const changes = (attr: string) => step.attr === attr && step.value !== doc.attrs[attr];

  return firstDrop([
    when("idChanged", () => changes(STORY_BLOCK_ID_ATTR) || changes(STORY_ANCHOR_ID_ATTR)),
    when("gateChanged", () => changes(GATE_ATTR)),
  ]);
};

export const guardStep = (step: Step, options: GuardStepOptions) =>
  Match.value(step).pipe(
    Match.when(Match.instanceOf(ReplaceStep), (each) => replaceDrop(each, options)),
    Match.when(Match.instanceOf(ReplaceAroundStep), (each) => replaceAroundDrop(each, options)),
    Match.when(Match.instanceOf(AddMarkStep), (each) => addMarkDrop(each, options)),
    Match.when(Match.instanceOf(RemoveMarkStep), (each) =>
      firstDrop([when("gateRemoved", () => isGateMark(each.mark))]),
    ),
    Match.when(Match.instanceOf(AddNodeMarkStep), (each) => addNodeMarkDrop(each, options)),
    Match.when(Match.instanceOf(RemoveNodeMarkStep), (each) => removeNodeMarkDrop(each, options)),
    Match.when(Match.instanceOf(AttrStep), (each) => attrDrop(each, options)),
    Match.when(Match.instanceOf(DocAttrStep), (each) => docAttrDrop(each, options)),
    Match.orElse(() => Option.some<GuardDrop>({ reason: "unsupportedStep" })),
  );
