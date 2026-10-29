import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryReadResult } from "@reintersect/story-doc";
import {
  STORY_NODE,
  StoryAgentPromptAttrsSchema,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option, pipe, Schema } from "effect";
import { storyNodeSentences } from "#stories/write/blockText";
import { nodeBlockId } from "#stories/write/passRead";

export interface LocatedStoryNode {
  readonly node: StoryNodeJson;
  readonly hash: string;
  readonly gate: StoryGate | null;
}

const descendants = (node: StoryNodeJson): ReadonlyArray<StoryNodeJson> =>
  Array.flatMap(node.content ?? [], (child) => [child, ...descendants(child)]);

export const findStoryNode = (doc: StoryNodeJson, blockId: string) =>
  Array.findFirst(descendants(doc), (node) => Option.contains(nodeBlockId(node), blockId));

export const topLevelIndexOf = (doc: StoryNodeJson, blockId: string) =>
  Array.findFirstIndex(
    doc.content ?? [],
    (node) =>
      Option.contains(nodeBlockId(node), blockId) || Option.isSome(findStoryNode(node, blockId)),
  );

export const locateStoryNode = (read: StoryReadResult, blockId: string) =>
  Option.map(
    Option.all({
      node: findStoryNode(read.doc, blockId),
      entry: Array.findFirst(read.blocks, (entry) => entry.blockId === blockId),
    }),
    ({ node, entry }): LocatedStoryNode => ({ node, hash: entry.hash, gate: entry.gate }),
  );

export const topLevelBlockIds = (nodes: ReadonlyArray<StoryNodeJson>) =>
  Array.getSomes(Array.map(nodes, nodeBlockId));

export const agentPromptAttrs = (node: StoryNodeJson) =>
  Option.filter(
    Schema.decodeUnknownOption(StoryAgentPromptAttrsSchema)(node.attrs),
    () => node.type === STORY_NODE.agentPrompt,
  );

interface PromptStateOptions {
  readonly node: StoryNodeJson;
  readonly runId: string | null;
  readonly askedByMemberId: string | null;
}

export const withPromptState = ({ node, runId, askedByMemberId }: PromptStateOptions) => ({
  ...node,
  attrs: {
    ...node.attrs,
    runId,
    askedByMemberId,
    state: runId === null ? "draft" : "asked",
  },
});

export const draftPrompt = (node: StoryNodeJson) =>
  withPromptState({ node, runId: null, askedByMemberId: null });

export const askedPromptOf = (read: StoryReadResult, promptBlockId: string, runId: string) =>
  Option.filter(locateStoryNode(read, promptBlockId), ({ node }) =>
    Option.exists(
      agentPromptAttrs(node),
      (attrs) => attrs.state === "asked" && attrs.runId === runId,
    ),
  );

export const storyNodeText = (node: StoryNodeJson) =>
  Array.join(
    Array.map(storyNodeSentences(node), ({ text }) => text),
    " ",
  );

export const blocksText = (read: StoryReadResult, blockIds: ReadonlyArray<string>) =>
  pipe(
    Array.filterMap(blockIds, (blockId) => findStoryNode(read.doc, blockId)),
    Array.map(storyNodeText),
    Array.filter((text) => text !== ""),
    Array.join("\n"),
  );
