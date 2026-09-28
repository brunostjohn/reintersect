import type { JSONContent } from "@tiptap/core";
import { Array, Either, pipe } from "effect";
import { hasNode } from "#isomorphic/contentHelpers.ts";
import { AGENT_BLOCK, decodeAgentBlockAttrs } from "./attrs.ts";

export const findAgentBlocks = (content: JSONContent | null | undefined) =>
  pipe(
    content?.content ?? [],
    Array.filter((node) => node.type === AGENT_BLOCK),
    Array.filterMap((node) => Either.getRight(decodeAgentBlockAttrs(node.attrs))),
  );

export const containsAgentBlock = (content: JSONContent | null | undefined) =>
  hasNode(content, AGENT_BLOCK);
