import type { JSONContent } from "@tiptap/core";
import { Schema } from "effect";
import { getContentStatus, hasNode } from "./contentHelpers";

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

export const TiptapTitleSchema: Schema.Schema<JSONContent> = TiptapContentSchema.pipe(
  Schema.filter((content) =>
    hasNode(content, "mention") ? "Mentions are not allowed in post titles" : true,
  ),
);

export const JsonContentSchema: Schema.Schema<JSONContent> = Schema.Record({
  key: Schema.String,
  value: Schema.Unknown,
});

export const TiptapDraftSchema = JsonContentSchema.pipe(
  Schema.filter((content) =>
    getContentStatus(content).hasPlaceholder ? "Content has placeholder nodes" : true,
  ),
);
