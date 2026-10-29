import type { Mark, Node, Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import { StoryGateSchema } from "@reintersect/effect/schema";
import {
  HiddenAnchorAttrsSchema,
  STORY_GATE_MARK,
  STORY_NODE,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Either, HashSet, Match, Option, Schema } from "effect";
import { anchorKindOf, collectAnchors } from "./anchors.ts";
import {
  type CheckViewSafeOptions,
  LeakViolation,
  type LeakViolationReason,
  type Signature,
} from "./types.ts";

interface LeakRule {
  readonly reason: LeakViolationReason;
  readonly holds: () => boolean;
}

const PROVENANCE_MARK = "provenance";

const UNREADABLE_SOURCES = "unreadable";

const GatedSourcesSchema = Schema.Array(Schema.Struct({ gate: Schema.optional(Schema.Unknown) }));

const isExactAnchorAttrs = Schema.is(HiddenAnchorAttrsSchema, { onExcessProperty: "error" });

export const passesGate = (signature: Signature, gate: unknown) =>
  Option.exists(Schema.decodeUnknownOption(StoryGateSchema)(gate), (decoded) =>
    signature.gates.has(decoded),
  );

const descendantsOf = (node: Node): ReadonlyArray<Node> =>
  Array.flatMap(node.children, (child) => [child, ...descendantsOf(child)]);

const isKnownType = (schema: ProseMirrorSchema, node: Node) =>
  schema.nodes[node.type.name] === node.type &&
  Array.every(node.marks, (mark) => schema.marks[mark.type.name] === mark.type);

const sourceGates = (sources: unknown): ReadonlyArray<unknown> =>
  Option.match(Schema.decodeUnknownOption(GatedSourcesSchema)(sources), {
    onNone: () => [UNREADABLE_SOURCES],
    onSome: (decoded) => Array.filterMap(decoded, ({ gate }) => Option.fromNullable(gate)),
  });

const markGates = (mark: Mark): ReadonlyArray<unknown> =>
  Match.value(mark.type.name).pipe(
    Match.when(STORY_GATE_MARK, () => [mark.attrs.gate]),
    Match.when(PROVENANCE_MARK, () => sourceGates(mark.attrs.sources)),
    Match.orElse(() => []),
  );

export const gatesOnNode = (node: Node): ReadonlyArray<unknown> => [
  ...(node.type.name === STORY_NODE.privateSection ? [node.attrs.gate] : []),
  ...(node.type.name === STORY_NODE.chart ? sourceGates(node.attrs.sources) : []),
  ...Array.flatMap(node.marks, markGates),
];

export const passesNodeGates = (signature: Signature, node: Node) =>
  Array.every(gatesOnNode(node), (gate) => passesGate(signature, gate));

export const storyDocGates = (doc: Node) =>
  HashSet.fromIterable(
    Array.filterMap(Array.flatMap([doc, ...descendantsOf(doc)], gatesOnNode), (gate) =>
      Schema.decodeUnknownOption(StoryGateSchema)(gate),
    ),
  );

const isSafeAnchor = (node: Node) =>
  Option.isNone(anchorKindOf(node)) || isExactAnchorAttrs(node.attrs);

export const checkViewSafe = (
  view: Node,
  { schema, signature }: CheckViewSafeOptions,
): Either.Either<void, LeakViolation> => {
  const nodes = [view, ...descendantsOf(view)];
  const anchorIds = Array.map(collectAnchors(view), (anchor) => anchor.id);
  const rules: ReadonlyArray<LeakRule> = [
    {
      reason: "invalidStructure",
      holds: () =>
        view.type.name === schema.topNodeType.name &&
        Either.isRight(Either.try(() => view.check())),
    },
    { reason: "unknownType", holds: () => Array.every(nodes, (node) => isKnownType(schema, node)) },
    {
      reason: "foreignGate",
      holds: () => Array.every(nodes, (node) => passesNodeGates(signature, node)),
    },
    { reason: "anchorAttrs", holds: () => Array.every(nodes, isSafeAnchor) },
    { reason: "duplicateAnchor", holds: () => Array.dedupe(anchorIds).length === anchorIds.length },
  ];

  return Option.match(
    Array.findFirst(rules, (rule) => !rule.holds()),
    {
      onNone: () => Either.void,
      onSome: ({ reason }) => Either.left(new LeakViolation({ reason })),
    },
  );
};
