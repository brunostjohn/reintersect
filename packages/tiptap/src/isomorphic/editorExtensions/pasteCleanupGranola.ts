import { Extension } from "@tiptap/core";

export const cleanupGranolaHtml = (html: string) =>
  html
    // Remove meta charset tag
    .replace(/<meta[^>]*charset="[^"]*"[^>]*>/gi, "")
    // Remove Granola data attributes.
    // data-id is only stripped from tags WITHOUT a data-type attribute: our own
    // nodes (mention, file, filePlaceholder, imagePlaceholder) render both
    // data-type and data-id, and their parse rules require data-id to survive
    // editor-internal copy/paste.
    .replace(/<[^>]*\sdata-id="[^"]*"[^>]*>/gi, (tag) =>
      /\sdata-type="/i.test(tag) ? tag : tag.replace(/\s+data-id="[^"]*"/gi, ""),
    )
    .replace(/\s+data-stringify-type="[^"]*"/gi, "")
    .replace(/\s+data-stringify-indent="[^"]*"/gi, "")
    .replace(/\s+data-list-tree="[^"]*"/gi, "")
    .replace(/\s+data-tight="[^"]*"/gi, "")
    .replace(/\s+data-indent="[^"]*"/gi, "")
    .replace(/\s+data-border="[^"]*"/gi, "")
    // Remove inline font-weight styles on headings (TipTap handles this)
    .replace(/(<h[1-6][^>]*)\s+style="font-weight:\s*\d+;?"([^>]*>)/gi, "$1$2")
    // Remove "tight" class on lists
    .replace(/\s+class="tight"/gi, "");

export const PasteCleanupGranola = Extension.create({
  name: "pasteCleanupGranola",
  transformPastedHTML(html: string) {
    return cleanupGranolaHtml(html);
  },
});
