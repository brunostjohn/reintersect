import { Extension } from "@tiptap/core";

export const PasteCleanupWord = Extension.create({
  name: "pasteCleanupWord",
  // Taken from https://tiptap.dev/docs/editor/extensions/custom-extensions/create-new/extension#common-use-cases
  // @ts-expect-error — transformPastedHTML works at runtime but is missing from tiptap's types
  transformPastedHTML(html: string) {
    return (
      html
        // Remove Word-specific classes
        .replace(/\s+class="Mso[^"]*"/gi, "")
        // Remove Word-specific tags
        .replace(/<o:p>.*?<\/o:p>/gi, "")
        // Remove conditional comments
        .replace(/<!--\[if.*?<!\[endif\]-->/gs, "")
    );
  },
});
