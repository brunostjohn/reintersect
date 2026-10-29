import type { GuardDropReason, GuardStepOptions, Signature } from "./types.ts";
import {
  STORY_BLOCK_ID_ATTR,
  STORY_GATE_MARK,
  STORY_NODE,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, type Mark, type Node, type Slice } from "@tiptap/pm/model";
import { Array, Option, pipe } from "effect";
import { childPositions } from "./anchors.ts";
import { passesNodeGates } from "./leak.ts";
import {
  alignKeys,
  type InlineToken,
  keysAlignable,
  tokenize,
  tokenKey,
  tokenMarks,
} from "./tokens.ts";

type GuardCheck = () => Option.Option<GuardDropReason>;

interface DocRange {
  readonly from: number;
  readonly to: number;
}

interface InsertionOptions extends DocRange {
  readonly slice: Slice;
}

interface SurvivalOptions {
  readonly removed: ReadonlyArray<Fragment>;
  readonly inserted: Fragment;
}

interface OpenFragment {
  readonly content: Fragment;
  readonly openStart: number;
  readonly openEnd: number;
}

interface GatedToken {
  readonly index: number;
  readonly gate: Option.Option<Mark>;
}

const PROTECTED_INSERT_TYPES: ReadonlySet<string> = new Set([
  STORY_NODE.title,
  STORY_NODE.region,
  STORY_NODE.hiddenBlock,
  STORY_NODE.hiddenInline,
]);

const sameGate = Option.getEquivalence((left: Mark, right: Mark) => left.eq(right));

export const when = (reason: GuardDropReason, violated: () => boolean) => () =>
  Option.liftPredicate(reason, violated);

export const firstDrop = (checks: ReadonlyArray<GuardCheck>) =>
  Option.map(
    Array.findFirst(checks, (check) => check()),
    (reason) => ({ reason }),
  );

export const isGateMark = (mark: Mark) => mark.type.name === STORY_GATE_MARK;

export const isRegion = (node: Node) => node.type.name === STORY_NODE.region;

export const gateMarkIn = (marks: ReadonlyArray<Mark>) => Array.findFirst(marks, isGateMark);

const descendantsOf = (fragment: Fragment): ReadonlyArray<Node> =>
  Array.flatMap(fragment.content, (node) => [node, ...descendantsOf(node.content)]);

export const gateMarksIn = (fragment: Fragment) =>
  Array.filterMap(descendantsOf(fragment), (node) => gateMarkIn(node.marks));

const fullyInserted = ({ content, openStart, openEnd }: OpenFragment): ReadonlyArray<Node> =>
  Array.flatMap(content.content, (node, index) => {
    const start = index === 0 ? openStart : 0;
    const end = index === content.childCount - 1 ? openEnd : 0;

    return start > 0 || end > 0
      ? fullyInserted({
          content: node.content,
          openStart: Math.max(start - 1, 0),
          openEnd: Math.max(end - 1, 0),
        })
      : [node, ...descendantsOf(node.content)];
  });

export const insideTitle = (doc: Node, pos: number) => {
  const resolved = doc.resolve(pos);

  return Array.some(
    Array.makeBy(resolved.depth + 1, (depth) => resolved.node(depth)),
    (node) => node.type.name === STORY_NODE.title,
  );
};

const hasForeignGate = (node: Node, signature: Signature) => !passesNodeGates(signature, node);

export const insertionChecks = (
  { slice, from, to }: InsertionOptions,
  { doc, signature }: GuardStepOptions,
) => {
  const nodes = fullyInserted(slice);

  return [
    when("protectedInserted", () =>
      Array.some(nodes, (node) => PROTECTED_INSERT_TYPES.has(node.type.name)),
    ),
    when(
      "gateInTitle",
      () =>
        Array.some(nodes, (node) => Option.isSome(gateMarkIn(node.marks))) &&
        (insideTitle(doc, from) || insideTitle(doc, to)),
    ),
    when("foreignGate", () => Array.some(nodes, (node) => hasForeignGate(node, signature))),
  ];
};

export const removesRegion = (doc: Node, ranges: ReadonlyArray<DocRange>) =>
  Array.some(
    childPositions(doc, 0),
    ({ node, pos }) =>
      isRegion(node) &&
      Array.some(ranges, ({ from, to }) => from <= pos && pos + node.nodeSize <= to),
  );

export const sectionGatesOpenedIn = (doc: Node, { from, to }: DocRange) =>
  Array.filterMap(childPositions(doc, 0), ({ node, pos }) =>
    Option.liftPredicate(
      node.attrs.gate,
      () => node.type.name === STORY_NODE.privateSection && from <= pos && pos < to,
    ),
  );

export const insertedSectionGates = (slice: Slice) =>
  Array.filterMap(fullyInserted(slice), (node) =>
    Option.liftPredicate(node.attrs.gate, () => node.type.name === STORY_NODE.privateSection),
  );

export const blockIdAttrOf = (node: Node) => node.attrs[STORY_BLOCK_ID_ATTR] ?? null;

const inlineTokens = (fragment: Fragment): ReadonlyArray<InlineToken> =>
  Array.flatMap(fragment.content, (node) =>
    node.isInline ? tokenize(Fragment.from(node)) : inlineTokens(node.content),
  );

const tokenGate = (token: InlineToken) => gateMarkIn(tokenMarks(token));

const gatedRuns = (tokens: ReadonlyArray<InlineToken>) =>
  pipe(
    Array.map(tokens, (token, index) => ({ index, gate: tokenGate(token) })),
    Array.match({
      onEmpty: Array.empty<Array.NonEmptyArray<GatedToken>>,
      onNonEmpty: (entries) =>
        Array.groupWith(entries, (left, right) => sameGate(left.gate, right.gate)),
    }),
    Array.filter((run) => Option.isSome(Array.headNonEmpty(run).gate)),
  );

const alignedIndices = (before: ReadonlyArray<InlineToken>, after: ReadonlyArray<InlineToken>) =>
  new Map(
    Array.flatMap(
      alignKeys(Array.map(before, tokenKey), Array.map(after, tokenKey)),
      (run): ReadonlyArray<readonly [number, number]> =>
        run._tag === "Equal"
          ? Array.makeBy(run.length, (offset) => [run.base + offset, run.next + offset] as const)
          : [],
    ),
  );

const lossOf = (gate: Option.Option<Mark>, survivors: ReadonlyArray<Option.Option<Mark>>) =>
  Option.firstSomeOf([
    Option.liftPredicate("gateRemoved" as const, () => Array.some(survivors, Option.isNone)),
    Option.liftPredicate(
      "gateChanged" as const,
      () => !Array.every(survivors, (survivor) => sameGate(survivor, gate)),
    ),
  ]);

const gatedKeys = (tokens: ReadonlyArray<InlineToken>) =>
  Array.filterMap(tokens, (token) =>
    Option.map(tokenGate(token), (gate) => `${String(gate.attrs.gate)}\n${tokenKey(token)}`),
  );

const keepsGatedTokens = (
  before: ReadonlyArray<InlineToken>,
  after: ReadonlyArray<InlineToken>,
) => {
  const kept = gatedKeys(before);
  const matched = Array.reduce(gatedKeys(after), 0, (count, key) =>
    count < kept.length && kept[count] === key ? count + 1 : count,
  );

  return matched === kept.length;
};

export const survivingGateLoss = ({ removed, inserted }: SurvivalOptions) => {
  const before = Array.flatMap(removed, inlineTokens);
  const runs = gatedRuns(before);

  if (!Array.isNonEmptyReadonlyArray(runs)) return Option.none<GuardDropReason>();

  const after = inlineTokens(inserted);

  if (!keysAlignable(before.length, after.length)) {
    return Option.liftPredicate("gateRemoved" as const, () => !keepsGatedTokens(before, after));
  }

  const aligned = alignedIndices(before, after);

  return Array.findFirst(runs, (run) =>
    pipe(
      Option.all(Array.map(run, ({ index }) => Option.fromNullable(aligned.get(index)))),
      Option.map((targets) => Array.map(targets, (target) => tokenGate(after[target]))),
      Option.flatMap((survivors) => lossOf(Array.headNonEmpty(run).gate, survivors)),
    ),
  );
};
