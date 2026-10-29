import type { PublicStoryRegion } from "@reintersect/effect/types";
import type { StoryReadBlock, StoryReadResult } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { FrozenStoryTitle, StoryBlockOwnership } from "./types";
import {
  MessageRunAttrsSchema,
  STORY_BLOCK_ID_ATTR,
  STORY_NODE,
  StoryLiveAttrsSchema,
  StoryTitleAttrsSchema,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, HashMap, Match, Option, pipe, Schema } from "effect";
import { FrozenStoryUnit } from "./types";

const FrozenLiveKindSchema = Schema.Literal("conversations", "decisions");

const SKIPPED_NODE_TYPES: ReadonlySet<string> = new Set([
  STORY_NODE.title,
  STORY_NODE.region,
  STORY_NODE.privateSection,
  STORY_NODE.hiddenBlock,
  STORY_NODE.agentPrompt,
]);

const textOf = (node: StoryNodeJson): string =>
  node.text ?? Array.join(Array.map(node.content ?? [], textOf), "");

const titleOf = (children: ReadonlyArray<StoryNodeJson>) =>
  Option.map(
    Array.findFirst(children, ({ type }) => type === STORY_NODE.title),
    (title) => ({
      emoji: pipe(
        Schema.decodeUnknownOption(StoryTitleAttrsSchema)(title.attrs),
        Option.flatMap(({ emoji }) => Option.fromNullable(emoji)),
        Option.getOrNull,
      ),
      text: textOf(title).trim(),
    }),
  );

const blockIdOf = (node: StoryNodeJson, index: number) =>
  Option.getOrElse(
    Schema.decodeUnknownOption(Schema.NonEmptyString)(node.attrs?.[STORY_BLOCK_ID_ATTR]),
    () => `block-${index}`,
  );

const publicRegion = (block: Option.Option<StoryReadBlock>): PublicStoryRegion =>
  Option.match(block, {
    onNone: () => "body",
    onSome: ({ region }) => (region === "title" ? "body" : region),
  });

const ownershipOf = ({ origin }: StoryReadBlock): StoryBlockOwnership =>
  Option.match(
    Option.filter(
      Option.fromNullable(origin),
      ({ owner, humanAuthored }) => owner !== "person" && !humanAuthored,
    ),
    {
      onNone: () => ({ machine: false, deletable: false }),
      onSome: ({ lastHumanEditAt }) => ({ machine: true, deletable: lastHumanEditAt === null }),
    },
  );

export const storyOrigins = (read: StoryReadResult) =>
  HashMap.fromIterable(
    Array.map(read.blocks, (block) => [block.blockId, ownershipOf(block)] as const),
  );

interface UnitOptions {
  readonly node: StoryNodeJson;
  readonly blockId: string;
  readonly region: PublicStoryRegion;
}

const runUnit = ({ node, blockId, region }: UnitOptions) =>
  Option.flatMap(
    Schema.decodeUnknownOption(MessageRunAttrsSchema)(node.attrs),
    ({ source, messageIds }) =>
      Match.value(source).pipe(
        Match.withReturnType<Option.Option<FrozenStoryUnit>>(),
        Match.when({ kind: "circle" }, ({ teamId }) =>
          Option.some(FrozenStoryUnit.Run({ blockId, region, teamId, messageIds })),
        ),
        Match.when({ kind: "agentChat" }, ({ conversationId }) =>
          Option.some(FrozenStoryUnit.AgentRun({ blockId, region, conversationId, messageIds })),
        ),
        Match.when({ kind: "dm" }, () => Option.none()),
        Match.exhaustive,
      ),
  );

const liveUnit = ({ node, blockId, region }: UnitOptions) =>
  pipe(
    Schema.decodeUnknownOption(StoryLiveAttrsSchema)(node.attrs),
    Option.flatMap(({ kind }) => Schema.decodeUnknownOption(FrozenLiveKindSchema)(kind)),
    Option.map((kind) => FrozenStoryUnit.Live({ blockId, region, kind })),
  );

const frozenUnit = (options: UnitOptions) =>
  Match.value(options.node.type).pipe(
    Match.withReturnType<Option.Option<FrozenStoryUnit>>(),
    Match.when(STORY_NODE.messageRun, () => runUnit(options)),
    Match.when(STORY_NODE.live, () => liveUnit(options)),
    Match.when(
      (type) => SKIPPED_NODE_TYPES.has(type),
      () => Option.none(),
    ),
    Match.orElse(() => Option.some(FrozenStoryUnit.Prose(options))),
  );

export interface StoryUnitsOptions {
  readonly read: StoryReadResult;
  readonly fallbackTitle: FrozenStoryTitle;
}

export const storyUnits = ({ read, fallbackTitle }: StoryUnitsOptions) => {
  const children = read.doc.content ?? [];
  const blocks = HashMap.fromIterable(
    Array.map(read.blocks, (block) => [block.blockId, block] as const),
  );

  return {
    title: Option.getOrElse(titleOf(children), () => fallbackTitle),
    units: Array.filterMap(children, (node, index) => {
      const blockId = blockIdOf(node, index);

      return frozenUnit({ node, blockId, region: publicRegion(HashMap.get(blocks, blockId)) });
    }),
  };
};
