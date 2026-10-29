import type { Node, Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import type { AnchorKind, CollectedAnchor } from "./types.ts";
import {
  STORY_ANCHOR_ID_ATTR,
  STORY_BLOCK_ID_ATTR,
  STORY_NODE,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Match, Option, pipe, Schema } from "effect";

export interface LocatedNode {
  readonly node: Node;
  readonly pos: number;
}

interface AnchorNodeOptions {
  readonly kind: AnchorKind;
  readonly id: string;
}

interface InlineRegionKeyOptions {
  readonly block: LocatedNode;
  readonly index: number;
}

const ANCHOR_NODE_TYPES = {
  block: STORY_NODE.hiddenBlock,
  inline: STORY_NODE.hiddenInline,
} satisfies Record<AnchorKind, string>;

const blockIdOf = (node: Node) =>
  Schema.decodeUnknownOption(Schema.NonEmptyString)(node.attrs[STORY_BLOCK_ID_ATTR]);

export const blockRegionKey = ({ node, pos }: LocatedNode) =>
  Option.match(blockIdOf(node), {
    onNone: () => `b@${pos}`,
    onSome: (blockId) => `b:${blockId}`,
  });

export const inlineRegionKey = ({ block, index }: InlineRegionKeyOptions) =>
  Option.match(blockIdOf(block.node), {
    onNone: () => `i@${block.pos}:${index}`,
    onSome: (blockId) => `i:${blockId}:${index}`,
  });

export const anchorNode = (schema: ProseMirrorSchema, { kind, id }: AnchorNodeOptions) =>
  schema.nodes[ANCHOR_NODE_TYPES[kind]].create({ [STORY_ANCHOR_ID_ATTR]: id });

export const anchorKindOf = (node: Node) =>
  Match.value(node.type.name).pipe(
    Match.when(STORY_NODE.hiddenBlock, () => "block" as const),
    Match.when(STORY_NODE.hiddenInline, () => "inline" as const),
    Match.option,
  );

export const childPositions = (parent: Node, contentStart: number) =>
  Array.zipWith(
    parent.children,
    Array.scan(parent.children, contentStart, (pos, child) => pos + child.nodeSize),
    (node, pos) => ({ node, pos }),
  );

const anchorsWithin = (parent: Node, contentStart: number): ReadonlyArray<CollectedAnchor> =>
  Array.flatMap(childPositions(parent, contentStart), ({ node, pos }) =>
    Option.match(anchorKindOf(node), {
      onNone: () => anchorsWithin(node, pos + 1),
      onSome: (kind) => [
        {
          id: pipe(
            Schema.decodeUnknownOption(Schema.String)(node.attrs[STORY_ANCHOR_ID_ATTR]),
            Option.getOrNull,
          ),
          kind,
          pos,
        },
      ],
    }),
  );

export const collectAnchors = (doc: Node) => anchorsWithin(doc, 0);
