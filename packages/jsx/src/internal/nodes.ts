import type { InternalElement } from "@/ast";
import type { CompileChildren, ErrorPath, RenderState } from "@/internal/types";
import { Effect, Match } from "effect";
import { compileAsset } from "@/internal/assets";
import { errorFields, ReintersectDocumentInvalidElementError } from "@/internal/errors";
import { compileListItem } from "@/internal/listItem";
import { compileMention } from "@/internal/mention";
import {
  compileCodeBlock,
  compileEmoji,
  compileHeading,
  compileOrderedList,
} from "@/internal/nodeAttributes";
import { compileContainer, compileLeafChildren, compilePlainLeaf } from "@/internal/nodeStructure";

export const compileNode = Effect.fn("@reintersect/jsx/compileNode")(function* (
  element: InternalElement,
  state: RenderState,
  path: ErrorPath,
  compileChildren: CompileChildren,
) {
  return yield* Match.value(element.name).pipe(
    Match.when("document", () =>
      compileContainer({
        allowed: ["block"],
        category: "document",
        compileChildren,
        element,
        path,
        state,
      }),
    ),
    Match.when("paragraph", () =>
      compileContainer({
        allowed: ["inline"],
        category: "block",
        compileChildren,
        element,
        path,
        state,
      }),
    ),
    Match.when("blockquote", () =>
      compileContainer({
        allowed: ["block"],
        category: "block",
        compileChildren,
        element,
        path,
        requireChildren: true,
        state,
      }),
    ),
    Match.when("bulletList", () =>
      compileContainer({
        allowed: ["listItem"],
        category: "block",
        compileChildren,
        element,
        path,
        requireChildren: true,
        state,
      }),
    ),
    Match.when("orderedList", () => compileOrderedList(element, state, path, compileChildren)),
    Match.when("listItem", () => compileListItem(element, state, path, compileChildren)),
    Match.when("heading", () => compileHeading(element, state, path, compileChildren)),
    Match.when("codeBlock", () => compileCodeBlock(element, path)),
    Match.when("horizontalRule", () => compilePlainLeaf(element, state, path, compileChildren)),
    Match.when("hardBreak", () => compilePlainLeaf(element, state, path, compileChildren)),
    Match.when("emoji", () => compileEmoji(element, state, path, compileChildren)),
    Match.when("mention", () => compileMention({ compileChildren, element, path, state })),
    Match.when("image", () =>
      compileLeafChildren(element, state, path, compileChildren).pipe(
        Effect.andThen(compileAsset(element, path)),
      ),
    ),
    Match.when("file", () =>
      compileLeafChildren(element, state, path, compileChildren).pipe(
        Effect.andThen(compileAsset(element, path)),
      ),
    ),
    Match.orElse(() =>
      Effect.fail(
        new ReintersectDocumentInvalidElementError({
          ...errorFields(`The element "${element.name}" is not supported.`, path),
          element: element.name,
          reason: "unsupported-element",
          receivedType: "object",
        }),
      ),
    ),
  );
});
