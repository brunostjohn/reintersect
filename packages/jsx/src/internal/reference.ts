import type { CompiledNode, CompileElementOptions } from "#internal/types";
import { Effect, Match, Schema } from "effect";
import { decodeAttribute } from "#internal/attributes";
import { makeLinkMark } from "#internal/link";
import { compileLeafChildren, makeNode } from "#internal/nodeStructure";
import { readProperties } from "#internal/validation";
import {
  HttpsUrlSchema,
  IntegrationReferenceIdentifierSchema,
  NonBlankStringSchema,
  ReferenceDisplaySchema,
  ReferenceProviderSchema,
  ReferenceTitleSchema,
} from "#schema/attrs";

const REFERENCE_PROPERTIES = ["display", "identifier", "provider", "title", "url"];

export const compileReference = Effect.fn("@reintersect/jsx/compileReference")(function* ({
  compileChildren,
  element,
  path,
  state,
}: CompileElementOptions) {
  const properties = yield* readProperties(element, REFERENCE_PROPERTIES, path);
  const provider = yield* decodeAttribute({
    attribute: "provider",
    element: "reference",
    path,
    schema: ReferenceProviderSchema,
    value: properties.provider,
  });
  const isIntegration = provider === "integration";
  const identifier = yield* decodeAttribute({
    attribute: "identifier",
    element: "reference",
    path,
    refinement: isIntegration ? "invalid-format" : "blank",
    schema: isIntegration ? IntegrationReferenceIdentifierSchema : NonBlankStringSchema,
    value: properties.identifier,
  });
  const url = yield* decodeAttribute({
    attribute: "url",
    element: "reference",
    path,
    refinement: "invalid-format",
    schema: HttpsUrlSchema,
    value: properties.url,
  });
  const title = yield* decodeAttribute({
    attribute: "title",
    element: "reference",
    path,
    schema: Schema.UndefinedOr(ReferenceTitleSchema),
    value: properties.title,
  });
  const display = yield* decodeAttribute({
    attribute: "display",
    element: "reference",
    path,
    schema: Schema.UndefinedOr(ReferenceDisplaySchema),
    value: properties.display,
  });

  yield* compileLeafChildren(element, state, path, compileChildren);
  const attrs = { identifier, provider, title: title ?? null, url };
  return Match.value(display ?? "chip").pipe(
    Match.when("block", () => makeNode("referenceBlock", "block", path, { attrs })),
    Match.when("chip", () => makeNode("externalReference", "inline", path, { attrs })),
    Match.when(
      "link",
      (): CompiledNode => ({
        category: "inline",
        name: "reference",
        node: { marks: [makeLinkMark(url)], text: title ?? url, type: "text" },
        path,
      }),
    ),
    Match.exhaustive,
  );
});
