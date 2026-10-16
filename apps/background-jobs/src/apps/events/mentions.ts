import type { JSONContent } from "@tiptap/core";
import { getAuthoredNodes } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, HashSet, pipe, Schema } from "effect";

const AppMentionAttrsSchema = Schema.Struct({
  itemType: Schema.Literal("app"),
  id: Schema.NonEmptyTrimmedString,
});

export const mentionedAppInstallIds = (content: JSONContent) =>
  pipe(
    getAuthoredNodes(content, "mention"),
    Array.filterMap((node) => Schema.decodeUnknownOption(AppMentionAttrsSchema)(node.attrs)),
    Array.map(({ id }) => id),
    HashSet.fromIterable,
  );
