import type { CompileElementOptions, ReintersectDocumentNode } from "#internal/types";
import { Array, Effect, Option, pipe } from "effect";
import { decodeAttribute } from "#internal/attributes";
import { ensureChildren, makeNode } from "#internal/nodeStructure";
import { readProperties, structureError } from "#internal/validation";
import { ReintersectQuoteAnchorSchema, ReintersectQuoteSourceSchema } from "#schema/quote";

const QUOTE_EXCLUDED_NODE_TYPES = ["file", "image", "quote", "table"];

const excludedNodeType = (node: ReintersectDocumentNode): Option.Option<string> =>
  pipe(QUOTE_EXCLUDED_NODE_TYPES, Array.contains(node.type))
    ? Option.some(node.type)
    : pipe(node.content ?? [], Array.findFirst(excludedNodeType));

export const compileQuote = Effect.fn("@reintersect/jsx/compileQuote")(function* (
  options: CompileElementOptions,
) {
  const { element, path } = options;
  const properties = yield* readProperties(element, ["anchor", "source"], path);
  const source = yield* decodeAttribute({
    attribute: "source",
    element: "quote",
    path,
    schema: ReintersectQuoteSourceSchema,
    value: properties.source,
  });
  const anchor = yield* decodeAttribute({
    attribute: "anchor",
    element: "quote",
    path,
    schema: ReintersectQuoteAnchorSchema,
    value: properties.anchor,
  });

  const children = yield* ensureChildren({ ...options, allowed: ["block"], requireChildren: true });
  const excluded = pipe(
    children,
    Array.findFirst((child) =>
      pipe(
        excludedNodeType(child.node),
        Option.map((type) => ({ path: child.path, type })),
      ),
    ),
  );
  if (excluded._tag === "Some") {
    return yield* structureError(
      "quote",
      "excluded-child",
      excluded.value.path,
      excluded.value.type,
    );
  }

  return makeNode("quote", "block", path, {
    attrs: { anchor, source },
    content: pipe(
      children,
      Array.map(({ node }) => node),
    ),
  });
});
