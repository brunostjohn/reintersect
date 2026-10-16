import type { JSONContent } from "@tiptap/core";
import { Array, Either, pipe } from "effect";
import { getAuthoredNodes } from "#isomorphic/contentHelpers.ts";
import { decodeIntegrationBlockAttrs, INTEGRATION_BLOCK } from "./attrs.ts";

export const getIntegrationBlocks = (...contents: ReadonlyArray<JSONContent | null | undefined>) =>
  pipe(
    contents,
    Array.flatMap((content) =>
      Array.filterMap(getAuthoredNodes(content, INTEGRATION_BLOCK), (node) =>
        Either.getRight(decodeIntegrationBlockAttrs(node.attrs)),
      ),
    ),
    Array.dedupeWith((left, right) => left.blockId === right.blockId),
  );
