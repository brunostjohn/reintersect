import { type StoryGate, StoryGateSchema } from "@reintersect/effect/schema";
import {
  STORY_BLOCK_ID_ATTR,
  STORY_GATE_MARK,
  STORY_NODE,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, type Mark, type Node, type Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import { Array, Either, HashSet, Match, Option, Predicate, pipe, Schema } from "effect";
import { blockIdOf, descendants, sectionGateOf } from "./locate.ts";

interface ParseNodesOptions {
  readonly schema: ProseMirrorSchema;
  readonly json: ReadonlyArray<StoryNodeJson>;
  readonly kind: "block" | "inline";
  readonly forbidden: ReadonlySet<string>;
}

interface AssignBlockIdsOptions {
  readonly nodes: ReadonlyArray<Node>;
  readonly taken: HashSet.HashSet<string>;
  readonly newBlockId: () => string;
}

interface AssignNodeOptions extends Omit<AssignBlockIdsOptions, "nodes"> {
  readonly node: Node;
}

interface GatesCoveredOptions {
  readonly nodes: ReadonlyArray<Node>;
  readonly outer: ReadonlyArray<StoryGate>;
  readonly passGateCovers: (gate: StoryGate | null) => boolean;
}

type GateFailure = "gateViolation";

export const AGENT_FORBIDDEN_TYPES: ReadonlySet<string> = new Set([
  STORY_NODE.title,
  STORY_NODE.region,
  STORY_NODE.privateSection,
  STORY_NODE.hiddenBlock,
  STORY_NODE.hiddenInline,
]);

export const RESTORE_FORBIDDEN_TYPES: ReadonlySet<string> = new Set([
  STORY_NODE.title,
  STORY_NODE.region,
  STORY_NODE.hiddenBlock,
  STORY_NODE.hiddenInline,
]);

export const markGateOf = (node: Node) =>
  pipe(
    Array.findFirst(node.marks, (mark) => mark.type.name === STORY_GATE_MARK),
    Option.flatMap((mark) => Schema.decodeUnknownOption(StoryGateSchema)(mark.attrs.gate)),
  );

const gateAttrsValid = (node: Node) =>
  (node.type.name !== STORY_NODE.privateSection || Option.isSome(sectionGateOf(node))) &&
  Array.every(
    node.marks,
    (mark) => mark.type.name !== STORY_GATE_MARK || Schema.is(StoryGateSchema)(mark.attrs.gate),
  );

const isAcceptable = (node: Node, { kind, forbidden }: Omit<ParseNodesOptions, "json">) =>
  (kind === "block" ? node.isBlock : node.isInline) &&
  Array.every(
    [node, ...descendants(node)],
    (each) => !forbidden.has(each.type.name) && gateAttrsValid(each),
  ) &&
  Either.isRight(Either.try(() => node.check()));

export const parseNodes = ({ json, ...options }: ParseNodesOptions) =>
  pipe(
    Either.all(Array.map(json, (value) => Either.try(() => options.schema.nodeFromJSON(value)))),
    Either.filterOrLeft(
      (nodes) => Array.every(nodes, (node) => isAcceptable(node, options)),
      () => "invalidContent" as const,
    ),
    Either.mapLeft(() => "invalidContent" as const),
  );

const assignNode = ({
  taken,
  node,
  newBlockId,
}: AssignNodeOptions): readonly [HashSet.HashSet<string>, Node] => {
  if (node.isText) return [taken, node];

  const own = Predicate.hasProperty(node.attrs, STORY_BLOCK_ID_ATTR)
    ? Option.some(
        pipe(
          blockIdOf(node),
          Option.filter((blockId) => !HashSet.has(taken, blockId)),
          Option.getOrElse(newBlockId),
        ),
      )
    : Option.none<string>();
  const seen = Option.match(own, { onNone: () => taken, onSome: (id) => HashSet.add(taken, id) });
  const [final, children] = Array.mapAccum(node.children, seen, (acc, child) =>
    assignNode({ taken: acc, node: child, newBlockId }),
  );
  const attrs = Option.match(own, {
    onNone: () => node.attrs,
    onSome: (blockId) => ({ ...node.attrs, [STORY_BLOCK_ID_ATTR]: blockId }),
  });

  return [final, node.type.create(attrs, Fragment.fromArray(children), node.marks)];
};

export const assignBlockIds = ({ nodes, taken, newBlockId }: AssignBlockIdsOptions) =>
  Array.mapAccum(nodes, taken, (acc, node) => assignNode({ taken: acc, node, newBlockId }))[1];

export const withBlockId = (node: Node, blockId: string) =>
  node.type.create({ ...node.attrs, [STORY_BLOCK_ID_ATTR]: blockId }, node.content, node.marks);

const leafChains = (
  node: Node,
  outer: ReadonlyArray<StoryGate>,
): ReadonlyArray<ReadonlyArray<StoryGate>> =>
  node.isInline || node.isLeaf
    ? [[...outer, ...Option.toArray(markGateOf(node))]]
    : Array.flatMap(node.children, (child) =>
        leafChains(child, [...outer, ...Option.toArray(sectionGateOf(node))]),
      );

const blockChain = (node: Node, outer: ReadonlyArray<StoryGate>) => [
  ...outer,
  ...Option.toArray(Option.orElse(sectionGateOf(node), () => markGateOf(node))),
];

export const gatesCovered = ({ nodes, outer, passGateCovers }: GatesCoveredOptions) =>
  Array.every(
    Array.flatMap(nodes, (node) => [blockChain(node, outer), ...leafChains(node, outer)]),
    (chain) =>
      Array.match(chain, {
        onEmpty: () => passGateCovers(null),
        onNonEmpty: (gates) => Array.some(gates, passGateCovers),
      }),
  );

const gateChild = (child: Node, mark: Mark): Either.Either<Node, GateFailure> =>
  Option.match(markGateOf(child), {
    onNone: () =>
      Either.liftPredicate(
        child.mark(mark.addToSet(child.marks)),
        (gated) => mark.isInSet(gated.marks),
        () => "gateViolation" as const,
      ),
    onSome: (existing) =>
      existing === mark.attrs.gate ? Either.right(child) : Either.left("gateViolation" as const),
  });

export const carriesGate = (node: Node, gate: StoryGate): boolean =>
  Match.value(node).pipe(
    Match.when(
      (each: Node) => Option.contains(sectionGateOf(each), gate),
      () => true,
    ),
    Match.when(
      (each: Node) => each.isInline,
      (inline) => Option.contains(markGateOf(inline), gate),
    ),
    Match.when(
      (each: Node) => each.isLeaf,
      () => false,
    ),
    Match.orElse((container) =>
      Array.every(container.children, (child) => carriesGate(child, gate)),
    ),
  );

const gateWithin = (node: Node, mark: Mark): Either.Either<Node, GateFailure> =>
  Match.value(node).pipe(
    Match.when(
      (each: Node) => each.isTextblock && each.type.allowsMarkType(mark.type),
      (textblock) =>
        Either.map(
          Either.all(Array.map(textblock.children, (child) => gateChild(child, mark))),
          (children) => textblock.copy(Fragment.fromArray(children)),
        ),
    ),
    Match.when(
      (each: Node) => each.isTextblock || each.isLeaf,
      (): Either.Either<Node, GateFailure> => Either.left("gateViolation"),
    ),
    Match.orElse((container) =>
      Either.map(
        Either.all(Array.map(container.children, (child) => gateWithin(child, mark))),
        (children) => container.copy(Fragment.fromArray(children)),
      ),
    ),
  );

export const gateMark = (node: Node, gate: StoryGate) =>
  node.type.schema.marks[STORY_GATE_MARK].create({ gate });

export const gateInline = (node: Node, gate: StoryGate) => gateWithin(node, gateMark(node, gate));

export const gateInlineNode = (node: Node, gate: StoryGate) =>
  gateChild(node, gateMark(node, gate));

const isHiddenFrom = (passGate: StoryGate | null) => (gate: StoryGate) => gate !== passGate;

export const hiddenRuns = (node: Node, passGate: StoryGate | null) =>
  pipe(
    [node, ...descendants(node)],
    Array.filter((each) => each.isTextblock),
    Array.flatMap((textblock) => textblock.children),
    Array.filter((child) => Option.exists(markGateOf(child), isHiddenFrom(passGate))),
  );

export const hasHiddenContent = (node: Node, passGate: StoryGate | null) =>
  Array.some([node, ...descendants(node)], (each) =>
    Option.exists(
      Option.orElse(sectionGateOf(each), () => markGateOf(each)),
      isHiddenFrom(passGate),
    ),
  );

export const appendToLastTextblock = (
  node: Node,
  runs: ReadonlyArray<Node>,
): Option.Option<Node> =>
  node.isTextblock
    ? Option.liftPredicate(node.copy(node.content.append(Fragment.fromArray(runs))), (next) =>
        Either.isRight(Either.try(() => next.check())),
      )
    : pipe(
        Array.reverse(Array.map(node.children, (child, index) => [child, index] as const)),
        Array.findFirst(([child, index]) =>
          Option.map(appendToLastTextblock(child, runs), (next) =>
            node.copy(node.content.replaceChild(index, next)),
          ),
        ),
      );
