import type {
  IntegrationBlockSplitSlot,
  IntegrationBlockSplitTree,
  IntegrationBlockTree,
  IntegrationBlockTreeNode,
} from "./types";
import { Array, Option, Record, Schema } from "effect";
import { INTEGRATION_BLOCK_SLOT_PREFIX } from "./constants";

export const INTEGRATION_BLOCK_AUDIENCE_SLOT = "uiAudienceSlot";

const AudienceSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("creator") }),
  Schema.Struct({ kind: Schema.Literal("members"), memberIds: Schema.Array(Schema.String) }),
  Schema.Struct({ kind: Schema.Literal("roles"), roles: Schema.Array(Schema.String) }),
);

interface SplitNode {
  readonly node: IntegrationBlockTreeNode;
  readonly slots: ReadonlyArray<IntegrationBlockSplitSlot>;
}

interface SplitNodes {
  readonly nodes: ReadonlyArray<IntegrationBlockTreeNode>;
  readonly slots: ReadonlyArray<IntegrationBlockSplitSlot>;
}

const EMPTY_SPLIT: SplitNodes = { nodes: [], slots: [] };

const splitChildren = (
  children: ReadonlyArray<IntegrationBlockTreeNode>,
  envelope: IntegrationBlockTree,
  offset: number,
): SplitNodes =>
  Array.reduce(children, EMPTY_SPLIT, (split, child) => {
    const next = splitNode(child, envelope, offset + split.slots.length);

    return { nodes: [...split.nodes, next.node], slots: [...split.slots, ...next.slots] };
  });

const splitNode = (
  node: IntegrationBlockTreeNode,
  envelope: IntegrationBlockTree,
  offset: number,
): SplitNode =>
  Option.match(Schema.decodeUnknownOption(AudienceSchema)(node.attrs?.audience), {
    onNone: () =>
      Option.match(Option.fromNullable(node.content), {
        onNone: () => ({ node, slots: [] }),
        onSome: (content) => {
          const split = splitChildren(content, envelope, offset);

          return { node: { ...node, content: split.nodes }, slots: split.slots };
        },
      }),
    onSome: (audience) => {
      const slot = `${INTEGRATION_BLOCK_SLOT_PREFIX}${offset}`;
      const inner = { ...node, attrs: Record.remove(node.attrs ?? {}, "audience") };

      return {
        node: { type: INTEGRATION_BLOCK_AUDIENCE_SLOT, attrs: { slot } },
        slots: [{ slot, audience, tree: { ...envelope, content: [inner] } }],
      };
    },
  });

export const splitAudiences = (tree: IntegrationBlockTree): IntegrationBlockSplitTree => {
  const split = splitChildren(tree.content, { ...tree, content: [] }, 0);

  return { tree: { ...tree, content: split.nodes }, slots: split.slots };
};
