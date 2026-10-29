import type { AnchorHighlightEntry } from "@reintersect/tiptap-svelte";
import type { JSONContent } from "@tiptap/core";
import {
  getBaseExtensions,
  projectAnchorText,
  resolveStoryPassageRange,
  STORY_BLOCK_ID_ATTR,
  storyBlocksById,
  storyPassageText,
} from "@reintersect/tiptap/isomorphic";
import { StoryPassageAnchorSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
import { getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import { Array, HashMap, Option, pipe, Schema } from "effect";

interface BlockOffsets {
  readonly offsets: HashMap.HashMap<string, number>;
  readonly end: number;
}

export interface StoryStaticBlock {
  readonly offset: number;
  readonly node: Node;
}

const decodeBlockId = Schema.decodeUnknownOption(Schema.NonEmptyString);

const decodePassage = Schema.decodeUnknownOption(StoryPassageAnchorSchema);

const collectOffsets = (node: JSONContent, state: BlockOffsets): BlockOffsets => {
  const { length } = projectAnchorText(node);
  const offsets = Option.match(decodeBlockId(node.attrs?.[STORY_BLOCK_ID_ATTR]), {
    onNone: () => state.offsets,
    onSome: (blockId) => HashMap.set(state.offsets, blockId, state.end),
  });
  const nested =
    length === 0
      ? offsets
      : Array.reduce(node.content ?? [], { offsets, end: state.end }, (current, child) =>
          collectOffsets(child, current),
        ).offsets;

  return { offsets: nested, end: state.end + length };
};

export const storyBlockTextOffsets = (document: JSONContent) =>
  collectOffsets(document, { offsets: HashMap.empty(), end: 0 }).offsets;

const storyDocumentNode = Option.liftThrowable((document: JSONContent) =>
  Node.fromJSON(getSchema(getBaseExtensions({ type: "story" })), document),
);

export const storyStaticBlocks = (document: JSONContent) => {
  const offsets = storyBlockTextOffsets(document);

  return Option.match(storyDocumentNode(document), {
    onNone: () => HashMap.empty<string, StoryStaticBlock>(),
    onSome: (doc) =>
      HashMap.filterMap(storyBlocksById(doc), ({ node }, blockId) =>
        Option.map(HashMap.get(offsets, blockId), (offset): StoryStaticBlock => ({ offset, node })),
      ),
  });
};

export const storyDocumentEntries = (
  blocks: HashMap.HashMap<string, StoryStaticBlock>,
  entries: ReadonlyArray<AnchorHighlightEntry>,
) =>
  Array.filterMap(entries, ({ key, anchor }) =>
    pipe(
      decodePassage(anchor),
      Option.flatMap((passage) =>
        Option.flatMap(HashMap.get(blocks, passage.blockId), ({ offset, node }) =>
          Option.map(resolveStoryPassageRange(storyPassageText(node), passage), (range) => ({
            key,
            anchor: {
              exact: passage.exact,
              prefix: passage.prefix,
              suffix: passage.suffix,
              start: offset + range.start,
            },
          })),
        ),
      ),
    ),
  );
