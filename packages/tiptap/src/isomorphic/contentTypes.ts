export const TIPTAP_CONTENT_TYPES = ["posts", "messages", "comments", "title"] as const;

export type TiptapContentType = (typeof TIPTAP_CONTENT_TYPES)[number];

export const isTiptapContentType = (value: string): value is TiptapContentType =>
  TIPTAP_CONTENT_TYPES.includes(value as TiptapContentType);
