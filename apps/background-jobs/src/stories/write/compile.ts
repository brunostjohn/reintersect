import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryOpDropped, StoryOpPlan } from "#stories/write/applyTypes";
import type { StoryOpSteps } from "#stories/write/collabOps";
import type { StoryOp } from "#stories/write/contract";
import type { StoryBlockView, StoryOpAt, StoryPassContext } from "#stories/write/types";
import { Array, Either, Match, Option, pipe } from "effect";
import {
  afterRef,
  blockById,
  deleteOf,
  insertAfter,
  nonEmptyNodes,
  replaceWith,
  rewriteBlocks,
  singleStep,
  targetsOf,
} from "#stories/write/collabOps";
import { foldAroundFixed, rewriteNowAroundFixed } from "#stories/write/compileFixed";
import { reviseBlock } from "#stories/write/compileRevise";
import { fixedBlockText, fixedTextBlocks, sectionHoldsFixedText } from "#stories/write/fixedText";
import { blockHistoryPeriod, coveringDates } from "#stories/write/historyLead";
import { messageRunPlan } from "#stories/write/messageRuns";
import {
  citedAt,
  headingNode,
  historyEntryNode,
  paragraphNode,
  proseNodes,
  SENTENCE_GAP_NODE,
  sentenceRuns,
} from "#stories/write/nodes";
import { blockTarget, regionMarkerId, textChildren, titleHash } from "#stories/write/passRead";
import { replacedByRewriteNow, storyPassGate } from "#stories/write/simulate";
import {
  STORY_GATED_SENTENCE_KIND,
  STORY_PARAGRAPH_KIND,
  STORY_PRIVATE_SECTION_KIND,
} from "#stories/write/types";

type OpOf<Kind extends StoryOp["kind"]> = Extract<StoryOp, { readonly kind: Kind }>;

const nowAnchor = (ctx: StoryPassContext) =>
  Option.orElse(
    Option.map(
      Array.findLast(
        ctx.blocks,
        ({ region, kind }) => region === "now" && kind !== STORY_GATED_SENTENCE_KIND,
      ),
      ({ blockId }) => blockId,
    ),
    () => regionMarkerId(ctx, "now"),
  );

const rewriteNow = (ctx: StoryPassContext, op: OpOf<"RewriteNow">) => {
  const existing = Array.map(
    Array.filter(ctx.blocks, replacedByRewriteNow),
    ({ blockId }) => blockId,
  );

  return Array.match(
    Array.filter(fixedTextBlocks(ctx), ({ block }) => replacedByRewriteNow(block)),
    {
      onEmpty: () =>
        Option.flatMap(nonEmptyNodes(proseNodes(ctx, op.paragraphs)), (fresh) =>
          rewriteBlocks({ ctx, existing, fresh, anchor: nowAnchor(ctx), gate: null }),
        ),
      onNonEmpty: (fixed) => rewriteNowAroundFixed({ ctx, op, existing, fixed }),
    },
  );
};

interface FoldDatesOptions {
  readonly ctx: StoryPassContext;
  readonly folded: ReadonlyArray<StoryBlockView>;
  readonly sentences: OpOf<"FoldHistory">["sentences"];
}

const foldDates = ({ ctx, folded, sentences }: FoldDatesOptions) =>
  pipe(
    Option.all(Array.map(folded, blockHistoryPeriod)),
    Option.flatMap((periods) => Option.liftPredicate(periods, Array.isNonEmptyArray)),
    Option.map(coveringDates),
    Option.getOrElse(() => ({ at: citedAt(ctx, sentences), until: Option.none() })),
  );

interface FoldEntriesOptions {
  readonly ctx: StoryPassContext;
  readonly folded: ReadonlyArray<StoryBlockView>;
  readonly entry: StoryNodeJson;
}

const foldEntries = ({ ctx, folded, entry }: FoldEntriesOptions) =>
  Option.flatMap(Array.head(folded), (first) => {
    const children =
      first.kind === STORY_PRIVATE_SECTION_KIND
        ? Array.map(textChildren(ctx, first.blockId), ({ blockId }) => blockId)
        : [first.blockId];

    return Option.map(
      Option.all({
        replaced: Option.flatMap(Array.head(children), (blockId) => blockTarget(ctx, blockId)),
        removed: targetsOf(ctx, [
          ...Array.drop(children, 1),
          ...Array.map(Array.drop(folded, 1), ({ blockId }) => blockId),
        ]),
      }),
      ({ replaced, removed }) => ({
        primary: [replaceWith(replaced, entry)],
        cleanup: Array.map(removed, deleteOf),
      }),
    );
  });

const foldHistory = (ctx: StoryPassContext, op: OpOf<"FoldHistory">) => {
  const folded = Array.filter(ctx.blocks, ({ blockId }) => Array.contains(op.blockIds, blockId));
  const entry = paragraphNode({
    ctx,
    sentences: op.sentences,
    lead: Option.none(),
    dated: foldDates({ ctx, folded, sentences: op.sentences }),
  });
  const held = Array.filterMap(folded, ({ blockId }) => fixedBlockText(ctx, blockId));

  if (held.length > 1) return Option.none<StoryOpSteps>();
  if (Array.some(folded, ({ blockId }) => sectionHoldsFixedText(ctx, blockId))) {
    return Option.none<StoryOpSteps>();
  }

  return Option.match(Array.head(held), {
    onSome: (fixed) => foldAroundFixed({ ctx, folded, fixed, entry }),
    onNone: () => foldEntries({ ctx, folded, entry }),
  });
};

const insertMessageRun = (ctx: StoryPassContext, op: OpOf<"InsertMessageRun">) => {
  const passGate = storyPassGate(ctx.pass);

  return Option.flatMap(messageRunPlan(ctx, op.messages), ({ node, gate }) =>
    singleStep(
      insertAfter({
        after: afterRef(op.afterBlockId),
        blocks: Array.appendAll(
          Option.toArray(Option.map(Option.fromNullable(op.heading), headingNode)),
          Array.make(paragraphNode({ ctx, sentences: [op.narration], lead: Option.none() }), node),
        ),
        gate: passGate ?? gate,
      }),
    ),
  );
};

const addGatedNowSentence = (ctx: StoryPassContext, op: OpOf<"AddGatedNowSentence">) =>
  Option.flatMap(
    Option.all({
      gate: Option.fromNullable(storyPassGate(ctx.pass)),
      target: Option.flatMap(
        Array.findLast(
          ctx.blocks,
          ({ region, gate, owner, kind }) =>
            region === "now" &&
            gate === null &&
            owner === "writer" &&
            kind === STORY_PARAGRAPH_KIND,
        ),
        ({ blockId }) => blockTarget(ctx, blockId),
      ),
    }),
    ({ gate, target }) =>
      singleStep({
        _tag: "insertInline",
        ...target,
        at: "end",
        content: Array.prepend(sentenceRuns(ctx, [op.sentence]), SENTENCE_GAP_NODE),
        gate,
      }),
  );

export interface CompileOpOptions {
  readonly ctx: StoryPassContext;
  readonly at: StoryOpAt;
  readonly chart: Option.Option<StoryNodeJson>;
}

export const compileOp = ({ ctx, at, chart }: CompileOpOptions) => {
  const passGate = storyPassGate(ctx.pass);

  const steps: Option.Option<StoryOpSteps> = Match.value(at.op).pipe(
    Match.discriminatorsExhaustive("kind")({
      RewriteNow: (rewrite) => rewriteNow(ctx, rewrite),
      AddGatedNowSentence: (add) => addGatedNowSentence(ctx, add),
      AddHistory: ({ sentences }) =>
        Option.flatMap(regionMarkerId(ctx, "history"), () =>
          singleStep(
            insertAfter({
              after: "end",
              blocks: [historyEntryNode(ctx, sentences)],
              gate: passGate,
            }),
          ),
        ),
      FoldHistory: (fold) => foldHistory(ctx, fold),
      ReviseBlock: (revise) => reviseBlock(ctx, revise),
      InsertSection: ({ afterBlockId, heading, paragraphs }) =>
        Option.flatMap(
          nonEmptyNodes([
            ...Option.toArray(Option.map(Option.fromNullable(heading), headingNode)),
            ...proseNodes(ctx, paragraphs),
          ]),
          (blocks) =>
            singleStep(insertAfter({ after: afterRef(afterBlockId), blocks, gate: passGate })),
        ),
      DeleteBlock: ({ blockId }) =>
        pipe(
          blockById(ctx, blockId),
          Option.filter(({ kind }) => kind !== STORY_GATED_SENTENCE_KIND),
          Option.flatMap(() => blockTarget(ctx, blockId)),
          Option.flatMap((target) => singleStep(deleteOf(target))),
        ),
      SetStatus: () =>
        Option.filter(
          Option.some<StoryOpSteps>({ primary: [], cleanup: [] }),
          () => passGate === null,
        ),
      Retitle: ({ title, emoji }) =>
        Option.flatMap(
          Option.filter(titleHash(ctx), () => passGate === null),
          (expectedHash) => singleStep({ _tag: "setTitle", emoji, title, expectedHash }),
        ),
      InsertChart: ({ afterBlockId }) =>
        Option.flatMap(chart, (node) =>
          singleStep(
            insertAfter({ after: afterRef(afterBlockId), blocks: [node], gate: passGate }),
          ),
        ),
      InsertMessageRun: (run) => insertMessageRun(ctx, run),
    }),
  );

  return Either.fromOption(
    Option.map(
      steps,
      ({ primary, cleanup }): StoryOpPlan => ({ index: at.index, op: at.op, primary, cleanup }),
    ),
    (): StoryOpDropped => ({ index: at.index, op: at.op, reason: "unsupported" }),
  );
};
