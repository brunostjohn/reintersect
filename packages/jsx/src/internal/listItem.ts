import type { InternalElement } from "@/ast";
import type { CompileChildren, CompiledNode, ErrorPath, RenderState } from "@/internal/types";
import { Array, Effect, pipe } from "effect";
import { makeNode } from "@/internal/nodeStructure";
import { inferParagraphs, makeEmptyParagraph } from "@/internal/paragraphs";
import { readProperties, structureError } from "@/internal/validation";

const failLeadingParagraph = (path: ErrorPath, child?: string) =>
  Effect.fail(structureError("listItem", "list-item-leading-paragraph", path, child));

const ensureStrictListItem = (children: ReadonlyArray<CompiledNode>, path: ErrorPath) => {
  const [first] = children;
  if (first === undefined || first.name !== "paragraph") {
    return failLeadingParagraph(first?.path ?? path, first?.name);
  }

  const invalid = pipe(
    children,
    Array.drop(1),
    Array.findFirst(({ category }) => category !== "block"),
  );
  return invalid._tag === "Some"
    ? Effect.fail(structureError("listItem", "blocks-only", invalid.value.path, invalid.value.name))
    : Effect.succeed(children);
};

const inferListItemParagraphs = (children: ReadonlyArray<CompiledNode>, path: ErrorPath) => {
  const inferred = inferParagraphs(children);
  if (inferred.length === 0) return failLeadingParagraph(path);

  const invalid = pipe(
    inferred,
    Array.findFirst(({ category }) => category !== "block"),
  );
  if (invalid._tag === "Some") {
    return Effect.fail(
      structureError("listItem", "blocks-only", invalid.value.path, invalid.value.name),
    );
  }

  const [first] = inferred;
  return Effect.succeed(
    first?.name === "paragraph" ? inferred : [makeEmptyParagraph(path), ...inferred],
  );
};

export const compileListItem = Effect.fn("@reintersect/jsx/compileListItem")(function* (
  element: InternalElement,
  state: RenderState,
  path: ErrorPath,
  compileChildren: CompileChildren,
) {
  yield* readProperties(element, [], path);

  const compiled = yield* compileChildren(element.children, state, [...path, "children"]);
  const children = yield* Effect.if(state.strict, {
    onFalse: () => inferListItemParagraphs(compiled, [...path, "children"]),
    onTrue: () => ensureStrictListItem(compiled, [...path, "children"]),
  });

  return makeNode("listItem", "listItem", path, {
    content: pipe(
      children,
      Array.map(({ node }) => node),
    ),
  });
});
