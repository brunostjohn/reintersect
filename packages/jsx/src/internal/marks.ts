import type { InternalElement } from "@/ast";
import type {
  CompileChildren,
  CompiledNode,
  ErrorPath,
  ReintersectDocumentMark,
  RenderState,
} from "@/internal/types";
import { Array, Effect, Option, pipe } from "effect";
import { mergeAdjacentText } from "@/internal/children";
import {
  errorFields,
  ReintersectDocumentInvalidAttributesError,
  ReintersectDocumentUnsafeLinkError,
} from "@/internal/errors";
import { unsafeHrefReason } from "@/internal/link";
import {
  readProperties,
  sameMarks,
  sortMarks,
  structureError,
  valueType,
} from "@/internal/validation";

const compileLink = Effect.fn("@reintersect/jsx/compileLink")(function* (
  element: InternalElement,
  path: ErrorPath,
) {
  const properties = yield* readProperties(element, ["href", "title"], path);
  if (typeof properties.href !== "string" || properties.href.trim().length === 0) {
    return yield* Effect.fail(
      new ReintersectDocumentInvalidAttributesError({
        ...errorFields("Link href must not be blank.", [...path, "properties", "href"]),
        attribute: "href",
        element: "link",
        reason: typeof properties.href === "string" ? "blank" : "wrong-type",
        receivedType: valueType(properties.href),
      }),
    );
  }

  const href = properties.href.trim();
  const unsafeReason = unsafeHrefReason(properties.href);
  if (unsafeReason !== undefined) {
    return yield* Effect.fail(
      new ReintersectDocumentUnsafeLinkError({
        ...errorFields("Link href is unsafe.", [...path, "properties", "href"]),
        href,
        reason: unsafeReason,
      }),
    );
  }
  if (properties.title !== undefined && typeof properties.title !== "string") {
    return yield* Effect.fail(
      new ReintersectDocumentInvalidAttributesError({
        ...errorFields("Link title must be a string.", [...path, "properties", "title"]),
        attribute: "title",
        element: "link",
        reason: "wrong-type",
        receivedType: valueType(properties.title),
      }),
    );
  }

  return {
    attrs: {
      class: null,
      href,
      rel: "noopener noreferrer nofollow",
      target: "_blank",
      title: properties.title ?? null,
    },
    type: "link",
  } satisfies ReintersectDocumentMark;
});

const compileMarkAttributes = Effect.fn("@reintersect/jsx/compileMarkAttributes")(function* (
  element: InternalElement,
  path: ErrorPath,
) {
  if (element.name === "link") return yield* compileLink(element, path);
  if (
    element.name !== "bold" &&
    element.name !== "italic" &&
    element.name !== "strike" &&
    element.name !== "underline" &&
    element.name !== "code"
  ) {
    return yield* Effect.fail(
      structureError(element.name, "incompatible-marks", path, element.name),
    );
  }

  yield* readProperties(element, [], path);
  return { type: element.name } satisfies ReintersectDocumentMark;
});

const applyMark = (child: CompiledNode, mark: ReintersectDocumentMark, path: ErrorPath) => {
  const existing = child.node.marks ?? [];
  const matching = pipe(
    existing,
    Array.findFirst(({ type }) => type === mark.type),
  );
  const hasCode = pipe(
    existing,
    Array.some(({ type }) => type === "code"),
  );
  const codeConflict =
    (mark.type === "code" && existing.length > 0 && matching._tag === "None") ||
    (hasCode && mark.type !== "code");

  if (codeConflict || (matching._tag === "Some" && !sameMarks([matching.value], [mark]))) {
    return Effect.fail(structureError(child.name, "incompatible-marks", path, mark.type));
  }

  const marks = Option.match(matching, {
    onNone: () => sortMarks([...existing, mark]),
    onSome: () => existing,
  });
  return Effect.succeed({ ...child, node: { ...child.node, marks } });
};

export const compileMark = Effect.fn("@reintersect/jsx/compileMark")(function* (
  element: InternalElement,
  state: RenderState,
  path: ErrorPath,
  compileChildren: CompileChildren,
) {
  const mark = yield* compileMarkAttributes(element, path);
  const children = yield* compileChildren(element.children, state, [...path, "children"]);
  if (children.length === 0) {
    return yield* Effect.fail(
      structureError(element.name, "requires-child", [...path, "children"]),
    );
  }
  const invalid = pipe(
    children,
    Array.findFirst(({ category }) => category !== "inline"),
  );
  if (invalid._tag === "Some") {
    return yield* Effect.fail(
      structureError(element.name, "inline-only", invalid.value.path, invalid.value.name),
    );
  }

  return yield* Effect.forEach(children, (child) => applyMark(child, mark, path)).pipe(
    Effect.map(mergeAdjacentText),
  );
});
