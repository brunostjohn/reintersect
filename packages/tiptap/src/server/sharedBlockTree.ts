import type { JSONContent } from "@tiptap/core";
import { Array, HashMap, HashSet, Option, Predicate, pipe, Record, Schema, String } from "effect";
import { BLOCK_UI_AUDIENCE_SLOT } from "#isomorphic/blockUi/names.ts";
import { sanitizeSharedDocument } from "./sharedDocument.ts";

interface JsonRecord {
  readonly [key: string]: unknown;
}

const ACTION_ATTRS: ReadonlyArray<string> = ["action", "onChange", "search", "audience"];

const IMAGE_NODE = "uiImage";

const IMAGE_ASSET_KEY = "assetId";

const AVATAR_ASSET_KEY = "avatarAssetId";

const ASSET_KEYS: ReadonlyArray<string> = [IMAGE_ASSET_KEY, AVATAR_ASSET_KEY];

const decodeRecord = Schema.decodeUnknownOption(
  Schema.Record({ key: Schema.String, value: Schema.Unknown }),
);

const decodeArray = Schema.decodeUnknownOption(Schema.Array(Schema.Unknown));

const decodeImageFallback = Schema.decodeUnknownOption(
  Schema.Struct({
    alt: Schema.optional(Schema.String),
    decorative: Schema.optional(Schema.Boolean),
  }),
);

const withoutRowMenus = (rows: ReadonlyArray<unknown>) =>
  Array.map(rows, (row) =>
    Option.match(decodeRecord(row), {
      onNone: () => row,
      onSome: (cells) => Record.remove(cells, "menu"),
    }),
  );

const sharedAttrs = (attrs: JsonRecord) => {
  const kept = Record.filter(attrs, (_, key) => !Array.contains(ACTION_ATTRS, key));

  return Option.match(decodeArray(kept.rows), {
    onNone: () => kept,
    onSome: (rows) => ({ ...kept, rows: withoutRowMenus(rows) }),
  });
};

const sharedNode = (value: unknown): ReadonlyArray<JSONContent> =>
  pipe(
    decodeRecord(value),
    Option.filter((node) => node.type !== BLOCK_UI_AUDIENCE_SLOT),
    Option.match({
      onNone: () => [],
      onSome: (node) => [
        {
          ...node,
          ...Option.match(decodeRecord(node.attrs), {
            onNone: () => ({}),
            onSome: (attrs) => ({ attrs: sharedAttrs(attrs) }),
          }),
          ...Option.match(decodeArray(node.content), {
            onNone: () => ({}),
            onSome: (content) => ({ content: Array.flatMap(content, sharedNode) }),
          }),
        },
      ],
    }),
  );

export interface SharedBlockTreeOptions {
  readonly teamId: string | null;
  readonly tree: unknown;
}

export const sharedBlockTree = ({ teamId, tree }: SharedBlockTreeOptions) =>
  Option.map(Array.head(sharedNode(tree)), (root) =>
    sanitizeSharedDocument({ teamId, sharedIds: HashSet.empty(), calls: HashMap.empty() }, root),
  );

const assetIdsIn = (value: unknown): ReadonlyArray<string> =>
  Option.match(decodeArray(value), {
    onSome: Array.flatMap(assetIdsIn),
    onNone: () =>
      Option.match(decodeRecord(value), {
        onNone: () => [],
        onSome: (record) =>
          Array.flatMap(Record.toEntries(record), ([key, entry]) =>
            pipe(
              Option.liftPredicate(entry, Predicate.isString),
              Option.filter(() => Array.contains(ASSET_KEYS, key)),
              Option.match({ onSome: Array.of, onNone: () => assetIdsIn(entry) }),
            ),
          ),
      }),
  });

export const blockTreeAssetIds = (tree: unknown) => Array.dedupe(assetIdsIn(tree));

type AssetOf = (assetId: string) => Option.Option<string>;

const rehostAvatar = (record: JsonRecord, assetOf: AssetOf) =>
  Option.match(Option.liftPredicate(record[AVATAR_ASSET_KEY], Predicate.isString), {
    onNone: () => record,
    onSome: (assetId) =>
      Option.match(assetOf(assetId), {
        onNone: () => Record.filter(record, (_, key) => key !== AVATAR_ASSET_KEY),
        onSome: (rehosted) => ({ ...record, [AVATAR_ASSET_KEY]: rehosted }),
      }),
  });

const rehostValue = (value: unknown, assetOf: AssetOf): unknown =>
  Option.match(decodeArray(value), {
    onSome: Array.map((item) => rehostValue(item, assetOf)),
    onNone: () =>
      Option.match(decodeRecord(value), {
        onNone: () => value,
        onSome: (record) =>
          Record.map(rehostAvatar(record, assetOf), (item) => rehostValue(item, assetOf)),
      }),
  });

const imageFallback = (attrs: JsonRecord) =>
  pipe(
    decodeImageFallback(attrs),
    Option.filter(({ decorative }) => decorative !== true),
    Option.flatMap(({ alt }) => Option.filter(Option.fromNullable(alt), String.isNonEmpty)),
    Option.map(
      (alt): JSONContent => ({
        type: "uiText",
        attrs: { muted: true },
        content: [{ type: "text", text: alt }],
      }),
    ),
  );

const rehostImage = (node: JSONContent, assetOf: AssetOf) => {
  const attrs: JsonRecord = node.attrs ?? {};

  return Option.match(Option.liftPredicate(attrs[IMAGE_ASSET_KEY], Predicate.isString), {
    onNone: () => imageFallback(attrs),
    onSome: (assetId) =>
      Option.match(assetOf(assetId), {
        onNone: () => imageFallback(attrs),
        onSome: (rehosted): Option.Option<JSONContent> =>
          Option.some({ ...node, attrs: { ...attrs, [IMAGE_ASSET_KEY]: rehosted } }),
      }),
  });
};

const rehostNode =
  (assetOf: AssetOf) =>
  (node: JSONContent): Option.Option<JSONContent> =>
    node.type === IMAGE_NODE
      ? rehostImage(node, assetOf)
      : Option.some({
          ...node,
          ...Option.match(Option.fromNullable(node.attrs), {
            onNone: () => ({}),
            onSome: (attrs) => ({
              attrs: Record.map(rehostAvatar(attrs, assetOf), (value) =>
                rehostValue(value, assetOf),
              ),
            }),
          }),
          ...Option.match(Option.fromNullable(node.content), {
            onNone: () => ({}),
            onSome: (content) => ({ content: Array.filterMap(content, rehostNode(assetOf)) }),
          }),
        });

export interface RehostBlockTreeOptions {
  readonly tree: JSONContent;
  readonly assetOf: AssetOf;
}

export const rehostBlockTree = ({ tree, assetOf }: RehostBlockTreeOptions) =>
  Option.getOrElse(rehostNode(assetOf)(tree), () => tree);
