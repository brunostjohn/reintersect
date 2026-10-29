import type { StoryGate } from "@reintersect/effect/schema";
import type { ResolvedPassage } from "./ranges.ts";
import type { StoryAgentOp, StoryPassageRange, StoryRejectReason } from "./schema.ts";
import type { LocatedBlock, OpContext, OpOutcome } from "./types.ts";
import { STORY_GATE_MARK, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, Slice } from "@tiptap/pm/model";
import { AddMarkStep, ReplaceStep } from "@tiptap/pm/transform";
import { Array, Either, Match, Option, pipe } from "effect";
import {
  AGENT_FORBIDDEN_TYPES,
  carriesGate,
  gateInline,
  gateInlineNode,
  gateMark,
  gatesCovered,
  markGateOf,
  parseNodes,
} from "./content.ts";
import { mayRewrite, targetBlock } from "./guards.ts";
import { gatesOf, isDocLevel, isStructural, locateBlock, sectionGateOf } from "./locate.ts";
import {
  applyStep,
  changedInPlace,
  NO_CHANGE,
  replaceNode,
  sequenceChanges,
} from "./primitives.ts";
import { inlinePosition, resolvePassage, spansWithin } from "./ranges.ts";

type InsertInlineOp = Extract<StoryAgentOp, { _tag: "insertInline" }>;
type GateContentOp = Extract<StoryAgentOp, { _tag: "gateContent" }>;

interface GateBlockOptions {
  readonly blockId: string;
  readonly gate: StoryGate;
}

interface GateLocatedOptions {
  readonly located: LocatedBlock;
  readonly gate: StoryGate;
}

interface GateRangeOptions {
  readonly range: StoryPassageRange;
  readonly gate: StoryGate;
}

interface MarkPassageOptions {
  readonly located: LocatedBlock;
  readonly passage: ResolvedPassage;
  readonly gate: StoryGate;
}

export const holdsGateMarks = (context: OpContext) => (located: LocatedBlock) =>
  located.node.isTextblock &&
  located.node.type.allowsMarkType(context.options.schema.marks[STORY_GATE_MARK]);

export const insertInline = (context: OpContext, op: InsertInlineOp): OpOutcome =>
  pipe(
    targetBlock(context, op),
    Either.filterOrLeft(holdsGateMarks(context), (): StoryRejectReason => "invalidContent"),
    Either.filterOrLeft(
      (located) => mayRewrite(context, located.node),
      (): StoryRejectReason => "blockProtected",
    ),
    Either.flatMap((located) =>
      pipe(
        Either.fromOption(
          inlinePosition(located, op.at),
          (): StoryRejectReason => "invalidContent",
        ),
        Either.flatMap((pos) =>
          pipe(
            parseNodes({
              schema: context.options.schema,
              json: op.content,
              kind: "inline",
              forbidden: AGENT_FORBIDDEN_TYPES,
            }),
            Either.flatMap((nodes) =>
              Either.all(Array.map(nodes, (node) => gateInlineNode(node, op.gate))),
            ),
            Either.filterOrLeft(
              (nodes) =>
                gatesCovered({
                  nodes,
                  outer: gatesOf(located.gate),
                  passGateCovers: context.options.passGateCovers,
                }),
              (): StoryRejectReason => "gateViolation",
            ),
            Either.flatMap((nodes) =>
              applyStep(
                context.scratch,
                new ReplaceStep(pos, pos, new Slice(Fragment.fromArray(nodes), 0, 0)),
              )
                ? changedInPlace(context.scratch, located)
                : Either.left("invalidContent" as const),
            ),
          ),
        ),
      ),
    ),
  );

const gateLocated = (context: OpContext, { located, gate }: GateLocatedOptions): OpOutcome =>
  Option.match(sectionGateOf(located.node), {
    onSome: (current) =>
      current === gate ? Either.right(NO_CHANGE) : Either.left("gateViolation" as const),
    onNone: () =>
      Match.value(located).pipe(
        Match.when(
          ({ gate: current }: LocatedBlock) => current === gate,
          (): OpOutcome => Either.right(NO_CHANGE),
        ),
        Match.when(isDocLevel, (docBlock) =>
          replaceNode({
            scratch: context.scratch,
            located: docBlock,
            next: context.options.schema.nodes[STORY_NODE.privateSection].create(
              { blockId: context.options.newBlockId(), gate },
              docBlock.node,
            ),
          }),
        ),
        Match.orElse((nested) =>
          Either.flatMap(gateInline(nested.node, gate), (gated) =>
            gated.eq(nested.node)
              ? Either.right(NO_CHANGE)
              : replaceNode({ scratch: context.scratch, located: nested, next: gated }),
          ),
        ),
      ),
  });

const gatedAfter = (context: OpContext, { blockId, gate }: GateBlockOptions) =>
  Option.exists(
    locateBlock(context.scratch.doc, blockId),
    (located) => located.gate === gate || carriesGate(located.node, gate),
  );

const gateBlock = (context: OpContext, options: GateBlockOptions): OpOutcome =>
  pipe(
    Either.fromOption(
      locateBlock(context.scratch.doc, options.blockId),
      (): StoryRejectReason => "blockNotFound",
    ),
    Either.filterOrLeft(
      (located) => !isStructural(located.node),
      (): StoryRejectReason => "invalidContent",
    ),
    Either.flatMap((located) => gateLocated(context, { located, gate: options.gate })),
    Either.filterOrLeft(
      () => gatedAfter(context, options),
      (): StoryRejectReason => "gateViolation",
    ),
  );

const markedThroughout = (context: OpContext, { located, passage, gate }: MarkPassageOptions) =>
  Option.exists(Option.fromNullable(context.scratch.doc.nodeAt(located.pos)), (node) =>
    Array.every(spansWithin({ ...located, node }, passage), (span) =>
      Option.contains(markGateOf(span.node), gate),
    ),
  );

const markPassage = (context: OpContext, options: MarkPassageOptions): OpOutcome => {
  const { located, passage, gate } = options;
  const foreign = Array.some(spansWithin(located, passage), (span) =>
    Option.exists(markGateOf(span.node), (current) => current !== gate),
  );

  if (passage.gate !== null || foreign) return Either.left("gateViolation");

  const marked = applyStep(
    context.scratch,
    new AddMarkStep(passage.from, passage.to, gateMark(located.node, gate)),
  );

  if (!marked) return Either.left("invalidContent");

  return markedThroughout(context, options)
    ? changedInPlace(context.scratch, located)
    : Either.left("gateViolation");
};

const gateRange = (context: OpContext, { range, gate }: GateRangeOptions): OpOutcome =>
  pipe(
    Either.fromOption(
      locateBlock(context.scratch.doc, range.blockId),
      (): StoryRejectReason => "blockNotFound",
    ),
    Either.filterOrLeft(holdsGateMarks(context), (): StoryRejectReason => "invalidContent"),
    Either.flatMap((located) =>
      located.gate === gate
        ? Either.right(NO_CHANGE)
        : pipe(
            Either.fromOption(
              resolvePassage(located, range),
              (): StoryRejectReason => "invalidContent",
            ),
            Either.flatMap((passage) =>
              passage.gate === gate
                ? Either.right(NO_CHANGE)
                : markPassage(context, { located, passage, gate }),
            ),
          ),
    ),
  );

export const gateContent = (context: OpContext, op: GateContentOp): OpOutcome =>
  Either.map(
    sequenceChanges([
      ...Array.map(op.blockIds, (blockId) => () => gateBlock(context, { blockId, gate: op.gate })),
      ...Array.map(op.ranges, (range) => () => gateRange(context, { range, gate: op.gate })),
    ]),
    (change) => ({ ...change, inverse: [] }),
  );
