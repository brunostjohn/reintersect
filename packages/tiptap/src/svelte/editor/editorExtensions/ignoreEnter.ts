import { Extension } from "@tiptap/core";
import { useSuggestionState } from "./suggestionState.svelte";

interface IgnoreEnterOptions {
  shouldIgnoreEnter: () => boolean;
}

export const ignoreEnter = Extension.create<IgnoreEnterOptions>({
  name: "ignoreEnter",
  addOptions() {
    return {
      shouldIgnoreEnter: () => true,
    };
  },
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const suggestionState = useSuggestionState();

        if (!this.options.shouldIgnoreEnter()) return false;
        if (suggestionState.checkOpenByPrefix(`${editor.commands.getEditorId()}`)) return false;

        return true;
      },
    };
  },
});
