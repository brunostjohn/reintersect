import type { StoryRegionKind } from "@reintersect/effect/schema";
import type { StoryPassContext } from "#stories/write/types";
import { storyTitleHash } from "@reintersect/story-doc";
import {
  STORY_BLOCK_ID_ATTR,
  STORY_GATE_MARK,
  STORY_NODE,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option, pipe, Schema } from "effect";
import { STORY_HEADING_KIND, STORY_PARAGRAPH_KIND } from "#stories/write/types";

export interface StoryBlockTarget {
  readonly blockId: string;
  readonly expectedHash: string;
}

export interface StoryReadChild {
  readonly blockId: string;
  readonly kind: string;
}

const TEXT_CHILD_KINDS: ReadonlyArray<string> = [STORY_PARAGRAPH_KIND, STORY_HEADING_KIND];

export const nodeBlockId = (node: StoryNodeJson) =>
  Schema.decodeUnknownOption(Schema.NonEmptyString)(node.attrs?.[STORY_BLOCK_ID_ATTR]);

const topNodes = (ctx: StoryPassContext) => ctx.read.doc.content ?? [];

export const blockTarget = (ctx: StoryPassContext, blockId: string) =>
  pipe(
    Array.findFirst(ctx.read.blocks, (entry) => entry.blockId === blockId),
    Option.map(({ hash }): StoryBlockTarget => ({ blockId, expectedHash: hash })),
  );

export const titleHash = (ctx: StoryPassContext) =>
  Option.map(
    Array.findFirst(topNodes(ctx), (node) => node.type === STORY_NODE.title),
    storyTitleHash,
  );

export const regionMarkerId = (ctx: StoryPassContext, kind: StoryRegionKind) =>
  pipe(
    Array.findFirst(
      topNodes(ctx),
      (node) => node.type === STORY_NODE.region && node.attrs?.kind === kind,
    ),
    Option.flatMap(nodeBlockId),
  );

export const readTopNode = (ctx: StoryPassContext, blockId: string) =>
  Array.findFirst(topNodes(ctx), (node) => Option.contains(nodeBlockId(node), blockId));

export const textChildren = (ctx: StoryPassContext, blockId: string) =>
  pipe(
    readTopNode(ctx, blockId),
    Option.map((node) =>
      Array.filterMap(node.content ?? [], (child) =>
        Option.map(
          Option.filter(nodeBlockId(child), () => Array.contains(TEXT_CHILD_KINDS, child.type)),
          (childId): StoryReadChild => ({ blockId: childId, kind: child.type }),
        ),
      ),
    ),
    Option.getOrElse(() => Array.empty<StoryReadChild>()),
  );

const hidesContent = (node: StoryNodeJson): boolean =>
  node.type === STORY_NODE.hiddenInline ||
  node.type === STORY_NODE.hiddenBlock ||
  Array.some(node.marks ?? [], (mark) => mark.type === STORY_GATE_MARK) ||
  Array.some(node.content ?? [], hidesContent);

export const holdsGatedRuns = (ctx: StoryPassContext, blockId: string) =>
  Option.exists(readTopNode(ctx, blockId), hidesContent);
