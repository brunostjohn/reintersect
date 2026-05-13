import type { JSONContent } from "@tiptap/core";
import { Schema } from "effect";
import { getContentStatus } from "./contentHelpers";

export const TiptapContentSchema: Schema.Schema<JSONContent> = Schema.Record({
  key: Schema.String,
  value: Schema.Unknown,
}).pipe(
  Schema.filter((content) => {
    const { isEmpty, hasPlaceholder } = getContentStatus(content as JSONContent);
    if (isEmpty) return "Content is empty";
    if (hasPlaceholder) return "Content has placeholder nodes";
    return true;
  }),
);
