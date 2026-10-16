import type { InternalElement, StructuralElement } from "#ast";
import type { ReintersectDocumentRenderError } from "#internal/errors";
import type { RenderReintersectDocumentOptions, RenderState } from "#internal/types";
import type { ReintersectElement } from "#types";
import { Array, Effect, Option, pipe } from "effect";
import {
  createFragmentElement,
  createNodeElement,
  inspectElement,
  isReintersectElement,
} from "#ast";
import { canonicalizeDocument } from "#internal/canonicalize";
import { compileElement } from "#internal/compiler";
import {
  errorFields,
  ReintersectDocumentCyclicChildrenError,
  ReintersectDocumentInvalidRootError,
} from "#internal/errors";
import { renderComponent } from "#internal/render";
import { valueType } from "#internal/validation";

interface ResolvedRoot {
  readonly element: StructuralElement;
  readonly state: RenderState;
}

const resolveRoot: (
  element: InternalElement,
  state: RenderState,
) => Effect.Effect<ResolvedRoot, ReintersectDocumentRenderError> = Effect.fn(
  "@reintersect/jsx/resolveRoot",
)(function* (element: InternalElement, state: RenderState) {
  if (element.kind !== "component") return { element, state };
  if (
    pipe(
      state.activeContainers,
      Array.some((container) => container === element),
    )
  ) {
    return yield* new ReintersectDocumentCyclicChildrenError({
      ...errorFields("Document elements cannot contain cycles.", []),
    });
  }

  const nestedState = { ...state, activeContainers: [...state.activeContainers, element] };
  const result = yield* renderComponent(element, nestedState, []);
  const resolved = isReintersectElement(result) ? result : createFragmentElement(result);
  return yield* resolveRoot(inspectElement(resolved), nestedState);
});

export const renderReintersect = Effect.fn("@reintersect/jsx/renderReintersect")(function* (
  element: ReintersectElement,
  options: RenderReintersectDocumentOptions = {},
) {
  if (!isReintersectElement(element)) {
    return yield* new ReintersectDocumentInvalidRootError({
      ...errorFields("The document root must be a Document element.", []),
      reason: "not-element",
      receivedType: valueType(element),
    });
  }

  const { element: resolved, state } = yield* resolveRoot(inspectElement(element), {
    activeContainers: [],
    catalog: Option.none(),
    family: options.family ?? "async",
    strict: options.strict ?? false,
  });
  const isExplicitDocument = resolved.kind === "node" && resolved.name === "document";
  if (!isExplicitDocument && (options.strict === true || resolved.kind === "intrinsic")) {
    return yield* new ReintersectDocumentInvalidRootError({
      ...errorFields("The document root must be a Document element.", []),
      reason: "not-document",
      receivedType: "object",
    });
  }

  const root = isExplicitDocument
    ? resolved
    : inspectElement(createNodeElement("document", {}, resolved));
  const compiled = yield* compileElement(root, state, []);
  const [document] = compiled;
  if (compiled.length !== 1 || document?.category !== "document") {
    return yield* new ReintersectDocumentInvalidRootError({
      ...errorFields("The document root must produce one document.", []),
      reason: "not-document",
      receivedType: "object",
    });
  }
  return yield* canonicalizeDocument(document);
});
