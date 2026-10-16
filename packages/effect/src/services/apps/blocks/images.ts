import type { IntegrationBlockTree, IntegrationBlockTreeNode } from "./types";
import { Array, HashMap, Match, Option, Predicate, Record, Schema, String } from "effect";

export const INTEGRATION_BLOCK_IMAGE_NODE = "uiImage";

const IMAGE_SOURCE_KEY = "src";
const IMAGE_ASSET_KEY = "assetId";
const AVATAR_SOURCE_KEY = "avatarSrc";
const AVATAR_ASSET_KEY = "avatarAssetId";
const FALLBACK_TEXT_NODE = "uiText";

const HttpsUrlSchema = Schema.String.pipe(Schema.pattern(/^https:\/\/\S+$/u));

const ImageFallbackSchema = Schema.Struct({
  alt: Schema.optional(Schema.String),
  decorative: Schema.optional(Schema.Boolean),
  audience: Schema.optional(Schema.Unknown),
});

export type IntegrationBlockImageAssets = HashMap.HashMap<string, Option.Option<string>>;

type Attrs = { readonly [key: string]: unknown };

const httpsUrl = (value: unknown) => Schema.decodeUnknownOption(HttpsUrlSchema)(value);

const valueUrls = (value: unknown): ReadonlyArray<string> =>
  Match.value(value).pipe(
    Match.when(Array.isArray, (items) => Array.flatMap(items, valueUrls)),
    Match.when(Predicate.isRecord, (record) => [
      ...Option.toArray(httpsUrl(record[AVATAR_SOURCE_KEY])),
      ...Array.flatMap(Record.values(record), valueUrls),
    ]),
    Match.orElse(() => []),
  );

const nodeUrls = (node: IntegrationBlockTreeNode): ReadonlyArray<string> => [
  ...(node.type === INTEGRATION_BLOCK_IMAGE_NODE
    ? Option.toArray(httpsUrl(node.attrs?.[IMAGE_SOURCE_KEY]))
    : []),
  ...valueUrls(node.attrs ?? {}),
  ...Array.flatMap(node.content ?? [], nodeUrls),
];

export const blockImageUrls = (tree: IntegrationBlockTree) =>
  Array.dedupe(Array.flatMap(tree.content, nodeUrls));

const assetFor = (assets: IntegrationBlockImageAssets, url: string) =>
  Option.flatten(HashMap.get(assets, url));

const rewriteAvatar = (record: Attrs, assets: IntegrationBlockImageAssets) =>
  Option.match(httpsUrl(record[AVATAR_SOURCE_KEY]), {
    onNone: () => record,
    onSome: (url) =>
      Option.match(assetFor(assets, url), {
        onNone: () => Record.remove(record, AVATAR_SOURCE_KEY),
        onSome: (assetId) => ({
          ...Record.remove(record, AVATAR_SOURCE_KEY),
          [AVATAR_ASSET_KEY]: assetId,
        }),
      }),
  });

const rewriteValue = (value: unknown, assets: IntegrationBlockImageAssets): unknown =>
  Match.value(value).pipe(
    Match.when(Array.isArray, (items) => Array.map(items, (item) => rewriteValue(item, assets))),
    Match.when(Predicate.isRecord, (record) =>
      Record.map(rewriteAvatar(record, assets), (item) => rewriteValue(item, assets)),
    ),
    Match.orElse(() => value),
  );

const imageFallback = (attrs: Attrs): Option.Option<IntegrationBlockTreeNode> =>
  Option.flatMap(
    Schema.decodeUnknownOption(ImageFallbackSchema)(attrs),
    ({ alt, decorative, audience }) =>
      Option.map(
        Option.filter(Option.fromNullable(alt), (text) => String.isNonEmpty(text.trim())),
        (text) => ({
          type: FALLBACK_TEXT_NODE,
          attrs: audience === undefined ? { muted: true } : { audience, muted: true },
          content: [{ type: "text", text }],
        }),
      ).pipe(Option.filter(() => decorative !== true)),
  );

const rewriteImage = (
  node: IntegrationBlockTreeNode,
  assets: IntegrationBlockImageAssets,
): Option.Option<IntegrationBlockTreeNode> => {
  const attrs = node.attrs ?? {};

  return Option.match(httpsUrl(attrs[IMAGE_SOURCE_KEY]), {
    onNone: () => Option.some(node),
    onSome: (url) =>
      Option.match(assetFor(assets, url), {
        onNone: () => imageFallback(attrs),
        onSome: (assetId) =>
          Option.some({
            ...node,
            attrs: { ...Record.remove(attrs, IMAGE_SOURCE_KEY), [IMAGE_ASSET_KEY]: assetId },
          }),
      }),
  });
};

const rewriteChildren = (
  children: ReadonlyArray<IntegrationBlockTreeNode>,
  assets: IntegrationBlockImageAssets,
) => Array.filterMap(children, (child) => rewriteNode(child, assets));

const rewriteNode = (
  node: IntegrationBlockTreeNode,
  assets: IntegrationBlockImageAssets,
): Option.Option<IntegrationBlockTreeNode> =>
  node.type === INTEGRATION_BLOCK_IMAGE_NODE
    ? rewriteImage(node, assets)
    : Option.some({
        ...node,
        ...Option.match(Option.fromNullable(node.attrs), {
          onNone: () => ({}),
          onSome: (attrs) => ({
            attrs: Record.map(rewriteAvatar(attrs, assets), (value) => rewriteValue(value, assets)),
          }),
        }),
        ...Option.match(Option.fromNullable(node.content), {
          onNone: () => ({}),
          onSome: (content) => ({ content: rewriteChildren(content, assets) }),
        }),
      });

export const rewriteBlockImages = (
  tree: IntegrationBlockTree,
  assets: IntegrationBlockImageAssets,
): IntegrationBlockTree => ({ ...tree, content: rewriteChildren(tree.content, assets) });

export interface IntegrationBlockImageSize {
  readonly width: number;
  readonly height: number;
}

export type IntegrationBlockImageSizes = HashMap.HashMap<string, IntegrationBlockImageSize>;

const imageAssetId = (node: IntegrationBlockTreeNode) =>
  node.type === INTEGRATION_BLOCK_IMAGE_NODE
    ? Option.liftPredicate(node.attrs?.[IMAGE_ASSET_KEY], Predicate.isString)
    : Option.none();

const nodeAssetIds = (node: IntegrationBlockTreeNode): ReadonlyArray<string> => [
  ...Option.toArray(imageAssetId(node)),
  ...Array.flatMap(node.content ?? [], nodeAssetIds),
];

export const blockImageAssetIds = (tree: IntegrationBlockTree) =>
  Array.dedupe(Array.flatMap(tree.content, nodeAssetIds));

const sizeNode = (
  node: IntegrationBlockTreeNode,
  sizes: IntegrationBlockImageSizes,
): IntegrationBlockTreeNode => ({
  ...node,
  ...Option.match(
    Option.flatMap(imageAssetId(node), (assetId) => HashMap.get(sizes, assetId)),
    {
      onNone: () => ({}),
      onSome: ({ width, height }) => ({ attrs: { ...node.attrs, width, height } }),
    },
  ),
  ...Option.match(Option.fromNullable(node.content), {
    onNone: () => ({}),
    onSome: (content) => ({ content: Array.map(content, (child) => sizeNode(child, sizes)) }),
  }),
});

export const withBlockImageSizes = (
  tree: IntegrationBlockTree,
  sizes: IntegrationBlockImageSizes,
): IntegrationBlockTree => ({
  ...tree,
  content: Array.map(tree.content, (node) => sizeNode(node, sizes)),
});
