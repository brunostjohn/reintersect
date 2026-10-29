import type {
  PublicStoryBlockWire,
  PublicStoryEntry,
  PublicStoryEntryBlock,
  PublicStoryFilesWire,
  PublicStoryHeading,
  PublicStoryRegionWire,
} from "./types";
import { PUBLIC_STORY_QUOTE_NODE } from "@reintersect/effect/types/publicLink";
import { Array, Match, Option, Schema } from "effect";
import { proseEdgeTypes, storyProseParts } from "./storyProse";

export const PUBLIC_STORY_LABEL_CLASS =
  "text-[11px] font-medium uppercase leading-4 tracking-wider text-muted-foreground";

const HeadedRegionSchema = Schema.Literal("now", "history");

const LOOSE_NODES: ReadonlySet<string> = new Set([
  "bulletList",
  "orderedList",
  "blockquote",
  "table",
  "codeBlock",
  "horizontalRule",
  "referenceBlock",
  "storyChart",
  "image",
  "file",
  "video",
  PUBLIC_STORY_QUOTE_NODE,
]);

interface ShownBlock {
  readonly block: PublicStoryBlockWire;
  readonly shown: PublicStoryEntryBlock;
}

interface SpaceOptions {
  readonly current: PublicStoryEntryBlock;
  readonly previous: Option.Option<ShownBlock>;
  readonly heading: PublicStoryHeading | null;
}

const nonEmptyBlock = (shown: PublicStoryEntryBlock, size: number) =>
  Option.liftPredicate(shown, () => size > 0);

const shownBlock = (block: PublicStoryBlockWire, files: PublicStoryFilesWire) =>
  Match.value(block).pipe(
    Match.withReturnType<Option.Option<PublicStoryEntryBlock>>(),
    Match.discriminatorsExhaustive("_tag")({
      prose: (prose) => {
        const parts = storyProseParts({ block: prose, files });

        return nonEmptyBlock({ _tag: "prose", block: prose, parts }, parts.length);
      },
      messageRun: (run) => nonEmptyBlock({ _tag: "messageRun", block: run }, run.messages.length),
      agentRun: (run) => nonEmptyBlock({ _tag: "agentRun", block: run }, run.turns.length),
      conversations: (list) =>
        nonEmptyBlock({ _tag: "conversations", block: list }, list.items.length),
      decisions: (list) => nonEmptyBlock({ _tag: "decisions", block: list }, list.items.length),
    }),
  );

const headingOf = (region: PublicStoryRegionWire, previous: Option.Option<ShownBlock>) =>
  Schema.is(HeadedRegionSchema)(region) &&
  Option.match(previous, {
    onNone: () => true,
    onSome: ({ block }) => block.region !== region,
  })
    ? region
    : null;

const proseEdges = (shown: PublicStoryEntryBlock) =>
  shown._tag === "prose" && Array.isNonEmptyReadonlyArray(shown.parts)
    ? Option.some(proseEdgeTypes(shown.parts))
    : Option.none();

const spaceOf = ({ current, previous, heading }: SpaceOptions) => {
  if (Option.isNone(previous)) return "first";
  if (heading !== null) return "section";
  if (current._tag === "conversations" || current._tag === "decisions") return "section";

  const before = proseEdges(previous.value.shown);
  const after = proseEdges(current);

  if (Option.isNone(before) || Option.isNone(after)) return "block";
  if (after.value.first === "heading") return "block";

  return LOOSE_NODES.has(before.value.last) || LOOSE_NODES.has(after.value.first)
    ? "loose"
    : "paragraph";
};

export interface StoryEntriesOptions {
  readonly blocks: ReadonlyArray<PublicStoryBlockWire>;
  readonly files: PublicStoryFilesWire;
}

export const storyEntries = ({ blocks, files }: StoryEntriesOptions) => {
  const shown = Array.filterMap(blocks, (block) =>
    Option.map(shownBlock(block, files), (entry): ShownBlock => ({ block, shown: entry })),
  );

  return Array.map(shown, ({ block, shown: current }, index): PublicStoryEntry => {
    const previous = Array.get(shown, index - 1);
    const heading = headingOf(block.region, previous);

    return {
      key: block.id,
      region: block.region,
      heading,
      space: spaceOf({ current, previous, heading }),
      shown: current,
    };
  });
};
