import type { ReintersectElement, RenderReintersectOptions } from "@/types";
import { Effect } from "effect";
import { createNodeElement, inspectElement, isReintersectElement } from "@/ast";
import { canonicalizeDocument } from "@/internal/canonicalize";
import { compileElement } from "@/internal/compiler";
import { errorFields, ReintersectDocumentInvalidRootError } from "@/internal/errors";
import { valueType } from "@/internal/validation";

export const renderReintersect = Effect.fn("@reintersect/jsx/renderReintersect")(function* (
  element: ReintersectElement,
  options: RenderReintersectOptions = {},
) {
  if (!isReintersectElement(element)) {
    return yield* Effect.fail(
      new ReintersectDocumentInvalidRootError({
        ...errorFields("The document root must be a Document element.", []),
        reason: "not-element",
        receivedType: valueType(element),
      }),
    );
  }

  const inspected = inspectElement(element);
  const isExplicitDocument = inspected.kind === "node" && inspected.name === "document";
  const canInferDocument =
    inspected.kind === "fragment" || inspected.kind === "mark" || inspected.kind === "node";
  if (!isExplicitDocument && (options.strict === true || !canInferDocument)) {
    return yield* Effect.fail(
      new ReintersectDocumentInvalidRootError({
        ...errorFields("The document root must be a Document element.", []),
        reason: "not-document",
        receivedType: "object",
      }),
    );
  }

  const root = isExplicitDocument
    ? inspected
    : inspectElement(createNodeElement("document", {}, element));
  const compiled = yield* compileElement(
    root,
    { activeContainers: [], strict: options.strict ?? false },
    [],
  );
  const [document] = compiled;
  if (compiled.length !== 1 || document?.category !== "document") {
    return yield* Effect.fail(
      new ReintersectDocumentInvalidRootError({
        ...errorFields("The document root must produce one document.", []),
        reason: "not-document",
        receivedType: "object",
      }),
    );
  }
  return yield* canonicalizeDocument(document);
});
