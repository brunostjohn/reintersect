import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryAgentOp, StoryRejectReason } from "./schema.ts";
import type { OpContext, OpOutcome } from "./types.ts";
import { STORY_GATE_MARK, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, type Node, type Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import { Array, Either, Match, Option, pipe } from "effect";
import { assignBlockIds, gateInlineNode, gatesCovered, markGateOf } from "./content.ts";
import { docBlockIds, sectionGateOf } from "./locate.ts";
import { insertNodes, NO_CHANGE } from "./primitives.ts";

type AbsorbStoryOp = Extract<StoryAgentOp, { _tag: "absorbStory" }>;

type GateFailure = "gateViolation";

export interface WrapAsPrivateSectionOptions {
  readonly schema: ProseMirrorSchema;
  readonly blocks: ReadonlyArray<Node>;
  readonly gate: StoryGate;
  readonly within: (gate: StoryGate) => boolean;
  readonly newBlockId: () => string;
}

type AbsorbGate = Pick<WrapAsPrivateSectionOptions, "gate" | "within">;

interface Piece {
  readonly node: Node;
  readonly free: boolean;
}

const SOURCE_STRUCTURE_TYPES: ReadonlySet<string> = new Set([
  STORY_NODE.title,
  STORY_NODE.region,
  STORY_NODE.live,
  STORY_NODE.hiddenBlock,
  STORY_NODE.hiddenInline,
]);

const narrowLeaf = (leaf: Node, { gate, within }: AbsorbGate): Either.Either<Node, GateFailure> =>
  Option.match(markGateOf(leaf), {
    onNone: () => gateInlineNode(leaf, gate),
    onSome: (current) =>
      within(current) ? Either.right(leaf) : Either.left("gateViolation" as const),
  });

const narrowWithin = (node: Node, options: AbsorbGate): Either.Either<Node, GateFailure> =>
  Match.value(node).pipe(
    Match.when(
      (each: Node) =>
        each.isTextblock && each.type.allowsMarkType(each.type.schema.marks[STORY_GATE_MARK]),
      (textblock) =>
        Either.map(
          Either.all(Array.map(textblock.children, (child) => narrowLeaf(child, options))),
          (children) => textblock.copy(Fragment.fromArray(children)),
        ),
    ),
    Match.when(
      (each: Node) => each.isTextblock || each.isLeaf,
      (): Either.Either<Node, GateFailure> => Either.left("gateViolation"),
    ),
    Match.orElse((container) =>
      Either.map(
        Either.all(Array.map(container.children, (child) => narrowWithin(child, options))),
        (children) => container.copy(Fragment.fromArray(children)),
      ),
    ),
  );

const piecesOf = (block: Node, options: AbsorbGate) =>
  Option.match(sectionGateOf(block), {
    onNone: () => Either.right<ReadonlyArray<Piece>>([{ node: block, free: true }]),
    onSome: (current) =>
      Match.value(current).pipe(
        Match.when(
          (each: StoryGate) => each === options.gate,
          () => Either.right(Array.map(block.children, (node): Piece => ({ node, free: true }))),
        ),
        Match.when(options.within, () =>
          Either.right<ReadonlyArray<Piece>>([{ node: block, free: false }]),
        ),
        Match.orElse(() =>
          Either.map(
            narrowWithin(block, options),
            (node): ReadonlyArray<Piece> => [{ node, free: false }],
          ),
        ),
      ),
  });

export const wrapAsPrivateSection = ({
  schema,
  blocks,
  newBlockId,
  ...options
}: WrapAsPrivateSectionOptions) =>
  Either.map(Either.all(Array.map(blocks, (block) => piecesOf(block, options))), (nested) =>
    Array.match(Array.flatten(nested), {
      onEmpty: () => [],
      onNonEmpty: (pieces) =>
        Array.map(
          Array.groupWith(pieces, (left, right) => left.free && right.free),
          (group) =>
            Array.headNonEmpty(group).free
              ? schema.nodes[STORY_NODE.privateSection].create(
                  { blockId: newBlockId(), gate: options.gate },
                  Fragment.fromArray(Array.map(group, ({ node }) => node)),
                )
              : Array.headNonEmpty(group).node,
        ),
    }),
  );

const withinAbsorbGate = (context: OpContext, gate: StoryGate) => (current: StoryGate) =>
  current === gate || (context.origin.passGate === gate && context.options.passGateCovers(current));

export const absorbStory = (context: OpContext, op: AbsorbStoryOp): OpOutcome =>
  pipe(
    Either.fromOption(
      context.options.absorbSource(op.fromStoryId),
      (): StoryRejectReason => "blockNotFound",
    ),
    Either.map((source) =>
      Array.filter(source.children, (block) => !SOURCE_STRUCTURE_TYPES.has(block.type.name)),
    ),
    Either.flatMap((blocks) =>
      Option.match(Option.fromNullable(op.gate), {
        onNone: () => Either.right<ReadonlyArray<Node>>(blocks),
        onSome: (gate) =>
          wrapAsPrivateSection({
            schema: context.options.schema,
            blocks,
            gate,
            within: withinAbsorbGate(context, gate),
            newBlockId: context.options.newBlockId,
          }),
      }),
    ),
    Either.map((sections) =>
      assignBlockIds({
        nodes: sections,
        taken: docBlockIds(context.scratch.doc),
        newBlockId: context.options.newBlockId,
      }),
    ),
    Either.filterOrLeft(
      (nodes) => gatesCovered({ nodes, outer: [], passGateCovers: context.options.passGateCovers }),
      (): StoryRejectReason => "gateViolation",
    ),
    Either.flatMap((nodes) =>
      Array.isEmptyReadonlyArray(nodes)
        ? Either.right(NO_CHANGE)
        : insertNodes({
            scratch: context.scratch,
            point: { pos: context.scratch.doc.content.size, docLevel: true, gate: null },
            nodes,
          }),
    ),
  );
