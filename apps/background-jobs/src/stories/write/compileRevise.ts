import type { StoryOpSteps } from "#stories/write/collabOps";
import type { StoryOp } from "#stories/write/contract";
import type { StoryBlockView, StoryPassContext } from "#stories/write/types";
import { Array, Match, Option } from "effect";
import {
  blockById,
  insertAfter,
  nonEmptyNodes,
  replaceWith,
  rewriteBlocks,
} from "#stories/write/collabOps";
import { reviseAroundFixed } from "#stories/write/compileFixed";
import { fixedBlockText, sectionHoldsFixedText } from "#stories/write/fixedText";
import { headingNode, proseNodes, withHistoryDates } from "#stories/write/nodes";
import { blockTarget, textChildren } from "#stories/write/passRead";
import {
  STORY_HEADING_KIND,
  STORY_PARAGRAPH_KIND,
  STORY_PRIVATE_SECTION_KIND,
} from "#stories/write/types";

type ReviseBlockOp = Extract<StoryOp, { readonly kind: "ReviseBlock" }>;

interface ReviseOptions {
  readonly ctx: StoryPassContext;
  readonly block: StoryBlockView;
  readonly op: ReviseBlockOp;
}

const paragraphIdsOf = (ctx: StoryPassContext, blockId: string) =>
  Array.filterMap(textChildren(ctx, blockId), (child) =>
    Option.liftPredicate(child.blockId, () => child.kind === STORY_PARAGRAPH_KIND),
  );

const freshProse = ({ ctx, block, op }: ReviseOptions) =>
  nonEmptyNodes(
    Option.match(Option.fromNullable(block.dated), {
      onNone: () => proseNodes(ctx, op.paragraphs),
      onSome: (dated) =>
        Array.map(proseNodes(ctx, op.paragraphs), (node, index) =>
          index === 0 ? withHistoryDates(node, dated) : node,
        ),
    }),
  );

const reviseParagraph = (options: ReviseOptions) =>
  Option.flatMap(freshProse(options), (fresh) =>
    rewriteBlocks({
      ctx: options.ctx,
      existing: [options.block.blockId],
      fresh,
      anchor: Option.none(),
      gate: options.block.gate,
    }),
  );

const reviseSection = ({ ctx, block, op }: ReviseOptions) =>
  Option.flatMap(
    Option.filter(freshProse({ ctx, block, op }), () => !sectionHoldsFixedText(ctx, block.blockId)),
    (fresh) =>
      rewriteBlocks({
        ctx,
        existing: paragraphIdsOf(ctx, block.blockId),
        fresh,
        anchor: Option.map(Array.last(textChildren(ctx, block.blockId)), ({ blockId }) => blockId),
        gate: block.gate,
      }),
  );

const reviseHeading = ({ ctx, block, op }: ReviseOptions) =>
  Option.map(
    Option.all({ first: Array.head(op.paragraphs), target: blockTarget(ctx, block.blockId) }),
    ({ first, target }) => ({
      primary: [
        replaceWith(
          target,
          headingNode(
            Array.join(
              Array.map(first.sentences, ({ text }) => text),
              " ",
            ),
          ),
        ),
        ...Option.toArray(
          Option.map(nonEmptyNodes(proseNodes(ctx, Array.drop(op.paragraphs, 1))), (rest) =>
            insertAfter({ after: { blockId: block.blockId }, blocks: rest, gate: block.gate }),
          ),
        ),
      ],
      cleanup: [],
    }),
  );

export const reviseBlock = (ctx: StoryPassContext, op: ReviseBlockOp) =>
  Option.flatMap(blockById(ctx, op.blockId), (block) =>
    Option.match(fixedBlockText(ctx, block.blockId), {
      onSome: (fixed) => reviseAroundFixed({ ctx, block, op, fixed }),
      onNone: () =>
        Match.value(block.kind).pipe(
          Match.when(STORY_PARAGRAPH_KIND, () => reviseParagraph({ ctx, block, op })),
          Match.when(STORY_HEADING_KIND, () => reviseHeading({ ctx, block, op })),
          Match.when(STORY_PRIVATE_SECTION_KIND, () => reviseSection({ ctx, block, op })),
          Match.orElse(() => Option.none<StoryOpSteps>()),
        ),
    }),
  );
