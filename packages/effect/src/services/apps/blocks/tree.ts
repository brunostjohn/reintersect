import type { IntegrationBlockTree, IntegrationBlockTreeNode } from "./types";
import { Array, Effect, Match, Option, Predicate, Record, Schema } from "effect";

const ASSET_ID_KEYS: ReadonlyArray<string> = ["assetId", "avatarAssetId"];

const AttrsSchema = Schema.Record({ key: Schema.String, value: Schema.Unknown });

const TreeNodeSchema: Schema.Schema<IntegrationBlockTreeNode> = Schema.Struct({
  type: Schema.String,
  attrs: Schema.optional(AttrsSchema),
  content: Schema.optional(Schema.Array(Schema.suspend(() => TreeNodeSchema))),
  marks: Schema.optional(
    Schema.Array(Schema.Struct({ type: Schema.String, attrs: Schema.optional(AttrsSchema) })),
  ),
  text: Schema.optional(Schema.String),
});

export const IntegrationBlockTreeSchema: Schema.Schema<IntegrationBlockTree> = Schema.Struct({
  type: Schema.Literal("uiBlock"),
  attrs: Schema.Struct({ catalog: Schema.Literal(1), summary: Schema.String }),
  content: Schema.Array(TreeNodeSchema),
});

export const decodeStoredTree = (json: unknown) =>
  Schema.decodeUnknown(IntegrationBlockTreeSchema)(json).pipe(Effect.orDie);

const InputAttrsSchema = Schema.Struct({ input: Schema.String });

const nodesOf = (
  nodes: ReadonlyArray<IntegrationBlockTreeNode>,
): ReadonlyArray<IntegrationBlockTreeNode> =>
  Array.flatMap(nodes, (node) => [node, ...nodesOf(node.content ?? [])]);

export const inputNodeOf = (tree: IntegrationBlockTree, input: string) =>
  Array.findFirst(nodesOf(tree.content), (node) =>
    Option.exists(
      Schema.decodeUnknownOption(InputAttrsSchema)(node.attrs),
      (attrs) => attrs.input === input,
    ),
  );

interface SlotTree {
  readonly tree: IntegrationBlockTree;
}

export const locateInTree = <Slot extends SlotTree>(
  publicTree: IntegrationBlockTree,
  slots: ReadonlyArray<Slot>,
  contains: (tree: IntegrationBlockTree) => boolean,
): Option.Option<ReadonlyArray<Slot>> =>
  contains(publicTree)
    ? Option.some([])
    : Option.map(
        Array.findFirst(slots, (slot) => contains(slot.tree)),
        Array.of,
      );

const assetIdsIn = (value: unknown): ReadonlyArray<string> =>
  Match.value(value).pipe(
    Match.when(Array.isArray, Array.flatMap(assetIdsIn)),
    Match.when(Predicate.isRecord, (record) =>
      Array.flatMap(Record.toEntries(record), ([key, entry]) =>
        Predicate.isString(entry) && Array.contains(ASSET_ID_KEYS, key)
          ? [entry]
          : assetIdsIn(entry),
      ),
    ),
    Match.orElse(() => []),
  );

export const treeAssetIds = (tree: unknown) => Array.dedupe(assetIdsIn(tree));
