import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryAgentOp, StoryRejectReason } from "./schema.ts";
import type { LocatedBlock, OpContext, OpOutcome, StoryStreamState } from "./types.ts";
import { Fragment, type Node, Slice } from "@tiptap/pm/model";
import { ReplaceStep } from "@tiptap/pm/transform";
import { Array, Either, HashSet, Match, Option, Order, pipe } from "effect";
import { diffInline } from "#diffInline";
import {
  AGENT_FORBIDDEN_TYPES,
  assignBlockIds,
  gatesCovered,
  hasHiddenContent,
  parseNodes,
} from "./content.ts";
import {
  blockIdsIn,
  docBlockIds,
  gatesOf,
  insertionPoint,
  locateBlock,
  pointAfter,
  pointAt,
  removalTarget,
} from "./locate.ts";
import {
  applyStep,
  insertNodes,
  NO_CHANGE,
  removalsOf,
  removeNode,
  sequenceChanges,
} from "./primitives.ts";

type StreamTextOp = Extract<StoryAgentOp, { _tag: "streamText" }>;
type CommitStreamOp = Extract<StoryAgentOp, { _tag: "commitStream" }>;
type CancelStreamOp = Extract<StoryAgentOp, { _tag: "cancelStream" }>;

export type StoryStreamOp = StreamTextOp | CommitStreamOp | CancelStreamOp;

interface StreamBlock {
  readonly located: LocatedBlock;
  readonly index: number;
}

interface StreamStateAfterOptions {
  readonly op: StoryStreamOp;
  readonly previous: Option.Option<StoryStreamState>;
  readonly now: number;
}

interface ReplaceContentOptions {
  readonly blockId: string;
  readonly next: Node;
}

interface FrameRewriteOptions {
  readonly located: LocatedBlock;
  readonly next: Node;
}

interface FrameOptions {
  readonly op: StreamTextOp;
  readonly index: number;
}

interface FrameStepOptions extends FrameOptions {
  readonly next: Node;
}

interface FrameCoverageOptions {
  readonly next: Node;
  readonly gate: StoryGate | null;
}

interface NextFrameOptions {
  readonly op: StreamTextOp;
  readonly existing: ReadonlyArray<StreamBlock>;
}

const byIndex = Order.mapInput(Order.number, ({ index }: StreamBlock) => index);

const streamPrefix = (streamId: string) => `s_${streamId}_`;

export const streamBlockId = (streamId: string, index: number) =>
  `${streamPrefix(streamId)}${index}`;

const streamIndex = (streamId: string, blockId: string) =>
  pipe(
    Option.liftPredicate(blockId, (id) => id.startsWith(streamPrefix(streamId))),
    Option.map((id) => id.slice(streamPrefix(streamId).length)),
    Option.filter((suffix) => /^\d+$/.test(suffix)),
    Option.map(Number),
  );

const streamBlocks = (doc: Node, streamId: string) =>
  pipe(
    Array.flatMap(doc.children, blockIdsIn),
    Array.filterMap((blockId) =>
      Option.all({ index: streamIndex(streamId, blockId), located: locateBlock(doc, blockId) }),
    ),
    Array.sort(byIndex),
  );

const previousState = (context: OpContext, streamId: string) =>
  Option.fromNullable(context.options.streams.get(streamId));

const isOpen = (state: StoryStreamState) => state.phase === "open";

const frameParagraphs = (context: OpContext, op: StreamTextOp) =>
  Array.map(op.text.split(/\n+/), (text, index) =>
    context.options.schema.nodes.paragraph.create(
      { blockId: streamBlockId(op.streamId, index) },
      text === "" ? Fragment.empty : context.options.schema.text(text),
    ),
  );

const stepped = (applied: boolean): OpOutcome =>
  applied ? Either.right(NO_CHANGE) : Either.left("invalidContent");

const replaceContent = (context: OpContext, { blockId, next }: ReplaceContentOptions) =>
  Option.match(locateBlock(context.scratch.doc, blockId), {
    onNone: (): OpOutcome => Either.left("invalidContent"),
    onSome: (current) =>
      stepped(
        applyStep(
          context.scratch,
          new ReplaceStep(
            current.pos + 1,
            current.pos + current.node.nodeSize - 1,
            new Slice(next.content, 0, 0),
          ),
        ),
      ),
  });

const rewriteText = (context: OpContext, { located, next }: FrameRewriteOptions): OpOutcome => {
  if (!located.node.isTextblock) {
    return stepped(
      applyStep(
        context.scratch,
        new ReplaceStep(
          located.pos,
          located.pos + located.node.nodeSize,
          new Slice(Fragment.from(next), 0, 0),
        ),
      ),
    );
  }

  const skipped = diffInline({
    transform: context.scratch,
    schema: context.options.schema,
    base: located.node.content,
    next: next.content,
    start: located.pos + 1,
  });

  return Array.isEmptyReadonlyArray(skipped)
    ? Either.right(NO_CHANGE)
    : replaceContent(context, { blockId: String(next.attrs.blockId), next });
};

const missingFramePoint = (context: OpContext, { op, index }: FrameOptions) =>
  Option.orElse(
    Option.map(locateBlock(context.scratch.doc, streamBlockId(op.streamId, index - 1)), pointAfter),
    () =>
      Option.map(Array.head(streamBlocks(context.scratch.doc, op.streamId)), ({ located }) =>
        pointAt(located),
      ),
  );

const frameCovered = (context: OpContext, { next, gate }: FrameCoverageOptions) =>
  gatesCovered({
    nodes: [next],
    outer: gatesOf(gate),
    passGateCovers: context.options.passGateCovers,
  });

const frameStep =
  (context: OpContext, { op, next, index }: FrameStepOptions) =>
  (): OpOutcome =>
    Option.match(locateBlock(context.scratch.doc, streamBlockId(op.streamId, index)), {
      onSome: (located) =>
        frameCovered(context, { next, gate: located.gate })
          ? rewriteText(context, { located, next })
          : Either.left("gateViolation"),
      onNone: () =>
        Option.match(missingFramePoint(context, { op, index }), {
          onNone: (): OpOutcome => Either.left("invalidContent"),
          onSome: (point) =>
            frameCovered(context, { next, gate: point.gate })
              ? insertNodes({ scratch: context.scratch, point, nodes: [next] })
              : Either.left("gateViolation"),
        }),
    });

const removeStep = (context: OpContext, blockId: string) => (): OpOutcome =>
  Option.match(locateBlock(context.scratch.doc, blockId), {
    onNone: () => Either.right(NO_CHANGE),
    onSome: (located) => removeNode(context.scratch, removalTarget(located)),
  });

const blockIdOfStream = ({ located }: StreamBlock) => String(located.node.attrs.blockId);

const firstFrame = (context: OpContext, op: StreamTextOp): OpOutcome =>
  pipe(
    Either.fromOption(
      insertionPoint(context.scratch.doc, op.after),
      (): StoryRejectReason => "blockNotFound",
    ),
    Either.flatMap((point) => {
      const nodes = frameParagraphs(context, op);

      return gatesCovered({
        nodes,
        outer: gatesOf(point.gate),
        passGateCovers: context.options.passGateCovers,
      })
        ? Either.map(insertNodes({ scratch: context.scratch, point, nodes }), (change) => ({
            ...change,
            inverse: [],
          }))
        : Either.left("gateViolation" as const);
    }),
  );

const nextFrame = (context: OpContext, { op, existing }: NextFrameOptions): OpOutcome => {
  const nodes = frameParagraphs(context, op);

  if (Array.some(existing, ({ located }) => hasHiddenContent(located.node, null))) {
    return Either.left("gateViolation");
  }

  return Either.map(
    sequenceChanges([
      ...Array.map(nodes, (next, index) => frameStep(context, { op, next, index })),
      ...Array.map(
        Array.filter(existing, ({ index }) => index >= nodes.length),
        (block) => removeStep(context, blockIdOfStream(block)),
      ),
    ]),
    () => ({
      before: Array.map(existing, ({ located }) => located.node),
      after: Array.map(
        streamBlocks(context.scratch.doc, op.streamId),
        ({ located }) => located.node,
      ),
      inverse: [],
    }),
  );
};

export const streamText = (context: OpContext, op: StreamTextOp): OpOutcome =>
  Option.match(previousState(context, op.streamId), {
    onNone: () =>
      Array.match(streamBlocks(context.scratch.doc, op.streamId), {
        onEmpty: () => firstFrame(context, op),
        onNonEmpty: (existing) => nextFrame(context, { op, existing }),
      }),
    onSome: (state) =>
      Match.value(state).pipe(
        Match.when(
          (current: StoryStreamState) => !isOpen(current),
          (): OpOutcome => Either.left("streamClosed"),
        ),
        Match.when(
          (current: StoryStreamState) => op.seq <= current.seq,
          (): OpOutcome => Either.right(NO_CHANGE),
        ),
        Match.orElse(() =>
          Array.match(streamBlocks(context.scratch.doc, op.streamId), {
            onEmpty: (): OpOutcome => Either.left("streamClosed"),
            onNonEmpty: (existing) => nextFrame(context, { op, existing }),
          }),
        ),
      ),
  });

const endable = (context: OpContext, streamId: string) =>
  !Option.exists(previousState(context, streamId), (state) => state.phase === "ended");

export const commitStream = (context: OpContext, op: CommitStreamOp): OpOutcome =>
  pipe(
    Either.fromOption(
      Option.filter(Array.head(streamBlocks(context.scratch.doc, op.streamId)), () =>
        endable(context, op.streamId),
      ),
      (): StoryRejectReason => "streamClosed",
    ),
    Either.filterOrLeft(
      (first) =>
        Array.every(
          streamBlocks(context.scratch.doc, op.streamId),
          ({ located }) =>
            located.gate === first.located.gate && !hasHiddenContent(located.node, null),
        ),
      (): StoryRejectReason => "gateViolation",
    ),
    Either.flatMap((first) =>
      pipe(
        parseNodes({
          schema: context.options.schema,
          json: op.blocks,
          kind: "block",
          forbidden: AGENT_FORBIDDEN_TYPES,
        }),
        Either.map((nodes) =>
          assignBlockIds({
            nodes,
            taken: HashSet.filter(docBlockIds(context.scratch.doc), (blockId) =>
              Option.isNone(streamIndex(op.streamId, blockId)),
            ),
            newBlockId: context.options.newBlockId,
          }),
        ),
        Either.filterOrLeft(
          (nodes) =>
            gatesCovered({
              nodes,
              outer: gatesOf(first.located.gate),
              passGateCovers: context.options.passGateCovers,
            }),
          (): StoryRejectReason => "gateViolation",
        ),
        Either.flatMap((nodes) =>
          Either.map(
            sequenceChanges([
              () => insertNodes({ scratch: context.scratch, point: pointAt(first.located), nodes }),
              ...Array.map(streamBlocks(context.scratch.doc, op.streamId), (block) =>
                removeStep(context, blockIdOfStream(block)),
              ),
            ]),
            (change) => ({ ...change, inverse: removalsOf(nodes) }),
          ),
        ),
      ),
    ),
  );

export const cancelStream = (context: OpContext, op: CancelStreamOp): OpOutcome => {
  const existing = streamBlocks(context.scratch.doc, op.streamId);
  const known = Option.isSome(previousState(context, op.streamId));

  if (!endable(context, op.streamId) || (!known && Array.isEmptyReadonlyArray(existing))) {
    return Either.left("streamClosed");
  }

  return Either.map(
    sequenceChanges(Array.map(existing, (block) => removeStep(context, blockIdOfStream(block)))),
    (change) => ({ ...change, inverse: [] }),
  );
};

export const streamStateAfter = ({ op, previous, now }: StreamStateAfterOptions) =>
  Match.value(op).pipe(
    Match.tag(
      "streamText",
      (frame): StoryStreamState =>
        Option.match(
          Option.filter(previous, (state) => frame.seq <= state.seq),
          {
            onSome: (state) => state,
            onNone: (): StoryStreamState => ({
              seq: frame.seq,
              phase: frame.done ? "done" : "open",
              updatedAt: now,
            }),
          },
        ),
    ),
    Match.orElse(
      (): StoryStreamState => ({
        seq: Option.match(previous, { onNone: () => 0, onSome: (state) => state.seq }),
        phase: "ended",
        updatedAt: now,
      }),
    ),
  );
