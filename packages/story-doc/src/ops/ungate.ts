import type { StoryGate } from "@reintersect/effect/schema";
import type {
  StoryAgentOp,
  StoryPassageRange,
  StoryRejectReason,
  StoryRevertChange,
} from "./schema.ts";
import type { LocatedBlock, OpContext, OpOutcome } from "./types.ts";
import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, type Mark, type Node, Slice } from "@tiptap/pm/model";
import { RemoveMarkStep, ReplaceStep } from "@tiptap/pm/transform";
import { Array, Either, Option, pipe } from "effect";
import { gateMark } from "./content.ts";
import { blockHash } from "./hash.ts";
import { holdsGateMarks } from "./inline.ts";
import { blockIdOf, isStructural, locateBlock, sectionGateOf, slotOf } from "./locate.ts";
import {
  applyStep,
  changedInPlace,
  removalsOf,
  replaceNode,
  sequenceChanges,
} from "./primitives.ts";
import { resolvePassage } from "./ranges.ts";

type UngateContentOp = Extract<StoryAgentOp, { _tag: "ungateContent" }>;

interface SectionRelease {
  readonly section: LocatedBlock;
  readonly kept: Option.Option<Node>;
}

interface ReleaseOptions extends SectionRelease {
  readonly replacement: ReadonlyArray<Node>;
}

interface SectionInverseOptions extends SectionRelease {
  readonly sectionId: string;
}

interface UnwrapChildOptions {
  readonly target: LocatedBlock;
  readonly section: LocatedBlock;
  readonly mark: Mark;
}

interface StripOptions {
  readonly located: LocatedBlock;
  readonly mark: Mark;
}

interface UngateTarget<A> {
  readonly target: A;
  readonly gate: StoryGate;
}

const withoutMark = (node: Node, mark: Mark): Node =>
  node.isInline
    ? node.mark(mark.removeFromSet(node.marks))
    : node.copy(Fragment.fromArray(Array.map(node.children, (child) => withoutMark(child, mark))));

const sectionInverse = ({ section, kept, sectionId }: SectionInverseOptions) =>
  Option.match(kept, {
    onNone: (): StoryRevertChange => ({
      _tag: "reinsertBlock",
      blockId: sectionId,
      before: section.node.toJSON(),
      slot: slotOf(section),
      gate: section.gate,
    }),
    onSome: (node): StoryRevertChange => ({
      _tag: "restoreBlock",
      blockId: sectionId,
      expectedHash: blockHash(node),
      before: section.node.toJSON(),
      gate: section.gate,
    }),
  });

const releaseSection = (context: OpContext, { section, kept, replacement }: ReleaseOptions) =>
  applyStep(
    context.scratch,
    new ReplaceStep(
      section.pos,
      section.pos + section.node.nodeSize,
      new Slice(Fragment.fromArray(replacement), 0, 0),
    ),
  )
    ? Either.right({
        before: [section.node],
        after: replacement,
        inverse: Option.match(blockIdOf(section.node), {
          onNone: () => [],
          onSome: (sectionId) => [
            ...removalsOf(
              Array.filter(replacement, (node) => !Option.exists(kept, (each) => each === node)),
            ),
            sectionInverse({ section, kept, sectionId }),
          ],
        }),
      })
    : Either.left("invalidContent" as const);

const unwrapChild = (context: OpContext, { target, section, mark }: UnwrapChildOptions) => {
  const { node } = section;
  const leading = Option.map(
    Option.liftPredicate(node.children.slice(0, target.index), (content) => content.length > 0),
    (content) => node.copy(Fragment.fromArray(content)),
  );
  const trailing = Option.map(
    Option.liftPredicate(node.children.slice(target.index + 1), (content) => content.length > 0),
    (content) =>
      Option.isSome(leading)
        ? node.type.create(
            { ...node.attrs, [STORY_BLOCK_ID_ATTR]: context.options.newBlockId() },
            Fragment.fromArray(content),
            node.marks,
          )
        : node.copy(Fragment.fromArray(content)),
  );

  return releaseSection(context, {
    section,
    kept: Option.orElse(leading, () => trailing),
    replacement: [
      ...Option.toArray(leading),
      withoutMark(target.node, mark),
      ...Option.toArray(trailing),
    ],
  });
};

const stripBlock = (context: OpContext, { located, mark }: StripOptions): OpOutcome => {
  const stripped = withoutMark(located.node, mark);

  return stripped.eq(located.node)
    ? Either.left("gateViolation" as const)
    : replaceNode({ scratch: context.scratch, located, next: stripped });
};

const ungateLocated = (
  context: OpContext,
  { target, gate }: UngateTarget<LocatedBlock>,
): OpOutcome => {
  const mark = gateMark(target.node, gate);

  return Option.match(sectionGateOf(target.node), {
    onSome: (current): OpOutcome =>
      current === gate
        ? releaseSection(context, {
            section: target,
            kept: Option.none(),
            replacement: Array.map(target.node.children, (child) => withoutMark(child, mark)),
          })
        : Either.left("gateViolation" as const),
    onNone: () =>
      Option.match(
        Option.filter(target.container, (container) =>
          Option.contains(sectionGateOf(container.node), gate),
        ),
        {
          onSome: (section): OpOutcome => unwrapChild(context, { target, section, mark }),
          onNone: (): OpOutcome =>
            target.gate === gate
              ? Either.left("invalidContent" as const)
              : stripBlock(context, { located: target, mark }),
        },
      ),
  });
};

const ungateBlock = (context: OpContext, { target, gate }: UngateTarget<string>): OpOutcome =>
  pipe(
    Either.fromOption(
      locateBlock(context.scratch.doc, target),
      (): StoryRejectReason => "blockNotFound",
    ),
    Either.filterOrLeft(
      (located) => !isStructural(located.node),
      (): StoryRejectReason => "invalidContent",
    ),
    Either.flatMap((located) => ungateLocated(context, { target: located, gate })),
  );

const ungateRange = (
  context: OpContext,
  { target, gate }: UngateTarget<StoryPassageRange>,
): OpOutcome =>
  pipe(
    Either.fromOption(
      locateBlock(context.scratch.doc, target.blockId),
      (): StoryRejectReason => "blockNotFound",
    ),
    Either.filterOrLeft(holdsGateMarks(context), (): StoryRejectReason => "invalidContent"),
    Either.flatMap((located) =>
      pipe(
        Either.fromOption(
          resolvePassage(located, target),
          (): StoryRejectReason => "invalidContent",
        ),
        Either.filterOrLeft(
          (passage) => passage.gate === gate,
          (): StoryRejectReason => "gateViolation",
        ),
        Either.flatMap(({ from, to }) =>
          applyStep(context.scratch, new RemoveMarkStep(from, to, gateMark(located.node, gate)))
            ? changedInPlace(context.scratch, located)
            : Either.left("invalidContent" as const),
        ),
      ),
    ),
  );

export const ungateContent = (context: OpContext, op: UngateContentOp): OpOutcome =>
  sequenceChanges([
    ...Array.map(op.blockIds, (target) => () => ungateBlock(context, { target, gate: op.gate })),
    ...Array.map(op.ranges, (target) => () => ungateRange(context, { target, gate: op.gate })),
  ]);
