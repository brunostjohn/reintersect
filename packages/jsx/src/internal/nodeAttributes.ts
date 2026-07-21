import type { InternalElement } from "@/ast";
import type { CompileChildren, ErrorPath, RenderState } from "@/internal/types";
import type { ReintersectChild } from "@/types";
import { Array, Effect, pipe } from "effect";
import { ReintersectCodeBlockLanguages, ReintersectEmojiNames } from "@/documentValues.generated";
import {
  errorFields,
  ReintersectDocumentCyclicChildrenError,
  ReintersectDocumentInvalidAttributesError,
  ReintersectDocumentInvalidCodeBlockLanguageError,
  ReintersectDocumentInvalidEmojiNameError,
  ReintersectDocumentNonFiniteNumberError,
  type ReintersectDocumentRenderError,
} from "@/internal/errors";
import { compileLeafChildren, ensureChildren, makeNode } from "@/internal/nodeStructure";
import { readProperties, structureError, valueType } from "@/internal/validation";

export const compileHeading = Effect.fn("@reintersect/jsx/compileHeading")(function* (
  element: InternalElement,
  state: RenderState,
  path: ErrorPath,
  compileChildren: CompileChildren,
) {
  const properties = yield* readProperties(element, ["level"], path);
  const level = properties.level ?? 1;
  if (level !== 1 && level !== 2 && level !== 3) {
    return yield* Effect.fail(
      new ReintersectDocumentInvalidAttributesError({
        ...errorFields("Heading level must be 1, 2, or 3.", [...path, "properties", "level"]),
        attribute: "level",
        element: "heading",
        reason: typeof level === "number" ? "out-of-range" : "wrong-type",
        receivedType: valueType(level),
      }),
    );
  }

  const children = yield* ensureChildren({
    allowed: ["inline"],
    compileChildren,
    element,
    path,
    state,
  });
  return makeNode("heading", "block", path, {
    attrs: { level },
    ...(children.length > 0
      ? {
          content: pipe(
            children,
            Array.map(({ node }) => node),
          ),
        }
      : {}),
  });
});

export const compileOrderedList = Effect.fn("@reintersect/jsx/compileOrderedList")(function* (
  element: InternalElement,
  state: RenderState,
  path: ErrorPath,
  compileChildren: CompileChildren,
) {
  const properties = yield* readProperties(element, ["start"], path);
  const start = properties.start ?? 1;
  if (typeof start !== "number" || !Number.isInteger(start) || start < 1) {
    return yield* Effect.fail(
      new ReintersectDocumentInvalidAttributesError({
        ...errorFields("Ordered-list start must be a positive integer.", [
          ...path,
          "properties",
          "start",
        ]),
        attribute: "start",
        element: "orderedList",
        reason: typeof start === "number" ? "out-of-range" : "wrong-type",
        receivedType: valueType(start),
      }),
    );
  }

  const children = yield* ensureChildren({
    allowed: ["listItem"],
    compileChildren,
    element,
    path,
    requireChildren: true,
    state,
  });
  return makeNode("orderedList", "block", path, {
    attrs: { start, type: null },
    content: pipe(
      children,
      Array.map(({ node }) => node),
    ),
  });
});

const compileCodeChild = (
  child: ReintersectChild,
  path: ErrorPath,
  active: ReadonlyArray<object>,
): Effect.Effect<string, ReintersectDocumentRenderError> => {
  if (child === null || child === undefined || typeof child === "boolean") {
    return Effect.succeed("");
  }
  if (typeof child === "string") return Effect.succeed(child);
  if (typeof child === "number") {
    return Number.isFinite(child)
      ? Effect.succeed(String(child))
      : Effect.fail(
          new ReintersectDocumentNonFiniteNumberError({
            ...errorFields("Code-block numbers must be finite.", path),
          }),
        );
  }
  if (globalThis.Array.isArray(child)) {
    if (
      pipe(
        active,
        Array.some((container) => container === child),
      )
    ) {
      return Effect.fail(
        new ReintersectDocumentCyclicChildrenError({
          ...errorFields("Code-block children cannot contain cycles.", path),
        }),
      );
    }
    return Effect.forEach(child, (nested, index) =>
      compileCodeChild(nested, [...path, index], [...active, child]),
    ).pipe(Effect.map(Array.join("")));
  }
  return Effect.fail(structureError("codeBlock", "text-only", path));
};

export const compileCodeBlock = Effect.fn("@reintersect/jsx/compileCodeBlock")(function* (
  element: InternalElement,
  path: ErrorPath,
) {
  const properties = yield* readProperties(element, ["language"], path);
  const { language } = properties;
  const supported =
    typeof language === "string" && pipe(ReintersectCodeBlockLanguages, Array.contains(language));
  if (language !== undefined && !supported) {
    return yield* Effect.fail(
      new ReintersectDocumentInvalidCodeBlockLanguageError({
        ...errorFields("Code-block language is not supported.", [
          ...path,
          "properties",
          "language",
        ]),
        ...(typeof language === "string" ? { language } : {}),
        reason: typeof language === "string" ? "unsupported-value" : "wrong-type",
      }),
    );
  }

  const text = yield* Effect.forEach(element.children, (child, index) =>
    compileCodeChild(child, [...path, "children", index], []),
  ).pipe(Effect.map(Array.join("")));
  return makeNode("codeBlock", "block", path, {
    attrs: { language: language ?? null },
    ...(text.length > 0 ? { content: [{ text, type: "text" }] } : {}),
  });
});

export const compileEmoji = Effect.fn("@reintersect/jsx/compileEmoji")(function* (
  element: InternalElement,
  state: RenderState,
  path: ErrorPath,
  compileChildren: CompileChildren,
) {
  const properties = yield* readProperties(element, ["name"], path);
  const supported =
    typeof properties.name === "string" &&
    pipe(ReintersectEmojiNames, Array.contains(properties.name));
  if (!supported) {
    return yield* Effect.fail(
      new ReintersectDocumentInvalidEmojiNameError({
        ...errorFields("Emoji name is not supported.", [...path, "properties", "name"]),
        ...(typeof properties.name === "string" ? { name: properties.name } : {}),
        reason: typeof properties.name === "string" ? "unsupported-value" : "wrong-type",
      }),
    );
  }
  yield* compileLeafChildren(element, state, path, compileChildren);
  return makeNode("emoji", "inline", path, { attrs: { name: properties.name } });
});
