import { Extension } from "@tiptap/core";
import { useSuggestionState } from "./suggestionState.svelte";

interface IgnoreEnterOptions {
  shouldIgnoreEnter: () => boolean;
  onIgnoredEnter?: () => void;
}

export const ignoreEnter = Extension.create<IgnoreEnterOptions>({
  name: "ignoreEnter",
  addOptions() {
    return {
      shouldIgnoreEnter: () => true,
      onIgnoredEnter: undefined,
    };
  },
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const suggestionState = useSuggestionState();

        if (!this.options.shouldIgnoreEnter()) return false;
        if (suggestionState.checkOpenByPrefix(`${editor.commands.getEditorId()}`)) return false;

        this.options.onIgnoredEnter?.();
        return true;
      },
    };
  },
});
