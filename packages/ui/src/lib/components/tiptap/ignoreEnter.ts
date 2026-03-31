import { Extension } from "@tiptap/core";
import { useSuggestionState } from "$lib/components/tiptap/suggestionState.svelte";

export const ignoreEnter = Extension.create({
  name: "ignoreEnter",
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const suggestionState = useSuggestionState();

        if (suggestionState.checkOpenByPrefix(`${editor.commands.getEditorId()}`)) return false;

        return true;
      },
    };
  },
});
