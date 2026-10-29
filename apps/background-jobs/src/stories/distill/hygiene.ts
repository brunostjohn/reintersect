import type { StoryOp } from "#stories/write/contract";
import type { StoryBlockRegion, StoryBlockView, StoryPassContext } from "#stories/write/types";
import type { CleanupOp, DeadCites } from "./types.ts";
import { Array, HashSet, Number, Option, pipe } from "effect";
import { holdsGatedRuns, textChildren } from "#stories/write/passRead";
import { passWrites } from "#stories/write/scope";
import { STORY_PARAGRAPH_KIND, STORY_PRIVATE_SECTION_KIND } from "#stories/write/types";

const CLEANABLE_REGIONS: ReadonlyArray<StoryBlockRegion> = ["now", "history", "body"];

export const STORY_CITATION_CLEANUP_WHY = "The sources it cited aren't in the story anymore.";

const singleParagraph = (ctx: StoryPassContext, blockId: string) =>
  Array.match(textChildren(ctx, blockId), {
    onEmpty: () => false,
    onNonEmpty: (children) =>
      children.length === 1 && Array.headNonEmpty(children).kind === STORY_PARAGRAPH_KIND,
  });

const cleanable = (ctx: StoryPassContext) => (block: StoryBlockView) =>
  block.owner === "writer" &&
  Option.isNone(block.lastHumanEditAt) &&
  !ctx.unsettledBlockIds.has(block.blockId) &&
  passWrites(ctx.pass, block.gate) &&
  Array.contains(CLEANABLE_REGIONS, block.region) &&
  !holdsGatedRuns(ctx, block.blockId) &&
  (block.kind === STORY_PARAGRAPH_KIND ||
    (block.kind === STORY_PRIVATE_SECTION_KIND && singleParagraph(ctx, block.blockId)));

interface CleanupOfOptions {
  readonly block: StoryBlockView;
  readonly dead: DeadCites;
}

const cleanupOf = ({ block, dead }: CleanupOfOptions) => {
  const isDead = (key: string) => HashSet.has(dead, key);
  const removed = Number.sumAll(
    Array.map(block.sentences, ({ cites }) => Array.filter(cites, isDead).length),
  );
  const kept = Array.filterMap(block.sentences, ({ text, cites }) => {
    const live = Array.filter(cites, (key) => !isDead(key));

    return Option.liftPredicate({ text, cite: live }, () => Array.isNonEmptyReadonlyArray(live));
  });
  const shared = {
    blockId: block.blockId,
    why: STORY_CITATION_CLEANUP_WHY,
    overridesHuman: false,
    contradictingEvidence: [],
  };

  return Option.liftPredicate(
    {
      removed,
      op: Array.match(kept, {
        onEmpty: (): StoryOp => ({ kind: "DeleteBlock", ...shared }),
        onNonEmpty: (sentences): StoryOp => ({
          kind: "ReviseBlock",
          ...shared,
          paragraphs: [{ sentences }],
        }),
      }),
    } satisfies CleanupOp,
    () => removed > 0,
  );
};

export interface CitationCleanupOptions {
  readonly ctx: StoryPassContext;
  readonly dead: DeadCites;
  readonly skip: HashSet.HashSet<string>;
}

export const citationCleanupOps = ({ ctx, dead, skip }: CitationCleanupOptions) =>
  pipe(
    ctx.blocks,
    Array.filter(cleanable(ctx)),
    Array.filter(({ blockId }) => !HashSet.has(skip, blockId)),
    Array.filterMap((block) => cleanupOf({ block, dead })),
  );
