import type { InternalElement } from "@/ast";
import type { CompileChildren, ErrorPath, RenderState } from "@/internal/types";
import type { ReintersectMentionType } from "@/types";
import { Effect } from "effect";
import { errorFields, ReintersectDocumentInvalidMentionError } from "@/internal/errors";
import { compileLeafChildren, makeNode } from "@/internal/nodeStructure";
import { isRecord, readProperties } from "@/internal/validation";

const CIRCLE_SLUG_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

const isMentionType = (value: unknown): value is ReintersectMentionType =>
  value === "circle" || value === "conversation" || value === "person";

const readMentionProperties = Effect.fn("@reintersect/jsx/readMentionProperties")(function* (
  element: InternalElement,
  path: ErrorPath,
) {
  if (isRecord(element.properties)) return element.properties;
  return yield* readProperties(element, ["id", "slug", "type"], path);
});

const validateMentionType = Effect.fn("@reintersect/jsx/validateMentionType")(function* (
  value: unknown,
  path: ErrorPath,
) {
  if (isMentionType(value)) return value;
  return yield* Effect.fail(
    new ReintersectDocumentInvalidMentionError({
      ...errorFields("Mention type is invalid.", [...path, "properties", "type"]),
      ...(typeof value === "string" ? { mentionType: value } : {}),
      reason: "invalid-type",
    }),
  );
});

interface CompileMentionOptions {
  readonly compileChildren: CompileChildren;
  readonly element: InternalElement;
  readonly path: ErrorPath;
  readonly state: RenderState;
}

export const compileMention = Effect.fn("@reintersect/jsx/compileMention")(function* ({
  compileChildren,
  element,
  path,
  state,
}: CompileMentionOptions) {
  const properties = yield* readMentionProperties(element, path);
  const mentionType = yield* validateMentionType(properties.type, path);
  yield* readProperties(element, ["id", "slug", "type"], path);

  const hasId = Object.hasOwn(properties, "id");
  const hasSlug = Object.hasOwn(properties, "slug");
  if (!(hasId || hasSlug)) {
    return yield* Effect.fail(
      new ReintersectDocumentInvalidMentionError({
        ...errorFields("Mention requires an id or circle slug.", [...path, "properties"]),
        mentionType,
        reason: "missing-reference",
      }),
    );
  }
  if (hasId && hasSlug) {
    return yield* Effect.fail(
      new ReintersectDocumentInvalidMentionError({
        ...errorFields("Mention cannot use both an id and slug.", [...path, "properties"]),
        ...(typeof properties.id === "string" ? { id: properties.id } : {}),
        mentionType,
        reason: "conflicting-reference",
        ...(typeof properties.slug === "string" ? { slug: properties.slug } : {}),
      }),
    );
  }
  if (hasSlug && mentionType !== "circle") {
    return yield* Effect.fail(
      new ReintersectDocumentInvalidMentionError({
        ...errorFields("Only circle mentions may use a slug.", [...path, "properties", "slug"]),
        mentionType,
        reason: "slug-not-allowed",
        ...(typeof properties.slug === "string" ? { slug: properties.slug } : {}),
      }),
    );
  }

  const reference = yield* Effect.if(hasId, {
    onFalse: () =>
      typeof properties.slug === "string" && CIRCLE_SLUG_PATTERN.test(properties.slug)
        ? Effect.succeed({ slug: properties.slug })
        : Effect.fail(
            new ReintersectDocumentInvalidMentionError({
              ...errorFields("Circle mention slug is invalid.", [...path, "properties", "slug"]),
              mentionType,
              reason: "invalid-slug",
              ...(typeof properties.slug === "string" ? { slug: properties.slug } : {}),
            }),
          ),
    onTrue: () =>
      typeof properties.id === "string" && properties.id.trim().length > 0
        ? Effect.succeed({ id: properties.id })
        : Effect.fail(
            new ReintersectDocumentInvalidMentionError({
              ...errorFields("Mention id must not be blank.", [...path, "properties", "id"]),
              ...(typeof properties.id === "string" ? { id: properties.id } : {}),
              mentionType,
              reason: "invalid-id",
            }),
          ),
  });

  yield* compileLeafChildren(element, state, path, compileChildren);
  return makeNode("mention", "inline", path, {
    attrs: {
      contextLabel: null,
      emoji: null,
      itemType: mentionType,
      ...reference,
      text: null,
    },
  });
});
