import type { JSONContent } from "@tiptap/core";

export const appendAttachments = (
  body: JSONContent,
  attachments: readonly JSONContent[],
): JSONContent =>
  attachments.length ? { ...body, content: [...(body.content ?? []), ...attachments] } : body;
