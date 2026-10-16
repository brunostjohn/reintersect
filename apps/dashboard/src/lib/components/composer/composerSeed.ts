import type { TiptapController } from "@reintersect/tiptap-svelte";
import type { JSONContent } from "@tiptap/core";

interface SeedComposerContentOptions {
  readonly content: TiptapController;
  readonly seed: JSONContent;
  readonly blank: boolean;
}

export const seedComposerContent = ({ content, seed, blank }: SeedComposerContentOptions) => {
  if (blank) return content.setContent(seed);

  content.editor.commands.insertContentAt(
    content.editor.state.doc.content.size,
    seed.content ?? [],
  );
};
