import type { ReintersectDocument, ReintersectFileUpload } from "@reintersect/api";
import type { ReintersectElement } from "@reintersect/jsx";
import type { ReintersectDocumentInput, ReintersectDocumentNode } from "@reintersect/jsx/internal";
import type { ReintersectPendingAsset } from "./types";
import { ReintersectDocumentSchema } from "@reintersect/api";
import {
  inspectReintersectDocumentInput,
  isReintersectElement,
  isReintersectElementFromAnotherRuntime,
  renderReintersect,
} from "@reintersect/jsx/internal";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import {
  ReintersectSdkInvalidInputError,
  ReintersectSdkUnreadableAssetSourceError,
  reintersectSdkErrorFields,
} from "./errors";

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !globalThis.Array.isArray(value);

const assetKey = (path: ReadonlyArray<number | string>) => JSON.stringify(path);

const pendingAsset = (
  node: ReintersectDocumentNode,
  path: ReadonlyArray<number | string>,
): Option.Option<ReintersectPendingAsset> => {
  const attributes = node.attrs;
  if (
    (node.type !== "file" && node.type !== "image") ||
    !isRecord(attributes) ||
    !Object.hasOwn(attributes, "source")
  ) {
    return Option.none();
  }
  if (
    typeof attributes.name !== "string" ||
    typeof attributes.type !== "string" ||
    !(
      attributes.source instanceof ArrayBuffer ||
      attributes.source instanceof Uint8Array ||
      (typeof Blob !== "undefined" && attributes.source instanceof Blob)
    )
  ) {
    return Option.none();
  }

  return Option.some({
    kind: node.type,
    name: attributes.name,
    path,
    source: attributes.source,
    type: attributes.type as ReintersectPendingAsset["type"],
  });
};

const collectAssets = (
  node: ReintersectDocumentNode,
  path: ReadonlyArray<number | string> = [],
): ReadonlyArray<ReintersectPendingAsset> => {
  const own = pipe(pendingAsset(node, path), Option.toArray);
  const nested = pipe(
    node.content ?? [],
    Array.flatMap((child, index) => collectAssets(child, [...path, "content", index])),
  );
  return pipe(own, Array.appendAll(nested));
};

const resolvedAttributes = (node: ReintersectDocumentNode, uploaded: ReintersectFileUpload) =>
  node.type === "image"
    ? {
        alt: typeof node.attrs?.alt === "string" ? node.attrs.alt : null,
        blurhash: null,
        height: null,
        id: uploaded.id,
        src: uploaded.id,
        title: uploaded.name,
        width: null,
      }
    : {
        file: null,
        id: uploaded.id,
        size: uploaded.size,
        title: uploaded.name,
        type: uploaded.mimeType,
      };

const replaceAssets = (
  node: ReintersectDocumentNode,
  replacements: HashMap.HashMap<string, ReintersectFileUpload>,
  path: ReadonlyArray<number | string> = [],
): ReintersectDocumentNode => {
  const replacement = pipe(HashMap.get(replacements, assetKey(path)), Option.getOrUndefined);
  const content = pipe(
    node.content ?? [],
    Array.map((child, index) => replaceAssets(child, replacements, [...path, "content", index])),
  );
  return {
    ...node,
    ...(replacement === undefined ? {} : { attrs: resolvedAttributes(node, replacement) }),
    ...(content.length > 0 ? { content } : {}),
  };
};

const inspectInput = (input: ReintersectDocument | ReintersectDocumentInput) =>
  input as unknown as ReintersectDocumentNode;

const invalidDocumentInput = () =>
  new ReintersectSdkInvalidInputError({
    ...reintersectSdkErrorFields("The document input is invalid.", ["content"]),
  });

const decodeRawDocument = (input: unknown) =>
  Schema.decodeUnknown(ReintersectDocumentSchema)(input).pipe(
    Effect.catchTag("ParseError", () => Effect.fail(invalidDocumentInput())),
  );

const unreadableAsset = (asset: ReintersectPendingAsset) =>
  new ReintersectSdkUnreadableAssetSourceError({
    ...reintersectSdkErrorFields("The asset source cannot be uploaded.", asset.path),
    assetName: asset.name,
    reason: "blob-construction",
  });

const validateAsset = (asset: ReintersectPendingAsset) => {
  if (
    typeof Blob !== "undefined" &&
    asset.source instanceof Blob &&
    asset.source.type.length > 0 &&
    asset.source.type !== asset.type
  ) {
    return Effect.fail(unreadableAsset(asset));
  }
  return Effect.succeed(asset);
};

interface PrepareReplyDocumentOptions<E, R> {
  readonly strict?: boolean;
  readonly upload: (asset: ReintersectPendingAsset) => Effect.Effect<ReintersectFileUpload, E, R>;
}

const prepareRenderedDocument = Effect.fn("ReintersectDocument.prepareRendered")(function* <E, R>(
  input: ReintersectDocumentInput,
  upload: PrepareReplyDocumentOptions<E, R>["upload"],
) {
  const document = inspectInput(input);
  const assets = collectAssets(document);
  const uploaded = yield* Effect.forEach(
    assets,
    (asset) => validateAsset(asset).pipe(Effect.andThen(upload(asset))),
    { concurrency: 4 },
  );
  const replacements = pipe(
    assets,
    Array.zip(uploaded),
    Array.map(([asset, file]) => [assetKey(asset.path), file] as const),
    HashMap.fromIterable,
  );
  return replaceAssets(document, replacements) as unknown as ReintersectDocument;
});

export const prepareReplyDocument = Effect.fn("ReintersectDocument.prepare")(function* <E, R>(
  content: ReintersectDocument | ReintersectElement,
  options: PrepareReplyDocumentOptions<E, R>,
) {
  const { strict, upload } = options;
  const renderOptions = strict === undefined ? {} : { strict };
  return yield* Effect.if(isReintersectElementFromAnotherRuntime(content), {
    onFalse: () =>
      Effect.if(isReintersectElement(content), {
        onFalse: () => decodeRawDocument(content),
        onTrue: () =>
          renderReintersect(content as ReintersectElement, renderOptions).pipe(
            Effect.flatMap((input) => prepareRenderedDocument(input, upload)),
          ),
      }),
    onTrue: () =>
      Effect.fail(
        new ReintersectSdkInvalidInputError({
          ...reintersectSdkErrorFields(
            "The document was created by a different SDK entrypoint family.",
            ["content"],
          ),
        }),
      ),
  });
});

export const inspectRenderedDocument = (input: ReintersectDocumentInput) =>
  inspectReintersectDocumentInput(input);
