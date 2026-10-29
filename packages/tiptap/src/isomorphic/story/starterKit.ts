import { StarterKit } from "@tiptap/starter-kit";
import { Array } from "effect";

const CODE_MARK = "code";

export const STORY_CODE_EXCLUDES = Array.join(
  ["bold", CODE_MARK, "italic", "link", "provenance", "strike", "underline"],
  " ",
);

export const StoryStarterKit = StarterKit.extend({
  addExtensions() {
    return Array.map(this.parent?.() ?? [], (extension) =>
      extension.name === CODE_MARK
        ? extension.extend({ excludes: STORY_CODE_EXCLUDES })
        : extension,
    );
  },
});
