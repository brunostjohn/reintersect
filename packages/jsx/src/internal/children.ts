import type { CompiledNode, CompileElement, ErrorPath, RenderState } from "@/internal/types";
import type { ReintersectChild } from "@/types";
import { Array, Effect, pipe } from "effect";
import { inspectElement, isReintersectElement } from "@/ast";
import { compileEmojiText } from "@/internal/emoji";
import {
  errorFields,
  ReintersectDocumentCyclicChildrenError,
  ReintersectDocumentInvalidElementError,
  ReintersectDocumentNonFiniteNumberError,
  type ReintersectDocumentRenderError,
} from "@/internal/errors";
import { sameMarks, valueType } from "@/internal/validation";

const mergeTextPair = (left: CompiledNode, right: CompiledNode): ReadonlyArray<CompiledNode> =>
  left.node.type === "text" &&
  right.node.type === "text" &&
  sameMarks(left.node.marks, right.node.marks)
    ? [
        {
          ...left,
          node: { ...left.node, text: `${left.node.text ?? ""}${right.node.text ?? ""}` },
        },
      ]
    : [left, right];

export const mergeAdjacentText = (nodes: ReadonlyArray<CompiledNode>) =>
  pipe(
    nodes,
    Array.reduce([] as ReadonlyArray<CompiledNode>, (merged, node) => {
      const previous = pipe(merged, Array.last);
      if (previous._tag === "None") return [node];

      const pair = mergeTextPair(previous.value, node);
      return pair.length === 1
        ? [...pipe(merged, Array.dropRight(1)), pair[0] as CompiledNode]
        : pipe(merged, Array.append(node));
    }),
  );

const compilePrimitive = (
  child: string | number,
  path: ErrorPath,
): Effect.Effect<ReadonlyArray<CompiledNode>, ReintersectDocumentNonFiniteNumberError> => {
  if (typeof child === "number" && !Number.isFinite(child)) {
    return Effect.fail(
      new ReintersectDocumentNonFiniteNumberError({
        ...errorFields("Document numbers must be finite.", path),
      }),
    );
  }

  return Effect.succeed(compileEmojiText(String(child), path));
};

const compileArray: (
  child: ReadonlyArray<ReintersectChild>,
  state: RenderState,
  path: ErrorPath,
  compileElement: CompileElement,
) => Effect.Effect<ReadonlyArray<CompiledNode>, ReintersectDocumentRenderError> = Effect.fn(
  "@reintersect/jsx/compileChildArray",
)(function* (
  child: ReadonlyArray<ReintersectChild>,
  state: RenderState,
  path: ErrorPath,
  compileElement: CompileElement,
) {
  if (
    pipe(
      state.activeContainers,
      Array.some((container) => container === child),
    )
  ) {
    return yield* Effect.fail(
      new ReintersectDocumentCyclicChildrenError({
        ...errorFields("Document child arrays cannot contain cycles.", path),
      }),
    );
  }

  return yield* compileChildren(
    child,
    { ...state, activeContainers: [...state.activeContainers, child] },
    path,
    compileElement,
  );
});

const compileChild = (
  child: ReintersectChild,
  state: RenderState,
  path: ErrorPath,
  compileElement: CompileElement,
): Effect.Effect<ReadonlyArray<CompiledNode>, ReintersectDocumentRenderError> => {
  if (child === null || child === undefined || typeof child === "boolean") {
    return Effect.succeed([] as ReadonlyArray<CompiledNode>);
  }
  if (typeof child === "string" || typeof child === "number") {
    return compilePrimitive(child, path);
  }
  if (globalThis.Array.isArray(child)) return compileArray(child, state, path, compileElement);
  if (isReintersectElement(child)) return compileElement(inspectElement(child), state, path);

  return Effect.fail(
    new ReintersectDocumentInvalidElementError({
      ...errorFields("Document children must be Reintersect elements or primitives.", path),
      reason: "unsupported-child",
      receivedType: valueType(child),
    }),
  );
};

export const compileChildren: (
  children: ReadonlyArray<ReintersectChild>,
  state: RenderState,
  path: ErrorPath,
  compileElement: CompileElement,
) => Effect.Effect<ReadonlyArray<CompiledNode>, ReintersectDocumentRenderError> = Effect.fn(
  "@reintersect/jsx/compileChildren",
)(function* (
  children: ReadonlyArray<ReintersectChild>,
  state: RenderState,
  path: ErrorPath,
  compileElement: CompileElement,
) {
  const groups = yield* Effect.forEach(
    children,
    (child, index) => compileChild(child, state, [...path, index], compileElement),
    { concurrency: 1 },
  );
  return pipe(groups, Array.flatten, mergeAdjacentText);
});
