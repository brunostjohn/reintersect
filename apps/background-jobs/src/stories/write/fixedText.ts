import type { StoryParagraph } from "#stories/write/contract";
import type { StoryBlockRegion, StoryBlockView, StoryPassContext } from "#stories/write/types";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option, pipe } from "effect";
import {
  holdsFixedText,
  markerLabels,
  markerLegend,
  markWholeBlock,
} from "#stories/write/markedText";
import { readTopNode } from "#stories/write/passRead";
import { passWrites } from "#stories/write/scope";
import { STORY_HEADING_KIND, STORY_PARAGRAPH_KIND } from "#stories/write/types";

const FIXED_TEXT_KINDS: ReadonlyArray<string> = [STORY_PARAGRAPH_KIND, STORY_HEADING_KIND];

const REVISABLE_REGIONS: ReadonlyArray<StoryBlockRegion> = ["now", "body", "history"];

const passBlock = (ctx: StoryPassContext, block: StoryBlockView) =>
  pipe(
    readTopNode(ctx, block.blockId),
    Option.filter(() => passWrites(ctx.pass, block.gate)),
    Option.map((node) => ({
      block,
      node,
      gates: { passGate: block.gate, sectionGate: block.gate },
    })),
  );

const holdingBlocks = (ctx: StoryPassContext) =>
  Array.filterMap(
    Array.filter(
      ctx.blocks,
      ({ owner, region }) => owner !== "person" && Array.contains(REVISABLE_REGIONS, region),
    ),
    (block) =>
      Option.filter(
        passBlock(ctx, block),
        ({ node, gates }) =>
          Array.contains(FIXED_TEXT_KINDS, node.type) && holdsFixedText(node, gates),
      ),
  );

export const fixedTextBlocks = (ctx: StoryPassContext) =>
  Array.mapAccum(holdingBlocks(ctx), 1, (firstLabel, held) => {
    const marked = markWholeBlock({ block: held.node, gates: held.gates, firstLabel });

    return [firstLabel + marked.markers.length, { ...held, marked }] as const;
  })[1];

export type FixedBlockText = ReturnType<typeof fixedTextBlocks>[number];

export const fixedBlockText = (ctx: StoryPassContext, blockId: string) =>
  Array.findFirst(fixedTextBlocks(ctx), ({ block }) => block.blockId === blockId);

export const sectionHoldsFixedText = (ctx: StoryPassContext, blockId: string) =>
  Option.exists(
    Option.flatMap(
      Array.findFirst(ctx.blocks, (block) => block.blockId === blockId),
      (block) => passBlock(ctx, block),
    ),
    ({ node, gates }) =>
      node.type === STORY_NODE.privateSection &&
      Array.some(
        node.content ?? [],
        (child) => Array.contains(FIXED_TEXT_KINDS, child.type) && holdsFixedText(child, gates),
      ),
  );

export const paragraphLabels = ({ sentences }: StoryParagraph) =>
  markerLabels(
    Array.join(
      Array.map(sentences, ({ text }) => text),
      " ",
    ),
  );

export const renderFixedText = (ctx: StoryPassContext) =>
  Array.join(
    Array.flatMap(fixedTextBlocks(ctx), ({ block, marked }) => [
      `${block.blockId}: ${marked.text}`,
      ...Array.map(marked.markers, (marker) => `  ${markerLegend(marker)}`),
    ]),
    "\n",
  );
