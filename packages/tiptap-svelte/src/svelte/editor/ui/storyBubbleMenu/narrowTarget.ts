import type { StoryPassageText, TextRange } from "@reintersect/tiptap/isomorphic";
import type { Node } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import type { StoryGateContent, StoryGateRange } from "#svelte/nodes/story/types.ts";
import {
  createTextAnchor,
  passageGateRunAround,
  storyPassageOffset,
  storyPassageText,
  TEXT_ANCHOR_EXACT_MAX_LENGTH,
} from "@reintersect/tiptap/isomorphic";
import {
  STORY_BLOCK_ID_ATTR,
  STORY_GATE_MARK,
  STORY_NODE,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option, pipe, Schema } from "effect";
import { gateOfMarks } from "#svelte/editor/editorExtensions/story/gateContext.svelte.ts";

interface LocatedNode {
  readonly node: Node;
  readonly pos: number;
}

interface SelectionRange {
  readonly from: number;
  readonly to: number;
}

interface SelectedPassage {
  readonly textblock: LocatedNode;
  readonly passage: StoryPassageText;
  readonly range: TextRange;
}

const NARROW_SKIPPED_NODES: ReadonlyArray<string> = [STORY_NODE.region, STORY_NODE.hiddenBlock];

const NARROW_BLOCKED_NODES: ReadonlyArray<string> = [
  STORY_NODE.title,
  STORY_NODE.privateSection,
  STORY_NODE.agentPrompt,
  STORY_NODE.live,
];

const decodeBlockId = Schema.decodeUnknownOption(Schema.NonEmptyString);

const blockIdOf = ({ node }: LocatedNode) => decodeBlockId(node.attrs[STORY_BLOCK_ID_ATTR]);

const topLevelBlocks = (doc: Node, { from, to }: SelectionRange) => {
  const blocks: LocatedNode[] = [];

  doc.nodesBetween(from, to, (node, pos) => {
    blocks.push({ node, pos });

    return false;
  });

  return Array.filter(blocks, ({ node }) => !Array.contains(NARROW_SKIPPED_NODES, node.type.name));
};

const textblocksIn = (block: LocatedNode, { from, to }: SelectionRange) => {
  const textblocks: LocatedNode[] = [];
  const contentStart = block.pos + 1;

  if (block.node.isTextblock) return [block];

  block.node.nodesBetween(
    Math.max(0, from - contentStart),
    Math.min(block.node.content.size, to - contentStart),
    (node, pos) => {
      if (!node.isTextblock) return true;

      textblocks.push({ node, pos });

      return false;
    },
    contentStart,
  );

  return textblocks;
};

const isPublicText = (node: Node) =>
  node.type.name !== STORY_NODE.hiddenInline && Option.isNone(gateOfMarks(node.marks));

const holdsHiddenOrGatedText = (doc: Node, { from, to }: SelectionRange) => {
  const blocked: number[] = [];

  doc.nodesBetween(from, to, (node, pos) => {
    if (!isPublicText(node)) blocked.push(pos);
  });

  return blocked.length > 0;
};

const covers = ({ node, pos }: LocatedNode, { from, to }: SelectionRange) =>
  from <= pos + 1 && to >= pos + node.nodeSize - 1;

const selectedPassage = (textblock: LocatedNode, { from, to }: SelectionRange) => {
  const passage = storyPassageText(textblock.node);

  return {
    textblock,
    passage,
    range: {
      start: storyPassageOffset(passage.spans, from - textblock.pos),
      end: storyPassageOffset(passage.spans, to - textblock.pos),
    },
  };
};

const holdsGateMarks = ({ node }: LocatedNode) =>
  node.type.allowsMarkType(node.type.schema.marks[STORY_GATE_MARK]);

const gateRange = ({ textblock, passage, range }: SelectedPassage) =>
  pipe(
    Option.all({ blockId: blockIdOf(textblock), run: passageGateRunAround(passage.spans, range) }),
    Option.filter(
      () => holdsGateMarks(textblock) && range.end - range.start <= TEXT_ANCHOR_EXACT_MAX_LENGTH,
    ),
    Option.map(
      ({ blockId, run }): StoryGateRange => ({
        blockId,
        anchor: {
          ...createTextAnchor({
            text: passage.text.slice(run.start, run.end),
            start: range.start - run.start,
            end: range.end - run.start,
          }),
          start: range.start,
        },
      }),
    ),
  );

const partialRanges = (blocks: ReadonlyArray<LocatedNode>, selection: SelectionRange) =>
  pipe(
    Array.flatMap(blocks, (block) => textblocksIn(block, selection)),
    Array.map((textblock) => selectedPassage(textblock, selection)),
    Array.filter(({ range }) => range.end > range.start),
    Array.map(gateRange),
    (ranges) => Option.all(ranges),
  );

export const narrowTarget = ({ doc, selection: { from, to } }: EditorState) => {
  const selection = { from, to };
  const blocks = topLevelBlocks(doc, selection);
  const [partial, covered] = Array.partition(blocks, (block) => covers(block, selection));

  return pipe(
    Option.liftPredicate(
      blocks,
      (located: ReadonlyArray<LocatedNode>) =>
        !(
          Array.some(located, ({ node }) => Array.contains(NARROW_BLOCKED_NODES, node.type.name)) ||
          holdsHiddenOrGatedText(doc, selection)
        ),
    ),
    Option.flatMap(() =>
      Option.all({
        blockIds: Option.all(Array.map(covered, blockIdOf)),
        ranges: partialRanges(partial, selection),
      }),
    ),
    Option.filter((target: StoryGateContent) => target.blockIds.length + target.ranges.length > 0),
  );
};
