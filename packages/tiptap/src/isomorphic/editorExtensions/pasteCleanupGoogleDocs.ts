import { Extension } from "@tiptap/core";

export const cleanupGoogleDocsHtml = (html: string) =>
  html
    // Remove Google Docs spans with inline styles. Preserve our own structured
    // nodes because browsers also inline computed styles when copying rendered
    // content, and their data attributes are required by TipTap parse rules.
    .replace(/<span[^>]*style="[^"]*"[^>]*>(.*?)<\/span>/gi, (span, innerContent) =>
      /\sdata-type="/i.test(span) ? span : innerContent,
    )
    // Remove Google Docs IDs
    .replace(/\s+id="docs-internal-[^"]*"/gi, "")
    // Remove empty spans
    .replace(/<span>(.*?)<\/span>/gi, "$1");

export const PasteCleanupGoogleDocs = Extension.create({
  name: "pasteCleanupGoogleDocs",
  // Taken from https://tiptap.dev/docs/editor/extensions/custom-extensions/create-new/extension#common-use-cases
  transformPastedHTML(html: string) {
    return cleanupGoogleDocsHtml(html);
  },
});
