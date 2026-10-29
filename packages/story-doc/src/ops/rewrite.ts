import type { StoryAgentOp, StoryRejectReason } from "./schema.ts";
import type { StorySegmentGates } from "./segments.ts";
import type { LocatedBlock, OpContext, OpOutcome } from "./types.ts";
import { Fragment, type Node, Slice } from "@tiptap/pm/model";
import { ReplaceStep, Transform } from "@tiptap/pm/transform";
import { Array, Either, Option, pipe } from "effect";
import { childPositions, inlineRegionKey } from "#anchors";
import { gatesMonotone, preservesHidden } from "#preserve";
import { AGENT_FORBIDDEN_TYPES, gatesCovered, parseNodes } from "./content.ts";
import { mayRewrite, visibleToPass } from "./guards.ts";
import { gatesOf, isStructural, locateBlock } from "./locate.ts";
import { applyStep, changedInPlace } from "./primitives.ts";
import { isFixedInline, splitSegments, visibleBlockHash } from "./segments.ts";

type ReplaceSegmentsOp = Extract<StoryAgentOp, { _tag: "replaceSegments" }>;

interface PositionRange {
  readonly from: number;
  readonly to: number;
}

interface RewriteBlockOptions {
  readonly context: OpContext;
  readonly op: ReplaceSegmentsOp;
  readonly located: LocatedBlock;
}

interface RewriteSegmentsOptions {
  readonly base: Node;
  readonly ranges: ReadonlyArray<PositionRange>;
  readonly content: ReadonlyArray<ReadonlyArray<Node>>;
}

interface KeepsFixedOptions {
  readonly located: LocatedBlock;
  readonly base: Node;
  readonly fixed: ReadonlyArray<PositionRange>;
  readonly rewrite: Transform;
}

const gatesFor = (context: OpContext, located: LocatedBlock) => ({
  passGate: context.origin.passGate,
  sectionGate: located.gate,
});

const segmentLayout = (located: LocatedBlock, gates: StorySegmentGates) => {
  const contentStart = located.pos + 1;
  const fixedInline = isFixedInline(gates);
  const { fixed } = splitSegments(childPositions(located.node, contentStart), ({ node }) =>
    fixedInline(node.toJSON()),
  );
  const fixedRanges = Array.map(fixed, (group) => {
    const last = Array.lastNonEmpty(group);

    return { from: Array.headNonEmpty(group).pos, to: last.pos + last.node.nodeSize };
  });

  return {
    fixed: fixedRanges,
    segments: Array.zipWith(
      [contentStart, ...Array.map(fixedRanges, ({ to }) => to)],
      [...Array.map(fixedRanges, ({ from }) => from), contentStart + located.node.content.size],
      (from: number, to: number) => ({ from, to }),
    ),
  };
};

const rewriteSegments = ({ base, ranges, content }: RewriteSegmentsOptions) => {
  const rewrite = new Transform(base);
  const applied = Array.every(
    Array.reverse(Array.zip(ranges, content)),
    ([{ from, to }, nodes]) => {
      const next = Fragment.fromArray(nodes);

      return (
        base.slice(from, to).content.eq(next) ||
        applyStep(rewrite, new ReplaceStep(from, to, new Slice(next, 0, 0)))
      );
    },
  );

  return Option.liftPredicate(rewrite, () => applied);
};

const keepsFixed = ({ located, base, fixed, rewrite }: KeepsFixedOptions) =>
  preservesHidden({
    projection: {
      anchors: new Map(
        Array.map(fixed, ({ from, to }, index) => {
          const regionKey = inlineRegionKey({ block: located, index });

          return [
            regionKey,
            { id: regionKey, kind: "inline", viewPos: from, coreFrom: from, coreTo: to, regionKey },
          ] as const;
        }),
      ),
    },
    coreTr: new Transform(base),
    scratch: rewrite,
  }) && gatesMonotone({ before: base, after: rewrite.doc });

const rewriteBlock = ({ context, op, located }: RewriteBlockOptions) => {
  const base = context.scratch.doc;
  const gates = gatesFor(context, located);
  const layout = segmentLayout(located, gates);
  const fixedInline = isFixedInline(gates);

  return pipe(
    Either.liftPredicate(
      op.segments,
      (segments) => segments.length === layout.segments.length,
      (): StoryRejectReason => "invalidContent",
    ),
    Either.flatMap((segments) =>
      Either.all(
        Array.map(segments, (json) =>
          parseNodes({
            schema: context.options.schema,
            json,
            kind: "inline",
            forbidden: AGENT_FORBIDDEN_TYPES,
          }),
        ),
      ),
    ),
    Either.filterOrLeft(
      (content) =>
        Array.every(Array.flatten(content), (node) => !fixedInline(node.toJSON())) &&
        gatesCovered({
          nodes: Array.flatten(content),
          outer: gatesOf(located.gate),
          passGateCovers: context.options.passGateCovers,
        }),
      (): StoryRejectReason => "gateViolation",
    ),
    Either.flatMap((content) =>
      Either.fromOption(
        rewriteSegments({ base, ranges: layout.segments, content }),
        (): StoryRejectReason => "invalidContent",
      ),
    ),
    Either.filterOrLeft(
      (rewrite) => keepsFixed({ located, base, fixed: layout.fixed, rewrite }),
      (): StoryRejectReason => "gateViolation",
    ),
    Either.filterOrLeft(
      (rewrite) => Array.every(rewrite.steps, (step) => applyStep(context.scratch, step)),
      (): StoryRejectReason => "invalidContent",
    ),
    Either.flatMap(() => changedInPlace(context.scratch, located)),
  );
};

export const replaceSegments = (context: OpContext, op: ReplaceSegmentsOp): OpOutcome =>
  pipe(
    Either.fromOption(
      locateBlock(context.scratch.doc, op.blockId),
      (): StoryRejectReason => "blockNotFound",
    ),
    Either.filterOrLeft(
      (located) => !isStructural(located.node),
      (): StoryRejectReason => "blockProtected",
    ),
    Either.filterOrLeft(
      (located) => located.node.isTextblock,
      (): StoryRejectReason => "invalidContent",
    ),
    Either.filterOrLeft(
      (located) =>
        visibleBlockHash(located.node.toJSON(), gatesFor(context, located)) === op.expectedHash,
      (): StoryRejectReason => "blockChanged",
    ),
    Either.filterOrLeft(
      (located) => mayRewrite(context, located.node),
      (): StoryRejectReason => "blockProtected",
    ),
    Either.filterOrLeft(
      (located) => visibleToPass(context, located),
      (): StoryRejectReason => "gateViolation",
    ),
    Either.flatMap((located) => rewriteBlock({ context, op, located })),
  );
