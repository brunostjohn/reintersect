import type {
  AnchorHighlightController,
  CreateAnchorHighlightControllerOptions,
} from "@reintersect/tiptap-svelte";
import type { JSONContent } from "@tiptap/core";
import { createAnchorHighlightController } from "@reintersect/tiptap-svelte";
import { storyDocumentEntries, storyStaticBlocks } from "./staticPassageOffsets";

export interface CreateStaticPassageControllerOptions
  extends CreateAnchorHighlightControllerOptions {
  readonly document: JSONContent;
}

export const createStaticPassageController = ({
  document,
  ...options
}: CreateStaticPassageControllerOptions) => {
  const blocks = storyStaticBlocks(document);
  const painter = createAnchorHighlightController(options);

  return {
    get resolved() {
      return painter.resolved;
    },
    setEntries: (entries) => painter.setEntries(storyDocumentEntries(blocks, entries)),
    setActive: (key) => painter.setActive(key),
    hitTest: (clientX, clientY) => painter.hitTest(clientX, clientY),
    rectsFor: (key) => painter.rectsFor(key),
    flash: (key) => painter.flash(key),
    setPreview: (range) => painter.setPreview(range),
    destroy: () => painter.destroy(),
  } satisfies AnchorHighlightController;
};
