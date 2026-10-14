import type { JSONContent } from "@tiptap/core";
import type { KlipyGif } from "$lib/gifs/types";

export const withUploads = (body: JSONContent, uploads: ReadonlyArray<JSONContent>) => ({
  ...body,
  type: "doc",
  content: [...(body.content ?? []), ...uploads],
});

export const gifMessageContent = (gif: KlipyGif) => ({
  type: "doc",
  content: [{ type: "image", attrs: { src: gif.file.hd.gif.url, alt: gif.title } }],
});

export const hasMessageContent = (content: JSONContent) => (content.content?.length ?? 0) > 0;
