import { decodeHtmlEntities } from "@tiptap/core";

/**
 * Strips tags from serialized Tiptap HTML and decodes entities so the result is true plain text.
 * Must stay identical between browser and server — post id validation re-derives the title slug
 * server-side and compares lengths (see assertPostIdValid in utils/posts.ts).
 *
 * `&nbsp;` is replaced before entity decoding so a user-typed literal "&nbsp;" (serialized as
 * "&amp;nbsp;") survives as text. The trailing U+00A0 normalization converges browser and
 * happy-dom serializations, which differ in whether they emit the entity or the raw character.
 */
export const htmlToPlainText = (html: string) =>
  decodeHtmlEntities(html.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ")).replace(/\u00A0/g, " ");
