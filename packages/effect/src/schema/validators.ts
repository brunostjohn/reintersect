import type { JSONContent } from "@tiptap/core";
import { isCuid } from "@paralleldrive/cuid2";
import { getContentStatus } from "@reintersect/ui/extensions";
import { Schema } from "effect";

export const Cuid2Schema = Schema.String.pipe(
  Schema.filter((s) => isCuid(s), { message: () => "Invalid cuid2 ID" }),
);

export const TiptapContentSchema: Schema.Schema<JSONContent> = Schema.Record({
  key: Schema.String,
  value: Schema.Unknown,
}).pipe(
  Schema.filter((content) => {
    const c = content as JSONContent;
    const { isEmpty, hasPlaceholder } = getContentStatus(c);
    if (isEmpty) return "Content is empty";
    if (hasPlaceholder) return "Content has placeholder nodes";
    return true;
  }),
);
