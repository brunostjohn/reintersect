import type { InternalElement } from "#ast";
import type {
  CompileChildren,
  CompileContainerOptions,
  CompiledCategory,
  CompiledNode,
  EnsureChildrenOptions,
  ErrorPath,
  ReintersectDocumentNode,
  RenderState,
} from "#internal/types";
import { Array, Effect, Match, pipe } from "effect";
import { inferParagraphs } from "#internal/paragraphs";
import { readProperties, structureError } from "#internal/validation";

export const makeNode = (
  name: string,
  category: CompiledCategory,
  path: ErrorPath,
  node: Omit<ReintersectDocumentNode, "type"> = {},
): CompiledNode => ({
  category,
  name,
  node: { ...node, type: name === "document" ? "doc" : name },
  path,
});

const PARAGRAPH_INFERRING_CONTAINERS = ["blockquote", "document", "quote"];

const childConstraint = (allowed: ReadonlyArray<CompiledCategory>) =>
  Match.value(allowed).pipe(
    Match.when(
      (categories) => pipe(categories, Array.contains<CompiledCategory>("inline")),
      () => "inline-only" as const,
    ),
    Match.when(
      (categories) => pipe(categories, Array.contains<CompiledCategory>("listItem")),
      () => "list-items-only" as const,
    ),
    Match.when(
      (categories) => pipe(categories, Array.contains<CompiledCategory>("tableRow")),
      () => "table-rows-only" as const,
    ),
    Match.when(
      (categories) => pipe(categories, Array.contains<CompiledCategory>("tableCell")),
      () => "table-cells-only" as const,
    ),
    Match.orElse(() => "blocks-only" as const),
  );

export const ensureChildren = Effect.fn("@reintersect/jsx/ensureChildren")(function* (
  options: EnsureChildrenOptions,
) {
  const { allowed, compileChildren, element, path, requireChildren = false, state } = options;
  const compiled = yield* compileChildren(element.children, state, [...path, "children"]);
  const children =
    !state.strict && pipe(PARAGRAPH_INFERRING_CONTAINERS, Array.contains(element.name))
      ? inferParagraphs(compiled)
      : compiled;
  const invalid = pipe(
    children,
    Array.findFirst((child) => !pipe(allowed, Array.contains(child.category))),
  );

  if (invalid._tag === "Some") {
    return yield* structureError(
      element.name,
      childConstraint(allowed),
      invalid.value.path,
      invalid.value.name,
    );
  }
  if (requireChildren && children.length === 0) {
    return yield* structureError(element.name, "requires-child", [...path, "children"]);
  }
  return children;
});

export const compileContainer = Effect.fn("@reintersect/jsx/compileContainer")(function* (
  options: CompileContainerOptions,
) {
  const { category, element, path } = options;
  yield* readProperties(element, [], path);
  const children = yield* ensureChildren(options);
  return makeNode(
    element.name,
    category,
    path,
    children.length > 0
      ? {
          content: pipe(
            children,
            Array.map(({ node }) => node),
          ),
        }
      : {},
  );
});

export const compileLeafChildren = Effect.fn("@reintersect/jsx/compileLeafChildren")(function* (
  element: InternalElement,
  state: RenderState,
  path: ErrorPath,
  compileChildren: CompileChildren,
) {
  const children = yield* compileChildren(element.children, state, [...path, "children"]);
  if (children.length > 0) {
    return yield* structureError(
      element.name,
      "no-children",
      [...path, "children"],
      children[0]?.name,
    );
  }
});

export const compilePlainLeaf = Effect.fn("@reintersect/jsx/compilePlainLeaf")(function* (
  element: InternalElement,
  state: RenderState,
  path: ErrorPath,
  compileChildren: CompileChildren,
) {
  yield* readProperties(element, [], path);
  yield* compileLeafChildren(element, state, path, compileChildren);
  return makeNode(element.name, element.name === "horizontalRule" ? "block" : "inline", path);
});
