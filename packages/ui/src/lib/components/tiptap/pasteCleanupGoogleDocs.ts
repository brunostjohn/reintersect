import { Extension } from "@tiptap/core";

export const PasteCleanupGoogleDocs = Extension.create({
  name: "pasteCleanupGoogleDocs",
  // Taken from https://tiptap.dev/docs/editor/extensions/custom-extensions/create-new/extension#common-use-cases
  // @ts-expect-error — transformPastedHTML works at runtime but is missing from tiptap's types
  transformPastedHTML(html: string) {
    return (
      html
        // Remove Google Docs spans with inline styles
        .replace(/<span[^>]*style="[^"]*"[^>]*>(.*?)<\/span>/gi, "$1")
        // Remove Google Docs IDs
        .replace(/\s+id="docs-internal-[^"]*"/gi, "")
        // Remove empty spans
        .replace(/<span>(.*?)<\/span>/gi, "$1")
    );
  },
});
