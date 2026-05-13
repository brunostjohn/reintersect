import { Extension } from "@tiptap/core";

export const PasteCleanupGranola = Extension.create({
  name: "pasteCleanupGranola",
  transformPastedHTML(html: string) {
    return (
      html
        // Remove meta charset tag
        .replace(/<meta[^>]*charset="[^"]*"[^>]*>/gi, "")
        // Remove Granola data attributes
        .replace(/\s+data-id="[^"]*"/gi, "")
        .replace(/\s+data-stringify-type="[^"]*"/gi, "")
        .replace(/\s+data-stringify-indent="[^"]*"/gi, "")
        .replace(/\s+data-list-tree="[^"]*"/gi, "")
        .replace(/\s+data-tight="[^"]*"/gi, "")
        .replace(/\s+data-indent="[^"]*"/gi, "")
        .replace(/\s+data-border="[^"]*"/gi, "")
        // Remove inline font-weight styles on headings (TipTap handles this)
        .replace(/(<h[1-6][^>]*)\s+style="font-weight:\s*\d+;?"([^>]*>)/gi, "$1$2")
        // Remove "tight" class on lists
        .replace(/\s+class="tight"/gi, "")
    );
  },
});
