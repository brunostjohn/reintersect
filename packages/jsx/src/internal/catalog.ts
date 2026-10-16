import type { CompiledNode, CompileElementOptions } from "#internal/types";
import { Effect, Option } from "effect";
import { errorFields, ReintersectDocumentInvalidElementError } from "#internal/errors";

export const compileCatalog = Effect.fn("@reintersect/jsx/compileCatalog")(function* ({
  compileChildren,
  element,
  path,
  state,
}: CompileElementOptions) {
  const catalog = yield* Option.match(state.catalog, {
    onNone: () =>
      Effect.fail(
        new ReintersectDocumentInvalidElementError({
          ...errorFields(`The element "${element.name}" is not supported in documents.`, path),
          element: element.name,
          reason: "unsupported-element",
          receivedType: "object",
        }),
      ),
    onSome: Effect.succeed,
  });

  const children = yield* compileChildren(element.children, state, [...path, "children"]);
  const { category, node } = yield* catalog.compile({
    children,
    name: element.name,
    path,
    properties: element.properties,
  });
  return { category, name: element.name, node, path } satisfies CompiledNode;
});
