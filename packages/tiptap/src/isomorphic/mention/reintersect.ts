import type { JSONContent } from "@tiptap/core";
import { Array, Option } from "effect";
import { getAuthoredNodes } from "#isomorphic/contentHelpers.ts";
import { mentionAttrsOption } from "./attrs";

export const mentionsReintersect = (content: JSONContent | null | undefined) =>
  Array.some(getAuthoredNodes(content, "mention"), (node) =>
    Option.exists(mentionAttrsOption(node.attrs), (attrs) => attrs.itemType === "reintersect"),
  );
