import type { InternalElement } from "#ast";
import type { CompileChildren, CompileElement } from "#internal/types";
import { Array, Effect, Match, pipe } from "effect";
import { compileCatalog } from "#internal/catalog";
import { compileChild, compileChildren } from "#internal/children";
import {
  errorFields,
  ReintersectDocumentCyclicChildrenError,
  ReintersectDocumentInvalidElementError,
} from "#internal/errors";
import { compileMark } from "#internal/marks";
import { compileNode } from "#internal/nodes";
import { renderComponent } from "#internal/render";
import { isRecord, readProperties, valueType } from "#internal/validation";

const ELEMENT_KINDS: ReadonlyArray<unknown> = [
  "catalog",
  "component",
  "fragment",
  "intrinsic",
  "mark",
  "node",
];

const isInternalElement = (element: InternalElement) =>
  isRecord(element) &&
  typeof element.name === "string" &&
  pipe(ELEMENT_KINDS, Array.contains<unknown>(element.kind)) &&
  globalThis.Array.isArray(element.children) &&
  (element.kind !== "component" || typeof element.type === "function");

export const compileElement: CompileElement = Effect.fn("@reintersect/jsx/compileElement")(
  function* (element, state, path) {
    if (!isInternalElement(element)) {
      return yield* new ReintersectDocumentInvalidElementError({
        ...errorFields("The document contains a malformed element.", path),
        reason: "unsupported-element",
        receivedType: valueType(element),
      });
    }
    if (
      pipe(
        state.activeContainers,
        Array.some((container) => container === element),
      )
    ) {
      return yield* new ReintersectDocumentCyclicChildrenError({
        ...errorFields("Document elements cannot contain cycles.", path),
      });
    }

    const nestedState = { ...state, activeContainers: [...state.activeContainers, element] };
    if (element.kind === "component") {
      const child = yield* renderComponent(element, nestedState, path);
      return yield* compileChild(child, nestedState, path, compileElement);
    }

    const compileNested: CompileChildren = (children, childState, childPath) =>
      compileChildren(children, childState, childPath, compileElement);
    return yield* Match.value(element.kind).pipe(
      Match.when("catalog", () =>
        compileCatalog({ compileChildren: compileNested, element, path, state: nestedState }).pipe(
          Effect.map(Array.of),
        ),
      ),
      Match.when("fragment", () =>
        readProperties(element, [], path).pipe(
          Effect.andThen(compileNested(element.children, nestedState, [...path, "children"])),
        ),
      ),
      Match.when("intrinsic", () =>
        Effect.fail(
          new ReintersectDocumentInvalidElementError({
            ...errorFields(`Intrinsic element "${element.name}" is not supported.`, path),
            element: element.name,
            reason: "unsupported-intrinsic",
            receivedType: "object",
          }),
        ),
      ),
      Match.when("mark", () => compileMark(element, nestedState, path, compileNested)),
      Match.when("node", () =>
        compileNode(element, nestedState, path, compileNested).pipe(Effect.map(Array.of)),
      ),
      Match.exhaustive,
    );
  },
);
