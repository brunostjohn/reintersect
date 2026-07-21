import type { InternalElement } from "@/ast";
import type { CompiledNode, ErrorPath } from "@/internal/types";
import { Array, Effect, pipe } from "effect";
import { ReintersectMimeTypes } from "@/documentValues.generated";
import { errorFields, ReintersectDocumentInvalidAssetError } from "@/internal/errors";
import { readProperties } from "@/internal/validation";

const assetError = (
  element: "file" | "image",
  reason: ConstructorParameters<typeof ReintersectDocumentInvalidAssetError>[0]["reason"],
  path: ErrorPath,
  fields: Partial<ConstructorParameters<typeof ReintersectDocumentInvalidAssetError>[0]> = {},
) =>
  new ReintersectDocumentInvalidAssetError({
    ...errorFields(`${element} has invalid asset attributes.`, path),
    element,
    reason,
    ...fields,
  });

const isSupportedMimeType = (value: unknown): value is string =>
  typeof value === "string" && pipe(ReintersectMimeTypes, Array.contains(value));

const isBinarySource = (value: unknown): value is ArrayBuffer | Blob | Uint8Array =>
  value instanceof ArrayBuffer ||
  value instanceof Uint8Array ||
  (typeof Blob !== "undefined" && value instanceof Blob);

const sourceSize = (source: ArrayBuffer | Blob | Uint8Array) =>
  source instanceof ArrayBuffer || source instanceof Uint8Array ? source.byteLength : source.size;

const validateSource = Effect.fn("@reintersect/jsx/validateAssetSource")(function* (
  element: "file" | "image",
  properties: Readonly<Record<string, unknown>>,
  path: ErrorPath,
) {
  if (typeof properties.name !== "string" || properties.name.trim().length === 0) {
    return yield* Effect.fail(
      assetError(element, "invalid-name", [...path, "properties", "name"], {
        ...(typeof properties.name === "string" ? { name: properties.name } : {}),
      }),
    );
  }
  if (!isSupportedMimeType(properties.type)) {
    return yield* Effect.fail(
      assetError(element, "invalid-mime", [...path, "properties", "type"], {
        ...(typeof properties.type === "string" ? { mimeType: properties.type } : {}),
      }),
    );
  }
  if (!isBinarySource(properties.source)) {
    return yield* Effect.fail(
      assetError(element, "invalid-source", [...path, "properties", "source"]),
    );
  }
  if (sourceSize(properties.source) === 0) {
    return yield* Effect.fail(
      assetError(element, "empty-source", [...path, "properties", "source"]),
    );
  }
  if (
    typeof Blob !== "undefined" &&
    properties.source instanceof Blob &&
    properties.source.type.length > 0 &&
    properties.source.type !== properties.type
  ) {
    return yield* Effect.fail(
      assetError(element, "conflicting-mime", [...path, "properties", "source", "type"], {
        mimeType: properties.type,
      }),
    );
  }

  return {
    ...(element === "image" ? { alt: properties.alt ?? null } : {}),
    name: properties.name,
    source: properties.source,
    type: properties.type,
  };
});

export const compileAsset = Effect.fn("@reintersect/jsx/compileAsset")(function* (
  element: InternalElement,
  path: ErrorPath,
): Effect.fn.Return<CompiledNode, ReintersectDocumentInvalidAssetError> {
  const name = element.name as "file" | "image";
  const allowed =
    name === "image"
      ? ["alt", "assetId", "name", "source", "type"]
      : ["assetId", "name", "source", "type"];
  const properties = yield* readProperties(element, allowed, path).pipe(
    Effect.mapError(() => assetError(name, "conflicting-branch", [...path, "properties"])),
  );
  if (name === "image" && properties.alt !== undefined && typeof properties.alt !== "string") {
    return yield* Effect.fail(assetError(name, "invalid-alt", [...path, "properties", "alt"]));
  }

  const hasAssetId = Object.hasOwn(properties, "assetId");
  const hasSource = pipe(
    ["name", "source", "type"],
    Array.some((property) => Object.hasOwn(properties, property)),
  );
  if (hasAssetId && hasSource) {
    return yield* Effect.fail(assetError(name, "conflicting-branch", [...path, "properties"]));
  }
  if (hasAssetId) {
    if (typeof properties.assetId !== "string" || properties.assetId.trim().length === 0) {
      return yield* Effect.fail(
        assetError(name, "invalid-id", [...path, "properties", "assetId"], {
          ...(typeof properties.assetId === "string" ? { assetId: properties.assetId } : {}),
        }),
      );
    }
    return {
      category: "block",
      name,
      node: {
        attrs:
          name === "image"
            ? {
                alt: properties.alt ?? null,
                blurhash: null,
                height: null,
                id: properties.assetId,
                src: null,
                title: null,
                width: null,
              }
            : { file: null, id: properties.assetId, size: 0, title: null, type: null },
        type: name,
      },
      path,
    };
  }
  if (!hasSource) {
    return yield* Effect.fail(assetError(name, "invalid-source", [...path, "properties"]));
  }

  const attrs = yield* validateSource(name, properties, path);
  return { category: "block", name, node: { attrs, type: name }, path };
});
